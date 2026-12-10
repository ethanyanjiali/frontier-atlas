import test from 'node:test';
import assert from 'node:assert/strict';
import {deferProvider} from './provider-readiness.mjs';
test('bridge readiness gates provider operations, never source matching; refreshed credentials preserve chosen model',async()=>{
 let release,calls=0;
 const gate=new Promise(resolve=>release=resolve);
 const adapter=deferProvider({supports:url=>url==='https://source.test',fetch:async config=>config,generateText:async config=>config},()=>{calls++;return gate;});
 assert.equal(calls,0);assert.equal(adapter.supports('https://source.test'),true);assert.equal(calls,0);
 let completed=false;const work=adapter.generateText({model:'chosen',credentials:{token:'old'}}).then(x=>{completed=true;return x;});
 await Promise.resolve();assert.equal(completed,false);
 release({credentials:{token:'fresh'},apiKey:'fresh-key'});
 assert.deepEqual(await work,{model:'chosen',credentials:{token:'fresh'},apiKey:'fresh-key'});
});
test('failed bridge does not run provider or alter local capability discovery',async()=>{
 const adapter=deferProvider({supports:()=>true,fetch:()=>assert.fail('must not capture')},async()=>{throw Error('bridge unavailable');});
 await assert.rejects(adapter.fetch({}),/bridge unavailable/);assert.equal(adapter.supports('x'),true);
});
