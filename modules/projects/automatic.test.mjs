import test from 'node:test';
import assert from 'node:assert/strict';
import {DreamClock} from './automatic.mjs';

test('dream ticks coalesce, respect the writer lease and finish before shutdown',async()=>{
 let writable=false,calls=0;
 const gate=Promise.withResolvers(),started=Promise.withResolvers();
 const clock=new DreamClock({canWrite:async()=>writable,onIdle:async()=>{calls++;started.resolve();await gate.promise;}});
 await clock.tick();
 assert.equal(calls,0);
 writable=true;
 const first=clock.tick();
 await started.promise;
 assert.equal(clock.tick(),first);
 const closed=clock.close();
 gate.resolve();
 await closed;
 await clock.tick();
 assert.equal(calls,1);
});

test('shutdown during a lease check does not start a dream',async()=>{
 const lease=Promise.withResolvers();
 const clock=new DreamClock({canWrite:()=>lease.promise,onIdle:()=>assert.fail()});
 clock.start();
 const closed=clock.close();
 lease.resolve(true);
 await closed;
});

test('an unrelated connection restore cannot postpone the first schedule check',async()=>{
 const {Projects}=await import('./service.mjs');
 const hold=Promise.withResolvers(),started=Promise.withResolvers(),states=[];
 const projects=new Projects({directory:'/unused',graphId:'fixture',automatic:true,
  memories:{scheduler:{tick:async()=>{started.resolve();return 'scanned';}}},onDreamHealth:s=>states.push(s)});
 projects.store.init=async()=>{};
 projects.restoreConnections=()=>hold.promise;
 const ready=projects.init();
 try{
  await started.promise;
  await projects.auto.pending;
  assert.deepEqual(states,['checking','scanned']);
 }finally{hold.resolve();await ready;await projects.auto.close();}
});

test('a temporary clock failure is reported and retried on a later tick',async()=>{
 let attempts=0;
 const states=[],clock=new DreamClock({canWrite:async()=>true,report:s=>states.push(s),onIdle:async()=>{
  if(++attempts===1)throw Error('temporarily unavailable');
  return 'scanned';
 }});
 await assert.rejects(clock.tick());
 await clock.tick();
 assert.deepEqual(states,['checking','unavailable','checking','scanned']);
 await clock.close();
});

test('project index reads retry temporary storage errors but never treat malformed data as empty',async()=>{
 const {Projects}=await import('./service.mjs');
 const p=new Projects({directory:'/unused',graphId:'fixture',automatic:true});
 const waits=[];
 p.store.init=async()=>{if(!waits.length)throw Object.assign(Error(),{code:'EBUSY'});return true;};
 assert.equal(await p.openIndex(ms=>waits.push(ms)),true);
 assert.deepEqual(waits,[1000]);
 p.store.init=async()=>{throw new SyntaxError('bad data');};
 await assert.rejects(p.openIndex(ms=>waits.push(ms)),SyntaxError);
 assert.equal(waits.length,1);
});
