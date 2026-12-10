import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {Readable} from 'node:stream';import {ArtifactStore} from './store.mjs';import {artifactEnrichment} from './enrichment.mjs';
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-date-'));try{await run(dir);}finally{await rm(dir,{recursive:true,force:true});}}
test('explicit date estimation uses saved evidence and changes only date metadata',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init();const original=await store.text({title:'Workplace post',text:'Post publication: November 17 at 9:00am. Author: Example. Comment: useful.',nodeIds:['topic']});await store.settled();await store.update(original.id,{summary:'Saved summary'});
 await store.commit(items=>{items[original.id].source.originalUrl='https://example.workplace.com/post/123';items[original.id].source.documentMetadata={author:'Example'};items[original.id].createdAt='2026-11-20T00:00:00Z';return null;});
 let request;store.titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async r=>{request=r;return {text:JSON.stringify({eventDate:{value:'2026-11-17',basis:'publication',evidence:'November 17; year inferred from capture year'}}),model:'fixture'};}});
 const before=await store.get(original.id),after=await store.estimateDate(original.id),input=JSON.parse(request.input);
 assert.equal(input.savedSummary,'Saved summary');assert.equal(input.documentMetadata.author,'Example');assert.match(input.content,/Comment: useful/);assert.equal(input.sourceDateContext.currentYearAtCapture,2026);assert.deepEqual(request.jsonSchema.required,['eventDate']);
 assert.equal(after.eventDate.value,'2026-11-17');assert.equal(after.eventDate.estimated,true);for(const field of ['title','summary','source','sha256','contentKey','nodeIds','createdAt'])assert.deepEqual(after[field],before[field]);
 await assert.rejects(store.estimateDate(original.id),/already has/);
}));
test('unknown dates remain unknown and concurrent manual edits win',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init(),item=await store.text({title:'No date',text:'Undated evidence'});await store.settled();store.titles={estimateDate:async()=>null};assert.equal((await store.estimateDate(item.id)).eventDate,undefined);
 let release;store.titles={estimateDate:()=>new Promise(r=>release=r)};const pending=store.estimateDate(item.id);while(!release)await new Promise(r=>setImmediate(r));assert.equal(store.isBusy(),true);await store.update(item.id,{eventDate:{value:'2024'}});release({value:'2025'});await assert.rejects(pending,/changed/);assert.equal((await store.get(item.id)).eventDate.value,'2024');
}));

 test('screenshot estimation supplies image and original capture anchor to the LLM',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init();
 const {default:sharp}=await import('sharp');const image=await sharp({create:{width:12,height:8,channels:3,background:'white'}}).png().toBuffer();
 const item=await store.put(Readable.from([image]),{title:'Screenshot'},{mimeType:'image/png',filename:'capture.png',source:{type:'upload',captureMethod:'chrome-screenshot'}});await store.settled();
 await store.commit(items=>{items[item.id].createdAt='2026-11-20T08:00:00Z';return null;});
 let request;store.titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async r=>{request=r;return {text:JSON.stringify({eventDate:{value:'2026-11-20T05:00:00Z',basis:'publication',evidence:'3 hr ago, approximately three hours before capture at 08:00 UTC'}})};}});
 const result=await store.estimateDate(item.id);assert.match(request.images[0],/^data:image\/webp;base64,/);const context=JSON.parse(request.input).relativeDateContext;assert.equal(context.capturedAt,'2026-11-20T08:00:00.000Z');assert.match(context.rule,/never before the current/);assert.equal(result.eventDate.value,'2026-11-20T05:00:00Z');assert.equal(result.eventDate.estimated,true);
}));
 test('relative timestamps follow latest refetch rather than original ingestion',async()=>{
 const {relativeDateContext}=await import('./source-date.mjs');assert.equal(relativeDateContext({createdAt:'2020-01-01T00:00:00Z',source:{refetchedAt:'2026-11-20T08:00:00Z'}}).capturedAt,'2026-11-20T08:00:00.000Z');assert.equal(relativeDateContext({}),null);
 });

