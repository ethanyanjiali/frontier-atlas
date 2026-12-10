import test from 'node:test';import assert from 'node:assert/strict';
import {rankedDiscussions} from './thread-ranking.mjs';
import {revisionAgent} from './agent.mjs';
const nodes=[{id:'root',title:'AI'},{id:'cuda',title:'CUDA',parent:'root'},{id:'cutlass',title:'CUTLASS',parent:'cuda'},{id:'pdl',title:'PDL',parent:'cuda'},{id:'leaf',title:'Details',parent:'cutlass'},{id:'far',title:'Economy',parent:'root'}];
const thread=(id,node,date='2026-01-01')=>({id,title:id,owner:{type:'node',id:node},messages:[{role:'user',text:'Question',createdAt:date}]});
test('same topic, parent/child, sibling, distant and unlinked discussions rank by shortest live hierarchy distance',()=>{
 const input={nodes,artifacts:[],threads:[thread('far','far','2026-12-01'),thread('sibling','pdl'),thread('child','leaf','2026-02-01'),thread('parent','cuda'),thread('same','cutlass'),thread('missing','gone','2026-12-31')]};const before=structuredClone(input),ranked=rankedDiscussions('cutlass',input);
 assert.deepEqual(ranked.map(t=>t.id),['same','child','parent','sibling','far','missing']);assert.deepEqual(ranked.map(t=>t.distance),[0,1,1,2,3,null]);assert.deepEqual(input,before);
});
test('artifact discussions use their nearest linked node and recency breaks equal-distance ties',()=>{
 const input={nodes,artifacts:[{id:'a',title:'Paper',nodeIds:['far','cutlass']},{id:'b',title:'Other',nodeIds:[]},{id:'deleted',deletedAt:'now',nodeIds:['cutlass']}],threads:[thread('own','cutlass'),{...thread('paper','unused','2026-02-01'),owner:{type:'artifact',id:'a'}},{...thread('unlinked','unused'),owner:{type:'artifact',id:'b'}},{...thread('deleted','unused'),owner:{type:'artifact',id:'deleted'}},{...thread('archived','cutlass'),archivedAt:'now'},{...thread('empty','cutlass'),messages:[]}]};
 const ranked=rankedDiscussions('cutlass',input);assert.deepEqual(ranked.map(t=>t.id),['paper','own','deleted','unlinked']);assert.equal(ranked[0].related,true);assert.equal(ranked[0].ownerTitle,'Paper');assert.equal(ranked[2].distance,null);
 const moved=nodes.map(n=>n.id==='pdl'?{...n,parent:'cutlass'}:n);assert.equal(rankedDiscussions('cutlass',{nodes:moved,artifacts:[],threads:[thread('moved','pdl')]})[0].distance,1);
});
test('public agent options use hierarchy rank without invoking a model or changing selected evidence',async()=>{
 const agent=revisionAgent({store:{},llm:{models:async()=>({defaultModel:'test'})},getNodes:async()=>nodes,listArtifacts:async()=>[],listThreads:async()=>({far:thread('far','far'),near:thread('near','cuda')})});const result=await agent.options('cutlass');assert.deepEqual(result.threads.map(t=>t.id),['near','far']);assert.equal(result.defaultModel,'test');
});
