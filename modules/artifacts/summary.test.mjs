import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {Worker} from 'node:worker_threads';
import {ArtifactStore} from './store.mjs';
import {artifactEnrichment} from './enrichment.mjs';
import {extractArtifact} from './extract.mjs';
import {captureYouTube,youtubeVideoId} from './youtube.mjs';
import {summaryView} from '../../dist/artifacts/summary.js';

async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-summary-'));try{await run(dir);}finally{await rm(dir,{recursive:true,force:true});}}
const reply={text:JSON.stringify({title:'Evidence about inference',summary:'The saved source explains inference tradeoffs and the role of memory bandwidth.'}),model:'test-small',provider:'test'};

test('summary is saved with title in one call, manual title survives, original bytes remain immutable',()=>fixture(async dir=>{
  let calls=0;const llm={status:async()=>({configured:true}),generateText:async request=>{calls++;assert.ok(request.jsonSchema);return reply;}};
  const store=await new ArtifactStore(dir,{titles:artifactEnrichment(llm)}).init();
  const item=await store.text({title:'Keep my title',text:'Memory bandwidth limits inference throughput.',nodeIds:['infra']});assert.equal(item.summaryGeneration.status,'pending');await store.settled();
  const saved=await store.get(item.id);assert.equal(calls,1);assert.equal(saved.title,'Keep my title');assert.equal(saved.summaryGeneration.status,'ready');assert.match(saved.summary,/inference/);assert.deepEqual(saved.nodeIds,['infra']);
  assert.equal(await readFile(store.objectPath(item.id),'utf8'),'Memory bandwidth limits inference throughput.');
  const reopened=await new ArtifactStore(dir).init();assert.equal((await reopened.get(item.id)).summary,saved.summary);
}));

test('quota errors are visible/retryable without recapturing; raw media is deferred',()=>fixture(async dir=>{
  let failed=true;const llm={status:async()=>({configured:true}),generateText:async()=>{if(failed)throw Object.assign(Error('quota'),{code:'credit_balance_exhausted'});return reply;}};
  const store=await new ArtifactStore(dir,{titles:artifactEnrichment(llm)}).init();
  const item=await store.text({autoTitle:true,text:'Readable evidence'});await store.settled();
  const error=await store.get(item.id);assert.equal(error.summaryGeneration.reason,'credit_balance_exhausted');assert.match(summaryView(error),/credits/);
  failed=false;await store.analyze(item.id);await store.settled();assert.equal((await store.get(item.id)).summaryGeneration.status,'ready');
  await assert.rejects(store.put(Readable.from(['not uploaded']),{title:'Deferred'},{mimeType:'video/mp4',filename:'video.mp4'}),e=>e.status===415);assert.equal((await store.all()).length,1);
}));

test('YouTube snapshot preserves transcripts offline and distinguishes missing transcripts',()=>fixture(async dir=>{
  assert.equal(youtubeVideoId('https://youtu.be/aircAruvnKk?t=4'),'aircAruvnKk');assert.equal(youtubeVideoId('https://evil.test/watch?v=aircAruvnKk'),null);
  const capture=async()=>({stream:Readable.from([JSON.stringify({title:'Neural networks',author_name:'Author'})])});
  const result=await captureYouTube('https://youtu.be/aircAruvnKk',{capture,transcript:async()=>({videoDetails:{description:'An explanation of networks'},segments:[{text:'Neural networks learn weights from examples.',offset:0,duration:3,lang:'en'}]})});
  const store=await new ArtifactStore(dir).init();const item=await store.put(result.stream,{},{mimeType:result.mimeType,filename:result.filename,source:{type:'url',captureMethod:'youtube'}});
  const context=await extractArtifact(item,store.objectPath(item.id));assert.equal(context.basis,'transcript');assert.match(context.text,/learn weights/);
  const missing=await captureYouTube('https://youtu.be/aircAruvnKk',{capture,transcript:async()=>{throw Error('No captions');}});
  const noTranscript=await store.put(missing.stream,{},{mimeType:missing.mimeType,filename:missing.filename,source:{type:'url',captureMethod:'youtube'}});
  const unavailable=await extractArtifact(noTranscript,store.objectPath(noTranscript.id));assert.equal(unavailable.reason,'transcript-unavailable');
}));

test('long sources are marked partial and PDFs extract real text without external fetching',()=>fixture(async dir=>{
  const titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async request=>{assert.equal(JSON.parse(request.input).partial,true);return reply;}});
  const store=await new ArtifactStore(dir,{titles}).init();const item=await store.text({autoTitle:true,text:'Evidence '.repeat(10000)});await store.settled();assert.equal((await store.get(item.id)).summaryGeneration.partial,true);
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',null,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const stream='BT /F1 14 Tf 20 300 Td (Offline PDF evidence about inference) Tj ET';objects[3]=`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`;
  let pdf='%PDF-1.4\n';const offsets=[0];objects.forEach((object,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${object}\nendobj\n`;});const xref=Buffer.byteLength(pdf);pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const path=join(dir,'fixture.pdf');await writeFile(path,pdf);const extracted=await extractArtifact({source:{captureMethod:'chrome-print'},mimeType:'application/pdf',size:Buffer.byteLength(pdf)},path);assert.equal(extracted.pagesRead,extracted.pages);assert.match(extracted.sourceCoverage,/Snapshot/);assert.match(extracted.text,/Offline PDF evidence/,JSON.stringify(extracted));assert.equal(extracted.pages,1);
  // Unlike extractArtifact (which terminates on result), let cleanup finish to
  // catch post-message worker errors that can race the successful result.
  await new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./pdf-worker.mjs',import.meta.url),{workerData:{path},execArgv:[]});
    worker.on('error',reject);worker.on('exit',code=>code===0?resolve():reject(Error('PDF worker exit '+code)));
  });
}));

test('summary allocates space to transcript text instead of raw media, retains the closing, and marks excerpts',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init();
 const base=await store.text({title:'Talk',text:'Event page. '.repeat(3000),autoSummary:false});
 const video=await store.addSupplement(base.id,Readable.from(['raw bytes']),{filename:'video.mp4',mimeType:'video/mp4'});
 const key=video.source.attachments[0].key;
 let last,call;
 const titles=artifactEnrichment({status:async()=>({configured:true}),generateText:async request=>{call=JSON.parse(request.input);return reply;}});
 for(const size of [46882,96000]){
  if(last)await store.removeSupplement(base.id,last);
  const text='开场'+'讲'.repeat(size-4)+'再见';
  const saved=await store.addSupplement(base.id,Readable.from([text]),{filename:'Mandarin transcript.txt',mimeType:'text/plain'},{mediaKey:key,language:'zh'});
  last=saved.source.attachments.at(-1).key;
  const result=await titles.generate(saved,store.objectPath(base.id)),info=result.summaryGeneration;
  assert.equal(info.status,'ready');assert.equal(info.transcriptChars,size);
  assert.ok(call.content.length<=48000);assert.match(call.content,/Event page/);
  assert.match(call.content,/开场/);assert.match(call.content,/再见$/);assert.doesNotMatch(call.content,/raw bytes/);
  assert.ok(info.inputTruncated); // the event page was shortened in both cases
  if(size<48000){
   assert.ok(call.content.includes(text));assert.equal(info.includedTranscriptChars,size);
   assert.match(summaryView({...saved,summaryGeneration:info}),/46,882 of 46,882/);
  }else{
   assert.ok(info.includedTranscriptChars<size);assert.match(call.content,/omitted from summary input/);
   assert.match(summaryView({...saved,summaryGeneration:info}),/excerpts/);
  }
 }
 await store.settled();
}));
