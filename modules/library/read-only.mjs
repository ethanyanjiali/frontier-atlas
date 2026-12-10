import {HttpError,readJson,sendJson} from '../../lib/http.mjs';
// Enforce graph-owned content policy before feature routes, including browser capture.
export function readOnlyGuard({workspace,listThreads}){return async(req,res,path)=>{
 if(['GET','HEAD','OPTIONS'].includes(req.method)||path.startsWith('/api/presentation/'))return false;
 // Opening an already-linked local codebase is navigation, not a content edit.
 if(req.method==='POST'&&/^\/api\/nodes\/[^/]+\/codebase\/open$/.test(path))return false;
 const state=await (await workspace).read();if(state.value?.['atlas:graph-read-only']!=='true')return false;
 if(path==='/api/discussions/open'&&req.method==='POST'){
  const {owner,threadId}=await readJson(req),data=await listThreads();
  const matches=Object.values(data.threads).filter(t=>!t.archivedAt&&t.owner.type===owner?.type&&t.owner.id===owner?.id);
  const last=data.lastThreads?.[owner?.type+':'+owner?.id];
  const thread=threadId?matches.find(t=>t.id===threadId):matches.find(t=>t.id===last)||matches.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0];
  if(!thread)throw new HttpError('This graph is read-only. Unlock it to start a discussion.',423);
  sendJson(res,200,thread);return true;
 }
 throw new HttpError('This graph is read-only. Unlock it in the visualizer to make changes.',423);
};}
