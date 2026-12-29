import {spawn} from 'node:child_process';
export function runCodex(binary,args,{input='',cwd,env,timeout=120000,onEvent,signal}={}){return new Promise((resolve,reject)=>{
  const child=spawn(binary,args,{cwd,env,signal,...(signal?{killSignal:'SIGKILL'}:{}),stdio:['pipe','pipe','pipe']});let stdout='',stderr='',done=false;
  const timer=setTimeout(()=>{child.kill('SIGTERM');setTimeout(()=>{if(!done)child.kill('SIGKILL');},1000).unref();reject(Object.assign(Error('Codex generation timed out.'),{code:'provider-timeout'}));},timeout);timer.unref();
  let pending='',discarding=false;
  child.stdout.on('data',chunk=>{
    const value=chunk.toString();if(stdout.length<65536)stdout+=value;
    if(!onEvent)return;
    pending+=value;let newline;
    while((newline=pending.indexOf('\n'))>=0){const line=pending.slice(0,newline);pending=pending.slice(newline+1);if(!discarding){try{onEvent(JSON.parse(line));}catch{}}discarding=false;}
    if(pending.length>1024*1024){pending='';discarding=true;}
  });child.stderr.on('data',chunk=>{if(stderr.length<65536)stderr+=chunk;});
  child.on('error',()=>{done=true;clearTimeout(timer);reject(Object.assign(Error('Codex CLI is unavailable.'),{code:'codex-unavailable'}));});
  child.on('close',code=>{done=true;clearTimeout(timer);resolve({code,stdout,stderr});});
  child.stdin.on('error',()=>{});child.stdin.end(input);
});}
