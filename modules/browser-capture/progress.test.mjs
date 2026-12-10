import test from 'node:test';import assert from 'node:assert/strict';
import {sourceProgress,pageProgress} from './extension/progress.js';
test('source capture progress is removed on success and failure before fallback',async()=>{
 const calls=[],chrome={scripting:{executeScript:async x=>{calls.push(x.args);}}};
 assert.equal(await sourceProgress(chrome,{id:1},async()=>42),42);assert.equal(calls[0][0],true);assert.deepEqual(calls.at(-1),[false]);
 await assert.rejects(sourceProgress(chrome,{id:1},async()=>{throw Error('Failed');}),/Failed/);assert.deepEqual(calls.at(-1),[false]);
});
test('unavailable page or closed tab does not cancel backend retrieval',async()=>{
 const chrome={scripting:{executeScript:async()=>{throw Error('Tab closed');}}};
 assert.equal(await sourceProgress(chrome,{id:1},async()=>42),42);
});
test('leave-page guard is installed once and removed at completion',()=>{
 const added=[],removed=[];globalThis.addEventListener=(...x)=>added.push(x);globalThis.removeEventListener=(...x)=>removed.push(x);
 try{pageProgress(true);pageProgress(true);assert.equal(added.length,1);const event={preventDefault(){this.prevented=true;}};added[0][1](event);assert.equal(event.prevented,true);pageProgress(false);assert.equal(removed[0][1],added[0][1]);}finally{delete globalThis.addEventListener;delete globalThis.removeEventListener;delete globalThis.__atlasCaptureProgress;}
});

test('an unresponsive source page cannot indefinitely block capture or acknowledgement',async()=>{
 let ran=false;const chrome={scripting:{executeScript:()=>new Promise(()=>{})}};
 const result=await sourceProgress(chrome,{id:1},async()=>{ran=true;return 'saved';});assert.equal(ran,true);assert.equal(result,'saved');
});
