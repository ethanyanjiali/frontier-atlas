import {readJson,sendJson,HttpError} from '../../lib/http.mjs';
import {sourcePage} from './context.mjs';
export function projectRoutes({ready}){return async(req,res,path)=>{
 if(path!=='/api/projects'&&!path.startsWith('/api/projects/'))return false;
 let service;try{service=await ready;}catch{throw new HttpError('Projects are unavailable; other features remain usable.',503);}
 if(path==='/api/projects'){if(req.method==='GET'){sendJson(res,200,await service.list());return true;}if(req.method==='POST'){sendJson(res,201,await service.create(await readJson(req,24000)));return true;}}
 if(path==='/api/projects/discover'&&req.method==='GET'){sendJson(res,200,await service.discover(new URL(req.url,'http://local').searchParams.get('q')||'',new URL(req.url,'http://local').searchParams.get('type')||''));return true;}
 const match=path.match(/^\/api\/projects\/([0-9a-f-]{36})(?:\/(context|context-preview|sources|sessions|current-session|change-session|progress|check-progress|branches|handoff|revoke|disconnect|launch|agent-status|analysis|outputs|close))?$/);if(!match)return false;const [,id,action]=match;
 if(req.method==='GET'&&action==='agent-status'){sendJson(res,200,await service.agentStatus(id));return true;}
 if(req.method==='GET'&&action==='context-preview'){sendJson(res,200,await service.preview(id));return true;}
 if(req.method==='GET'){if(!action){const c=await service.context(id);sendJson(res,200,{project:c.project,analysisStatus:service.analyses.status(id),selectionLabels:c.selectionLabels,revision:c.revision,changes:c.changes,missing:c.missing,sourceCount:c.sources.length,canWrite:await service.canWrite()});return true;}if(action==='sources'){sendJson(res,200,sourcePage(await service.context(id),Object.fromEntries(new URL(req.url,'http://local').searchParams)));return true;}}
 if(req.method==='PATCH'&&!action){sendJson(res,200,await service.update(id,await readJson(req,128000)));return true;}
 if(req.method==='POST'){const input=await readJson(req,action==='close'?128000:24000);const fn={analysis:()=>service.analyses.retry(id,input.version),outputs:()=>service.addOutputs(id,input),close:()=>service.closeProject(id,input),launch:()=>service.launch(id,input),disconnect:()=>service.disconnect(id,input),'check-progress':()=>service.checks.start(id),branches:()=>service.addBranches(id,input),sessions:()=>service.addSession(id,input),'current-session':()=>service.selectSession(id,input),'change-session':()=>service.changeSession(id,input),progress:()=>service.progress(id,input),handoff:()=>service.handoff(id),revoke:()=>service.revoke(id)}[action];if(fn){sendJson(res,200,await fn());return true;}}
 return false;
};}
