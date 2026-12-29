// Disposable test directories only. mkfifo refuses to replace an existing file.
import {mkdir} from 'node:fs/promises';
import {constants,openSync,closeSync,writeFileSync,unlinkSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,dirname} from 'node:path';

export async function stallIndexes({graphRoot:dir,discussions,understanding},timeout){
 const files=[
  [discussions,{schema:1,threads:{},questions:{}}],
  [understanding,{schema:1,documents:{}}],
  [join(dir,'Inbox/state.json'),{schema:1,items:{}}],
  [join(dir,'Studies/studies.json'),{schema:1,studies:{}}]
 ];
 const waiting=[];
 let poll,expired=false;
 // Only connect after each reader reaches open(). Keep all pipes blocked
 // until the first response or the watchdog releases them.
 function unblock(){
  for(let i=waiting.length-1;i>=0;i--){
   const [path,data]=waiting[i];
   let fd;
   try{fd=openSync(path,constants.O_WRONLY|constants.O_NONBLOCK);}
   catch(error){if(error.code==='ENXIO')continue;throw error;}
   try{writeFileSync(fd,JSON.stringify(data));}finally{closeSync(fd);}
   unlinkSync(path);waiting.splice(i,1);
  }
  if(waiting.length)poll=setTimeout(unblock,10);
 }
 for(const [path,data] of files){
   await mkdir(dirname(path),{recursive:true});
   execFileSync('mkfifo',[path]);
   waiting.push([path,data]);
  }
 const deadline=setTimeout(()=>{expired=true;unblock();},timeout);
 return {
  get expired(){return expired;},
  get pending(){return waiting.length;},
  release(){clearTimeout(deadline);if(!expired)unblock();},
  stop(){clearTimeout(deadline);clearTimeout(poll);}
 };
}
