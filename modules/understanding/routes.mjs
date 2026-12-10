import {HttpError,readJson,sendJson} from '../../lib/http.mjs';
export function understandingRoutes({ready,getNodes,agent}){return async(req,res,path)=>{
 if(!path.startsWith('/api/understanding/'))return false;
 const m=path.match(/^\/api\/understanding\/([-\w]{1,150})(?:\/(revise|approve|discard|restore|options|settings))?$/);if(!m)return false;
 let store;try{store=await ready;}catch{throw new HttpError('Understanding storage unavailable. Other features remain available.',503);}
 const nodes=await getNodes(),node=nodes.find(n=>n.id===m[1]||n.uuid===m[1]);if(!node)throw new HttpError('Topic unavailable.',404);
 if(['options','settings','revise'].includes(m[2])&&!agent)throw new HttpError('Revise Understanding from a discussion thread.',410);
 if(req.method==='GET'&&m[2]==='options'){sendJson(res,200,await agent.options(node.id));return true;}
 let result;if(req.method==='GET'&&!m[2]){result=await store.get(node.id);const all=await store.all();result.newerSources=(result.revisions.at(-1)?.evidence||[]).filter(e=>e.type==='understanding'&&all.find(d=>d.nodeId===e.id)?.revisions.at(-1)?.id!==e.revisionId);}
 else if(req.method==='POST'){if(node.archivedAt)throw new HttpError('Restore the topic before revising.',409);const b=await readJson(req,20000);if(m[2]==='revise')result=await agent.send(node.id,b.text,b);else if(m[2]==='settings')result=await agent.configure(node.id,b);else if(m[2]==='approve')result=await store.approve(node.id,b.proposalId);else if(m[2]==='discard')result=await store.discard(node.id,b.proposalId);else if(m[2]==='restore')result=await store.restore(node.id,b.revisionId);else return false;}else return false;
 // Agent conversation/evidence snapshots are durable but not extra UI history.
 const {conversation,...view}=result;sendJson(res,m[2]==='revise'?202:200,view);return true;
};}
