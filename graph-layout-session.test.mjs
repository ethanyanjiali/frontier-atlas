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

test('renaming refreshes labels and metadata without allocating tiles or changing the camera',()=>{
 const writes=[],session=createTileSession({save:value=>writes.push(value)});
 const before=session.layout(nodes),camera={scale:.6,pan:{x:80,y:60},rotation:0};
 session.setCamera(camera);
 const changed=nodes.map(n=>n.id==='c0'?{...n,title:'A renamed topic',x:9999,y:-9999,icon:'book'}:n);
 const after=session.layout(changed);
 assert.equal(after.index.get('c0').title,'A renamed topic');
 assert.equal(after.index.get('c0').icon,'book');
 assert.equal(before.index.get('c0').title,'Child');
 for(const n of before.nodes){
  const updated=after.index.get(n.id);
  assert.equal(updated.ownTiles,n.ownTiles,'reuse the actual territory');
  assert.equal(updated.roadTiles,n.roadTiles,'reuse the actual road');
  assert.deepEqual([updated.x,updated.y],[n.x,n.y]);
 }
 assert.equal(writes.at(-1).cache,writes[0].cache);
 assert.deepEqual(session.camera,camera);
 const count=writes.length;
 assert.equal(session.layout(structuredClone(changed)),after);
 assert.equal(writes.length,count,'window focus alone must not rewrite a layout');
 const restored=session.layout(nodes);assert.equal(restored.index.get('c0').icon,undefined);
});

test('a nearby branch move changes parent roads without relocating any city, even after restart',()=>{
 const input=[['root',null,0,0],['a','root',1,0],['b','root',0,1],['branch','a',2,0],['child','branch',3,0]];
 const graph=input.map(([id,parent])=>({id,parent,title:id}));
 const cache={nodes:input.map(([id,parent,q,r])=>({id,parent,q,r,ownTiles:[q+','+r]}))};
 let state;
 const session=createTileSession({cache,save:s=>state=structuredClone(s)});
 const before=session.layout(graph);
 const moved=graph.map(n=>n.id==='branch'?{...n,parent:'b'}:n);
 const after=session.layout(moved);
 for(const n of before.nodes){
  const next=after.index.get(n.id);
  assert.deepEqual([next.q,next.r],[n.q,n.r]);
 }
 assert.equal(after.index.get('branch').roadTiles[0],'0,1');
 assert.deepEqual(after.index.get('child').roadTiles,before.index.get('child').roadTiles);
 assert.ok(!after.index.get('a').tiles.has('2,0')&&after.index.get('b').tiles.has('2,0'));
 assert.deepEqual(placementSnapshot(createTileSession({state}).layout(moved)),placementSnapshot(after));
});

test('reopening a long-spine layout restores the last compact map and discards its stale zoom',()=>{
 const input=[{id:'root',parent:null,title:'Root'}];
 for(let i=0;i<30;i++)input.push({id:'n'+i,parent:'root',title:'Leaf'});
 const compact=placementSnapshot(createMap(input));
 const spine={nodes:input.map(({id,parent},i)=>({id,parent,q:i,r:i?1:0,ownTiles:i?[i+',1']:input.map((_,x)=>x+',0')}))};
 const session=createTileSession({state:{cache:spine,camera:{scale:.001},history:[{snapshot:compact}]}});
 assert.deepEqual(placementSnapshot(session.layout(input)),compact);
 assert.equal(session.camera,null);assert.equal(session.canUndo,false);
});

test('a square shelf layout with the root in one corner reopens as clusters',()=>{
 const input=[{id:'root',parent:null,title:'Root'}],ownTiles=['0,0'];
 for(let y=0;y<=16;y++)ownTiles.push('-3,'+y);
 const cache={nodes:[{id:'root',parent:null,q:0,r:0,ownTiles}]};
 for(let y=4;y<=16;y+=4){
  for(let x=-2;x<=16;x++)ownTiles.push(x+','+y);
  for(let x=0;x<=16;x+=4){
   const node={id:x+'-'+y,parent:'root',title:'Group'};
   input.push(node);
   cache.nodes.push({...node,q:x,r:y+2,ownTiles:[x+','+(y+2)]});
  }
 }
 const session=createTileSession({state:{cache,camera:{scale:.01}}});
 const map=session.layout(input);
 assert.equal(session.camera,null);
 assert.ok(map.nodes.some(n=>n.r<0)&&map.nodes.some(n=>n.r>0));
 assert.equal(map.nodes.length,input.length);
});
