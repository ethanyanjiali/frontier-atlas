// Discovery reads the local schedule catalog. It never consumes a Dream slot.
// Do not gate a power event or the next check on a slow sibling graph.
export function superviseGraphs({scan,blocked,interval,timers=globalThis}){
 let timer,again,closed=false;
 function retrySoon(){
  if(closed||again)return;
  again=timers.setTimeout(()=>{again=null;wake();},15000);
  again.unref?.();
 }
 async function wake(){
  if(closed||blocked())return;
  try{await scan();}
  catch{console.warn('Unable to check the scheduled graph catalog.');}
 }
 return {
  start(){
   if(timer||closed)return;
   timer=timers.setInterval(wake,interval);
   timer.unref?.();
   void wake();
  },
  wake,retrySoon,
  stop(){closed=true;timers.clearInterval(timer);timers.clearTimeout(again);}
 };
}

const temporary=new Set(['ATLAS_LIBRARY_IN_USE','EBUSY','EAGAIN']);
const known=new Set([...temporary,'ENOENT','EACCES','EPERM','EIO','ETIMEDOUT','EADDRINUSE','STARTUP_TIMEOUT','PROCESS_EXIT','INVALID_DATA']);
export function failureCode(error){
 return known.has(error?.code)?error.code:'UNKNOWN';
}

// The session pool calls this once per actual launch, even when a window and
// the schedule service need the same graph. The periodic poll cannot bypass
// a permanent failure. A user's explicit open starts a new attempt.
export function graphStarts({wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),now=Date.now}={}){
 const paused=new Map(),exits=new Map();
 function resume(key){paused.delete(key);exits.delete(key);}
 function lost(key){
  const time=now(),previous=exits.get(key);
  exits.set(key,time);
  if(previous!==undefined&&time-previous<300000){
   paused.set(key,'PROCESS_EXIT');
   return false;
  }
  return true;
 }
 async function run(key,{automatic,launch,valid,report}){
  if(!automatic)resume(key);
  if(paused.has(key))throw Object.assign(Error('Graph startup paused. Open the graph to try again.'),{code:paused.get(key)});
  for(let attempt=0;attempt<2;attempt++){
   try{return await launch();}
   catch(error){
    const code=failureCode(error);
    if(attempt===0&&temporary.has(code)&&valid()){
     report('waiting',code);
     // A stale graph lease expires after ten seconds. Never remove it here.
     await wait(15000);
     if(!valid())throw error;
     continue;
    }
    paused.set(key,code);
    report('failed',code);
    throw error;
   }
  }
 }
 return {run,lost,resume,blocked:key=>paused.has(key)};
}
