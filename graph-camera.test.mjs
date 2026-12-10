import test from 'node:test';import assert from 'node:assert/strict';import {resizeCamera} from './dist/graph-camera.js';
test('resize preserves world center and zoom, without a re-layout or fit',()=>{const camera={scale:.43,pan:{x:120,y:95},overviewScale:.15};const before=structuredClone(camera),old={width:1400,height:900},next={width:850,height:700},result=resizeCamera(camera,old,next);for(const [axis,size] of [['x','width'],['y','height']])assert.equal((old[size]/2-camera.pan[axis])/camera.scale,(next[size]/2-result.pan[axis])/result.scale);assert.equal(result.scale,camera.scale);assert.equal(result.overviewScale,camera.overviewScale);assert.deepEqual(camera,before);assert.deepEqual(resizeCamera(result,next,old),camera);});
test('hidden viewport cannot overwrite the saved camera',()=>{assert.equal(resizeCamera({scale:1,pan:{x:30,y:20}},{width:1000,height:700},{width:0,height:0}),null);});

import {rotatePoint,rotateCamera} from './dist/graph-camera.js';
import {createMap,mapView,placementSnapshot} from './dist/graph-map.js';
import {validateLayout} from './modules/library/state.mjs';
import {createTileSession} from './dist/graph-layout-session.js';
test('rotation keeps viewport center anchored and returns after a full turn',()=>{
 const camera={scale:.7,pan:{x:80,y:120},rotation:0,overviewScale:.3},viewport={width:1200,height:800};let current=camera;
 for(let i=0;i<12;i++)current=rotateCamera(current,30,viewport);
 assert.equal(current.rotation,0);assert.ok(Math.abs(current.pan.x-camera.pan.x)<1e-8);assert.ok(Math.abs(current.pan.y-camera.pan.y)<1e-8);
 const p={x:0,y:10};assert.ok(Math.abs(rotatePoint(p,90).x+10)<1e-8);
 assert.equal(rotateCamera(camera,-30,viewport).rotation,330);
});
test('rotated tile labels and roads share coordinates without changing saved geometry',()=>{
 const input=[{id:'world',title:'AI',parent:null},...['Technology','Product','Economy'].map((title,i)=>({id:'c'+i,title,parent:'world'}))];
 const layout=createMap(input),saved=placementSnapshot(layout),before=mapView(layout,5),after=mapView(layout,5,90);
 for(const node of before){const rotated=after.find(n=>n.id===node.id),expected=rotatePoint(node,90);assert.ok(Math.abs(rotated.x-expected.x)<1e-8);assert.ok(Math.abs(rotated.y-expected.y)<1e-8);assert.equal(rotated.width,node.width);if(rotated.road?.length){assert.ok(Math.hypot(rotated.road.at(-1).x-rotated.x,rotated.road.at(-1).y-rotated.y)<1e-8);}}
 assert.deepEqual(placementSnapshot(layout),saved);
});
test('rotation persists with per-graph camera, validates and supports old cameras',()=>{
 let state;const session=createTileSession({save:value=>{state=structuredClone(value);}});
 const camera={scale:1,pan:{x:10,y:30},overviewScale:.5,rotation:120};session.setCamera(camera);validateLayout(state);
 assert.deepEqual(createTileSession({state}).camera,camera);assert.equal(createTileSession().camera,null);
 assert.throws(()=>validateLayout({...state,camera:{...camera,rotation:Infinity}}));
 const {rotation,...legacy}=camera;validateLayout({...state,camera:legacy});
});

import {cameraShowsNodes} from './dist/graph-camera.js';
test('offscreen saved camera is rejected on reopen, while visible rotated views remain valid',()=>{
 const nodes=[{x:0,y:0},{x:100,y:100}],viewport={width:1400,height:900};
 assert.equal(cameraShowsNodes({scale:.1,pan:{x:2458,y:1245},rotation:120},nodes,viewport),false);
 assert.equal(cameraShowsNodes({scale:1,pan:{x:700,y:450},rotation:120},nodes,viewport),true);
 assert.equal(cameraShowsNodes({scale:1,pan:{x:2458,y:1245}},nodes,{width:0,height:0}),true);
});

import {fitTileCamera,tileMinimumScale} from './dist/graph-camera.js';
import {hexPoints,tileCoords} from './dist/graph-map.js';
test('tile Fit contains every territory at different rotations and window sizes without moving nodes',()=>{
 const nodes=[{id:'world',title:'Root',parent:null}];
 for(let branch=0;branch<4;branch++)for(let depth=0;depth<8;depth++)nodes.push({id:`b${branch}-${depth}`,title:`Branch ${branch} topic ${depth}`,parent:depth?`b${branch}-${depth-1}`:'world'});
 const layout=createMap(nodes),before=placementSnapshot(layout),points=[...layout.nodes[0].tiles].flatMap(k=>hexPoints(...tileCoords(k)).map(([x,y])=>({x,y})));
 for(const viewport of [{width:1400,height:900},{width:620,height:900},{width:320,height:240}])for(const rotation of [0,30,90,210]){
  const camera=fitTileCamera(layout.bounds,viewport,rotation);
  for(const point of points){const p=rotatePoint(point,rotation),x=p.x*camera.scale+camera.pan.x,y=p.y*camera.scale+camera.pan.y;assert.ok(x>=0&&x<=viewport.width&&y>=0&&y<=viewport.height,JSON.stringify({viewport,rotation,p,camera}));}
  assert.ok(tileMinimumScale(layout.bounds,viewport,rotation)<camera.scale/3,'allow room beyond the entire graph');
  validateLayout({schema:1,cache:before,history:[],signature:null,camera});
 }
 assert.deepEqual(placementSnapshot(layout),before);
 assert.equal(fitTileCamera(layout.bounds,{width:0,height:900}),null);
});

test('tile zoom minimum follows the current complete bounds, not an old overview or node reveal threshold',()=>{
 const viewport={width:1000,height:700},small={x:-100,y:-100,width:200,height:200},grown={x:-100000,y:-200000,width:200000,height:400000};
 const staleOverview=fitTileCamera(small,viewport).overviewScale,current=fitTileCamera(grown,viewport);
 assert.ok(current.scale<staleOverview*.35,'reproduce a graph that cannot fit under the old minimum');
 assert.ok(tileMinimumScale(grown,viewport)<current.scale);
 assert.ok(tileMinimumScale(grown,{width:400,height:300})<tileMinimumScale(grown,viewport));
 const huge=fitTileCamera({x:-1e8,y:-1e8,width:2e8,height:2e8},viewport);assert.ok(huge.scale>0&&huge.scale<.0001,'no fixed fit floor crops very large layouts');
});
