import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough,Writable} from 'node:stream';
import {steerableCodex} from './codex-steering.mjs';
function fixture(handle){
 const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.exitCode=null;child.kill=()=>{child.exitCode=0;};
 const emit=value=>child.stdout.write(JSON.stringify(value)+'\n');
 child.stdin=new Writable({write(chunk,encoding,callback){for(const line of chunk.toString().trim().split('\n'))handle(JSON.parse(line),emit);callback();}});
 return {child,emit};
}
const base={binary:'fixture',cwd:'/tmp',env:{},model:'fixture',instructions:'Be helpful',input:'Initial',effort:'low',timeout:1000};
test('Codex steers only its private active turn, acknowledges accepted follow-ups and keeps images',async()=>{
 let queue=[],acked=[],seen=[],spawnArgs;const {child}=fixture((request,emit)=>{
  seen.push(request);
  if(request.method==='initialize')emit({id:request.id,result:{}});
  if(request.method==='thread/start'){assert.equal(request.params.ephemeral,true);assert.equal(request.params.sandbox,'read-only');assert.equal(request.params.approvalPolicy,'never');emit({id:request.id,result:{thread:{id:'private'}}});}
  if(request.method==='turn/start'){
   emit({id:request.id,result:{turn:{id:'turn'}}});
   setTimeout(()=>{queue=[{id:'m1',text:'Change focus',images:['data:image/png;base64,fixture']}];emit({method:'item/completed',params:{threadId:'private',item:{id:'tool',type:'webSearch',query:'public concept'}}});},10);
  }
  if(request.method==='turn/steer'){
   assert.equal(request.params.threadId,'private');assert.equal(request.params.expectedTurnId,'turn');assert.equal(request.params.input[1].type,'image');
   emit({id:request.id,result:{turnId:'turn'}});
   setTimeout(()=>{emit({method:'item/completed',params:{threadId:'private',item:{id:'answer',type:'agentMessage',phase:'final_answer',text:'Updated answer'}}});emit({method:'turn/completed',params:{threadId:'private',turn:{id:'turn',status:'completed'}}});},10);
  }
 });
 const result=await steerableCodex({...base,spawnProcess:(...args)=>{spawnArgs=args;return child;},getFollowUps:async()=>queue,acknowledgeFollowUps:async ids=>{acked.push(...ids);queue=[];}});
 assert.equal(result,'Updated answer');assert.deepEqual(acked,['m1']);assert.equal(seen.filter(r=>r.method==='turn/steer').length,1);assert.equal(spawnArgs[1][0],'app-server');assert.equal(child.exitCode,0);
});
test('Codex completion race never acknowledges a rejected steering request',async()=>{
 let acked=false;const {child}=fixture((request,emit)=>{
  if(request.method==='initialize')emit({id:request.id,result:{}});
  if(request.method==='thread/start')emit({id:request.id,result:{thread:{id:'private'}}});
  if(request.method==='turn/start'){emit({id:request.id,result:{turn:{id:'turn'}}});setTimeout(()=>emit({method:'item/completed',params:{threadId:'private',item:{id:'tool',type:'webSearch'}}}),10);}
  if(request.method==='turn/steer'){
   emit({method:'item/completed',params:{threadId:'private',item:{id:'answer',type:'agentMessage',text:'Original answer'}}});
   emit({method:'turn/completed',params:{threadId:'private',turn:{id:'turn',status:'completed'}}});emit({id:request.id,error:{code:-1,message:'Turn already ended'}});
  }
 });
 await steerableCodex({...base,spawnProcess:()=>child,getFollowUps:async()=>[{id:'pending',text:'Correction'}],acknowledgeFollowUps:async()=>{acked=true;}});assert.equal(acked,false);
});
test('Codex transport failures terminate the process and preserve pending messages',async()=>{
 const {child}=fixture((request,emit)=>{if(request.id)emit({id:request.id,error:{code:-1,message:'Unavailable'}});});let acked=false;
 await assert.rejects(steerableCodex({...base,spawnProcess:()=>child,getFollowUps:async()=>[{id:'m',text:'Pending'}],acknowledgeFollowUps:async()=>{acked=true;}}),/request failed/);assert.equal(acked,false);assert.equal(child.exitCode,0);
});
