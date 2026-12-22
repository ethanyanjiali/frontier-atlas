import {EventEmitter} from 'node:events';
import {PassThrough,Writable} from 'node:stream';
import test from 'node:test';
import assert from 'node:assert/strict';
import {imageSession} from './providers/image-session.mjs';

function fixture({vision=true,permission=false}={}){
 const requests=[],prompt=[{type:'image',mimeType:'image/png',data:'YQ=='}];
 const run=()=>imageSession('fixture',[],{model:'vision',prompt,timeout:1500,spawnProcess(){
  const child=new EventEmitter();
  child.stdout=new PassThrough();
  function emit(data){child.stdout.write(JSON.stringify(data)+'\n');}
  child.stdin=new Writable({write(chunk,enc,next){
   const {id,method,params}=JSON.parse(chunk);
   requests.push(method);
   if(method==='initialize')emit({id,result:{protocolVersion:1,agentCapabilities:{promptCapabilities:{image:vision}}}});
   if(method==='session/new')emit({id,result:{sessionId:'session',configOptions:[{id:'model',currentValue:'old'}]}});
   if(method==='session/set_config_option')emit({id,result:{configOptions:[{id:'model',currentValue:params.value}]}});
   if(method==='session/prompt'){
    assert.deepEqual(params.prompt,prompt);
    if(permission)emit({id:67,method:'session/request_permission'});
    for(const text of ['one','two'])emit({method:'session/update',params:{sessionId:'session',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text}}}});
    emit({id,result:{stopReason:'end_turn'}});
   }
   next();
  }});
  child.stdin.once('finish',()=>child.emit('exit',0));
  return child;
 }});
 return {requests,run};
}
test('image sessions negotiate model and collect only assistant text',async()=>{
 const f=fixture();assert.equal(await f.run(),'onetwo');
 assert.deepEqual(f.requests,['initialize','session/new','session/set_config_option','session/prompt']);
});
test('no image payload sent to unsupported sessions and no permission requests granted',async()=>{
 const f=fixture({vision:false});await assert.rejects(f.run(),{code:'unsupported-input'});assert.deepEqual(f.requests,['initialize']);
 await assert.rejects(fixture({permission:true}).run(),{code:'provider-unavailable'});
});
