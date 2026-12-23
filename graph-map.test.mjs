import test from 'node:test';
import assert from 'node:assert/strict';
import {createMap,mapView,nextDetailStep,territoryPath,placementSnapshot,directions,tileKey,tileCoords,hexPoints} from './dist/graph-map.js';
import {terrainMarkup,roadsMarkup,mapTheme,clippedRoad} from './dist/graph-map-render.js';
const fixture=[{id:'r',title:'AI',parent:null},{id:'a',title:'Technology',parent:'r'},{id:'b',title:'Product',parent:'r'},...Array.from({length:12},(_,i)=>({id:'c'+i,title:'Topic '+i,parent:i<8?'a':'b'})),{id:'deep',title:'Deep topic',parent:'c0'}];
function connected(tiles){const visited=new Set(),queue=[[...tiles][0]];for(const key of queue){if(visited.has(key))continue;visited.add(key);const [q,r]=tileCoords(key);for(const [dq,dr] of directions){const next=tileKey(q+dq,r+dr);if(tiles.has(next)&&!visited.has(next))queue.push(next);}}return visited.size===tiles.size;}
test('greedy territories are connected, contain descendants, separate siblings, and allocate only compact occupied land',()=>{
 const before=structuredClone(fixture),m=createMap(fixture);assert.deepEqual(fixture,before);assert.ok(m.tileCount<fixture.length*5);
 for(const n of m.nodes){assert.ok(Number.isFinite(n.x)&&Number.isFinite(n.y));assert.ok(connected(n.tiles),n.id+' connected');assert.ok(n.ownTiles.has(tileKey(n.q,n.r)));if(!n.parent)continue;const p=m.index.get(n.parent);assert.ok([...n.tiles].every(k=>p.tiles.has(k)),n.id+' contained');for(const other of m.nodes.filter(o=>o.parent===n.parent&&o.id!==n.id))assert.ok([...n.tiles].every(k=>!other.tiles.has(k)),n.id+' separate');}
});
test('borders consist only of exposed tile edges, with no zoom-dependent secondary grid',()=>{
 assert.equal(territoryPath(new Set(['0,0'])).match(/M/g).length,6);assert.equal(territoryPath(new Set(['0,0','1,0'])).match(/M/g).length,10);
 const m=createMap(fixture),visible=mapView(m,2),camera={pan:{x:1000,y:1000},width:3000,height:3000};
 const city=m.nodes[0],points=hexPoints(city.q,city.r).map(p=>p.join(',')).join(' ');
 for(const scale of [.5,1,2])assert.ok(terrainMarkup(m,visible,scale,camera).includes(`points="${points}"`));
});
test('sibling groups reveal together and city labels remain separate throughout zoom',()=>{
 const m=createMap(fixture);
 for(const scale of [.01,.05,.1,.2,.4,.8,1,2,4,...m.nodes.map(n=>n.showScale+.00001)]){const v=mapView(m,scale),ids=new Set(v.map(n=>n.id));for(const n of m.nodes){const siblings=m.nodes.filter(s=>s.parent===n.id);assert.ok(siblings.every(s=>ids.has(s.id))||siblings.every(s=>!ids.has(s.id)));}for(let i=0;i<v.length;i++)for(let j=i+1;j<v.length;j++)assert.ok(Math.abs(v[i].x-v[j].x)*scale>=(v[i].width*v[i].labelScale+v[j].width*v[j].labelScale)/2||Math.abs(v[i].y-v[j].y)*scale>=(v[i].height*v[i].labelScale+v[j].height*v[j].labelScale)/2,`${v[i].id} overlaps ${v[j].id} at ${scale}`);}
});
test('available boundary growth retains city locations across reload, rename and adding a child',()=>{
 const initial=[{id:'r',title:'Root',parent:null},{id:'a',title:'Parent',parent:'r'}],m=createMap(initial),cache=placementSnapshot(m),after=createMap([...initial,{id:'b',title:'Added',parent:'a'}],cache);
 assert.deepEqual(after.nodes.slice(0,2).map(n=>[n.id,n.q,n.r]),m.nodes.map(n=>[n.id,n.q,n.r]));assert.ok(after.index.get('a').tiles.size>m.index.get('a').tiles.size);
 const reopened=createMap([...initial,{id:'b',title:'Renamed',parent:'a'}],placementSnapshot(after));assert.deepEqual(placementSnapshot(reopened),placementSnapshot(after));
 const bad=structuredClone(cache);bad.nodes[0].ownTiles=['wrong'];assert.deepEqual(placementSnapshot(createMap(initial,bad)),cache);
});
test('archives prune descendants and moving a subtree preserves identities and containment',()=>{
 const m=createMap(fixture),archived=createMap(fixture.map(n=>n.id==='a'?{...n,archivedAt:'now'}:n),placementSnapshot(m));assert.ok(!archived.index.has('deep'));assert.ok(!archived.index.has('c0'));assert.ok(archived.index.has('b'));
 const moved=createMap(fixture.map(n=>n.id==='c0'?{...n,parent:'b'}:n),placementSnapshot(m));assert.equal(moved.index.get('deep').parent,'c0');assert.ok([...moved.index.get('c0').tiles].every(k=>moved.index.get('b').tiles.has(k)));assert.ok(connected(moved.nodes[0].tiles));
});

