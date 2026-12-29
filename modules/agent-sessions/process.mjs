import {spawn} from 'node:child_process';
// Fixed executable/argument arrays only. Never invoke a shell or expose native logs.
export function runSession(binary,args,{input='',cwd,env,signal,timeout=180000}={}){return new Promise((resolve,reject)=>{
 signal?.throwIfAborted();
 const child=spawn(binary,args,{cwd,env,stdio:['pipe','pipe','pipe']});let stdout='',stderr='',settled=false;
 const finish=(error,value)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',abort);clearTimeout(timer);error?reject(error):resolve(value);};
 const stop=message=>{child.kill('SIGTERM');setTimeout(()=>{if(child.exitCode===null)child.kill('SIGKILL');},1000).unref();finish(Error(message));};
 const abort=()=>stop('Consultation canceled.');
 signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(()=>stop('The agent session did not respond in time.'),timeout);timer.unref();
 child.on('error',()=>finish(Error('The agent executable is unavailable on this Mac.')));
 child.stdout.on('data',chunk=>{stdout+=chunk;if(Buffer.byteLength(stdout)>1024*1024)stop('The agent response exceeded the limit.');});
 child.stderr.on('data',chunk=>{if(stderr.length<16384)stderr+=chunk;});
 child.on('close',code=>finish(null,{code,stdout,stderr}));child.stdin.on('error',()=>{});child.stdin.end(input);
});}
