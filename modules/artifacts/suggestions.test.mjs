import test from 'node:test';
import assert from 'node:assert/strict';
import {linkCandidates,artifactSuggestions,selectCandidates} from './suggestions.mjs';
const nodes=[{id:'r',title:'AI',parent:null},{id:'p',title:'Infra',parent:'r'},{id:'a',title:'CUDA',parent:'p'},{id:'b',title:'Models',parent:'r'},{id:'hidden',title:'Archived',parent:'r',archivedAt:'now'},{id:'hchild',title:'Hidden child',parent:'hidden'}];
test('active candidates include broad parents for fallback, with ancestry for disambiguation',()=>{
 const candidates=linkCandidates(nodes);assert.deepEqual(candidates.map(n=>n.id),['p','a','b']);assert.equal(candidates[1].path,'AI / Infra / CUDA');
});
test('suggestions use small available model, bounded saved evidence, and reject parent, missing and duplicate IDs',async()=>{
 let request;
 const llm={models:async()=>({provider:'fake',defaultModel:'large',defaultEffort:'low',models:[{id:'large'},{id:'gpt-test-mini',efforts:['low']}]}),generateText:async r=>{request=r;return {text:JSON.stringify({suggestions:[{path:'AI / Infra'},{path:'missing'},{path:'AI / Infra / CUDA',reason:'Kernels'},{path:'AI / Infra / CUDA'},{path:'AI / Archived / Hidden child'}]}),provider:'fake',model:'provider-economy'};}};
 const suggest=artifactSuggestions({llm,getNodes:async()=>nodes,extract:async()=>({text:'x'.repeat(20000),partial:true})});
 const result=await suggest({title:'Evidence',source:{}},'saved-file');assert.deepEqual(result.suggestions.map(n=>n.id),['a']);assert.equal(result.model,'provider-economy');assert.equal(request.modelClass,'economy');assert.equal(request.model,undefined);assert.equal(JSON.parse(request.input).content.length,16000);assert.ok(JSON.parse(request.input).candidates.includes('AI / Infra'));
});
test('missing readable content makes no model call; provider failure leaves caller data untouched',async()=>{
 let calls=0;const llm={models:async()=>({defaultModel:'configured',models:[]}),generateText:async()=>{calls++;throw Error('offline');}};
 const item={id:'saved',title:'Image',nodeIds:['b']},before=structuredClone(item);
 const empty=artifactSuggestions({llm,getNodes:async()=>nodes,extract:async()=>({text:''})});assert.deepEqual((await empty(item,'file')).suggestions,[]);assert.equal(calls,0);
 const broken=artifactSuggestions({llm,getNodes:async()=>nodes,extract:async()=>({text:'content'})});await assert.rejects(broken(item,'file'),/offline/);assert.deepEqual(item,before);
});
test('requesting more excludes previous choices before generation',async()=>{
 let request;const suggest=artifactSuggestions({getNodes:async()=>nodes,extract:async()=>({text:'content'}),llm:{models:async()=>({models:[],defaultModel:'small'}),generateText:async r=>{request=r;return {text:'{"suggestions":[{"path":"AI / Infra / CUDA"},{"path":"AI / Models"}]}'}}}});
 const result=await suggest({title:'test'},'file',{excludeNodeIds:['a']});assert.deepEqual(result.suggestions.map(s=>s.id),['b']);assert.deepEqual(JSON.parse(request.input).candidates,['AI / Models']);
});

test('new matching topics survive a large graph candidate budget on each request',async()=>{
 const live=[{id:'root',title:'AI',parent:null},...Array.from({length:200},(_,i)=>({id:'old-'+i,title:'Unrelated historical topic '+i+' '.repeat(80),parent:'root'}))];
 let request;const suggest=artifactSuggestions({getNodes:async()=>live,extract:async()=>({text:'CXMT is shifting DRAM production from DDR4 to DDR5.'}),llm:{generateText:async r=>{request=JSON.parse(r.input);return {text:JSON.stringify({suggestions:request.candidates.filter(path=>['AI / CXMT','AI / DDR'].includes(path)).map(path=>({path,reason:'Relevant'}))})};}}});
 const item={title:'CXMT pivots from DDR4 to DDR5'};await suggest(item,'fixture');assert.ok(!request.candidates.includes('AI / CXMT'));
 live.push({id:'cxmt',title:'CXMT',parent:'root'},{id:'ddr',title:'DDR',parent:'root'});
 const result=await suggest(item,'fixture');assert.deepEqual(result.suggestions.map(n=>n.id),['cxmt','ddr']);assert.equal(result.limited,true);
 assert.ok(request.candidates.reduce((sum,n)=>sum+JSON.stringify(n).length,0)<=18000);
 const excluded=await suggest(item,'fixture',{excludeNodeIds:['cxmt']});assert.deepEqual(excluded.suggestions.map(n=>n.id),['ddr']);
});
test('one oversized candidate does not prevent later candidates from being considered',()=>{
 const candidates=[{id:'long',path:'x'.repeat(20000)},{id:'short',path:'AI / DDR'}];
 assert.deepEqual(selectCandidates(candidates).map(n=>n.id),['short']);
});

