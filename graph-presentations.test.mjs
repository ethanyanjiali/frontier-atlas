import test from 'node:test';import assert from 'node:assert/strict';
import {createMind,mindView,mindEdges,graphNodeMarkup} from './dist/graph-mind.js';
import {createMap,mapView} from './dist/graph-map.js';
import {gatesMarkup} from './dist/graph-map-render.js';
const nodes=[{id:'r',title:'Root',parent:null,x:450,y:355},{id:'a',title:'Left',parent:'r',x:180,y:90},{id:'b',title:'Right',parent:'r',x:710,y:470},{id:'c',title:'Deep',parent:'a',x:50,y:180}];
test('restored graph preserves saved free-form positions rather than introducing rows or columns',()=>{
 const before=structuredClone(nodes),m=createMind(nodes);assert.deepEqual(nodes,before);
 for(const n of m.nodes){const source=nodes.find(x=>x.id===n.id);assert.equal(n.x,(source.x-450)*3);assert.equal(n.y,(source.y-355)*3);}
 assert.equal(m.index.get('a').x,-810);assert.equal(m.index.get('b').x,780);
 const tile=createMap(nodes);assert.deepEqual(new Set(tile.index.keys()),new Set(m.index.keys()));assert.deepEqual(nodes,before);
});
test('restored graph uses original overview-relative zoom and counted subtopic badges',()=>{
 const m=createMind(nodes);assert.equal(mindView(m,.04,.1).length,1);assert.equal(mindView(m,.05,.1).length,3);assert.equal(mindView(m,.1,.1).length,4);
 const parent=mindView(m,.05,.1).find(n=>n.id==='a');assert.equal(parent.hiddenCount,1);
 const markup=graphNodeMarkup(parent,{scale:.05,selected:'a',color:'#555'});assert.match(markup,/1 subtopics/);assert.match(markup,/class="node .*selected/);
 assert.equal((mindEdges(mindView(m,.1,.1),.1,null).match(/class="edge /g)||[]).length,3);
});
test('tiles retain boundary gates and both views prune archived descendants',()=>{
 const tile=createMap(nodes);assert.equal((gatesMarkup(mapView(tile,2),2,null).match(/class="map-gate /g)||[]).length,3);
 const archived=nodes.map(n=>n.id==='a'?{...n,archivedAt:'now'}:n);for(const layout of [createMind(archived),createMap(archived)]){assert.ok(!layout.index.has('a'));assert.ok(!layout.index.has('c'));}
});

 test('Graph connectors retain smooth cubic curves after spreading crowded cards',()=>{
 const layout=createMind([{id:'r',title:'Root',x:0,y:0},{id:'a',parent:'r',title:'A',x:10,y:10},{id:'b',parent:'r',title:'B',x:11,y:11}]);
 const visible=mindView(layout,1,.1),edges=mindEdges(visible,1,'a');assert.equal((edges.match(/ C/g)||[]).length,2);assert.doesNotMatch(edges,/ Q| L/);assert.match(edges,/class="edge active"/);
 });
