import {writeFile,rename,readFile} from 'node:fs/promises';
import {join} from 'node:path';

// Local diagnostics only. No tokens, paths, project names or message content.
export function runtimeHealth(directory,pid=process.pid){
 const file=join(directory,'runtime-health.json'),temp=file+'.'+pid+'.tmp';
 const graphs=new Map();
 let queue=Promise.resolve();
 function save(){
  const value=JSON.stringify({pid,graphs:Object.fromEntries(graphs)});
  queue=queue.then(async()=>{
   await writeFile(temp,value,{mode:0o600});
   await rename(temp,file);
  }).catch(()=>console.warn('Atlas could not save runtime health.'));
  return queue;
 }
 function opening(key){
  const started=Date.now();
  const state={backend:'starting',clock:'pending',at:started,phase:'Desktop setup',timings:{}};
  let since=started;
  graphs.set(key,state);
  save();
  return (backend,clock,{phase,code}={})=>{
   if(graphs.get(key)!==state)return;
   if(phase||backend==='ready'||backend==='failed'||backend==='waiting'){
    const time=Date.now();
    state.timings[state.phase]=time-since;
    state.elapsedMs=time-started;
    since=time;
    if(phase)state.phase=phase;
   }
   if(code)state.error=code;
   if(backend)state.backend=backend;
   if(clock==='scanned'){state.scannedAt=Date.now();state.clock='ready';}
   else if(clock)state.clock=clock;
   state.at=Date.now();
   return save();
  };
 }
 return {opening,save};
}

export async function runningGraph(directory,pid,graphKey){
 const status=JSON.parse(await readFile(join(directory,'runtime-health.json'),'utf8'));
 if(status.pid!==pid)return false;
 return Object.entries(status.graphs).some(([key,s])=>
  key===graphKey&&s.backend==='ready'&&['ready','checking'].includes(s.clock)&&Date.now()-s.at<120000);
}
