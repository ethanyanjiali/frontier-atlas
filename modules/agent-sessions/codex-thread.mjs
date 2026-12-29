import {spawn} from 'node:child_process';

// Create and persist a native thread without a model turn or a guessed session ID.
export const createCodexThread=(binary,options)=>codexServer(binary,options);
export const readCodexHistory=(binary,options)=>codexServer(binary,options,true);
async function codexServer(binary,{cwd,name,env,handoff,prefixArgs=[],spawnProcess=spawn,threadId},reading=false){
 const child=spawnProcess(binary,[...prefixArgs,'app-server','--listen','stdio://'],{cwd,env,stdio:['pipe','pipe','pipe']});
 let sequence=0,buffer='',bytes=0,closed=false;const pending=new Map();
 const fail=()=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Codex could not create a resumable session. Update Codex or check its local configuration.'));}pending.clear();};
 const exited=new Promise(resolve=>{child.once('exit',()=>{closed=true;fail();resolve();});child.once('error',()=>{closed=true;fail();resolve();});});
 child.stdin.on('error',fail);child.stderr.on('data',()=>{});
 child.stdout.setEncoding('utf8');
 child.stdout.on('data',chunk=>{bytes+=Buffer.byteLength(chunk);if(bytes>(reading?64:1)*1024*1024){fail();child.kill();return;}buffer+=chunk;let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);try{const message=JSON.parse(line),p=pending.get(message.id);if(!p)continue;clearTimeout(p.timer);pending.delete(message.id);message.error?p.reject(Error('Codex rejected session initialization. Check the installed CLI version.')):p.resolve(message.result);}catch{}}});
 const call=(method,params)=>new Promise((resolve,reject)=>{if(closed)return reject(Error('Codex exited before creating the session.'));const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Codex session initialization timed out.'));},15000);pending.set(id,{resolve,reject,timer});child.stdin.write(JSON.stringify({id,method,params})+'\n');});
 try{
  await call('initialize',{clientInfo:{name:'frontier_atlas',version:'1'},capabilities:{experimentalApi:true}});child.stdin.write('{"method":"initialized"}\n');
  if(reading){
   const messages=[];
   function collect(item,at){
    if(item.type==='agentMessage')messages.push({role:'assistant',text:item.text,at});
    if(item.type==='userMessage')messages.push({role:'user',text:item.content.filter(c=>c.type==='text').map(c=>c.text).join('\n'),at});
   }
   let cursor;
   const seen=new Set();
   do{
    let page;
    try{page=await call('thread/items/list',{threadId,sortDirection:'asc',limit:100,cursor});}
    catch(error){
     if(cursor)throw error;
     const {thread}=await call('thread/read',{threadId,includeTurns:true});
     if(thread?.id!==threadId||!Array.isArray(thread.turns))throw Error('No matching thread');
     for(const turn of thread.turns)for(const item of turn.items||[])collect(item);
     break;
    }
    for(const entry of page.data)collect(entry.item,entry.startedAtMs?new Date(entry.startedAtMs).toISOString():undefined);
    cursor=page.nextCursor;
    if(seen.has(cursor)||seen.size>=1000)throw Error('Incomplete Codex history');
    seen.add(cursor);
   }while(cursor);
   return messages;
  }
  const result=await call('thread/start',{cwd,ephemeral:false}),id=result?.thread?.id;
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id||''))throw Error('Codex returned an invalid session ID.');
  // Empty threads need a durable history item before a separate Terminal can resume them.
  await call('thread/inject_items',{threadId:id,items:[{type:'message',role:'user',content:[{type:'input_text',text:'Atlas project: '+name+(handoff?'. Initialize from Atlas project memory. Read '+handoff+' and FOCUS.md in the same folder, then check relevant notes against the current workspace before continuing.':'. Project context will be supplied when this session opens in Terminal.')}]}]});
  await call('thread/name/set',{threadId:id,name});return id;
 }finally{child.stdin.end();const timer=setTimeout(()=>child.kill('SIGTERM'),500),hard=setTimeout(()=>child.kill('SIGKILL'),2000);await exited;clearTimeout(timer);clearTimeout(hard);}
}
