import {spawn} from 'node:child_process';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const failure=()=>Error('Antigravity could not prepare a resumable conversation. Check the installed CLI and sign in with agy, then retry.');

// ACP creates the native ID without a model turn. No prompt, file or terminal
// capabilities are exposed; interactive work starts later in the user's Terminal.
async function withACP(binary,{cwd,env,prefixArgs=[],spawnProcess=spawn,timeout=15000},action){
 const child=spawnProcess(binary,[...prefixArgs,'acp'],{cwd,env,stdio:['pipe','pipe','pipe']});
 let sequence=0,buffer='',bytes=0,closed=false;const pending=new Map();
 const fail=error=>{for(const call of pending.values()){clearTimeout(call.timer);call.reject(error);}pending.clear();};
 const exited=new Promise(resolve=>{const done=()=>{closed=true;fail(failure());resolve();};child.once('exit',done);child.once('error',done);});
 child.stdin.on('error',()=>fail(failure()));child.stderr.on('data',()=>{});
 child.stdout.on('data',chunk=>{
  bytes+=chunk.length;if(bytes>1024*1024){fail(failure());child.kill();return;}buffer+=chunk;
  let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);let message;try{message=JSON.parse(line);}catch{continue;}
   if(message.method){if(message.id!==undefined)child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:message.id,error:{code:-32601,message:'Client capability unavailable'}})+'\n');continue;}
   const call=pending.get(message.id);if(!call)continue;clearTimeout(call.timer);pending.delete(message.id);
   if(message.error)call.reject(message.error.code===-32000?Error('Sign in to Antigravity with agy on this Mac, then retry.'):failure());else call.resolve(message.result);
  }
 });
 const call=(method,params)=>new Promise((resolve,reject)=>{
  if(closed)return reject(failure());const id=++sequence;
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('Antigravity session initialization timed out.'));},timeout);
  pending.set(id,{resolve,reject,timer});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
 });
 try{
  const initialized=await call('initialize',{protocolVersion:1,clientCapabilities:{},clientInfo:{name:'frontier-atlas',version:'1'}});
  if(initialized?.protocolVersion!==1||initialized?.agentCapabilities?.loadSession!==true)throw Error('Update Antigravity CLI to a version that supports resumable ACP sessions.');
  return await action(call);
 }finally{
  child.stdin.end();const timer=setTimeout(()=>child.kill('SIGTERM'),500),hard=setTimeout(()=>child.kill('SIGKILL'),2000);
  await exited;clearTimeout(timer);clearTimeout(hard);fail(failure());
 }
}

export async function createAntigravitySession(binary,options){
 const id=await withACP(binary,options,async call=>{
  const result=await call('session/new',{cwd:options.cwd,mcpServers:[]});
  if(!uuid.test(result?.sessionId||''))throw Error('Antigravity returned an unsupported conversation ID. Update the CLI before retrying.');
  return result.sessionId;
 });
 // An empty conversation must survive the creating process before Atlas offers
 // to resume it. Never substitute a fabricated ID or the most recent session.
 await withACP(binary,options,call=>call('session/load',{sessionId:id,cwd:options.cwd,mcpServers:[]}));
 return id;
}
