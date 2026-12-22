import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';
import {ImportReview,validateGlossary} from './service.mjs';
import {audioMime} from './media.mjs';
import {audioTranscriber,imageExtractor,glossaryCorrector} from './extraction.mjs';
import {importReviewRoutes} from './routes.mjs';
import {createApplication} from '../../lib/application.mjs';
import {request,response} from '../../test/http-fixture.mjs';
const png=()=>sharp({create:{width:100,height:60,channels:3,background:'#ff0000'}}).png().toBuffer();
async function fixture(t,overrides={}){const directory=await mkdtemp(join(tmpdir(),'atlas-import-'));t.after(()=>rm(directory,{recursive:true,force:true}));let calls=0,saved=[];const options={directory,extractImage:async()=>({text:'NV link document '+(++calls),model:'fixture'}),transcribe:{available:async()=>true,extract:async()=>({text:'Audio words',segments:[{start:0,end:3,text:'Audio words'}]})},correct:async()=>[{before:'NV link',after:'NVLink',reason:'Preferred term'}],saveArtifact:async input=>{saved.push(input);return {id:'saved-artifact'};},...overrides};return {s:await new ImportReview(options).init(),options,saved,calls:()=>calls};}
async function finish(s){await Promise.all([...s.jobs.values()]);}
test('large image upload extracts full-resolution pixels and saves only the compressed PDF',async t=>{
 const original=await sharp({create:{width:3000,height:3000,channels:3,background:'#eeeeee'}}).png({compressionLevel:0}).toBuffer();
 assert.ok(original.length>25*1024*1024&&original.length<32*1024*1024,'Exercise both the former 8 MB service and 25 MB HTTP caps');
 let extracted=false;
 const {s,saved,options}=await fixture(t,{extractImage:async(bytes,mime)=>{assert.deepEqual(bytes,original);assert.equal(mime,'image/png');const metadata=await sharp(bytes).metadata();assert.equal(metadata.width,3000);assert.equal(metadata.height,3000);extracted=true;return {text:'Full-resolution extracted text'};}});
 const d=await s.create(),path=`/api/import-review/${d.id}/files`;
 const app=createApplication({port:4173,handlers:[importReviewRoutes({ready:s})],assets:new Map(),readAsset:assert.fail,logError:assert.fail});
 const res=response();await app(request('POST',path,original,{'content-type':'image/png','x-file-name':'large.png'}),res);assert.equal(res.status,201);
 const f=res.json().files[0];assert.equal(f.inputSize,original.length);assert.ok(f.size<original.length/10);assert.deepEqual(await readFile(join(options.directory,f.id)),original);
 await s.run(d.id);await finish(s);assert.equal(extracted,true);assert.equal((await s.get(d.id)).files[0].text,'Full-resolution extracted text');
 // Extraction and preview do not commit an artifact or remove evidence needed for retry.
 assert.equal(saved.length,0);assert.deepEqual(await readFile(join(options.directory,f.id)),original);
 const preview=await s.previewPdf(d.id);assert.equal(preview.subarray(0,4).toString(),'%PDF');assert.ok(preview.length<original.length/10);
 await s.approve(d.id);assert.equal(saved.length,1);assert.equal(saved[0].text,'Full-resolution extracted text');
 assert.deepEqual(saved[0].attachments.map(f=>f.filename),['scanned-document.pdf','extraction-record.json']);
 assert.ok(saved[0].attachments[0].bytes.length<original.length/10);
 assert.deepEqual(await readdir(options.directory),['drafts.json'],'After commit, temporary originals and preview images must leave the synced import folder');
});
test('image and audio limits reject oversized uploads without changing saved draft pages',async t=>{
 const {s,options}=await fixture(t),d=await s.create();await s.add(d.id,await png(),'kept.png','image/png');
 const before=await s.get(d.id),files=(await readdir(options.directory)).sort();
 const app=createApplication({port:4173,handlers:[importReviewRoutes({ready:s})],assets:new Map(),readAsset:assert.fail,logError:assert.fail});
 for(const [mime,mb,message] of [['image/png',32,'Images are limited to 32 MB each.'],['audio/wav',25,'Audio clips are limited to 25 MB.']]){
  const oversized=Buffer.alloc(mb*1024*1024+1),res=response();
  await app(request('POST',`/api/import-review/${d.id}/files`,oversized,{'content-type':mime}),res);
  assert.equal(res.status,413);assert.equal(res.json().error,message);
  await assert.rejects(s.add(d.id,oversized,'too-large',mime),e=>e.status===413&&e.message===message);
  assert.deepEqual(await s.get(d.id),before);assert.deepEqual((await readdir(options.directory)).sort(),files);
 }
});
test('drafts preserve original pages, edited text, order and glossary; cache prevents repeated OCR',async t=>{
 const {s,saved,options,calls}=await fixture(t);const d=await s.create();await s.add(d.id,await png(),'first.png','image/png');await s.add(d.id,await png(),'second.png','image/png');assert.equal(saved.length,0);
 await s.glossary([{term:'NVLink',aliases:'NV link',meaning:'interconnect'}]);await s.run(d.id);await finish(s);assert.equal(calls(),2);await s.run(d.id);await finish(s);assert.equal(calls(),2);
 let draft=await s.get(d.id);await s.run(d.id,{mode:'correct'});await finish(s);assert.equal((await s.get(d.id)).files[0].changes[0].after,'NVLink');
 await s.edit(d.id,{fileId:draft.files[0].id,text:'NVLink corrected document'});await s.edit(d.id,{order:draft.files.map(f=>f.id).reverse(),title:'My scan'});
 const reopened=await new ImportReview(options).init();draft=await reopened.get(d.id);assert.equal(draft.files[1].rawText,'NV link document 1');assert.equal(draft.files[1].text,'NVLink corrected document');assert.equal((await reopened.list()).glossary[0].term,'NVLink');
 await reopened.approve(d.id);assert.equal(saved.length,1);assert.equal(saved[0].title,'My scan');assert.equal(saved[0].text,'NV link document 2\n\nNVLink corrected document');assert.equal(saved[0].attachments[0].bytes.subarray(0,4).toString(),'%PDF');assert.equal(saved[0].attachments[1].filename,'extraction-record.json');assert.equal(saved[0].attachments.length,2);await reopened.approve(d.id);assert.equal(saved.length,1);assert.equal((await reopened.list()).drafts.length,0);
});
test('processing rejects duplicate work and writes; failed pages can resume without repeating completed pages',async t=>{
 let unblock;const gate=new Promise(r=>unblock=r);let n=0;const {s}=await fixture(t,{extractImage:async()=>{n++;await gate;if(n===2)throw Error('private provider secret detail');return {text:'Page '+n};}});const d=await s.create();await s.add(d.id,await png(),'one.png','image/png');await s.add(d.id,await png(),'two.png','image/png');await s.run(d.id);
 await assert.rejects(s.run(d.id),/processing/);await assert.rejects(s.edit(d.id,{title:'lost'}),/processing/);await assert.rejects(s.discard(d.id),/processing/);await assert.rejects(s.removeFile(d.id,(await s.get(d.id)).files[0].id),/processing/);unblock();await finish(s);let value=await s.get(d.id);assert.equal(value.files[0].text,'Page 1');assert.equal(value.files[1].text,'');assert.doesNotMatch(value.error,/secret/);await assert.rejects(s.approve(d.id),/every source/);
 await s.run(d.id);await finish(s);assert.equal(n,3);assert.equal((await s.get(d.id)).files[1].text,'Page 3');
});
test('read-only graph, invalid media and bad page ordering cannot mutate an import',async t=>{
 let readOnly=false;const {s}=await fixture(t,{canWrite:async()=>!readOnly});const d=await s.create();await assert.rejects(s.add(d.id,Buffer.from('invalid'),'fake.png','image/png'),/decoded/);await assert.rejects(s.add(d.id,Buffer.from('invalid'),'fake.mp3','audio/mpeg'),/Unsupported/);await s.add(d.id,await png(),'one.png','image/png');await assert.rejects(s.edit(d.id,{order:[]}),/order/);readOnly=true;await assert.rejects(s.run(d.id),/read-only/);await assert.rejects(s.removeFile(d.id,(await s.get(d.id)).files[0].id),/read-only/);await assert.rejects(s.glossary([]),/read-only/);await assert.rejects(s.approve(d.id),/read-only/);assert.equal((await s.get(d.id)).files.length,1);assert.throws(()=>validateGlossary([{term:'x'}]),/entry/);
});
test('interrupted processing recovers as a resumable draft',async t=>{const {s,options}=await fixture(t);const d=await s.create();await s.change(state=>{state.drafts[d.id].status='working';});const recovered=await new ImportReview(options).init();assert.equal((await recovered.get(d.id)).status,'review');assert.match((await recovered.get(d.id)).error,/interrupted/);});
test('audio adapter uses only explicit key, timestamps, glossary prompt and sanitized errors',async()=>{
 let sent;const transcribe=audioTranscriber({readKey:async()=>'',fetchImpl:()=>assert.fail('must not bill')});await assert.rejects(transcribe.extract(Buffer.from('audio'),'audio/wav','test.wav',[]),/transcription key/);
 const configured=audioTranscriber({readKey:async()=>'private-key',fetchImpl:async(url,opts)=>{sent=opts;assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');return {ok:true,text:async()=>JSON.stringify({text:'NVLink',segments:[{start:0,end:2,text:'NVLink'}]})};}});const result=await configured.extract(Buffer.from('audio'),'audio/wav','test.wav',[{term:'NVLink'}]);assert.equal(sent.body.get('prompt'),'NVLink');assert.equal(sent.body.get('response_format'),'verbose_json');assert.equal(result.segments[0].start,0);assert.equal(sent.redirect,'error');
 assert.equal(sent.body.has('language'),false);
 const bad=audioTranscriber({readKey:async()=>'secret',fetchImpl:async()=>({ok:false,status:403,text:async()=>'secret body'})});await assert.rejects(bad.extract(Buffer.from('x'),'audio/wav','x.wav',[]),e=>!e.message.includes('secret')&&e.message.includes('403'));
});
test('LLM extraction is bounded and correction suggestions cannot introduce non-glossary terms',async()=>{
 let request;const extract=imageExtractor({generateText:async r=>(request=r,{text:'{"text":"NV link"}',model:'test'})});await extract(Buffer.from('img'),'image/png',[]);assert.equal(request.purpose,'import.extract');assert.equal(request.images.length,1);
 const correct=glossaryCorrector({generateText:async()=>({text:JSON.stringify({changes:[{before:'NV link',after:'NVLink',reason:'spelling'},{before:'NV link',after:'invented',reason:'bad'},{before:'absent',after:'NVLink',reason:'bad'}]})})});assert.equal((await correct('NV link',[{term:'NVLink'}])).length,1);
});

test('camera batches over 64 MB extract from original pixels but archive only compressed PDF',async t=>{
 const original=Buffer.concat([await sharp({create:{width:4000,height:3000,channels:3,background:'#eeeeee'}}).jpeg().toBuffer(),Buffer.alloc(4*1024*1024)]);
 let seen=0;const {s,saved,options}=await fixture(t,{extractImage:async(bytes,mime)=>{assert.deepEqual(bytes,original);assert.equal(mime,'image/jpeg');assert.equal((await sharp(bytes).metadata()).width,4000);seen++;return {text:'Reviewed page'};}});
 const d=await s.create();for(let i=0;i<17;i++)await s.add(d.id,original,`page-${i}.jpg`,'image/jpeg');
 const draft=await s.get(d.id);assert.ok(draft.files.reduce((n,f)=>n+f.inputSize,0)>64*1024*1024);assert.ok(draft.files.reduce((n,f)=>n+f.size,0)<4*1024*1024);
 const preview=await s.file(d.id,draft.files[0].id);assert.equal(preview.mimeType,'image/jpeg');assert.equal((await sharp(preview.bytes).metadata()).width,2400);
 await s.run(d.id);await finish(s);assert.equal(seen,17);await s.approve(d.id);
 assert.equal(saved[0].attachments.length,2);assert.ok(saved[0].attachments[0].bytes.length<4*1024*1024);
 assert.deepEqual(await readdir(options.directory),['drafts.json']);await s.approve(d.id);assert.equal(saved.length,1);
});
test('failed artifact save retains full-resolution inputs for retry',async t=>{
 const {s,options}=await fixture(t,{saveArtifact:async()=>{throw Error('disk full');}});const d=await s.create(),original=await png();await s.add(d.id,original,'page.png','image/png');const f=(await s.get(d.id)).files[0];await s.edit(d.id,{fileId:f.id,text:'reviewed'});
 await assert.rejects(s.approve(d.id),/disk full/);assert.deepEqual(await readFile(join(options.directory,f.id)),original);assert.ok((await s.file(d.id,f.id)).bytes.length);await s.discard(d.id);assert.deepEqual(await readdir(options.directory),['drafts.json']);
});
test('existing PNG drafts remain readable and preserve their original attachments',async t=>{
 const {s,saved,options}=await fixture(t),d=await s.create(),bytes=await png();await s.add(d.id,bytes,'legacy.png','image/png');const f=(await s.get(d.id)).files[0];await writeFile(join(options.directory,f.id+'.png'),bytes);await rm(join(options.directory,f.id+'.jpg'));await s.change(state=>{const old=state.drafts[d.id].files[0];delete old.compact;old.mimeType='image/png';old.text='Legacy text';});
 assert.equal((await s.file(d.id,f.id)).mimeType,'image/png');await s.approve(d.id);assert.equal(saved[0].attachments[1].filename,'legacy.png');assert.deepEqual(saved[0].attachments[1].bytes,bytes);
});
test('cleanup is optional, spans pages, requires explicit approval and invalidates when source edits change',async t=>{
 const {s,saved}=await fixture(t),d=await s.create(),paragraph='This duplicated paragraph contains at least forty characters of evidence.';
 for(let i=0;i<2;i++)await s.add(d.id,await png(),i+'.png','image/png');
 let draft=await s.get(d.id);for(const f of draft.files)await s.edit(d.id,{fileId:f.id,text:paragraph});
 await s.run(d.id,{mode:'cleanup'});await finish(s);draft=await s.get(d.id);assert.equal(draft.cleanup.duplicates,1);assert.equal(draft.files[1].text,paragraph);assert.equal(draft.cleanedText,undefined);
 await s.edit(d.id,{cleanupAction:'discard'});assert.equal((await s.get(d.id)).cleanup,undefined);
 await s.run(d.id,{mode:'cleanup'});await finish(s);await s.edit(d.id,{fileId:draft.files[0].id,text:paragraph+' extra'});await assert.rejects(s.edit(d.id,{cleanupAction:'apply'}),/Text changed/);
 await s.edit(d.id,{fileId:draft.files[0].id,text:paragraph});await s.run(d.id,{mode:'cleanup'});await finish(s);await s.edit(d.id,{cleanupAction:'apply'});await s.approve(d.id);assert.equal(saved[0].text,paragraph);assert.ok(saved[0].attachments.some(a=>a.filename==='cleanup-record.json'));assert.equal((await s.get(d.id)).files[1].text,paragraph);
});
test('draft PDF preview uses compressed pages without creating an artifact',async t=>{const {s,saved}=await fixture(t);const d=await s.create();await s.add(d.id,await png(),'one.png','image/png');await s.add(d.id,await png(),'two.png','image/png');const pdf=await s.previewPdf(d.id);assert.equal(pdf.subarray(0,4).toString(),'%PDF');assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,2);assert.equal(await s.previewPdf(d.id),pdf);assert.equal(saved.length,0);assert.equal((await s.get(d.id)).artifactId,undefined);});
test('cleanup timeout is identified as cleanup and retains combined draft text',async t=>{const {s}=await fixture(t,{clean:async()=>{throw Object.assign(Error('private detail'),{code:'provider-timeout'});}});const d=await s.create();await s.add(d.id,await png(),'one.png','image/png');const f=(await s.get(d.id)).files[0];await s.edit(d.id,{fileId:f.id,text:'Saved extracted text'});await s.run(d.id,{mode:'cleanup'});await finish(s);const result=await s.get(d.id);assert.match(result.error,/Cleanup timed out/);assert.doesNotMatch(result.error,/private detail/);assert.equal(result.errorCode,'provider-timeout');assert.equal(result.files[0].text,'Saved extracted text');});
test('remove and reorder draft pages preserve other extracted text and update PDF without creating an artifact',async t=>{
 const {s,saved,options}=await fixture(t),d=await s.create();for(const name of ['one.png','two.png','three.png'])await s.add(d.id,await png(),name,'image/png');await s.run(d.id);await finish(s);const files=(await s.get(d.id)).files;await s.previewPdf(d.id);
 await s.edit(d.id,{order:[files[2].id,files[0].id,files[1].id]});await s.edit(d.id,{reviewText:'combined draft'});const updated=await s.removeFile(d.id,files[0].id);assert.deepEqual(updated.files.map(f=>f.id),[files[2].id,files[1].id]);assert.deepEqual(updated.files.map(f=>f.text),[files[2].text,files[1].text]);assert.equal(updated.cleanedText,undefined);assert.equal(saved.length,0);await assert.rejects(readFile(join(options.directory,files[0].id)),{code:'ENOENT'});await assert.rejects(readFile(join(options.directory,files[0].id+'.jpg')),{code:'ENOENT'});const pdf=await s.previewPdf(d.id);assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,2);
 for(const f of updated.files)await s.removeFile(d.id,f.id);assert.equal((await s.get(d.id)).files.length,0);await assert.rejects(s.approve(d.id),/every source/);
});


test('closing import review drains artifact approval before releasing ownership and refuses new work',async t=>{
 let enter,release;
 const entered=new Promise(r=>enter=r),gate=new Promise(r=>release=r);
 const {s,options}=await fixture(t,{saveArtifact:async()=>{enter();await gate;return {id:'durable-artifact'};}});
 const d=await s.create();await s.add(d.id,await png(),'page.png','image/png');const f=(await s.get(d.id)).files[0];await s.edit(d.id,{fileId:f.id,text:'Reviewed evidence'});
 const approval=s.approve(d.id);await entered;
 let closed=false;const closing=s.close().then(()=>{closed=true;});
 try{await new Promise(r=>setImmediate(r));assert.equal(closed,false,'shutdown must wait for artifact persistence');assert.equal(s.busy(),true);await assert.rejects(s.create(),/closing/);}
 finally{release();await approval;await closing;}
 const saved=JSON.parse(await readFile(join(options.directory,'drafts.json'),'utf8'));assert.equal(saved.drafts[d.id].artifactId,'durable-artifact');assert.equal(s.busy(),false);
});
test('reading import configuration does not expose mutable stored glossary references',async t=>{
 const {s}=await fixture(t);await s.glossary([{term:'NVLink',aliases:'NV link',meaning:'interconnect'}]);
 const state=await s.list();state.glossary[0].term='Unpersisted edit';state.glossary.push({term:'Injected'});
 assert.deepEqual((await s.list()).glossary,[{term:'NVLink',aliases:'NV link',meaning:'interconnect'}]);
});
