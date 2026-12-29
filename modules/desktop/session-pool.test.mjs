import test from 'node:test';import assert from 'node:assert/strict';import {SessionPool} from './session-pool.mjs';
test('same-graph windows share one writer; different graphs and failed startup remain isolated',async()=>{
 const pool=new SessionPool();let starts=0,stops=0;const start=async()=>{starts++;await new Promise(r=>setTimeout(r,5));return {busy:async()=>false,stop:async()=>{stops++;}};};
 const [a,b,c]=await Promise.all([pool.get('AI',start),pool.get('AI',start),pool.get('Golf',start)]);assert.equal(a,b);assert.notEqual(a,c);assert.equal(starts,2);
 await assert.rejects(pool.get('failed',()=>{throw Error('missing synced data');}),/missing synced/);await pool.get('failed',start);assert.equal(starts,3);
 c.busy=async()=>true;assert.equal(await pool.busy(),true);await pool.remove('Golf');assert.equal(stops,1);assert.equal(await pool.busy(),false);assert.equal(await pool.get('AI',start),a);await pool.close();assert.equal(stops,3);
});
test('graph activity reports busy agent IDs in the current library without starting sessions',async()=>{
 const pool=new SessionPool();
 for(const [graphId,libraryPath,active] of [['AI','atlas',false],['Life','atlas',true],['External','other',true]]){
  await pool.get(graphId,async()=>({graphId,libraryPath,agentActive:async()=>active}));
 }
 assert.deepEqual(await pool.activity('atlas'),['Life']);
 assert.equal(pool.has('missing'),false);
});
test('one pending writer cannot hide live activity, and a crashed writer is replaced just once',async()=>{
 const lost=[],pool=new SessionPool(s=>lost.push(s.graphId));
 const slow=Promise.withResolvers(),exit=Promise.withResolvers();
 const opening=pool.get('slow',()=>slow.promise);
 const active={graphId:'live',libraryPath:'library',agentActive:async()=>true,closed:exit.promise};
 await pool.get('live',()=>active);
 assert.deepEqual(await pool.activity('library'),['live']);
 assert.equal(await pool.busy(),true);
 exit.resolve({expected:false});
 await exit.promise;
 assert.deepEqual(lost,['live']);
 assert.equal(pool.has('live'),false);
 let starts=0;
 const start=()=>{starts++;return {stop:async()=>{}};};
 await Promise.all([pool.get('live',start),pool.get('live',start)]);
 assert.equal(starts,1);
 slow.reject(Error('startup failure'));
 await assert.rejects(opening);
 await pool.close();
});
