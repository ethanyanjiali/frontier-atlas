import {createHash} from 'node:crypto';
import {replayMessages} from './message-replay.mjs';
// The adapter owns the CLI protocol. Atlas passes only the selected folder,
// exact external identity and a revocable context file at open time.
export function customReference(value){
 if(typeof value!=='string'||!value||value.length>2000||value.trim()!==value||/[\x00-\x1f\x7f]/.test(value))throw Error('Invalid custom agent session ID.');
 return value;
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
    driver[method](config,{...request,signal:controller.signal})
   ]);
  }catch{parent?.throwIfAborted();throw Error('Custom project agent failed during '+method+'. Check the plugin and CLI sign-in.');}
  finally{clearTimeout(timer);if(abort)parent.removeEventListener('abort',abort);}
 }
 const target=session=>({directory:session.directory,sessionId:customReference(session.reference)});
 return {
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
   const request={...target(session),contextFile,fresh,...(handoff?{handoff:true}:{})};
   const result=await invoke('openSession',request);
   if(result?.sessionId!==request.sessionId||result.opened!==true)throw Error('The plugin did not confirm opening the requested session.');
  },
  async running(session){return !!driver.isRunning&&!!driver.focusSession&&await invoke('isRunning',target(session),5000)===true;},
  async focus(session){return !!driver.focusSession&&await invoke('focusSession',target(session),5000)===true;},
  async ask(session,question){
   if(!driver.checkProgress)throw Error('Progress checks are unavailable for this agent.');
   const request={...target(session),question};
   const result=await invoke('checkProgress',request,120000);
   if(result?.sessionId!==request.sessionId||typeof result.text!=='string'||!result.text.trim()||result.text.length>48000)throw Error('Invalid progress report for this session.');
   return {sessionId:request.sessionId,text:result.text};
  }
 };
}
