import {spawn} from 'node:child_process';
import {webActivity} from './web-activity.mjs';
// A private, ephemeral app-server connection per generation. Never resume or
// steer a user's external Codex session. Raw events/reasoning are not persisted.
export async function steerableCodex({binary,cwd,env,model,instructions,input,images=[],jsonSchema,effort,signal,getFollowUps,acknowledgeFollowUps,onActivity,spawnProcess=spawn,timeout=600000}){
 const child=spawnProcess(binary,['app-server','--stdio','--enable','standalone_web_search','-c','model_provider="openai"','-c','web_search="live"'],{cwd,env,stdio:['pipe','pipe','pipe']});
 let seq=0,buffer='',threadId,turnId,finished=false,answer='',steering=false,events=Promise.resolve(),failure,resolveDone,rejectDone;
 const waiting=new Map(),done=new Promise((resolve,reject)=>{resolveDone=resolve;rejectDone=reject;});done.catch(()=>{});
 const write=value=>child.stdin.write(JSON.stringify(value)+'\n');
 function fail(error){if(failure)return;failure=error;rejectDone(error);for(const p of waiting.values())p.reject(error);waiting.clear();}
 const rpc=(method,params)=>new Promise((resolve,reject)=>{if(failure)return reject(failure);const id=++seq;waiting.set(id,{resolve,reject});write({id,method,params});});
 const textInput=text=>({type:'text',text,text_elements:[]});
 const inputs=(text,images=[])=>[textInput(text),...images.map(url=>({type:'image',url}))];
 async function steer(){
  if(steering||finished||!turnId)return;steering=true;
  try{
   const messages=await getFollowUps();if(!messages.length||finished)return;
   const input=messages.flatMap(m=>inputs(JSON.stringify({...m,images:undefined}),m.images));
   try{await rpc('turn/steer',{threadId,expectedTurnId:turnId,input});}
   catch(error){if(finished)return;throw error;}
   await acknowledgeFollowUps(messages.map(m=>m.id));
  }catch(error){fail(error);}finally{steering=false;}
 }
 child.stdout.on('data',chunk=>{
  buffer+=chunk.toString();if(buffer.length>8*1024*1024){fail(Error('Codex response exceeded transport limit.'));return;}
  let index;while((index=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,index);buffer=buffer.slice(index+1);let event;try{event=JSON.parse(line);}catch{continue;}
   if(event.id!==undefined&&!event.method){const pending=waiting.get(event.id);waiting.delete(event.id);if(pending)event.error?pending.reject(Error('Codex request failed.')):pending.resolve(event.result);continue;}
   if(event.id!==undefined){write({id:event.id,error:{code:-32601,message:'Interactive approvals are unavailable in this read-only conversation.'}});continue;}
   const p=event.params||{};
   if(event.method==='turn/started'&&p.threadId===threadId)turnId=p.turn.id;
   if(['item/started','item/completed'].includes(event.method)&&p.threadId===threadId){
    const item=p.item;if(item?.type==='agentMessage'&&event.method==='item/completed'&&item.phase!=='commentary')answer=item.text;
    const activity=webActivity({type:event.method.replace('/','.'),item:{...item,type:item?.type==='webSearch'?'web_search':item?.type}});
    if(activity&&onActivity)events=events.then(()=>onActivity(activity)).catch(fail);
    if(event.method==='item/completed')void steer();
   }
   if(event.method==='turn/completed'&&p.threadId===threadId){finished=true;if(p.turn.status==='completed')resolveDone();else fail(Error('Codex turn failed or was interrupted.'));}
  }
 });
 child.stderr.on('data',()=>{});child.stdin.on('error',()=>fail(Error('Codex connection closed.')));
 child.on('error',()=>fail(Error('Codex CLI is unavailable.')));child.on('close',()=>{if(!finished)fail(Error('Codex connection ended before completion.'));});
 const abort=()=>fail(Object.assign(Error('Codex generation was cancelled.'),{code:'provider-cancelled'}));signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(()=>fail(Object.assign(Error('Codex generation timed out.'),{code:'provider-timeout'})),timeout);
 const poll=setInterval(()=>void steer(),250);
 try{
  if(signal?.aborted)throw Error('Codex generation was cancelled.');
  await rpc('initialize',{clientInfo:{name:'atlas-conversation',version:'1.0.2'},capabilities:{experimentalApi:true}});write({method:'initialized',params:{}});
  const started=await rpc('thread/start',{model:model==='codex-default'?null:model,cwd,approvalPolicy:'never',sandbox:'read-only',ephemeral:true,developerInstructions:instructions});threadId=started.thread.id;
  const turn=await rpc('turn/start',{threadId,input:inputs(input,images),effort,outputSchema:jsonSchema});turnId=turn.turn.id;
  await done;await events;
  // An accepted steering request must be durably acknowledged before returning.
  while(steering)await new Promise(resolve=>setTimeout(resolve,5));
  if(failure)throw failure;if(!answer?.trim())throw Error('Codex returned no text.');return answer;
 }finally{
  clearInterval(poll);clearTimeout(timer);signal?.removeEventListener('abort',abort);
  child.stdin.end();child.kill('SIGTERM');const kill=setTimeout(()=>{if(child.exitCode===null)child.kill('SIGKILL');},1000);kill.unref();
 }
}
