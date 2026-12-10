import test from 'node:test';
import assert from 'node:assert/strict';
import {suggestGraphIcon} from './icons.mjs';
import {branchIcon,cityTitleLines} from '../../dist/graph-icons.js';

test('icon suggestion prefers small models and falls back safely on invalid output or provider failure',async()=>{
  let response='{"icon":"science"}';
  const choose=suggestGraphIcon({models:async()=>({defaultModel:'large',models:[{id:'large'},{id:'small-mini',efforts:['low']}]}),generateText:async request=>{assert.equal(request.modelClass,'economy');assert.equal(request.model,undefined);return {text:response};}});
  assert.equal(await choose('Research'),'science');
  response='{"icon":"<script>"}';assert.equal(await choose('Technology'),'chip');
  assert.equal(await suggestGraphIcon({models:async()=>{throw Error('offline');}})('Economy'),'economy');
});

test('descendants resolve the current branch icon after reparenting and long labels stay bounded',()=>{
  const root={id:'root',title:'AI'},a={id:'a',parent:'root',title:'A',icon:'science'},b={id:'b',parent:'root',title:'B',icon:'book'},child={id:'c',parent:'a',title:'Child'};
  const layout={index:new Map([root,a,b,child].map(n=>[n.id,n]))};
  assert.equal(branchIcon(child,layout),'science');child.parent='b';assert.equal(branchIcon(child,layout),'book');
  const lines=cityTitleLines('A very long topic '.repeat(20),100);assert.equal(lines.length,2);assert.ok(lines.every(line=>line.length<=11));assert.ok(lines[1].endsWith('…'));
});
