import test from 'node:test';
import assert from 'node:assert/strict';
import {enqueueMessage,deliverMessages,pendingMessages,followUpPort} from './conversation-queue.mjs';
test('queue is bounded, ordered, and acknowledged by exact IDs without consuming on read',async()=>{
 const state={messages:[]};for(let i=0;i<20;i++)enqueueMessage(state,{id:String(i),role:'user',text:'Message '+i});
 assert.throws(()=>enqueueMessage(state,{id:'overflow',role:'user',text:'More'}),/20/);
 const port=followUpPort(async()=>structuredClone(state),fn=>fn(state));
 assert.equal((await port.getFollowUps()).length,20);assert.equal(pendingMessages(state).length,20);
 await port.acknowledgeFollowUps(['0','2','foreign']);assert.equal(pendingMessages(state).length,18);
 assert.deepEqual(deliverMessages(state).map(m=>m.id),['1',...Array.from({length:17},(_,i)=>String(i+3))]);
 assert.equal(pendingMessages(state).length,0);assert.deepEqual(deliverMessages(state),[]);
});
test('full queues remain recoverable after an interrupted run',()=>{
 const state={messages:[],run:{status:'running'}};for(let i=0;i<20;i++)enqueueMessage(state,{id:String(i),role:'user',text:'Pending'});
 state.run.status='interrupted';enqueueMessage(state,{id:'resume',role:'user',text:'Continue'});assert.equal(deliverMessages(state).length,21);
});
test('waiting text fits the conversation delivery budget',()=>{
 const state={messages:[]};enqueueMessage(state,{id:'a',role:'user',text:'a'.repeat(100000)});
 assert.throws(()=>enqueueMessage(state,{id:'b',role:'user',text:'b'.repeat(100001)}),/200,000/);assert.equal(state.messages.length,1);
});
