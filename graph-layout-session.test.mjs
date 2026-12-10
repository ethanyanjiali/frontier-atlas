import test from 'node:test';
import assert from 'node:assert/strict';
import {createTileSession} from './dist/graph-layout-session.js';
import {createMap,placementSnapshot} from './dist/graph-map.js';
const nodes=[{id:'r',parent:null,title:'Root'},...Array.from({length:5},(_,i)=>({id:'p'+i,parent:'r',title:'Parent'})),...Array.from({length:20},(_,i)=>({id:'c'+i,parent:'p'+Math.floor(i/4),title:'Child'}))];
test('startup without loaded nodes cannot overwrite the recovered tile cache',()=>{
 const cache=placementSnapshot(createMap(nodes)),writes=[];const session=createTileSession({cache,save:c=>writes.push(c)});
 session.layout([]);assert.equal(writes.length,0);
 assert.deepEqual(placementSnapshot(session.layout(nodes)),cache);
});
test('alternative layouts vary descendants, preserve top-level positions, and undo layout plus camera exactly',()=>{
 const source=structuredClone(nodes),session=createTileSession(),first=session.layout(nodes),snapshot=placementSnapshot(first),camera={scale:.7,pan:{x:320,y:200},overviewScale:.2};
 const outcomes=new Set();
 for(const seed of [123,456,789]){
  const next=session.relayout(nodes,camera,seed);outcomes.add(JSON.stringify(placementSnapshot(next)));
  for(const n of first.nodes.filter(n=>n.depth===1)){const after=next.index.get(n.id);assert.ok((n.x*after.x+n.y*after.y)/(Math.hypot(n.x,n.y)*Math.hypot(after.x,after.y))>=Math.cos(Math.PI/6)-1e-9,'top-level direction retained');}
  assert.equal(session.canUndo,true);const undo=session.undo(nodes);
  assert.deepEqual(placementSnapshot(undo.layout),snapshot);assert.deepEqual(undo.camera,camera);assert.equal(session.canUndo,false);
 }
 assert.ok(outcomes.size>1,'seeds produce actual alternatives');assert.deepEqual(nodes,source);
});
test('multiple re-layouts undo in order and graph edits invalidate presentation history',()=>{
 const session=createTileSession();const initial=placementSnapshot(session.layout(nodes));
 const camera={scale:1,pan:{x:0,y:0},overviewScale:1};const first=placementSnapshot(session.relayout(nodes,camera,123));session.relayout(nodes,camera,456);
 assert.deepEqual(placementSnapshot(session.undo(nodes).layout),first);
 assert.deepEqual(placementSnapshot(session.undo(nodes).layout),initial);
 session.relayout(nodes,camera,789);session.layout(nodes.map(n=>n.id==='c0'?{...n,title:'Renamed'}:n));assert.equal(session.canUndo,false);
});

test('saved layout history and camera survive a new browser session',()=>{
 let state;const first=createTileSession({save:value=>{state=structuredClone(value);}}),initial=placementSnapshot(first.layout(nodes)),camera={scale:.8,pan:{x:100,y:200},overviewScale:.5};
 first.relayout(nodes,camera,123);first.setCamera({scale:.3,pan:{x:30,y:40},overviewScale:.2});
 const reopened=createTileSession({state});reopened.layout(nodes);assert.equal(reopened.canUndo,true);assert.equal(reopened.camera.scale,.3);
 const undone=reopened.undo(nodes);assert.deepEqual(placementSnapshot(undone.layout),initial);assert.deepEqual(undone.camera,camera);
});

test('asynchronous re-layout keeps the old layout until success and supports undo; failures do not consume history',async()=>{
 const session=createTileSession(),before=session.layout(nodes),snapshot=placementSnapshot(before),camera={scale:1,pan:{x:0,y:0},overviewScale:1};let release;
 const pending=session.relayoutAsync(nodes,camera,1,()=>new Promise(resolve=>{release=resolve}));assert.equal(session.canUndo,false);
 release({snapshot,layout:createMap(nodes)});await pending;assert.equal(session.canUndo,true);assert.deepEqual(placementSnapshot(session.undo(nodes).layout),snapshot);
 await assert.rejects(session.relayoutAsync(nodes,camera,1,async()=>{throw Error('worker failed')}),/worker failed/);assert.equal(session.canUndo,false);
});