test('every connection has a contiguous occupied road, avoids other cities, and renders by default toward the child',()=>{
 const m=createMap(fixture),cities=new Map(m.nodes.map(n=>[tileKey(n.q,n.r),n.id]));
 for(const n of m.nodes.filter(n=>n.parent)){
  const parent=m.index.get(n.parent),path=n.roadTiles;assert.equal(path[0],tileKey(parent.q,parent.r));assert.equal(path.at(-1),tileKey(n.q,n.r));
  for(let i=0;i<path.length;i++){assert.ok(parent.tiles.has(path[i]),'road occupies parent territory');if(i&&i<path.length-1)assert.ok(!cities.has(path[i]),'road avoids another city');if(i){const [q,r]=tileCoords(path[i-1]);assert.ok(directions.some(([dq,dr])=>tileKey(q+dq,r+dr)===path[i]));}}
 }
 const visible=mapView(m,1.2),markup=roadsMarkup(visible,1.2,null);assert.equal((markup.match(/class="map-connection"/g)||[]).length,m.nodes.length-1);assert.match(markup,/marker-end="url\(#map-road-arrow\)"/);assert.match(markup,/AI → Technology/);
 const n=m.index.get('a'),parent=m.index.get('r'),clipped=clippedRoad(n.road,parent,n,1.2);assert.ok(clipped.length>=2);assert.notDeepEqual(clipped.at(-1),n.road.at(-1),'arrow ends outside child card');
});
test('high-fanout capitals grow junction land and deeper labels no longer wait for exponential zoom',()=>{
 const star=[{id:'root',title:'Root',parent:null},...Array.from({length:14},(_,i)=>({id:'s'+i,title:'City '+i,parent:'root'}))];
 const m=createMap(star);assert.ok(m.nodes[0].hubTiles.size>1);assert.ok(m.nodes[0].width>148);assert.equal(mapView(m,1.2).length,star.length);
 const chain=Array.from({length:15},(_,i)=>({id:'n'+i,parent:i?'n'+(i-1):null,title:'Level '+i}));const deep=createMap(chain);assert.equal(mapView(deep,1.2).length,chain.length);
});
test('nested territories have distinct depth shades and sibling variation while preserving branch color family',()=>{
 const m=createMap(fixture),a=mapTheme(m.index.get('a'),m),c=mapTheme(m.index.get('c0'),m),deep=mapTheme(m.index.get('deep'),m);
 assert.ok(c.lightness<a.lightness-5);assert.ok(deep.lightness<c.lightness-5);assert.notEqual(mapTheme(m.index.get('c1'),m).fill,c.fill);
});

test('a non-root parent can expand past six children while keeping incoming and outgoing roads connected',()=>{
 const base=[{id:'r',title:'Root',parent:null},{id:'p',title:'Parent',parent:'r'},...Array.from({length:6},(_,i)=>({id:'c'+i,title:'Child '+i,parent:'p'}))];
 const before=createMap(base),expanded=createMap([...base,...Array.from({length:4},(_,i)=>({id:'extra'+i,title:'Extra '+i,parent:'p'}))],placementSnapshot(before));
 assert.ok(expanded.index.get('p').hubTiles.size>=before.index.get('p').hubTiles.size);
 const fresh=createMap([...base,...Array.from({length:4},(_,i)=>({id:'extra'+i,title:'Extra '+i,parent:'p'}))]);assert.ok(fresh.index.get('p').hubTiles.size>before.index.get('p').hubTiles.size,'explicit re-layout grows the capital');
 for(const n of expanded.nodes){assert.ok(connected(n.tiles));if(n.parent)assert.ok(n.roadTiles.length>=2);}
});

