import {spawn} from 'node:child_process';

// Create and persist a native thread without a model turn or a guessed session ID.
export async function createCodexThread(binary,{cwd,name,env,prefixArgs=[],spawnProcess=spawn}){
 const child=spawnProcess(binary,[...prefixArgs,'app-server','--listen','stdio://'],{cwd,env,stdio:['pipe','pipe','pipe']});
 let sequence=0,buffer='',bytes=0,closed=false;const pending=new Map();
 const fail=()=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Codex could not create a resumable session. Update Codex or check its local configuration.'));}pending.clear();};
 const exited=new Promise(resolve=>{child.once('exit',()=>{closed=true;fail();resolve();});child.once('error',()=>{closed=true;fail();resolve();});});
 child.stdin.on('error',fail);child.stderr.on('data',()=>{});
 child.stdout.on('data',chunk=>{bytes+=chunk.length;if(bytes>1024*1024){fail();child.kill();return;}buffer+=chunk;let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);try{const message=JSON.parse(line),p=pending.get(message.id);if(!p)continue;clearTimeout(p.timer);pending.delete(message.id);message.error?p.reject(Error('Codex rejected session initialization. Check the installed CLI version.')):p.resolve(message.result);}catch{}}});
 const call=(method,params)=>new Promise((resolve,reject)=>{if(closed)return reject(Error('Codex exited before creating the session.'));const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Codex session initialization timed out.'));},15000);pending.set(id,{resolve,reject,timer});child.stdin.write(JSON.stringify({id,method,params})+'\n');});
 try{
  await call('initialize',{clientInfo:{name:'frontier_atlas',version:'1'},capabilities:{experimentalApi:true}});child.stdin.write('{"method":"initialized"}\n');
  const result=await call('thread/start',{cwd,ephemeral:false}),id=result?.thread?.id;
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id||''))throw Error('Codex returned an invalid session ID.');
  // Empty threads need a durable history item before a separate Terminal can resume them.
  await call('thread/inject_items',{threadId:id,items:[{type:'message',role:'user',content:[{type:'input_text',text:'Atlas project: '+name+'. Project context will be supplied when this session opens in Terminal.'}]}]});
  await call('thread/name/set',{threadId:id,name});return id;
 }finally{child.stdin.end();const timer=setTimeout(()=>child.kill('SIGTERM'),500),hard=setTimeout(()=>child.kill('SIGKILL'),2000);await exited;clearTimeout(timer);clearTimeout(hard);}
}
