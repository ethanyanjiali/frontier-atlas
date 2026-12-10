import test from 'node:test';import assert from 'node:assert/strict';import {searchNodes,recentNodes} from './dist/graph-search.js';import {relatedNodeIds} from './dist/graph-theme.js';
const nodes=[{id:'r',title:'AI',parent:null},{id:'i',title:'AI infra',parent:'r'},{id:'c',title:'CUDA',parent:'i'},{id:'m',title:'AI models',parent:'r'},{id:'old',title:'CUDA old',parent:'r',archivedAt:'now'},{id:'hidden',title:'CUDA hidden',parent:'old'}];
test('search ranks exact and prefix matches, tolerates typos and excludes archived branches',()=>{const before=structuredClone(nodes);assert.equal(searchNodes(nodes,'cuda')[0].id,'c');assert.equal(searchNodes(nodes,'inf')[0].id,'i');assert.equal(searchNodes(nodes,'infrs')[0].id,'i');assert.equal(searchNodes(nodes,'AIM')[0].id,'m');assert.deepEqual(searchNodes(nodes,'CUDA').map(x=>x.id),['c']);assert.equal(searchNodes(nodes,'cuda')[0].path,'AI › AI infra › CUDA');assert.equal(searchNodes(nodes,'').length,0);assert.equal(searchNodes(nodes,'zzz').length,0);assert.deepEqual(nodes,before);});
test('branch focus retains ancestors and descendants, excluding sibling branches',()=>{const layout={nodes,index:new Map(nodes.map(n=>[n.id,n]))};assert.deepEqual([...relatedNodeIds(layout,'i')].sort(),['c','i','r']);assert.equal(relatedNodeIds(layout,null),null);assert.equal(relatedNodeIds(layout,'r').size,nodes.length);});

test('recents resolve live titles and paths, exclude archived branches, deduplicate and cap at three',()=>{
 assert.deepEqual(recentNodes(nodes,['hidden','old','missing','c','c','i','m','r']).map(n=>n.id),['c','i','m']);
 const renamed=nodes.map(n=>n.id==='c'?{...n,title:'Renamed',parent:'m'}:n);
 assert.equal(recentNodes(renamed,['c'])[0].path,'AI › AI models › Renamed');
});