test('each child touches the connected land owned directly by its parent, including after reparent and cached expansion',()=>{
 const original=createMap(fixture);
 for(const m of [original,createMap([...fixture,{id:'new',title:'New',parent:'deep'}],placementSnapshot(original)),createMap(fixture.map(n=>n.id==='c0'?{...n,parent:'b'}:n),placementSnapshot(original))]){
  for(const n of m.nodes){assert.ok(connected(n.ownTiles),n.id+' own land connected');if(!n.parent)continue;
   const parent=m.index.get(n.parent);assert.ok([...n.ownTiles].some(key=>{const [q,r]=tileCoords(key);return directions.some(([dq,dr])=>parent.ownTiles.has(tileKey(q+dq,r+dr)));}),n.id+' directly touches parent');
   assert.equal(n.gate.length,2);assert.ok(n.roadTiles.length>=2);
  }
 }
});

test('parent land broadens across free interior cells instead of remaining a narrow road network',()=>{
 const m=createMap(fixture),root=m.nodes[0];
 const center=tileKey(root.q,root.r),[q,r]=tileCoords(center);
 assert.ok(directions.every(([dq,dr])=>root.ownTiles.has(tileKey(q+dq,r+dr))),'capital has a broad connected surrounding region');
 for(const n of m.nodes)assert.ok(connected(n.ownTiles));
});

