import test from 'node:test';
import assert from 'node:assert/strict';
import {seedNodes} from './seed.mjs';
import {createLayout,detailLevel,scaleForLevel,visibleNodes,screenSize} from './dist/graph-view.js';

test('zoom reveals successive levels while parent clusters account for hidden descendants',()=>{
  const layout=createLayout(seedNodes),base=.6;
  const overview=visibleNodes(layout,base,detailLevel(base,base,layout.maxDepth));
  assert.ok(overview.length>7);
  assert.ok(overview.every(n=>n.depth<=2));
  assert.ok(overview.some(n=>n.id==='infra'));
  assert.ok(overview.find(n=>n.id==='product').hiddenCount<8);
  const pulledBack=visibleNodes(layout,base*.7,detailLevel(base*.7,base,layout.maxDepth));
  assert.ok(pulledBack.some(n=>n.id==='infra'),'subnodes remain visible after zooming out from the overview');
  const closer=visibleNodes(layout,base*1.1,detailLevel(base*1.1,base,layout.maxDepth));
  assert.ok(closer.some(n=>n.id==='claude'),'deeper examples appear with a small zoom in');
  assert.equal(detailLevel(base*.5,base,layout.maxDepth),1);
  for(let level=2;level<=layout.maxDepth;level++)assert.equal(detailLevel(scaleForLevel(level,base),base,layout.maxDepth),level);
  const full=visibleNodes(layout,2,layout.maxDepth);
  assert.equal(full.length,seedNodes.length);
  assert.ok(full.every(n=>n.hiddenCount===0));
  assert.equal(screenSize(layout.index.get('technology')).width,screenSize(overview.find(n=>n.id==='technology')).width);
});

test('all active nodes at a depth appear together regardless of crowding',()=>{
  const nodes=structuredClone(seedNodes);
  for(let i=0;i<400;i++)nodes.push({id:'extra-'+i,title:'Research topic '+i,parent:'technology',x:250,y:205});
  nodes.find(n=>n.id==='product').archivedAt='2026-11-15';
  const layout=createLayout(nodes);assert.ok(!layout.index.has('claude'));
  for(const scale of [.15,.4,.8,1.5])for(const level of [0,1,2,3]){
    const shown=visibleNodes(layout,scale,level),expected=layout.nodes.filter(n=>n.depth<=level);
    assert.deepEqual(shown.map(n=>n.id),expected.map(n=>n.id),'crowding cannot drop individual nodes');
    for(const n of shown)assert.equal(n.hiddenCount,layout.nodes.filter(child=>{let parent=layout.index.get(child.parent);while(parent){if(parent.id===n.id)return child.depth>level;parent=layout.index.get(parent.parent);}return false;}).length);
  }
});

test('zoom thresholds reveal and collapse complete hierarchy layers together',()=>{
  const layout=createLayout(seedNodes),base=.6;
  for(const ratio of [.35,.5,.64,.66,1,1.06,1.5]){
    const level=detailLevel(base*ratio,base,layout.maxDepth),shown=visibleNodes(layout,base*ratio,level);
    for(let depth=0;depth<=layout.maxDepth;depth++)assert.equal(shown.filter(n=>n.depth===depth).length,depth<=level?layout.nodes.filter(n=>n.depth===depth).length:0);
  }
  assert.equal(visibleNodes(layout,base*.35,detailLevel(base*.35,base,layout.maxDepth)).length,1,'fully zoomed out shows a single root cluster');
});

test('crowded Graph cards spread in both axes at every zoom without altering saved nodes',()=>{
 const nodes=[{id:'root',title:'Root',x:0,y:0},...Array.from({length:48},(_,i)=>({id:'n'+i,parent:'root',title:i%3?'Topic '+i:'A longer topic title across lines',x:200,y:180+i*3}))],before=structuredClone(nodes),layout=createLayout(nodes),layoutBefore=structuredClone(layout.nodes);
 for(const scale of [.08,.2,.6,1,3]){
  const shown=visibleNodes(layout,scale,1);assert.equal(shown.length,nodes.length);
  assert.deepEqual(visibleNodes(layout,scale,1),shown,'Stable across repaint and reload');
  for(let i=0;i<shown.length;i++)for(let j=i+1;j<shown.length;j++){const a=shown[i],b=shown[j];assert.ok(Math.abs(a.x-b.x)*scale>=(a.width+b.width)/2+71.9||Math.abs(a.y-b.y)*scale>=(a.height+b.height)/2+71.9,`Insufficient breathing room for ${a.id}/${b.id} at ${scale}`);}
  assert.ok(new Set(shown.slice(1).map(n=>Math.round(n.x*scale))).size>3,'Crowding must not become one vertical stack');
 }
 assert.deepEqual(nodes,before);assert.deepEqual(layout.nodes,layoutBefore);
});

test('clear Graph anchors remain unchanged and archived branches stay hidden',()=>{
 const layout=createLayout([{id:'root',title:'Root',x:0,y:0},{id:'a',parent:'root',title:'Alpha',x:400,y:-300},{id:'b',parent:'root',title:'Beta',x:-400,y:300},{id:'old',parent:'root',title:'Archived',archivedAt:'2026-12-09',x:0,y:0},{id:'child',parent:'old',title:'Hidden',x:0,y:0}]);
 assert.deepEqual(visibleNodes(layout,1,2).map(n=>({id:n.id,x:n.x,y:n.y})),layout.nodes.map(n=>({id:n.id,x:n.x,y:n.y})));
});

test('scattered siblings form compact reserved families instead of interleaving unrelated branches',()=>{
 const nodes=[{id:'root',title:'Root',x:0,y:0},
  {id:'a',parent:'root',title:'Library A',x:200,y:100},
  {id:'b',parent:'root',title:'Library B',x:220,y:120}];
 for(let i=0;i<8;i++)for(const parent of ['a','b'])nodes.push({id:parent+i,parent,title:'Child '+i,x:(i%2?-1:1)*(800+i*200),y:600-i*240});
 nodes.push({id:'leaf',parent:'a0',title:'Nested child',x:1900,y:-900});
 const before=structuredClone(nodes),layout=createLayout(nodes);
 for(const scale of [.08,.3,1,3]){
  const shown=visibleNodes(layout,scale,3);
  const bounds=parent=>{const kids=shown.filter(n=>n.parent===parent);return {left:Math.min(...kids.map(n=>n.x*scale-n.width/2)),right:Math.max(...kids.map(n=>n.x*scale+n.width/2)),top:Math.min(...kids.map(n=>n.y*scale-n.height/2)),bottom:Math.max(...kids.map(n=>n.y*scale+n.height/2))};};
  const a=bounds('a'),b=bounds('b');
  assert.ok(a.right-a.left<800&&a.bottom-a.top<650,'A family remains compact at every zoom');
  assert.ok(b.right-b.left<800&&b.bottom-b.top<650,'B family remains compact at every zoom');
  assert.ok(a.right+71.9<=b.left||b.right+71.9<=a.left||a.bottom+71.9<=b.top||b.bottom+71.9<=a.top,'Sibling footprints cannot interleave');
  for(let i=0;i<shown.length;i++)for(let j=0;j<i;j++){
   const a=shown[i],b=shown[j];
   assert.ok(Math.abs(a.x-b.x)*scale>=(a.width+b.width)/2+71.9||Math.abs(a.y-b.y)*scale>=(a.height+b.height)/2+71.9,`Card overlap: ${a.id}/${b.id}`);
  }
  assert.deepEqual(visibleNodes(layout,scale,3),shown);
 }
 assert.deepEqual(nodes,before);
});
