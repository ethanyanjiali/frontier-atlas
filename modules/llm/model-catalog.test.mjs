import test from 'node:test';
import assert from 'node:assert/strict';
import {codexModelCatalog} from './model-catalog.mjs';
import {createLlmClient} from './index.mjs';

test('model discovery exposes listed model metadata only and handles a missing cache',async()=>{
  const read=codexModelCatalog({file:'fixture',reader:async()=>JSON.stringify({identity:'private-account',models:[{slug:'hidden',visibility:'hide'},{slug:'second',display_name:'Second',priority:2,visibility:'list',private:'must-not-expose'},{slug:'first',display_name:'First',priority:1,visibility:'list'}]})});
  assert.deepEqual(await read(),[{id:'first',label:'First'},{id:'second',label:'Second'}]);
  assert.deepEqual(await codexModelCatalog({reader:async()=>{throw Error('missing');}})(),[]);
});

test('public model catalog resolves a named default and switching models stays on the selected provider',async()=>{
  const calls=[],provider={requiresKey:false,models:async()=>[{id:'first',label:'First'},{id:'second',label:'Second'}],generateText:async c=>{calls.push(c.model);return {text:'ok',model:c.model,provider:'codex'};}};
  const llm=createLlmClient({readConfig:async()=>({provider:'codex',model:'codex-default',apiKey:'private'}),providers:{codex:provider}});
  const catalog=await llm.models();assert.equal(catalog.defaultModel,'first');assert.ok(!JSON.stringify(catalog).includes('private'));assert.equal((await llm.status()).model,'first');
  await llm.generateText({model:'second',input:'test'});assert.deepEqual(calls,['second']);
});

test('only numeric reported model windows reach the generation catalog',async()=>{
 const models=codexModelCatalog({reader:async()=>JSON.stringify({models:[
  {visibility:'list',slug:'first',context_window:272000},
  {visibility:'list',slug:'bad',context_window:'bogus'},
  {visibility:'list',slug:'absent'}
 ]})});
 const client=createLlmClient({providers:{codex:{models}},readConfig:async()=>({provider:'codex',model:'codex-default'})});
 assert.deepEqual((await client.models()).models.map(m=>m.contextWindow),[272000,undefined,undefined]);
});