test('model sees only paths and ambiguous or invented paths cannot choose a node',async()=>{
 const live=[...nodes,{id:'duplicate',title:'CUDA',parent:'p'}];let request;
 const suggest=artifactSuggestions({getNodes:async()=>live,extract:async()=>({text:'Models and CUDA'}),llm:{generateText:async r=>{request=JSON.parse(r.input);return {text:JSON.stringify({suggestions:[{path:'AI / Infra / CUDA'},{path:'AI / Models',reason:'Models'},{path:'invented'},{id:'a'}]})};}}});
 const result=await suggest({title:'test'},'fixture');assert.deepEqual(result.suggestions.map(n=>n.id),['b']);
 assert.ok(request.candidates.every(n=>typeof n==='string'));assert.ok(!request.candidates.includes('AI / Infra / CUDA'));
 assert.equal(result.limited,true);
});

test('manual suggestions queue behind background calls instead of failing busy',async()=>{
 let release,started=0,active=0,max=0;
 const gate=new Promise(resolve=>release=resolve);
 const suggest=artifactSuggestions({getNodes:async()=>nodes,extract:async()=>({text:'CUDA'}),llm:{generateText:async()=>{started++;active++;max=Math.max(max,active);await gate;active--;return {text:'{"suggestions":[]}'};}}});
 const tasks=Array.from({length:5},()=>suggest({title:'CUDA'},'fixture'));
 await new Promise(resolve=>setImmediate(resolve));assert.equal(started,2);
 release();assert.equal((await Promise.all(tasks)).length,5);assert.equal(max,2);
});

test('document purpose retains its first suggestion slot ahead of resume career subjects',async()=>{
 const live=[{id:'root',title:'AI',parent:null},{id:'career',title:'Career',parent:'root'},{id:'resume',title:'Resume',parent:'career'},...['Accelerator','Inference','Training','Management'].map(id=>({id,title:id,parent:'root'}))];
 let request;const suggest=artifactSuggestions({getNodes:async()=>live,extract:async()=>({text:'Engineering leader of Accelerator software, inference and training frameworks. Managed a 50-person team.'}),llm:{generateText:async r=>{request=r;return {text:JSON.stringify({primaryTopic:'AI / Career / Resume',suggestions:['Accelerator','Inference','Training','Management'].map(n=>({path:'AI / '+n,reason:'Career experience'}))}),provider:'custom',model:'custom-economy'};}}});
 const item={title:'Alex Chen Resume',nodeIds:[]},result=await suggest(item,'fixture');
 assert.equal(result.suggestions[0].id,'resume');assert.equal(result.suggestions.length,4);assert.deepEqual(item.nodeIds,[]);assert.equal(result.provider,'custom');assert.equal(request.modelClass,'economy');assert.ok(request.jsonSchema.required.includes('primaryTopic'));assert.match(request.instructions,/what the document IS/);
});
test('primary purpose cannot restore excluded topics or invent a path',async()=>{
 const live=[{id:'root',title:'AI',parent:null},{id:'resume',title:'Resume',parent:'root'},{id:'training',title:'Training',parent:'root'}];
 let primaryTopic='AI / Resume';const suggest=artifactSuggestions({getNodes:async()=>live,extract:async()=>({text:'Resume checkpoint training'}),llm:{generateText:async()=>({text:JSON.stringify({primaryTopic,suggestions:[{path:'AI / Training',reason:'Training'}]})})}});
 for(const value of ['AI / Resume','Invented']){primaryTopic=value;assert.deepEqual((await suggest({title:'Resume checkpoint training'},'fixture',{excludeNodeIds:['resume']})).suggestions.map(s=>s.id),['training']);}
 primaryTopic='';assert.deepEqual((await suggest({title:'Resume checkpoint training'},'fixture')).suggestions.map(s=>s.id),['training']);
});