test('river connections follow occupied routes with continuous beds and no arrow markers',async()=>{
 const {riverMarkup}=await import('./dist/graph-map-render.js'),m=createMap(fixture),html=riverMarkup(mapView(m,1.2),1.2,'a');
 assert.equal((html.match(/class="map-river /g)||[]).length,m.nodes.length-1);assert.match(html,/river-bed/);assert.match(html,/river-ripple/);assert.ok(!html.includes('marker-end'));assert.ok(!html.includes('<marker'));
});

test('cached archive changes discard unused territory while preserving direct contacts',()=>{
 const full=createMap(fixture),pruned=createMap(fixture.map(n=>n.id==='a'?{...n,archivedAt:'now'}:n),placementSnapshot(full));assert.ok(pruned.tileCount<full.tileCount);for(const n of pruned.nodes)assert.ok(connected(n.ownTiles));
});

test('coarse zoom retains every top-level cluster and its territory color',()=>{
 const m=createMap(fixture),v=mapView(m,.03);assert.ok(m.nodes.filter(n=>n.depth===1).every(n=>v.some(x=>x.id===n.id)));
 assert.ok(v.every(n=>n.labelScale>0&&n.labelScale<=1));
 const html=terrainMarkup(m,v,.03,{pan:{x:500,y:500},width:1000,height:1000});
 assert.ok(new Set([...html.matchAll(/fill="([^"]+)"/g)].map(m=>m[1])).size>2);
});

test('top-level cities reserve full flower hubs and compact fanout needs no long filler roads',()=>{
 const input=[{id:'r',parent:null,title:'AI'},...Array.from({length:8},(_,i)=>({id:'p'+i,parent:'r',title:'Parent '+i})),...Array.from({length:32},(_,i)=>({id:'l'+i,parent:'p'+Math.floor(i/4),title:'Leaf '+i}))];
 const m=createMap(input);for(const n of m.nodes.filter(n=>n.depth<=1))assert.ok(n.hubTiles.size>=7);
 const nonHub=m.nodes.reduce((sum,n)=>sum+n.ownTiles.size-n.hubTiles.size,0);assert.ok(nonHub<15,`unnecessary connector tiles: ${nonHub}`);
 for(const n of m.nodes.filter(n=>n.parent))assert.ok(n.roadTiles.length<=10,'short parent-child route');
});

test('roads keep offscreen endpoints and render banks before every bed at junctions',async()=>{
 const {riverMarkup}=await import('./dist/graph-map-render.js'),m=createMap(fixture),visible=mapView(m,4);
 const html=riverMarkup(visible,4,null,n=>n.id==='a');
 assert.match(html,/AI → Technology/);assert.match(html,/Technology → Topic/);assert.ok(!html.includes('AI → Product'));
 assert.ok(html.lastIndexOf('class="river-bank"')<html.indexOf('class="river-bed"'));
 assert.equal(riverMarkup(visible,4,null,()=>false),'');
});
test('children reveal when fixed-size cards fit as complete groups and bigger hubs get bigger cards',()=>{
 const m=createMap(fixture),p=m.index.get('a');const v=mapView(m,p.revealScale+0.1);
 assert.ok(p.kids.every(id=>v.some(n=>n.id===id)));assert.ok(m.nodes[0].width>m.index.get('deep').width);assert.ok(m.nodes[0].height>m.index.get('deep').height);
});

test('an unrelated hidden cluster cannot veto available space in another branch',()=>{
 const nodes=[{id:'r',depth:0,parent:null,x:0,y:0,width:200,height:70,kids:['a','b']},{id:'a',depth:1,parent:'r',x:-700,y:0,width:180,height:70,kids:['a1']},{id:'b',depth:1,parent:'r',x:700,y:0,width:180,height:70,kids:['b1','b2']},{id:'a1',depth:2,parent:'a',x:-700,y:300,width:148,height:56,kids:[],showScale:10},{id:'b1',depth:2,parent:'b',x:700,y:10,width:148,height:56,kids:[]},{id:'b2',depth:2,parent:'b',x:-700,y:301,width:148,height:56,kids:[]}];
 const layout={nodes,index:new Map(nodes.map(n=>[n.id,n]))};const visible=mapView(layout,1);assert.ok(visible.some(n=>n.id==='a1'));assert.ok(!visible.some(n=>n.id==='b1'||n.id==='b2'));assert.ok(visible.every(n=>n.labelScale===1));
});

test('collapsed cards center inside represented territory, roads follow them, and layout stays immutable',()=>{
 const m=createMap(fixture),before=placementSnapshot(m),v=mapView(m,.2);
 let moved=false;for(const n of v.filter(n=>n.hiddenCount)){
  const original=m.index.get(n.id);assert.ok(original.tiles.has(n.anchorKey));
  if(n.x!==original.x||n.y!==original.y)moved=true;
  if(n.road?.length)assert.deepEqual(n.road.at(-1),{x:n.x,y:n.y});
 }
 assert.ok(moved);assert.deepEqual(placementSnapshot(m),before);
 for(const n of mapView(m,4))assert.equal(n.labelScale,1);
});

test('terrain shades reveal hidden descendants independently of card visibility except at coarse zoom',async()=>{
 const {terrainNodes}=await import('./dist/graph-map-render.js'),m=createMap(fixture),camera={pan:{x:1500,y:1500},width:3000,height:3000};
 const html=terrainMarkup(m,[m.nodes[0]],.5,camera),deep=m.index.get('deep');
 assert.ok(html.includes(`fill="${mapTheme(deep,m).fill}"`));
 assert.deepEqual(html.match(/<polygon[^>]+>/g),terrainMarkup(m,m.nodes,.5,camera).match(/<polygon[^>]+>/g));
 assert.ok(terrainNodes(m,.03).every(n=>n.depth<=1));assert.equal(terrainNodes(m,.5).length,m.nodes.length);
 const parent=mapTheme(m.index.get('a'),m),child=mapTheme(m.index.get('c0'),m);
 assert.equal(parent.fill.split(' ')[0],child.fill.split(' ')[0]);assert.ok(parent.lightness-child.lightness>=15);
 assert.match(terrainMarkup(m,m.nodes,.5,{...camera,selected:'a'}),/fill-opacity="1"/);
});

test('an enclosed branch gets local clearance without stretching the entire map',()=>{
 let state=5;const random=()=>((state=(state*1664525+1013904223)>>>0)/2**32);
 const input=[{id:'r',parent:null,title:'Root'}];
 for(let i=0;i<8;i++)input.push({id:'p'+i,parent:'r',title:'Category '+i});
 for(let i=0;i<80;i++){const parent=input[1+Math.floor(random()*(input.length-1))];input.push({id:'n'+i,parent:parent.id,title:'Topic '+i});}
 const before=structuredClone(input),map=createMap(input);
 assert.deepEqual(input,before);
 assert.ok(map.tileCount<input.length*6,'local congestion must not inflate every branch');
 assert.ok(Math.max(...map.nodes.map(n=>n.roadTiles?.length||0))<=12,'avoid global-spacing tentacles');
 for(const n of map.nodes){assert.ok(connected(n.ownTiles));if(n.parent){assert.ok(connected(new Set([...n.ownTiles,...map.index.get(n.parent).ownTiles])));}}
 assert.deepEqual(placementSnapshot(createMap(input,placementSnapshot(map))),placementSnapshot(map),'compact layout remains stable on reload');
});

test('adjacent child cards use spare tile room to reveal the complete group earlier',()=>{
 const input=[{id:'r',title:'Root',parent:null},{id:'p',title:'Parent',parent:'r'},...Array.from({length:6},(_,i)=>({id:'c'+i,title:'Child '+i,parent:'p'}))],m=createMap(input),before=placementSnapshot(m),v=mapView(m,.8);
 assert.ok(m.index.get('p').kids.every(id=>v.some(n=>n.id===id)),'all children reveal together');
 for(let i=0;i<v.length;i++)for(let j=i+1;j<v.length;j++)assert.ok(Math.abs(v[i].x-v[j].x)*.8>=(v[i].width+v[j].width)/2||Math.abs(v[i].y-v[j].y)*.8>=(v[i].height+v[j].height)/2,'labels stay separate');
 assert.deepEqual(placementSnapshot(m),before,'revealing labels never changes territory geometry');
 for(const n of v){if(n.road?.length)assert.deepEqual(n.road.at(-1),{x:n.x,y:n.y});}
});

test('fresh tile layouts balance both screen dimensions without adding filler land or longer roads',()=>{
 for(const branches of [3,5])for(const depth of [4,7]){
  const input=[{id:'r',parent:null,title:'Root'}];
  for(let b=0;b<branches;b++)for(let d=0;d<depth;d++)input.push({id:`b${b}d${d}`,parent:d?`b${b}d${d-1}`:'r',title:'Topic'});
  const before=structuredClone(input),m=createMap(input),{width,height}=m.bounds;
  assert.ok(Math.max(width,height)/Math.min(width,height)<1.3,`${branches} branches, depth ${depth}: ${width} x ${height}`);
  assert.equal(m.tileCount,m.nodes.reduce((sum,n)=>sum+n.hubTiles.size,0),'balance must not allocate filler');
  for(const n of m.nodes){assert.ok(connected(n.ownTiles));if(n.parent){const p=m.index.get(n.parent),distance=Math.max(Math.abs(n.q-p.q),Math.abs(n.r-p.r),Math.abs(n.q+n.r-p.q-p.r));assert.equal(n.roadTiles.length-1,distance,'direct shortest road');}}
  const cache=placementSnapshot(m);
  assert.deepEqual(placementSnapshot(createMap(input,cache)),cache,'reload does not rebalance cached placement');
  assert.deepEqual(placementSnapshot(createMap(input)),cache,'deterministic re-layout');
  assert.deepEqual(input,before,'saved graph data untouched');
 }
});

test('deeper branches retain cached cities when a larger capital would collide with neighbors',()=>{
 const initial=[{id:'r',parent:null,title:'Root'},...Array.from({length:3},(_,i)=>({id:'p'+i,parent:'r',title:'Parent'}))];
 const cache=placementSnapshot(createMap(initial));
 const expanded=[...initial,...Array.from({length:8},(_,i)=>({id:'d'+i,parent:i?'d'+(i-1):'p0',title:'Deep'}))];
 const m=createMap(expanded,cache);
 for(const old of cache.nodes){const n=m.index.get(old.id);assert.deepEqual([n.q,n.r],[old.q,old.r]);}
 for(const n of m.nodes){assert.ok(connected(n.ownTiles));if(n.parent)assert.ok(n.roadTiles.length>1);}
 assert.equal(m.nodes.length,expanded.length);
 assert.deepEqual(placementSnapshot(createMap(expanded,placementSnapshot(m))),placementSnapshot(m));
});

test('crowded branches preserve expansion routes instead of spreading the entire map through extra retries',()=>{
 const nodes=[{id:'root',title:'Root',parent:null}];
 for(let i=0;i<5;i++){nodes.push({id:'p'+i,title:'Branch',parent:'root'});for(let j=0;j<5;j++){const id=`p${i}c${j}`;nodes.push({id,title:'Topic',parent:'p'+i});for(let k=0;k<3;k++)nodes.push({id:id+'l'+k,title:'Leaf',parent:id});}}
 const before=structuredClone(nodes),layout=createMap(nodes);assert.equal(layout.nodes.length,nodes.length);assert.deepEqual(nodes,before);assert.ok(layout.tileCount<nodes.length*4);
 assert.ok(Math.max(...layout.nodes.map(n=>n.roadTiles?.length||0))<20);
 const occupied=new Set();for(const node of layout.nodes){assert.ok(connected(node.ownTiles));for(const cell of node.ownTiles){assert.ok(!occupied.has(cell));occupied.add(cell);}if(node.parent){assert.ok(node.roadTiles.length);assert.ok(node.roadTiles.every(cell=>layout.index.get(node.parent).ownTiles.has(cell)||node.ownTiles.has(cell)));}}
 assert.deepEqual(placementSnapshot(createMap(nodes,placementSnapshot(layout))),placementSnapshot(layout));
});

test('manual detail reveals People children without changing camera or persisted layout',()=>{
 const input=[{id:'r',title:'Root',parent:null},{id:'p',title:'People',parent:'r'},...Array.from({length:6},(_,i)=>({id:'c'+i,title:'Person '+i,parent:'p'}))],m=createMap(input),before=placementSnapshot(m);
 assert.equal(mapView(m,.2).length,2);const expanded=mapView(m,.2,0,8);assert.equal(expanded.length,8);assert.equal(mapView(m,.5,0,.125).length,2);assert.equal(mapView(m,.5).length,8);assert.deepEqual(placementSnapshot(m),before);assert.deepEqual(mapView(m,.2,0,1),mapView(m,.2));
});

test('granularity clicks cross visibility plateaus at distant and close zoom without altering layout',()=>{
 const m=createMap(fixture),before=placementSnapshot(m);
 for(const scale of [.005,.2,4,20]){
  const view=detail=>mapView(m,scale,0,detail);let step=0;
  for(let i=0;i<20&&view(2**(step/2)).length>3;i++){
   const previous=view(2**(step/2)).map(n=>n.id);const next=nextDetailStep(step,-1,view);
   assert.notEqual(next,step);assert.notDeepEqual(view(2**(next/2)).map(n=>n.id),previous);step=next;
  }
  assert.equal(view(2**(step/2)).length,3);
  for(let i=0;i<20&&view(2**(step/2)).length<m.nodes.length;i++){
   const next=nextDetailStep(step,1,view);assert.notEqual(next,step);step=next;
  }
  assert.equal(view(2**(step/2)).length,m.nodes.length);
  assert.equal(nextDetailStep(step,1,view),step);
 }
 assert.deepEqual(placementSnapshot(m),before);
});

test('a sealed parent recovers without losing nodes, including on reload and later edits',()=>{
 const nodes=[{id:'root',parent:null,title:'Root'}];
 for(let i=0;i<6;i++)nodes.push({id:'c'+i,parent:'root',title:'Child'});
 const cache={nodes:[{id:'root',parent:null,q:0,r:0,ownTiles:['0,0']},...directions.map(([q,r],i)=>({id:'c'+i,parent:'root',q,r,ownTiles:[tileKey(q,r)]}))]};
 nodes.push({id:'leaf',parent:'c0',title:'Leaf'},{id:'new',parent:'root',title:'New'});
 const before=structuredClone(cache),layout=createMap(nodes,cache);
 assert.deepEqual(cache,before);assert.equal(layout.nodes.length,nodes.length);
 const snapshot=placementSnapshot(layout);
 assert.deepEqual(placementSnapshot(createMap(nodes.map(n=>({...n,title:'Renamed'})),snapshot)),snapshot);
 const moved=createMap(nodes.map(n=>n.id==='leaf'?{...n,parent:'new'}:n),snapshot);
 assert.equal(moved.index.get('leaf').parent,'new');
 for(const n of moved.nodes)if(n.parent)assert.ok(n.roadTiles.length>=2);
});

test('exhausted greedy placement still builds connected disjoint hubs and stable roads',()=>{
 // An impossible direction forces the same exhausted-search path as a trapped hub.
 const nodes=[...fixture,...Array.from({length:9},(_,i)=>({id:'extra'+i,parent:'deep',title:'Extra'}))];
 const map=createMap(nodes,null,{},3,{keepEscape:true,directions:{a:{x:0,y:0}}});
 assert.equal(map.nodes.length,nodes.length);
 const occupied=new Set();
 for(const n of map.nodes){
  assert.ok(connected(n.ownTiles));
  for(const cell of n.ownTiles){assert.ok(!occupied.has(cell));occupied.add(cell);}
  if(n.parent){
   const parent=map.index.get(n.parent);
   assert.ok(n.roadTiles.length>=2);
   assert.ok(n.roadTiles.every(k=>n.ownTiles.has(k)||parent.ownTiles.has(k)));
  }
 }
 const snapshot=placementSnapshot(map);
 assert.deepEqual(placementSnapshot(createMap(nodes,snapshot)),snapshot);
});

function crowdedTree(branches,groups){
 const input=[{id:'r',parent:null,title:'Root'}];
 for(let b=0;b<branches;b++){
  const id='b'+b;input.push({id,parent:'r',title:id});
  for(let k=0;k<groups;k++){
   const parent=id+'-'+k;
   input.push({id:parent,parent:id,title:'Group'},{id:id+'child'+k,parent,title:'Leaf'});
  }
 }
 return input;
}

function verifyTerritories(input,map){
 assert.equal(map.nodes.length,input.length);
 const occupied=new Set();
 for(const source of input){
  const n=map.index.get(source.id);assert.equal(n.parent,source.parent);
  assert.ok(connected(n.ownTiles));assert.ok(n.ownTiles.has(tileKey(n.q,n.r)));
  for(const k of n.ownTiles){assert.ok(!occupied.has(k));occupied.add(k);}
  if(!n.parent)continue;
  const p=map.index.get(n.parent);
  assert.equal(n.roadTiles[0],tileKey(p.q,p.r));
  assert.equal(n.roadTiles.at(-1),tileKey(n.q,n.r));
  for(const [i,k] of n.roadTiles.entries()){
   assert.ok(p.ownTiles.has(k)||n.ownTiles.has(k));
   if(i>0){const [q,r]=tileCoords(n.roadTiles[i-1]);assert.ok(directions.some(([a,b])=>tileKey(q+a,r+b)===k));}
  }
 }
 assert.equal(occupied.size,map.tileCount);
}

test('crowded map opens from scratch and survives add, rename, reparent and repeated reopen',()=>{
 // This topology exhausted all 24 clearance retries in the original allocator.
 const nodes=crowdedTree(8,5),before=structuredClone(nodes);
 let cache=null;
 for(const edit of ['open','add','rename','move']){
  if(edit==='add')nodes.push({id:'extra',title:'New',parent:'b1-0'});
  if(edit==='rename')nodes.at(-1).title='Renamed';
  if(edit==='move')nodes.find(n=>n.id==='b1-0').parent='b4';
  const original=structuredClone(nodes),map=createMap(nodes,cache);
  assert.deepEqual(nodes,original);
  verifyTerritories(nodes,map);
  if(edit==='rename')assert.deepEqual(placementSnapshot(map),cache);
  cache=JSON.parse(JSON.stringify(placementSnapshot(map)));
  const reopened=createMap(nodes,cache);
  assert.deepEqual(placementSnapshot(reopened),cache,edit);
  if(edit==='open')assert.deepEqual(nodes,before);
 }
});

test('274-node tree recovers from conflicting saved cells without losing a city or road',()=>{
 const nodes=crowdedTree(7,19);
 const corrupt={nodes:nodes.slice(0,2).map(({id,parent})=>({id,parent,q:0,r:0,ownTiles:['0,0']}))};
 const layout=createMap(nodes,corrupt);verifyTerritories(nodes,layout);
 const snapshot=placementSnapshot(layout);
 assert.deepEqual(placementSnapshot(createMap(nodes,snapshot)),snapshot);
});

test('dense Re-layout stays compact across seeds and preserves top-level positions',async()=>{
 const {alternativeMap}=await import('./dist/graph-map.js');
 const input=crowdedTree(8,5);
 let previous=createMap(input);
 const span=m=>Math.max(m.bounds.width,m.bounds.height);
 const start=span(previous);
 for(const seed of [123,456,789]){
  const next=alternativeMap(input,previous,seed);
  verifyTerritories(input,next);
  assert.ok(span(next)<=start*1.2);
  assert.ok(span(next)<2.5*Math.min(next.bounds.width,next.bounds.height));
  for(const n of previous.nodes.filter(n=>n.depth===1)){
   const now=next.index.get(n.id);assert.deepEqual([now.q,now.r],[n.q,n.r]);
  }
  assert.notDeepEqual(placementSnapshot(next),placementSnapshot(previous));
  previous=next;
 }
});

test('large clustered maps shrink spare hubs and retain connected roads on reload',()=>{
 const input=crowdedTree(7,19);
 const map=createMap(input);
 verifyTerritories(input,map);
 assert.ok(map.nodes.filter(n=>n.depth===2).every(n=>n.hubTiles.size===1));
 const snapshot=placementSnapshot(map);
 assert.equal(snapshot.compact,true);
 assert.deepEqual(placementSnapshot(createMap(input,snapshot)),snapshot);
});

test('dense Re-layout cannot trade longer roads and interior gaps for a smaller outline',async()=>{
 const {alternativeMap,packingMetrics}=await import('./dist/graph-map.js');
 const input=crowdedTree(7,12);
 const first=createMap(input,null,{},0,{variant:0});
 const next=alternativeMap(input,first,123);
 const before=packingMetrics(first),after=packingMetrics(next);
 for(const key of ['longest','total','perimeter','gaps'])assert.ok(after[key]<=before[key],key);
 verifyTerritories(input,next);
 assert.deepEqual(placementSnapshot(createMap(input,placementSnapshot(next))),placementSnapshot(next));
});

test('Tiles animate only clipped strokes reaching the viewport, including crossings and rounded corners',async()=>{
 const {riverMarkup}=await import('./dist/graph-map-render.js');
 function draw(coords,keep=false,x=0,scale=1){
  const road=coords.map(([x,y])=>({x,y})),card={width:20,height:20};
  return riverMarkup([{...card,...road[0],id:'p',title:'Parent'},{...card,...road.at(-1),parent:'p',id:'c',title:'Child',road}],scale,null,()=>keep,null,{width:100,height:100,pan:{x,y:0}});
 }
 const padded=draw([[10,50],[-200,50]],true);
 assert.match(padded,/river-bed/);
 assert.doesNotMatch(padded,/river-ripple/,'the card trims the only visible part of the road');
 assert.match(draw([[-100,50],[200,50]]),/river-ripple/,'both endpoints are offscreen');
 assert.equal(draw([[-100,75],[75,-100]]),'','diagonal outside corner');
 assert.match(draw([[-100,-4],[200,-4]]),/river-bank/);
 assert.doesNotMatch(draw([[-100,-4],[200,-4]]),/river-ripple/);
 assert.match(draw([[10,-150],[10,10],[-150,10]]),/river-ripple/,'rounded bend enters the corner');
 assert.doesNotMatch(draw([[-100,0],[0,0],[0,-100]],true),/river-ripple/,'rounded bend misses the corner');
 const route=[[100,25],[300,25]];
 assert.equal(draw(route,false,0,2),'');
 assert.match(draw(route,false,-350,2),/river-ripple/);
 assert.equal(draw(route,false,-650,2),'');
});

test('dense rotated Tiles limit animated paths to the current camera',async()=>{
 const {riverMarkup}=await import('./dist/graph-map-render.js');
 const map=createMap(crowdedTree(7,19)),scale=2,visible=mapView(map,scale,60);
 const draw=n=>riverMarkup(visible,scale,null,()=>true,null,{
  width:1100,height:750,pan:{x:550-n.x*scale,y:375-n.y*scale}
 });
 const before=placementSnapshot(map);
 const first=draw(visible[0]),last=draw(visible.at(-1));
 for(const html of [first,last]){
  const ripples=html.match(/class="river-ripple"/g)?.length||0;
  assert.ok(ripples>0&&ripples<visible.length/4);
 }
 const paths=html=>html.match(/class="river-ripple" d="[^"]+"/g);
 assert.notDeepEqual(paths(first),paths(last));
 assert.deepEqual(placementSnapshot(map),before);
});
