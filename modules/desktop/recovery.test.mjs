import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {superviseGraphs,graphStarts} from './recovery.mjs';
import {runtimeHealth,runningGraph} from './runtime-health.mjs';

function clock(){
 const pending=new Map();
 function schedule(fn,ms){const id={};pending.set(id,{fn,ms});return id;}
 const clear=id=>pending.delete(id);
 return {pending,setTimeout:schedule,setInterval:schedule,clearTimeout:clear,clearInterval:clear,
  async fire(ms){
   const [id,task]=[...pending].find(([,t])=>t.ms===ms);
   pending.delete(id);
   await task.fn();
  }};
}

test('a stalled wake cannot block resume, and failures share one retry cancelled on shutdown',async()=>{
 const timers=clock(),held=Promise.withResolvers();
 let calls=0,blocked=false;
 const service=superviseGraphs({interval:300000,timers,blocked:()=>blocked,scan:async()=>{
  if(++calls===1)return held.promise;
  if(calls===2)throw Error('catalog is offline');
  return 0;
 }});
 service.start();service.start();
 await service.wake();
 held.resolve(1);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(timers.pending.size,1);
 service.retrySoon();service.retrySoon();
 assert.equal(timers.pending.size,2);
 await timers.fire(15000);
 assert.equal(calls,3);
 blocked=true;await service.wake();assert.equal(calls,3);
 service.retrySoon();service.stop();
 assert.equal(timers.pending.size,0);
});

test('a timeout, bad data or unknown cause stops automatic launches across future schedule checks',async()=>{
 for(const code of ['STARTUP_TIMEOUT','EACCES','INVALID_DATA',undefined]){
  const starts=graphStarts(),key='library:graph';
  let attempts=0;
  const open=automatic=>starts.run(key,{automatic,valid:()=>true,report:()=>{},launch:()=>{
   if(++attempts===1)throw Object.assign(Error('failed'),{code});
   return 42;
  }});
  await assert.rejects(open(true));
  assert.equal(starts.blocked(key),true);
  assert.equal(starts.blocked('library:other'),false);
  for(let i=0;i<10;i++)await assert.rejects(open(true));
  assert.equal(attempts,1);
  assert.equal(await open(false),42);
  assert.equal(starts.blocked(key),false);
 }
});

test('a temporary busy file gets one bounded retry and a repeated crash pauses the graph',async()=>{
 const waits=[],states=[],starts=graphStarts({wait:ms=>waits.push(ms),now:()=>1000});
 let attempts=0;
 await assert.rejects(starts.run('busy',{automatic:true,valid:()=>true,report:s=>states.push(s),launch:()=>{
  attempts++;throw Object.assign(Error('busy'),{code:'EBUSY'});
 }}));
 assert.equal(attempts,2);
 assert.deepEqual(waits,[15000]);
 assert.deepEqual(states,['waiting','failed']);
 assert.equal(starts.blocked('busy'),true);
 assert.equal(starts.lost('live'),true);
 assert.equal(starts.lost('live'),false);
 assert.equal(starts.blocked('live'),true);
});

test('install checks reject a stale PID, wrong graph, dead backend and missing clock',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-health-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const health=runtimeHealth(dir,42),key='library:graph';
 const live=()=>runningGraph(dir,42,key);
 const first=health.opening(key);
 await first('ready');
 assert.equal(await live(),false);
 await first(null,'scanned');
 assert.equal(await live(),true);
 assert.equal(await runningGraph(dir,41,key),false);
 assert.equal(await runningGraph(dir,42,'other:graph'),false);
 await first('disconnected');
 assert.equal(await live(),false);
 const second=health.opening(key);
 await second('ready','checking');await first('closed');
 assert.equal(await live(),true);
 await second(null,'unavailable');
 assert.equal(await live(),false);
});
