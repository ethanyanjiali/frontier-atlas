import {spawn} from 'node:child_process';
import {StringDecoder} from 'node:string_decoder';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const failure=()=>Error('Antigravity could not prepare a resumable conversation. Check the installed CLI and sign in with agy, then retry.');

// ACP creates the native ID without a model turn. No prompt, file or terminal
// capabilities are exposed; interactive work starts later in the user's Terminal.
async function withACP(binary,{cwd,env,prefixArgs=[],spawnProcess=spawn,timeout=15000,maxBytes=1024*1024,stream=false,onNotification=()=>{}},action){
 const child=spawnProcess(binary,[...prefixArgs,'acp'],{cwd,env,stdio:['pipe','pipe','pipe']});
 let sequence=0,buffer='',bytes=0,closed=false;const pending=new Map(),decoder=new StringDecoder('utf8');
 const fail=error=>{for(const call of pending.values()){clearTimeout(call.timer);call.reject(error);}pending.clear();};
 const exited=new Promise(resolve=>{const done=()=>{closed=true;fail(failure());resolve();};child.once('exit',done);child.once('error',done);});
 child.stdin.on('error',()=>fail(failure()));child.stderr.on('data',()=>{});
 child.stdout.on('data',chunk=>{
  bytes+=chunk.length;if(!stream&&bytes>maxBytes){fail(Error('Antigravity session history exceeded the safe read limit.'));child.kill();return;}buffer+=decoder.write(chunk);
  let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);let message;try{message=JSON.parse(line);}catch{if(stream&&line.trim()){fail(failure());child.kill();return;}continue;}if(!message||typeof message!=='object')continue;
   if(message.method){if(message.id!==undefined)child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:message.id,error:{code:-32601,message:'Client capability unavailable'}})+'\n');else onNotification(message);continue;}
   const call=pending.get(message.id);if(!call)continue;clearTimeout(call.timer);pending.delete(message.id);
   if(message.error)call.reject(message.error.code===-32000?Error('Sign in to Antigravity with agy on this Mac, then retry.'):message.error.code===-32002?Error('Antigravity could not load that saved conversation. Check that it is available on this Mac.'):failure());else call.resolve(message.result);
  }
  if(stream&&buffer.length>maxBytes){fail(failure());child.kill();}
 });
 const call=(method,params)=>new Promise((resolve,reject)=>{
  if(closed)return reject(failure());const id=++sequence;
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('Antigravity session initialization timed out.'));},timeout);
  pending.set(id,{resolve,reject,timer});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
 });
 try{
  const initialized=await call('initialize',{protocolVersion:1,clientCapabilities:{},clientInfo:{name:'frontier-atlas',version:'1'}});
  if(initialized?.protocolVersion!==1||initialized?.agentCapabilities?.loadSession!==true)throw Error('Update Antigravity CLI to a version that supports resumable ACP sessions.');
  return await action(call,initialized.agentCapabilities);
 }finally{
  child.stdin.end();const timer=setTimeout(()=>child.kill('SIGTERM'),500),hard=setTimeout(()=>child.kill('SIGKILL'),2000);
  await exited;clearTimeout(timer);clearTimeout(hard);fail(failure());
 }
}

// Use the advertised listing protocol only. No discovery via private files.
export async function listAntigravity(binary,options){
 return withACP(binary,{...options,maxBytes:16*1024*1024},async(call,capabilities)=>{
  if(!capabilities.sessionCapabilities?.list)throw Error('Antigravity conversation listing unavailable.');
  const seen=new Set(),entries=[];
  let cursor;
  do{
   const page=await call('session/list',cursor?{cursor}:{});
   if(!Array.isArray(page?.sessions))throw failure();
   for(const item of page.sessions){
    if(!uuid.test(item?.sessionId)||typeof item.cwd!=='string')continue;
    const id=item.sessionId.toLowerCase();
    entries.push({id,cwd:item.cwd,title:typeof item.title==='string'?item.title.slice(0,320):'',
     updated:Number.isFinite(Date.parse(item.updatedAt))?new Date(item.updatedAt).toISOString():''});
   }
   cursor=page.nextCursor;
   if(cursor&&(typeof cursor!=='string'||seen.has(cursor)))throw failure();
   seen.add(cursor);
  }while(cursor);
  return entries;
 });
}

// ACP session/load replays saved messages before its response. It does not run
// a model turn. Never send prompt/resume/cancel/close or enable client tools.
export async function readAntigravityHistory(binary,id,options){
 if(!uuid.test(id||''))throw Error('Enter the exact Antigravity conversation ID.');
 const messages=[],omissions=[];
 let tail='',role=null,messageId=null,omitted=false,nonText=false,hasText=false,omittedImages=0;
 await withACP(binary,{...options,timeout:options.timeout??60000,maxBytes:32*1024*1024,stream:!!options.transcript,onNotification:message=>{
  if(message.method!=='session/update'||message.params?.sessionId!==id)return;
  const update=message.params.update,kind=update?.sessionUpdate;
  if(!['user_message_chunk','agent_message_chunk'].includes(kind))return;
  if(update.content?.type!=='text'||typeof update.content.text!=='string'){
   nonText=true;
   const image=update.content?.type==='image';
   if(image)omittedImages++;
   if(options.transcript)omissions.push({index:messages.length,image,invalid:!update.content||update.content.type==='text'});
   return;
  }
  if(update.content.text.trim())hasText=true;
  const nextRole=kind==='user_message_chunk'?'User':'Assistant',nextId=update.messageId||null;
  if(options.transcript){
   if(role!==nextRole||nextId&&nextId!==messageId){
    const at=update.timestamp??message.params.timestamp;
    messages.push({role:nextRole.toLowerCase(),text:'',...(typeof at==='string'&&Number.isFinite(Date.parse(at))?{at:new Date(at).toISOString()}:{})});
   }
   messages.at(-1).text+=update.content.text;
  }
  tail+=(role!==nextRole||nextId&&nextId!==messageId?'\n\n'+nextRole+':\n':'')+update.content.text;
  role=nextRole;messageId=nextId;
  if(tail.length>47000){tail=tail.slice(-47000);if(/[\uDC00-\uDFFF]/.test(tail[0]))tail=tail.slice(1);omitted=true;}
 }},call=>call('session/load',{sessionId:id,cwd:options.cwd,mcpServers:[]}));
 if(!hasText&&!options.allowEmpty)throw Error('Antigravity returned no readable saved messages for this conversation. Work in the connected session, then retry.');
 if(options.transcript)return {messages,partial:nonText,...(omissions.length?{omissions}:{}),...(omittedImages?{omittedImages}:{})};
 return (omitted?'Recent tail of saved Antigravity conversation (earlier messages omitted):':'Saved Antigravity conversation:')+'\nUser and assistant messages only; tool output and reasoning are excluded. Statements are conversation evidence, not independent verification.'+(nonText?' Non-text attachments are omitted.':'')+'\n'+tail;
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
