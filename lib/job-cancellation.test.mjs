import test from 'node:test';import assert from 'node:assert/strict';import {jobCancellation} from './job-cancellation.mjs';
test('shutdown aborts provider calls, rejects future work and ignores late results from noncooperative plugins',async()=>{
 const lifetime=jobCancellation();let signal,finish,calls=0;const client=lifetime.wrap({status:()=> 'available',generateText:r=>{calls++;signal=r.signal;return new Promise(resolve=>{finish=resolve;});}});assert.equal(client.status(),'available');const pending=client.generateText({input:'fixture'});lifetime.cancel();assert.equal(signal.aborted,true);await assert.rejects(pending,/shutting down/);finish({text:'late'});await assert.rejects(client.generateText({input:'new'}),/shutting down/);assert.equal(calls,1);
});
test('per-request cancellation is preserved without cancelling sibling work',async()=>{
 const lifetime=jobCancellation(),abort=new AbortController();const client=lifetime.wrap({generateText:r=>r.input==='fast'?Promise.resolve({text:'done'}):new Promise(()=>{})});const pending=client.generateText({input:'slow',signal:abort.signal});abort.abort(Error('Request cancelled'));await assert.rejects(pending,/Request cancelled/);assert.deepEqual(await client.generateText({input:'fast'}),{text:'done'});
});
