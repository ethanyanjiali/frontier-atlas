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
