import {HttpError} from '../../lib/http.mjs';
export function artifactChatEdit({ready,getNodes}){return async(owner,patch)=>{

 if(!patch||typeof patch!=='object'||Array.isArray(patch))throw new HttpError('Provide metadata changes.');
 const {artifactId,...changes}=patch;
 if(owner.type!=='artifact'&&!artifactId)throw new HttpError('Choose an artifact ID after searching or reading it.');
 if(owner.type==='artifact'&&artifactId&&artifactId!==owner.id)throw new HttpError('Only this artifact can be edited in its discussion.');
 patch=changes;const target=owner.type==='artifact'?owner.id:artifactId;
 const allowed=new Set(['title','kind','tags','summary','eventDate','addNodeIds','removeNodeIds']);
 if(Object.keys(patch).some(k=>!allowed.has(k)))throw new HttpError('Only artifact metadata and topic links can be edited.');
 const nodes=await getNodes(),index=new Map(nodes.map(n=>[n.id,n]));
 if(patch.addNodeIds!==undefined){if(!Array.isArray(patch.addNodeIds))throw new HttpError('Provide node IDs to link.');for(const id of patch.addNodeIds){let n=index.get(id);if(!n)throw new HttpError('Topic not found.');while(n){if(n.archivedAt)throw new HttpError('Choose an active topic.');n=index.get(n.parent);}}}
 const store=await ready,current=await store.get(target);if(current.source?.note)throw new HttpError('Use the notes tool to update topic notes.');
 const item=await store.update(target,patch);
 return {id:item.id,title:item.title,kind:item.kind,tags:item.tags,nodeIds:item.nodeIds,eventDate:item.eventDate,summary:item.summary};
};}
