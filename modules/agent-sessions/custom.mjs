import {createHash} from 'node:crypto';
import {replayMessages} from './message-replay.mjs';
// The adapter owns the CLI protocol. Atlas passes only the selected folder,
// exact external identity and a revocable context file at open time.
export function customReference(value){
 if(typeof value!=='string'||!value||value.length>2000||value.trim()!==value||/[\x00-\x1f\x7f]/.test(value))throw Error('Invalid custom agent session ID.');
 return value;
}

const failures={
 bridge:'Project agent bridge unavailable. Check the integration and its bridge in Settings.',
 auth:'Sign in to the project agent CLI and try again.',
 unsupported:'This plugin does not support interactive CLI resume. Update the plugin or choose another agent.',
 resume:'The CLI could not resume the linked session. Check the session ID and access.',
 import:'Could not verify the existing session. Check the ID and the project agent sign-in.',
 executable:'Check the project agent executable path and permissions in Settings.',
 terminal:'Could not open or focus Terminal. Check macOS Automation permissions.'
};
export function agentFailure(reason){
 return Object.assign(Error(failures[reason]),{code:'AGENT_'+reason.toUpperCase(),status:409});
}
export function customClient(profile){
 const {driver,config={settings:{},credentials:{}}}=profile;
 async function invoke(method,request,ms=60000){
  const controller=new AbortController();
  let timer,abort;
  const parent=request.signal;
  parent?.throwIfAborted();
  try{
   return await Promise.race([
    new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error());},ms);}),
    ...(parent?[new Promise((_,reject)=>{
     abort=()=>{controller.abort();reject(Error());};
     parent.addEventListener('abort',abort,{once:true});
    })]:[]),
    (async()=>{
     let fresh=config;
     if(profile.prepare){
      try{fresh=await profile.prepare();}
      catch{throw agentFailure('bridge');}
     }
     controller.signal.throwIfAborted();
     const result=await driver[method](structuredClone({settings:fresh.settings,credentials:fresh.credentials}),{...request,signal:controller.signal});
     if(result?.error&&Object.hasOwn(failures,result.error))throw agentFailure(result.error);
     return result;
    })()
   ]);
  }catch(error){parent?.throwIfAborted();
   for(const reason of Object.keys(failures))if(error?.code==='AGENT_'+reason.toUpperCase())throw agentFailure(reason);
   throw Object.assign(Error('Custom project agent failed during '+method+'. Check the plugin and CLI sign-in.'),{status:502,code:'AGENT_REQUEST'});}
  finally{clearTimeout(timer);if(abort)parent.removeEventListener('abort',abort);}
 }
 const target=session=>({directory:session.directory,sessionId:customReference(session.reference)});
 const normalize=value=>{try{return customReference(value);}catch{return '';}};
 const label=value=>typeof value==='string'?value.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,240):'';
 const importer=driver.inspectSession?{
  normalize,
  async search(query){
   if(!driver.searchSessions)return [];
   const rows=await invoke('searchSessions',{query});
   if(!Array.isArray(rows))throw agentFailure('import');
   return rows.slice(0,100).map(r=>({id:customReference(r.sessionId),title:label(r.title),updated:label(r.updated)}));
  },
  async inspect(sessionId){
   const r=await invoke('inspectSession',{sessionId:customReference(sessionId)});
   if(r?.verified!==true||r.sessionId!==sessionId||!normalize(r.identity))throw agentFailure('import');
   return {identity:r.identity,title:label(r.title),cwd:typeof r.cwd==='string'&&r.cwd.length<=4096&&!/[\x00-\x1f]/.test(r.cwd)?r.cwd:''};
  }
 }:null;
 async function terminalStatus(session){
  if(!driver.terminalStatus)return null;
  const r=await invoke('terminalStatus',target(session),10000);
  if(r?.sessionId!==session.reference||r.directory!==session.directory)throw agentFailure('resume');
  if(r.running===false)return null;
  if(r.running!==true||!/^\/dev\/tty[a-zA-Z0-9]+$/.test(r.tty))throw agentFailure('terminal');
  return r.tty;
 }
 return {
  importer,terminalStatus,
  reader(session){
   if(!driver.readMemory)return null;
   const request=target(session);
   const identity='plugin:'+createHash('sha256').update(JSON.stringify([profile.id,request.sessionId])).digest('hex');
   const changed=()=>Error('Incomplete or changed project conversation.');
   const load=async()=>{
    const data=await invoke('readMemory',request);
    if(data?.sessionId!==request.sessionId||data.complete!==true||!Array.isArray(data.messages)||
       typeof data.updatedAt!=='string'||!Number.isFinite(Date.parse(data.updatedAt)))throw changed();
    const messages=data.messages.map(m=>{
     if(!m||!['user','assistant'].includes(m.role)||typeof m.text!=='string'||!m.text.trim())throw changed();
     return {role:m.role,text:m.text,...(typeof m.at==='string'&&Number.isFinite(Date.parse(m.at))?{at:m.at}:{})};
    });
    return {...replayMessages(identity,{messages,partial:false,omittedImages:0},changed),modifiedAt:Date.parse(data.updatedAt)};
   };
   let current;
   const snapshot=()=>current??=load();
   return {
    async activity(){const snap=await snapshot();return {...snap.boundary(),modifiedAt:snap.modifiedAt};},
    async boundary(){return (await snapshot()).boundary();},
    async boundaryAt(bytes){return (await load()).boundary(bytes);},
    async range(range){return (await snapshot()).range(range);}
   };
  },
  async consult(session,question,signal){
   const request={...target(session),question,signal};
   const result=await invoke('consultMemory',request,120000);
   signal.throwIfAborted();
   if(result?.sessionId!==request.sessionId||result.isolated!==true||typeof result.text!=='string'||
      !result.text.trim()||result.text.length>24000)throw Error('Invalid isolated reply.');
   return result.text;
  },
  async history(session){
   if(!driver.exportHistory)return null;
   const result=await invoke('exportHistory',target(session));
   if(result?.sessionId!==session.reference)throw Error('Unexpected session');
   return result;
  },
  async create(directory,name,source){
   if(source&&driver.importHistory){
    const result=await invoke('importHistory',{directory,name,source});
    if(result?.sessionId)return {reference:customReference(result.sessionId),imported:true};
    if(result?.unsupported!==true)throw Error('The plugin could not import this session.');
   }
   return customReference((await invoke('createSession',{directory,name}))?.sessionId);
  },
  async open(session,contextFile,fresh,handoff){
   if(!driver.terminalSession)throw agentFailure('unsupported');
   const plan=await invoke('terminalSession',{...target(session),contextFile,fresh,handoff});
   if(plan?.sessionId!==session.reference||plan.directory!==session.directory||plan.interactive!==true)throw agentFailure('resume');
   return plan;
  },
  async running(session){return !!await terminalStatus(session);},
  async ask(session,question){
   if(!driver.checkProgress)throw Error('Progress checks are unavailable for this agent.');
   const request={...target(session),question};
   const result=await invoke('checkProgress',request,120000);
   if(result?.sessionId!==request.sessionId||typeof result.text!=='string'||!result.text.trim()||result.text.length>48000)throw Error('Invalid progress report for this session.');
   return {sessionId:request.sessionId,text:result.text};
  }
 };
}
