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
  const partial=summaryView({id:'fixture',summary:'Excerpt summary',summaryGeneration:{status:'ready',basis:'document',partial:true}});assert.match(partial,/partial input/);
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

test('one enrichment request produces separate full and short summaries, a manual edit invalidates the short one',()=>fixture(async dir=>{
 const calls=[],shortSummary='Cache reuse cuts time to first token.',summary='The evaluation compares two servers. Prefix caching cuts latency on repeated inputs.';
 const titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async request=>{
  calls.push(request);return {...reply,text:JSON.stringify({title:'Cache test',summary,shortSummary,eventDate:null})};
 }});
 const store=await new ArtifactStore(dir,{titles}).init();
 const {id}=await store.text({text:'Cache reuse in the benchmark.',autoTitle:true});
 await store.settled();
 assert.equal(calls.length,1);
 assert.ok(calls[0].jsonSchema.required.includes('shortSummary'));
 const restored=await new ArtifactStore(dir).init();
 const saved=await restored.get(id);
 assert.equal(saved.summary,summary);assert.equal(saved.shortSummary,shortSummary);
 assert.equal(saved.agentSummaries,undefined);
 await restored.update(id,{summary:'Manual correction.'});
 const edited=await restored.get(id);
 assert.equal(edited.shortSummary,undefined);
 assert.equal(edited.agentSummaries.brief,'Manual correction.');
}));

test('overlong generated short summaries fall back locally while retaining the full summary',()=>fixture(async dir=>{
 const titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async()=>({...reply,text:JSON.stringify({title:'Test',summary:'Useful summary.',shortSummary:'x'.repeat(101)})})});
 const store=await new ArtifactStore(dir,{titles}).init();
 const {id}=await store.text({text:'Example.',autoTitle:true});await store.settled();
 const saved=await store.get(id);
 assert.equal(saved.summary,'Useful summary.');assert.equal(saved.shortSummary,undefined);
 assert.equal(saved.agentSummaries.brief,'Useful summary.');
}));

test('the first summary saves a visible arXiv date even when the model omits it, without browsing again',()=>fixture(async dir=>{
 const {default:PDFDocument}=await import('pdfkit');
 const pdf=new PDFDocument(),bytes=[];
 const complete=new Promise(resolve=>{pdf.on('data',b=>bytes.push(b));pdf.on('end',resolve);});
 pdf.text('Online scheduling methods').text('arXiv:2306.12345v1 [cs.LG] 7 Jun 2023');
 pdf.addPage().text('Training uses a wall-clock publication timestamp updated on 2022-11-10.');
 pdf.end();await complete;
 let request,research=0,calls=0;
 const titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async r=>{
  request=JSON.parse(r.input);calls++;
  return {...reply,text:JSON.stringify({title:'Methods',summary:'Scheduling methods.',shortSummary:'Scheduling methods.',eventDate:null})};
 }},{researchDate:async()=>{research++;return null;}});
 const store=await new ArtifactStore(dir,{titles}).init();
 const item=await store.put(Readable.from([Buffer.concat(bytes)]),{autoTitle:true},{filename:'paper.pdf',mimeType:'application/pdf',
  source:{type:'url',originalUrl:'https://arxiv.org/pdf/2306.12345',captureMethod:'arxiv-pdf'}});
 await store.settled();
 const saved=await store.get(item.id);
 assert.equal(calls,1);assert.equal(research,0);
 assert.equal(saved.summaryGeneration.status,'ready');
 assert.equal(request.paperPublication.value,'2023-06-07');
 assert.deepEqual(saved.eventDate,request.paperPublication);
 assert.equal(saved.eventDate.precision,'day');assert.equal(saved.eventDate.basis,'publication');
 assert.equal(saved.eventDate.method,'source');assert.match(saved.eventDate.evidence,/2306.12345v1/);
}));

test('only the first summary and explicit Estimate Date can request date research',()=>fixture(async dir=>{
 const roles=[],requests=[];
 let lookups=0;
 const titles=artifactEnrichment({
  status:async()=>({configured:true}),
  generateText:async request=>{
   requests.push(request);
   return {...reply,text:JSON.stringify({...JSON.parse(reply.text),eventDate:null})};
  }
 },{
  runTask:(meta,run)=>{roles.push(meta.role);return run();},
  researchDate:async()=>{lookups++;return null;}
 });
 const store=await new ArtifactStore(dir,{titles}).init();
 const {id}=await store.text({text:'Undated evidence',title:'Title'});
 await store.settled();
 assert.equal(lookups,1);
 assert.ok(requests[0].jsonSchema.properties.eventDate);
 const before=await store.inspect(id);
 const reopened=await new ArtifactStore(dir,{titles}).init();
 await reopened.settled();
 assert.deepEqual(roles,['summary']);
 await reopened.analyze(id);await reopened.settled();
 assert.equal(lookups,1);
 assert.equal(requests[1].jsonSchema.properties.eventDate,undefined);
 assert.doesNotMatch(requests[1].instructions,/eventDate/);
 assert.deepEqual((await reopened.inspect(id)).eventDateGeneration,before.eventDateGeneration);
 await reopened.estimateDate(id);
 assert.equal(lookups,2);
 assert.deepEqual(roles,['summary','summary','dates']);
 assert.ok(requests[2].jsonSchema.properties.eventDate);
}));
