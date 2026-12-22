import {spawn} from 'node:child_process';
import {StringDecoder} from 'node:string_decoder';

function failure(code='provider-unavailable'){
 const messages={
  'unsupported-input':'The selected CLI or model cannot accept images. Update the CLI or choose a vision model.',
  'provider-timeout':'Image request timed out.',
  'provider-authentication':'Sign in to the selected subscription CLI and retry.',
  'subscription-limit':'Subscription usage limit reached.',
  'model-unavailable':'The selected image model is unavailable. Check the model in Settings.'
 };
 return Object.assign(Error(messages[code]||'The subscription CLI could not complete the image request.'),{code});
}
function reported(error){
 const message=error?.message||'';
 if(error?.code===-32000||/authentication|sign.in required/i.test(message))return failure('provider-authentication');
 if(/quota|rate.limit|usage.limit/i.test(message))return failure('subscription-limit');
 if(/image|vision|multimodal/i.test(message))return failure('unsupported-input');
 return failure();
}

// Single-use ACP client. No filesystem, terminal, permissions or MCP capabilities.
export async function imageSession(binary,args,{cwd,env,model,prompt,timeout=600000,spawnProcess=spawn}){
 const child=spawnProcess(binary,args,{cwd,env,stdio:['pipe','pipe','ignore']});
 const decoder=new StringDecoder('utf8');
 let seq=0,size=0,buffer='',pending,failed,sessionId,text='';
 function stop(error){failed=error;pending?.reject(error);pending=null;}
 const exited=new Promise(resolve=>{
  const done=()=>{stop(failure());resolve();};
  child.once('error',done);child.once('exit',done);
 });
 child.stdin.on('error',()=>stop(failure()));
 child.stdout.on('error',()=>stop(failure()));
 function send(message){child.stdin.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n');}
 function receive(message){
  if(message.method){
   if(message.id!==undefined){
    send({id:message.id,error:{code:-32601,message:'Client capability unavailable'}});
    if(message.method==='session/request_permission')stop(failure());
    return;
   }
   if(message.method!=='session/update'||!sessionId||message.params?.sessionId!==sessionId)return;
   const update=message.params.update;
   if(update?.sessionUpdate==='tool_call')return stop(failure());
   if(update?.sessionUpdate==='agent_message_chunk'&&update.content?.type==='text')text+=update.content.text;
   return;
  }
  if(!pending||message.id!==pending.id)return;
  const call=pending;pending=null;
  if(message.error)call.reject(reported(message.error));else call.resolve(message.result);
 }
 child.stdout.on('data',chunk=>{
  if(failed)return;
  size+=chunk.length;
  if(size>16*1024*1024)return stop(failure());
  buffer+=decoder.write(chunk);
  let end;
  while((end=buffer.indexOf('\n'))>=0){
   const line=buffer.slice(0,end);buffer=buffer.slice(end+1);
   if(line.trim())try{receive(JSON.parse(line));}catch{return stop(failure());}
  }
 });
 function call(method,params){
  return new Promise((resolve,reject)=>{
   if(failed)return reject(failed);
   pending={id:++seq,resolve,reject};send({id:seq,method,params});
  });
 }
 const timer=setTimeout(()=>stop(failure('provider-timeout')),timeout);
 try{
  const init=await call('initialize',{protocolVersion:1,clientCapabilities:{},clientInfo:{name:'atlas',version:'1'}});
  if(init?.protocolVersion!==1||init.agentCapabilities?.promptCapabilities?.image!==true)throw failure('unsupported-input');
  const session=await call('session/new',{cwd,mcpServers:[]});
  sessionId=session?.sessionId;
  if(!sessionId)throw failure();
  const option=session.configOptions?.find(o=>o.category==='model'||o.id==='model');
  if(option&&option.currentValue!==model){
   const response=await call('session/set_config_option',{sessionId,configId:option.id,value:model});
   if(!response?.configOptions?.some(o=>o.id===option.id&&o.currentValue===model))throw failure('model-unavailable');
  }else if(!option&&session.models?.currentModelId!==model){
   await call('session/set_model',{sessionId,modelId:model});
  }
  const result=await call('session/prompt',{sessionId,prompt});
  if(result?.stopReason!=='end_turn'||!text.trim())throw failure();
  if(init.agentCapabilities.sessionCapabilities?.close)await call('session/close',{sessionId}).catch(()=>{});
  return text;
 }finally{
  clearTimeout(timer);child.stdin.end();
  const terminate=setTimeout(()=>child.kill(),250),kill=setTimeout(()=>child.kill('SIGKILL'),2000);
  await exited;clearTimeout(terminate);clearTimeout(kill);
 }
}
