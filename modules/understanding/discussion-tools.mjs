import {HttpError} from '../../lib/http.mjs';
// Public injected boundary: discussions can read/propose, never approve or rewrite history.
export function understandingTools({store,getNodes}){return async(thread,args)=>{
 if(!['read','propose'].includes(args.action))throw new HttpError('Choose read or propose. Approval requires the user.');
 const id=args.nodeId||(thread.owner.type==='node'?thread.owner.id:null),nodes=await getNodes();
 const node=nodes.find(n=>n.id===id||n.uuid===id);if(!node)throw new HttpError('Choose a topic using search first.');
 const document=await store.get(node.id),approved=document.revisions.at(-1)||null;
 if(args.action==='read')return {nodeId:node.id,title:node.title,baseRevisionId:approved?.id||null,approved,proposal:document.proposal};
 let parent=node;while(parent){if(parent.archivedAt)throw new HttpError('Restore the topic before proposing changes.',409);parent=nodes.find(n=>n.id===parent.parent);}
 const owner=thread.owner.type==='node'?nodes.find(n=>n.id===thread.owner.id):null;
 const evidence=[{type:'thread',id:thread.id,title:thread.title,url:`/${thread.owner.type}/${owner?.uuid||thread.owner.id}/chat/${thread.id}`,version:thread.updatedAt||null,readAt:new Date().toISOString(),text:thread.messages.filter(m=>m.role!=='tool').map(m=>m.role+': '+m.text).join('\n').slice(-24000),partial:true}];
 let markdown=args.markdown;
 if(args.sourceMessageId!==undefined){
  if(markdown!==undefined)throw new HttpError('Supply markdown or a sourceMessageId, not both.');
  const message=thread.messages.find(m=>m.id===args.sourceMessageId&&m.role==='assistant');
  if(!message)throw new HttpError('Choose an assistant message from this discussion.');
  const visuals=[...message.text.matchAll(/^```atlas-html[^\n]*\n[\s\S]*?^```[ \t]*$/gm)];
  const index=args.visualIndex??0;
  if(!Number.isInteger(index)||index<0||!visuals[index])throw new HttpError('The selected message has no matching HTML visualization.');
  markdown=visuals[index][0];
 }
 const next=await store.propose(node.id,{markdown,summary:args.summary,baseRevisionId:args.baseRevisionId,originThreadId:thread.id,model:thread.run?.model||thread.model,provider:thread.run?.provider,effort:thread.run?.effort||thread.effort,evidence});
 return {nodeId:node.id,title:node.title,proposalId:next.proposal.id,baseRevisionId:next.proposal.baseRevisionId,summary:next.proposal.summary,requiresApproval:true};
};}