test('parallel summary and date jobs preserve the date regardless of completion order',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init(),item=await store.text({title:'Source',text:'Published Nov 17, 2026'});await store.settled();
 let finishSummary,finishDate;
 store.titles={generate:()=>new Promise(r=>finishSummary=r),estimateDate:()=>new Promise(r=>finishDate=r)};
 await store.analyze(item.id);const estimation=store.estimateDate(item.id);while(!finishSummary||!finishDate)await new Promise(r=>setImmediate(r));
 finishDate({value:'2026-11-17',basis:'publication',evidence:'Post metadata'});await estimation;
 finishSummary({summary:'Updated summary',summaryGeneration:{status:'ready'},eventDate:null});await store.settled();let saved=await store.get(item.id);assert.equal(saved.eventDate.value,'2026-11-17');assert.equal(saved.summary,'Updated summary');
 store.titles={generate:async()=>({summary:'Another summary',summaryGeneration:{status:'ready'},eventDate:{value:'2025'}})};await store.analyze(item.id);await store.settled();assert.equal((await store.get(item.id)).eventDate.value,'2026-11-17');
 await store.update(item.id,{eventDate:null});store.titles={generate:()=>new Promise(r=>finishSummary=r),estimateDate:()=>new Promise(r=>finishDate=r)};finishSummary=null;finishDate=null;
 await store.analyze(item.id);const other=store.estimateDate(item.id);while(!finishSummary||!finishDate)await new Promise(r=>setImmediate(r));finishSummary({summary:'Finished first',summaryGeneration:{status:'ready'},eventDate:null});while(store.activeJobs.size)await new Promise(r=>setImmediate(r));finishDate({value:'2026-11-17'});await other;assert.equal((await store.get(item.id)).eventDate.value,'2026-11-17');
}));
test('date metadata at end of a long Workplace body is promoted ahead of the truncated excerpt',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init();const item=await store.text({title:'Post',text:'Long body '.repeat(6000)+'\nPost API creation time: 2026-11-17T09:00:00-08:00'});await store.settled();let request;
 store.titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async r=>{request=r;return{text:JSON.stringify({title:'Post',summary:'Summary',eventDate:null})};}});
 await store.analyze(item.id);await store.settled();const input=JSON.parse(request.input);assert.ok(!input.content.includes('Post API creation'));assert.ok(input.sourceDateEvidence.some(e=>e.excerpt.includes('2026-11-17T09:00:00-08:00')));assert.match(request.instructions,/POST is its publication date/);
}));

