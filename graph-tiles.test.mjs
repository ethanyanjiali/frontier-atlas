import test from 'node:test';import assert from 'node:assert/strict';
import {createTiles,tileView,tileFocus,tileAncestry,hexPolygon} from './dist/graph-tiles.js';
import {tileTerrain,tileRoads,tileBreadcrumb,borderWidth} from './dist/graph-tiles-render.js';
const nodes=[{id:'ai',title:'AI',parent:null},{id:'tech',title:'Technology',parent:'ai'},{id:'product',title:'Product',parent:'ai'},{id:'models',title:'AI models',parent:'tech'},...Array.from({length:8},(_,i)=>({id:'model'+i,title:'Model '+i,parent:'models'}))];
const within=(point,polygon)=>polygon.every((p,i)=>{const b=polygon[(i+1)%polygon.length];return (b[0]-p[0])*(point[1]-p[1])-(b[1]-p[1])*(point[0]-p[0])>=-1e-6;});
test('child hexes stay inside parents and shrink by level without changing source records',()=>{
 const before=structuredClone(nodes),m=createTiles(nodes);assert.deepEqual(nodes,before);
 for(const n of m.nodes.filter(n=>n.parent)){const p=m.index.get(n.parent);assert.ok(n.radius<p.radius);for(const vertex of hexPolygon(n.x,n.y,n.radius))assert.ok(within(vertex,hexPolygon(p.x,p.y,p.radius)),n.title+' contained');}
});
test('zoomed-out map renders one region per visible node, with no hidden descendant grid',()=>{
 const m=createTiles(nodes),v=tileView(m,.0001);assert.equal(v.length,1);assert.equal(v[0].hiddenCount,nodes.length-1);
 const markup=tileTerrain(m,v,.0001,{});assert.equal((markup.match(/<polygon/g)||[]).length,1);assert.ok(!markup.includes('Model 0'));
});
test('siblings subdivide together at readable spacing and selection focus reveals immediate children',()=>{
 const m=createTiles(nodes),p=m.index.get('models'),focus=tileFocus(m,p.id),v=tileView(m,focus.scale);assert.ok(p.kids.every(id=>v.some(n=>n.id===id)));assert.deepEqual(tileAncestry(m,p.id).map(n=>n.id),['ai','tech','models']);
 for(const scale of [.01,.1,.3,1,3,10,100,...m.nodes.map(n=>n.showScale+1e-7)]){
  const shown=tileView(m,scale),ids=new Set(shown.map(n=>n.id));for(const n of m.nodes)assert.ok(n.kids.every(id=>ids.has(id))||n.kids.every(id=>!ids.has(id)));
  for(let i=0;i<shown.length;i++)for(let j=i+1;j<shown.length;j++)assert.ok(Math.abs(shown[i].x-shown[j].x)*scale>=178-1e-5||Math.abs(shown[i].y-shown[j].y)*scale>=88-1e-5);
 }
});
test('roads describe direction, hierarchy borders decrease in weight, and breadcrumb text is escaped',()=>{
 const m=createTiles(nodes),v=tileView(m,100),roads=tileRoads(v,100,'models');assert.equal((roads.match(/class="subdivision-road /g)||[]).length,nodes.length-1);assert.match(roads,/Technology → AI models/);assert.match(roads,/marker-end/);assert.match(roads,/road-flow/);
 assert.ok(borderWidth(0)>borderWidth(1)&&borderWidth(1)>borderWidth(2)&&borderWidth(2)>borderWidth(3));
 const evil=createTiles([{id:'a',parent:null,title:'<img onerror=x>'}]);assert.ok(!tileBreadcrumb(evil,'a').includes('<img'));
});
test('archive, reparent and rename regenerate presentation without changing graph identities',()=>{
 const archived=createTiles(nodes.map(n=>n.id==='models'?{...n,archivedAt:'now'}:n));assert.ok(!archived.index.has('model0'));
 const moved=createTiles(nodes.map(n=>n.id==='models'?{...n,parent:'product'}:n));assert.deepEqual(tileAncestry(moved,'model0').map(n=>n.id),['ai','product','models','model0']);
 const before=createTiles(nodes),renamed=createTiles(nodes.map(n=>({...n,title:n.title+' renamed'})));assert.deepEqual(before.nodes.map(n=>[n.id,n.x,n.y,n.radius]),renamed.nodes.map(n=>[n.id,n.x,n.y,n.radius]));
});

test('road routing bends around an unrelated city card instead of crossing it',async()=>{
 const {roadRoute}=await import('./dist/graph-tiles-render.js');
 const parent={id:'p',x:0,y:0,width:100,height:50},child={id:'c',x:500,y:0,width:100,height:50},obstacle={id:'o',x:250,y:0,width:100,height:80};
 const path=roadRoute(parent,child,[parent,child,obstacle],1);assert.ok(path.length>2);assert.ok(path.some(p=>Math.abs(p.y)>=47));
 for(let i=1;i<path.length;i++)for(let t=0;t<=1;t+=.01){const x=path[i-1].x+(path[i].x-path[i-1].x)*t,y=path[i-1].y+(path[i].y-path[i-1].y)*t;assert.ok(!(x>200&&x<300&&y>-40&&y<40));}
});
