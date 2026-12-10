import test from 'node:test';
import assert from 'node:assert/strict';
import {relayoutNodes} from './layout.mjs';

test('local compaction closes a large empty band while preserving the root, branch shape, and unaffected nearby nodes',()=>{
  const nodes=[{id:'root',title:'Root',parent:null,x:0,y:0},{id:'branch',title:'Branch',parent:'root',x:1200,y:0},{id:'leaf',title:'Leaf',parent:'branch',x:1350,y:0},{id:'nearby',title:'Nearby',parent:'root',x:-160,y:110}];
  const before=structuredClone(nodes),after=relayoutNodes(nodes),index=new Map(after.map(n=>[n.id,n]));
  assert.deepEqual(nodes,before,'the pure layout function must not mutate caller state');
  assert.equal(index.get('root').x,0);assert.equal(index.get('root').y,0);
  assert.ok(index.get('branch').x<400);assert.equal(index.get('leaf').x-index.get('branch').x,150);
  assert.deepEqual(index.get('nearby'),before[3]);
  assert.deepEqual(after.map(n=>[n.id,n.parent]),before.map(n=>[n.id,n.parent]));
});
test('well-spaced compact graphs stay unchanged and archived branches do not influence compaction',()=>{
  const nodes=[{id:'root',title:'Root',parent:null,x:0,y:0},{id:'a',title:'Left',parent:'root',x:-170,y:100},{id:'b',title:'Right',parent:'root',x:170,y:100},{id:'old',title:'Archived',parent:'root',x:10000,y:10000,archivedAt:'2026-11-15'},{id:'hidden',title:'Hidden child',parent:'old',x:10100,y:10100}];
  assert.deepEqual(relayoutNodes(nodes),nodes);
});
test('overlapping branches separate without changing hierarchy or producing non-finite coordinates',()=>{
  const nodes=[{id:'root',title:'Root',parent:null,x:0,y:0},...Array.from({length:8},(_,i)=>({id:'n'+i,title:'Topic '+i,parent:'root',x:150,y:i*4}))];
  const after=relayoutNodes(nodes);assert.ok(after.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)));
  for(let i=0;i<after.length;i++)for(let j=i+1;j<after.length;j++)assert.ok(Math.abs(after[i].x-after[j].x)>=110||Math.abs(after[i].y-after[j].y)>=71,'cards should not overlap');
});

test('re-layout moves an inward Software subtree outward and keeps sibling branch lanes apart',()=>{
  const nodes=[
    ['root',null,450,355],['Technology','root',245,205],['AI models','Technology',100,110],
    ['AI infra','Technology',100,245],['Hardware','AI infra',-80,245],['Software','AI infra',241,133],
    ['Accelerators','Hardware',-240,245],['Memory','Hardware',-193,166],['Storage','Hardware',-39,353],
    ['Inference','Software',161,36],['PyTorch','Software',321,34],['CUDA','Software',380,189],
    ['Politics','root',180,365],['Right branch','root',655,205],['Inward child','Right branch',510,140]
  ].map(([id,parent,x,y])=>({id,title:id,parent,x,y}));
  const before=structuredClone(nodes),after=relayoutNodes(nodes),idx=new Map(after.map(n=>[n.id,n]));
  assert.deepEqual(nodes,before);assert.deepEqual(after.map(n=>[n.id,n.parent]),before.map(n=>[n.id,n.parent]));
  function members(n){return [n,...after.filter(c=>c.parent===n.id).flatMap(members)];}
  for(const parent of after){
    const siblings=after.filter(n=>n.parent===parent.id);
    if(parent.parent)for(const n of siblings){
      const side=parent.x<idx.get('root').x?-1:1;
      assert.ok((n.x-parent.x)*side>=110,`${n.id} should extend away from ancestors`);
    }
    for(let i=0;i<siblings.length;i++)for(let j=i+1;j<siblings.length;j++){
      const a=siblings[i],b=siblings[j];
      if(!parent.parent&&Math.sign(a.x-parent.x)!==Math.sign(b.x-parent.x))continue;
      const ay=members(a).map(n=>n.y),by=members(b).map(n=>n.y);
      assert.ok(Math.max(...ay)+87<=Math.min(...by)||Math.max(...by)+87<=Math.min(...ay),'sibling subtree lanes must remain separate');
    }
  }
  // The renderer uses this horizontal cubic, rather than straight segments.
  const infra=idx.get('AI infra'),software=idx.get('Software'),models=idx.get('AI models'),technology=idx.get('Technology');
  const curve=(p,n,t)=>({x:(1-t)**3*p.x+3*(1-t)**2*t*(p.x+n.x)/2+3*(1-t)*t*t*(p.x+n.x)/2+t**3*n.x,y:(1-t)**3*p.y+3*(1-t)**2*t*p.y+3*(1-t)*t*t*n.y+t**3*n.y});
  for(let i=0;i<=100;i++){
    const p=curve(infra,software,i/100);
    for(const n of [models,technology])assert.ok(Math.abs(p.x-n.x)>55||Math.abs(p.y-n.y)>36,'Software link must not pass through ancestor/sibling cards');
    for(let j=0;j<=100;j++){const q=curve(technology,models,j/100);assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>5,'Software and AI models links must not cross');}
  }
});
test('crowded Graph re-layout spreads branches around all four quadrants instead of vertical lanes',()=>{
 const input=[{id:'r',parent:null,title:'Root',x:20,y:30},...Array.from({length:8},(_,i)=>({id:'n'+i,parent:'r',title:'Topic '+i,x:180,y:i*100}))];const before=structuredClone(input),out=relayoutNodes(input),r=out[0];assert.deepEqual(input,before);assert.deepEqual(r,before[0]);
 const quadrants=new Set(out.slice(1).map(n=>`${Math.sign(n.x-r.x)},${Math.sign(n.y-r.y)}`));assert.equal(quadrants.size,4);
 const w=Math.max(...out.map(n=>n.x))-Math.min(...out.map(n=>n.x)),h=Math.max(...out.map(n=>n.y))-Math.min(...out.map(n=>n.y));assert.ok(h/w<1.5&&w/h<1.5);
 assert.deepEqual(out.map(n=>[n.id,n.parent]),input.map(n=>[n.id,n.parent]));
});