test('explicit post metadata supplies publication date while document creation does not',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init(),item=await store.text({title:'Source',text:'No date in body'});await store.settled();
 const llm={status:async()=>({configured:true}),generateText:async()=>({text:JSON.stringify({title:'Source',summary:'Summary',eventDate:null})})},service=artifactEnrichment(llm);
 const post=await service.generate({...item,source:{documentMetadata:{resourceType:'post',createdAt:'2026-11-17T09:00:00Z'}}},store.objectPath(item.id));assert.equal(post.eventDate.value,'2026-11-17T09:00:00Z');assert.equal(post.eventDate.basis,'publication');
 const doc=await service.generate({...item,source:{documentMetadata:{resourceType:'document',createdAt:'2026-11-17T09:00:00Z'}}},store.objectPath(item.id));assert.equal(doc.eventDate,null);
}));
test('release research is fallback only for unknown dates, not a replacement for direct coarse dates',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init();const item=await store.text({title:'SDK guide',text:'SDK version 3.2 documentation. No article date.'});await store.settled();
 let extracted=null,options,calls=0;
 const titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async()=>({text:JSON.stringify({eventDate:extracted})})},{researchDate:async(_,o)=>{options=o;calls++;return null;}});
 await titles.estimateDate(item,store.objectPath(item.id));assert.equal(options.allowVersionFallback,true);
 extracted={value:'2025',basis:'publication',evidence:'Published 2025'};const coarse=await titles.estimateDate(item,store.objectPath(item.id));assert.equal(options.allowVersionFallback,false);assert.equal(coarse.value,'2025');
 extracted={value:'2025-04-12',basis:'publication',evidence:'Published April 12, 2025'};await titles.estimateDate(item,store.objectPath(item.id));assert.equal(calls,2);
}));
test('RedNote media publication evidence survives storage and reaches the date estimator',()=>fixture(async dir=>{
 const {customCapture}=await import('./custom-capture.mjs');
 const store=await new ArtifactStore(dir).init();
 const text='Post publication label: Nov 6 湖北\nPost published time (note.time): 2026-11-06T09:49:17.000Z\n\nVideo description';
 const item=await customCapture(store,{url:'https://www.rednote.com/discovery/item/6aeda29d000000000902e08a?apptime=1796236115',title:'Video',text,mode:'rednote-media',files:[{url:'https://sns-v11.rednotecdn.com/video.mp4',kind:'video'}]},{capture:async()=>({mimeType:'video/mp4',stream:Readable.from([Buffer.from('\0\0\0\x18ftypisomfixture')])})});
 await store.settled();
 store.titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async request=>{
  const input=JSON.parse(request.input);
  assert.match(input.content,/Post publication label: Nov 6 湖北/);
  assert.match(JSON.stringify(input.sourceDateEvidence),/2026-11-06T09:49:17.000Z/);
  assert.ok(input.sourceDateContext);
  return {text:JSON.stringify({eventDate:{value:'2026-11-06T09:49:17.000Z',basis:'publication',evidence:'Post published time (note.time)'}})};
 }});
 const result=await store.estimateDate(item.id);assert.equal(result.eventDate.value,'2026-11-06T09:49:17.000Z');assert.equal(result.source.attachments.length,1);
}));
test('existing RedNote capture can use original evidence from another active capture of the same post',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init(),url='https://www.rednote.com/discovery/item/6aeda29d000000000902e08a';
 const target=await store.text({title:'Video',text:'Hashtags only'}),prior=await store.text({title:'Printed page',text:'Post publication label: Nov 6 湖北\nComments: Nov 17'}),other=await store.text({title:'Other post',text:'Published Nov 20'}),trashed=await store.text({title:'Discarded capture',text:'Published Nov 21'});
 await store.settled();await store.commit(items=>{for(const a of [target,prior,trashed])items[a.id].source.originalUrl=url+'?share='+a.id;items[other.id].source.originalUrl='https://www.rednote.com/discovery/item/aaaaaaaaaaaaaaaaaaaaaaaa';items[prior.id].createdAt='2026-12-04T00:00:00Z';items[prior.id].eventDate={value:'2020-01-01'};});await store.remove(trashed.id);
 store.titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async request=>{
  const evidence=JSON.parse(request.input).relatedPublicationEvidence;assert.equal(evidence.length,1);assert.equal(evidence[0].artifactId,prior.id);assert.match(evidence[0].content,/Nov 6/);assert.equal(evidence[0].sourceDateContext.currentYearAtCapture,2026);assert.ok(!JSON.stringify(evidence).includes('2020-01-01'),'previous inferred date is not evidence');
  return {text:JSON.stringify({eventDate:{value:'2026-11-06',basis:'publication',evidence:'Nov 6 in saved capture '+prior.id+'; year inferred from capture'}})};
 }});
 const before=await store.get(target.id),result=await store.estimateDate(target.id);assert.equal(result.eventDate.value,'2026-11-06');assert.deepEqual(result.source,before.source);assert.equal(result.sha256,before.sha256);assert.equal((await store.get(prior.id)).eventDate.value,'2020-01-01');
}));
test('removing supporting capture while estimating rejects stale evidence',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init();const target=await store.text({text:'Video'}),prior=await store.text({text:'Nov 6'});await store.settled();await store.commit(items=>{for(const a of [target,prior])items[a.id].source.originalUrl='https://www.rednote.com/explore/6aeda29d000000000902e08a';});
 let finish;store.titles={estimateDate:async(_,__,options)=>{assert.equal(options.relatedCaptures.length,1);return new Promise(r=>finish=r);}};const pending=store.estimateDate(target.id);while(!finish)await new Promise(r=>setImmediate(r));await store.remove(prior.id);finish({value:'2026-11-06'});await assert.rejects(pending,/evidence changed/);assert.ok(!(await store.get(target.id)).eventDate);
}));
