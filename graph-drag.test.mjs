import test from 'node:test';
import assert from 'node:assert/strict';
import {branchIds,dropTarget} from './dist/graph-drag.js';

test('branch drag includes descendants and excludes circular targets under zoom/pan',()=>{
  const nodes=[{id:'world',parent:null},{id:'a',parent:'world'},{id:'b',parent:'a'},{id:'c',parent:'b'},{id:'other',parent:'world'}];
  const branch=branchIds(nodes,'a');assert.deepEqual([...branch],['a','b','c']);
  const displayed=[{id:'b',x:10,y:20,width:100,height:60},{id:'other',x:200,y:100,width:140,height:70}];
  const camera={scale:.5,pan:{x:30,y:40}};
  assert.equal(dropTarget(displayed,branch,{x:35,y:50},camera),null);
  assert.equal(dropTarget(displayed,branch,{x:130,y:90},camera).id,'other');
  assert.equal(dropTarget(displayed,branch,{x:400,y:400},camera),null);
  assert.equal(dropTarget(displayed,branch,{x:130,y:90},{...camera,width:100,height:100}),null,'off-canvas nodes cannot receive a drop through the details panel');
});
