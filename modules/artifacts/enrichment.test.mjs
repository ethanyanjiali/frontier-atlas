import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {ArtifactStore} from './store.mjs';
import {artifactEnrichment} from './enrichment.mjs';
import {summaryView} from '../../dist/artifacts/summary.js';

async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-enrichment-'));try{await run(dir);}finally{await rm(dir,{recursive:true,force:true});}}
const reply={text:JSON.stringify({title:'Evidence',summary:'The source provides useful evidence.'}),provider:'test',model:'small'};

test('malformed model output cannot replace source data or create a fabricated summary',()=>fixture(async dir=>{
  const store=await new ArtifactStore(dir,{titles:artifactEnrichment({status:async()=>({configured:true}),generateText:async()=>({text:'not valid structured output'})})}).init();
  const item=await store.text({autoTitle:true,text:'My exact original note.',nodeIds:['infra']});await store.settled();const saved=await store.get(item.id);
  assert.equal(saved.summary,undefined);assert.equal(saved.summaryGeneration.reason,'invalid-response');assert.deepEqual(saved.nodeIds,['infra']);assert.equal(await readFile(store.objectPath(item.id),'utf8'),'My exact original note.');
}));

test('unsupported content stops before the LLM and remains downloadable',()=>fixture(async dir=>{
  let modelCalls=0;const store=await new ArtifactStore(dir,{titles:artifactEnrichment({status:async()=>({configured:true}),generateText:async()=>{modelCalls++;return reply;}})}).init();
  const content=Buffer.from([0,1,2,3]);const item=await store.put(Readable.from([content]),{autoTitle:true},{filename:'binary.zip',mimeType:'application/zip'});await store.settled();
  assert.equal(modelCalls,0);assert.equal((await store.get(item.id)).summaryGeneration.status,'unavailable');assert.deepEqual(await readFile(store.objectPath(item.id)),content);
}));

test('background enrichment bounds parallel model work without losing queued artifacts',{timeout:3000},()=>fixture(async dir=>{
  let running=0,maximum=0,started=0,resolveTwo,resolveThree;const two=new Promise(r=>resolveTwo=r),three=new Promise(r=>resolveThree=r),release=[];
  const titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async()=>{
    running++;maximum=Math.max(maximum,running);started++;if(started===2)resolveTwo();if(started===3)resolveThree();
    return new Promise(resolve=>release.push(()=>{running--;resolve(reply);}));
  }});
  const store=await new ArtifactStore(dir,{titles}).init();await Promise.all([1,2,3].map(i=>store.text({autoTitle:true,text:'Evidence '+i})));
  await two;assert.equal(started,2);release.shift()();await three;while(release.length)release.shift()();await store.settled();
  assert.equal(maximum,2);assert.equal((await store.all()).filter(a=>a.summaryGeneration.status==='ready').length,3);
}));

test('summary rendering preserves evidence coverage and escapes model/source markup',()=>{
  const view=summaryView({id:'fixture',summary:'<script>unsafe()</script>',summaryGeneration:{status:'ready',basis:'metadata-only',partial:true}});
  assert.ok(!view.includes('<script>'));assert.ok(view.includes('&lt;script&gt;'));assert.match(view,/transcript unavailable/);
  const partial=summaryView({id:'fixture',summary:'Excerpt summary',summaryGeneration:{status:'ready',basis:'document',partial:true}});assert.match(partial,/partial source/);
});

test('unavailable extraction offers a summary retry',()=>{
 const html=summaryView({id:'saved-pdf',summaryGeneration:{status:'unavailable',reason:'pdf-too-large'}});
 assert.match(html,/data-analyze="saved-pdf"/);assert.match(html,/Retry summary/);
});

test('retrying analysis also retries empty topics while preserving selected links',()=>fixture(async dir=>{
 let calls=0;
 const store=await new ArtifactStore(dir,{titles:{generate:async()=>({summary:'Recovered text',summaryGeneration:{status:'ready'}})},suggestLinks:async()=>{calls++;return {suggestions:[{id:'new-topic',reason:'Evidence'}]};}}).init();
 const item=await store.text({text:'Evidence',nodeIds:['chosen'],autoSummary:false,autoTitle:false,autoSuggestTopics:false});
 await store.commit(items=>{items[item.id].summaryGeneration={status:'unavailable',reason:'pdf-too-large'};items[item.id].topicSuggestions={status:'ready',suggestions:[],reason:'No readable content'};return items[item.id];});
 const pending=await store.analyze(item.id);assert.equal(pending.topicSuggestions.status,'pending');await store.settled();
 const saved=await store.get(item.id);assert.equal(saved.summary,'Recovered text');assert.equal(calls,1);assert.equal(saved.topicSuggestions.suggestions[0].id,'new-topic');assert.deepEqual(saved.nodeIds,['chosen']);
 await store.analyze(item.id);await store.settled();assert.equal(calls,1);
}));

test('reopening recovers saved PDF size failures and empty suggestions without waiting for models',()=>fixture(async dir=>{
 const original=await new ArtifactStore(dir).init();
 const item=await original.put(Readable.from([Buffer.from('%PDF-fixture')]),{autoTitle:false,autoSummary:false},{filename:'source.pdf',mimeType:'application/pdf'});
 await original.commit(items=>{const a=items[item.id];a.summaryGeneration={status:'unavailable',reason:'pdf-too-large'};a.topicSuggestions={status:'ready',suggestions:[]};return a;});
 let release;const gate=new Promise(resolve=>release=resolve);let calls=0;
 const options={titles:{generate:async()=>{calls++;await gate;return {summary:'Recovered',summaryGeneration:{status:'ready'}};}},suggestLinks:async()=>({suggestions:[{id:'topic'}]})};
 const recovered=await new ArtifactStore(dir,options).init();assert.equal((await recovered.get(item.id)).summaryGeneration.status,'pending');
 release();await recovered.settled();assert.equal((await recovered.get(item.id)).summary,'Recovered');assert.equal((await recovered.get(item.id)).topicSuggestions.suggestions.length,1);
 const reopened=await new ArtifactStore(dir,options).init();await reopened.settled();assert.equal(calls,1);
 const html=summaryView({...item,size:64689013,summaryGeneration:{status:'unavailable',reason:'pdf-too-large'}});assert.match(html,/older PDF size limit/);assert.doesNotMatch(html,/exceeds the current/);
}));


test('completed summaries offer regeneration while pending summaries prevent duplicate requests',()=>{
 const item={id:'reviewed-import',summary:'Existing summary',summaryGeneration:{status:'ready',basis:'text'}};
 assert.match(summaryView(item),/data-analyze="reviewed-import"/);
 assert.match(summaryView(item),/Regenerate summary/);
 const pending=summaryView({...item,summaryGeneration:{status:'pending'}});
 assert.doesNotMatch(pending,/data-analyze/);assert.match(pending,/Existing summary/);
 assert.match(summaryView({id:'new'}),/Generate summary/);
});
