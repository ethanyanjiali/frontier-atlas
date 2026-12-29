export {agentTasks} from './tasks.mjs';
export {AgentAccess} from './access.mjs';
import {HttpError,readJson,sendJson} from '../../lib/http.mjs';

// A projection for the open graph. No launch, arbitrary path, or agent-message API.
export async function memoryOverview({scopes,summary,shared,canWrite,graphName}){
 const owners=await scopes();
 const projects=[];
 // Keep four reads in flight without making a slow file block the next group.
 let cursor=0;
 async function readNext(){
  while(cursor<owners.length){
   const i=cursor++,{id,name}=owners[i];
   try{projects[i]={...await summary(id),id,name};}
   catch{projects[i]={id,name,unavailable:true};}
  }
 }
 const [preferences]=await Promise.all([
  Promise.resolve().then(shared).catch(()=>null),
  ...Array.from({length:Math.min(4,owners.length)},readNext)
 ]);
 return {graphName:graphName||'Current graph',projects,preferences,canWrite:await canWrite()};
}
export function agentsRoutes(host){
 return async(req,res,path)=>{
  if(path==='/api/agents/tasks'){
   if(req.method==='GET')sendJson(res,200,{tasks:host.tasks?.list()||[]});
   else if(req.method==='POST'){
    const {ids}=await readJson(req,65536);
    if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=='string'))throw new HttpError('Select a running task.',400);
    const stopped=ids.filter(id=>host.tasks?.stop(id)).length;
    sendJson(res,200,{stopped,tasks:host.tasks?.list()||[]});
   }else throw new HttpError('Unsupported operation.',405);
   return true;
  }
  if(path==='/api/agents/access'&&host.access){
   if(req.method==='GET')sendJson(res,200,await host.access.directory());
   else if(req.method==='POST'){await host.access.save(await readJson(req,65536));sendJson(res,200,{ok:true});}
   else throw new HttpError('Unsupported operation.',405);
   return true;
  }
  if(path!=='/api/agents/memory')return false;
  if(req.method==='GET'){
   sendJson(res,200,await memoryOverview(host));
   return true;
  }
  if(req.method!=='POST')throw new HttpError('Unsupported operation.',405);
  const {project,action,version,id,text,scope,confirm,hide}=await readJson(req,8000);
  if(!await host.canWrite())throw new HttpError('This graph is read-only.',423);
  if(action==='unshare'){
   await host.unshare({id,text,scope,confirm});
  }else{
   if(!['revoke','reinstate','override','evidence'].includes(action)||typeof id!=='string'||!id||
      !(await host.scopes()).some(p=>p.id===project))throw new HttpError('Unknown project or action.',400);
   const result=await host.change(project,{action,id,version,hide});
   if(action==='evidence'){sendJson(res,200,result);return true;}
  }
  sendJson(res,200,{ok:true});return true;
 };
}
