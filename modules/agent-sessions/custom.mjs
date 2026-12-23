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
  let timer;
  try{
   return await Promise.race([
    new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error());},ms);}),
    driver[method](config,{...request,signal:controller.signal})
   ]);
  }catch{throw Error('Custom project agent failed during '+method+'. Check the plugin and CLI sign-in.');}
  finally{clearTimeout(timer);}
 }
 const target=session=>({directory:session.directory,sessionId:customReference(session.reference)});
 return {
  async create(directory,name){
   return customReference((await invoke('createSession',{directory,name}))?.sessionId);
  },
  async open(session,contextFile,fresh){
   const request={...target(session),contextFile,fresh};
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
