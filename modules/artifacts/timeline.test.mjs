import test from 'node:test';import assert from 'node:assert/strict';import {artifactTimeline,timelineMarkup,filterArtifacts,storeTimelineMarkup} from '../../dist/artifacts/timeline.js';
test('timeline orders event dates without substituting capture dates or mutating data',()=>{
 const items=[{id:'u',title:'Unknown',createdAt:'2030-01-01'},{id:'a',title:'Old',eventDate:{value:'2024'}},{id:'b',title:'New',eventDate:{value:'2025-06'}}],before=structuredClone(items);
 const result=artifactTimeline(items);assert.deepEqual(result.dated.map(x=>x.item.id),['b','a']);assert.equal(result.dated[0].label,'2025-06');assert.equal(result.undated[0].item.id,'u');assert.deepEqual(items,before);
});
test('timeline escapes source text and identifies estimated and undated events',()=>{const html=timelineMarkup([{id:'a',title:'<script>bad</script>',summary:'<img>',eventDate:{value:'2025',estimated:true}},{id:'b',title:'Unknown'}]);assert.ok(!html.includes('data-flag'));assert.ok(html.includes('Estimated'));assert.ok(html.includes('Undated'));assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;img&gt;'));});

test('store filters combine search, read status and stars with legacy flags defaulting false',()=>{
 const items=[{id:'a',title:'Alpha',read:true,starred:true},{id:'b',title:'Beta',nodeIds:['n']},{id:'c',title:'Gamma',starred:true}],before=structuredClone(items);
 assert.deepEqual(filterArtifacts(items,{read:'unread'}).map(a=>a.id),['b','c']);
 assert.deepEqual(filterArtifacts(items,{read:'read',starred:true}).map(a=>a.id),['a']);
 assert.deepEqual(filterArtifacts(items,{read:'unread',starred:true}).map(a=>a.id),['c']);
 assert.deepEqual(filterArtifacts(items,{query:'economy',nodeName:()=> 'Economy'}).map(a=>a.id),['b']);
 assert.equal(filterArtifacts(items,{query:'Beta',starred:true}).length,0);assert.deepEqual(items,before);
});
test('compact store timeline escapes titles, preserves selection and omits source metadata',()=>{
 const html=storeTimelineMarkup([{id:'a',title:'<script>x</script>',filename:'secret.pdf',size:123,tags:['hidden tag'],eventDate:{value:'2025-01'},starred:true}], 'a');
 assert.ok(html.includes('aria-pressed="true"'));assert.ok(html.includes('Jan 2025'));assert.ok(html.includes('★'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('secret.pdf'));assert.ok(!html.includes('hidden tag'));
});

test('parent timeline includes descendants once, keeps direct mode and follows live hierarchy',async()=>{
 const {topicArtifactScope}=await import('../../dist/artifacts/timeline.js');
 const nodes=[{id:'p',title:'CUDA'},{id:'c',title:'CUTLASS',parent:'p'},{id:'g',title:'Kernels',parent:'c'},{id:'x',title:'Other'},{id:'z',parent:'p',title:'Archived',archivedAt:'2026-11-24'}];
 const items=[{id:'a',title:'Shared',nodeIds:['p','c'],eventDate:{value:'2024'}},{id:'b',title:'Deep',nodeIds:['g'],eventDate:{value:'2025'}},{id:'x',nodeIds:['x']},{id:'z',nodeIds:['z']}],before=structuredClone(items);
 const scope=topicArtifactScope([...items,items[0]],nodes,'p');assert.deepEqual(scope.items.map(a=>a.id),['a','b']);assert.equal(scope.hasChildren,true);assert.deepEqual(scope.topicLabels(items[1]),['CUDA › CUTLASS › Kernels']);
 assert.deepEqual(topicArtifactScope(items,nodes,'p',false).items.map(a=>a.id),['a']);assert.equal(topicArtifactScope(items,nodes,'g').hasChildren,false);
 assert.deepEqual(artifactTimeline(scope.items).dated.map(e=>e.item.id),['b','a']);assert.deepEqual(items,before);
 const html=timelineMarkup(scope.items,{topicLabels:()=>['<unsafe>']});assert.ok(html.includes('&lt;unsafe&gt;'));assert.ok(!html.includes('<unsafe>'));
 nodes[1].parent='x';assert.deepEqual(topicArtifactScope(items,nodes,'p').items.map(a=>a.id),['a']);
 nodes[0].parent='g';nodes[1].parent='p';assert.equal(topicArtifactScope(items,nodes,'p').items.length,2);
});
