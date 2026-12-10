import test from 'node:test';import assert from 'node:assert/strict';
import {modelOptions,effortOptions} from '../../dist/discussions/model-controls.js';
test('shared conversation controls preserve model/effort choices and escape labels',()=>{
 const catalog={defaultModel:'a',defaultEffort:'low',models:[{id:'a',label:'<Private model>',efforts:['low','medium','xhigh']},{id:'b',label:'Second',efforts:['none']}]};
 assert.match(modelOptions(catalog,'a'),/&lt;Private model&gt;/);assert.match(modelOptions(catalog,'missing'),/missing \(unavailable\)/);
 assert.match(effortOptions(catalog,'a','medium'),/value="medium" selected>Medium effort/);assert.match(effortOptions(catalog,'a','xhigh'),/>Extra high effort/);assert.match(effortOptions(catalog,'b','xhigh'),/value="none" selected>None effort/);
});
