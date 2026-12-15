import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,truncate} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';import sharp from 'sharp';
import {extractArtifact,extractSingle} from './extract.mjs';import {artifactEnrichment} from './enrichment.mjs';
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-summary-images-'));try{await run(dir);}finally{await rm(dir,{recursive:true,force:true});}}
test('post plus two captured photos and two supplemental screenshots all reach the model without false OCR gaps',()=>fixture(async dir=>{
 const bytes=await sharp({create:{width:40,height:25,channels:3,background:'#3488aa'}}).png().toBuffer();
 const raw=JSON.stringify({schema:'atlas.x.v1',data:{text:'Claims about a chip.',created_at:'2026-12-09T12:00:00Z'}}),path=join(dir,'post');await writeFile(path,raw);
 const attachments=[];for(let i=0;i<4;i++){await writeFile(join(dir,'image'+i),bytes);attachments.push({key:'image'+i,filename:'image'+i+'.png',mimeType:'image/png',size:bytes.length,...(i<2?{mediaKey:'media'+i}:{supplemental:true})});}
 const item={title:'Chip claims',summary:'The attached screenshots were not text-extracted.',filename:'post.json',mimeType:'application/json',size:Buffer.byteLength(raw),source:{type:'upload',attachments}};
 let request;const imageRequests=[];const enrichment=artifactEnrichment({status:async()=>({configured:true}),generateText:async r=>{if(r.purpose==='artifact.read-images'){imageRequests.push(r);return {text:JSON.stringify({pages:JSON.parse(r.input).pages.map(p=>({...p,text:'Chip measurements from '+p.filename,visualDescription:'Comparison chart',status:'read',limitations:''}))})};}request=r;return {text:JSON.stringify({title:'Chip claims',summary:'The images compare chip performance.',eventDate:null})};}});
 const result=await enrichment.generate(item,path),input=JSON.parse(request.input);
 assert.equal(request.images.length,0);assert.equal(imageRequests.length,2);assert.equal(input.imageReadings.length,4);assert.match(input.imageReadings[3].content,/image3/);assert.equal(input.imageCount,4);assert.equal(input.partial,false);assert.equal(input.savedSummary,undefined);assert.doesNotMatch(input.content,/No text extracted/);assert.ok(input.imageEvidence.every(e=>e.status==='provided'));assert.equal(result.summaryGeneration.imageCount,4);
 assert.equal(await readFile(path,'utf8'),raw);assert.deepEqual(await readFile(join(dir,'image3')),bytes);
}));
test('large screenshots use bounded visual copies without altering originals; actual size beats stale metadata',()=>fixture(async dir=>{
 const path=join(dir,'image');const png=await sharp({create:{width:3200,height:2400,channels:3,background:'white'}}).png().toBuffer();
 const bytes=Buffer.concat([png,Buffer.alloc(5*1024*1024)]);await writeFile(path,bytes);
 const item={filename:'large.png',mimeType:'image/png',size:1},result=await extractSingle(item,path);
 assert.equal(result.images.length,1);const normalized=Buffer.from(result.images[0].split(',')[1],'base64'),metadata=await sharp(normalized).metadata();assert.equal(metadata.width,2048);assert.equal(metadata.height,1536);assert.ok(normalized.length<4*1024*1024);assert.deepEqual(await readFile(path),bytes);
 await truncate(path,33*1024*1024);assert.equal((await extractSingle(item,path)).reason,'image-too-large');
}));
test('missing, corrupt and excess images report exact coverage while retaining readable evidence',()=>fixture(async dir=>{
 const path=join(dir,'text');await writeFile(path,'Saved evidence');const bytes=await sharp({create:{width:10,height:10,channels:3,background:'red'}}).png().toBuffer();
 const attachments=[{key:'missing',filename:'missing.png',mimeType:'image/png',size:10}];
 await writeFile(join(dir,'corrupt'),'not an image');attachments.push({key:'corrupt',filename:'corrupt.png',mimeType:'image/png',size:12});
 for(let i=0;i<5;i++){await writeFile(join(dir,'i'+i),bytes);attachments.push({key:'i'+i,filename:'i'+i+'.png',mimeType:'image/png',size:bytes.length});}
 const result=await extractArtifact({mimeType:'text/plain',filename:'text',size:14,source:{attachments}},path);
 assert.equal(result.text,'Saved evidence');assert.equal(result.images.length,4);assert.equal(result.partial,true);assert.deepEqual(result.imageEvidence.map(i=>i.status),['unavailable','unavailable','provided','provided','provided','provided','omitted']);
}));

test('all six saved pages reach summary synthesis in order through bounded vision batches',()=>fixture(async dir=>{
 const path=join(dir,'post'),raw='A caption without the article text.';await writeFile(path,raw);
 const bytes=await sharp({create:{width:10,height:10,channels:3,background:'white'}}).png().toBuffer(),attachments=[];
 for(let i=0;i<6;i++){await writeFile(join(dir,'page'+i),bytes);attachments.push({key:'page'+i,filename:'page'+i+'.png',mimeType:'image/png',size:bytes.length,mediaKey:'media'+i});}
 let running=0,peak=0,reads=0,synthesis;
 const result=await artifactEnrichment({status:async()=>({configured:true}),generateText:async r=>{
  if(r.purpose==='artifact.read-images'){
   reads++;peak=Math.max(peak,++running);assert.equal(r.images.length,2);
   await new Promise(resolve=>setTimeout(resolve,5));running--;
   return {text:JSON.stringify({pages:JSON.parse(r.input).pages.toReversed().map(p=>({index:p.index,text:'Evidence for page '+p.index,visualDescription:'',status:'read',limitations:''}))})};
  }
  synthesis=JSON.parse(r.input);return {text:JSON.stringify({title:'Image article',summary:'Six pages of grounded evidence.',eventDate:null})};
 }}).generate({filename:'post.txt',mimeType:'text/plain',size:raw.length,source:{attachments}},path);
 assert.equal(reads,3);assert.equal(peak,2);assert.equal(result.summaryGeneration.status,'ready');assert.equal(result.summaryGeneration.imagesRead,6);assert.equal(result.summaryGeneration.imageCount,6);assert.equal(result.summaryGeneration.partial,false);
 assert.deepEqual(synthesis.imageReadings.map(p=>p.content),Array.from({length:6},(_,i)=>'Evidence for page '+i));assert.ok(synthesis.imageEvidence.every(p=>p.status==='provided'));
 for(const a of attachments)assert.deepEqual(await readFile(join(dir,a.key)),bytes);
}));

test('unreadable or malformed vision results never silently produce a caption-only summary',()=>fixture(async dir=>{
 const path=join(dir,'image');await writeFile(path,await sharp({create:{width:10,height:10,channels:3,background:'white'}}).png().toBuffer());
 for(const pages of [[],[{index:0,text:'',visualDescription:'',status:'unreadable',limitations:'No image input available'}],[{index:4,text:'Invented evidence',visualDescription:'',status:'read',limitations:''}]]){
  let calls=0;const result=await artifactEnrichment({status:async()=>({configured:true}),generateText:async r=>{calls++;assert.equal(r.purpose,'artifact.read-images');return {text:JSON.stringify({pages})};}}).generate({filename:'image.png',mimeType:'image/png',size:1,source:{}},path);
  assert.equal(calls,1);assert.equal(result.summary,undefined);assert.equal(result.summaryGeneration.status,'error');assert.equal(result.summaryGeneration.reason,'image-reading-failed');
 }
}));

test('partial image readings and evidence truncation remain explicit in the final summary request',async()=>{
 const {readSummaryImages}=await import('./summary-image-evidence.mjs');
 const context={images:['fixture1','fixture2','fixture3'],imageEvidence:[0,1,2].map(i=>({filename:'page'+i,status:'provided'}))};
 const pages=await readSummaryImages({generateText:async r=>({text:JSON.stringify({pages:JSON.parse(r.input).pages.map(p=>({index:p.index,text:p.index===0?'x'.repeat(20000):p.index===1?'Readable paragraph':'',visualDescription:'',status:p.index===2?'unreadable':p.index===1?'partial':'read',limitations:p.index===0?'':p.index===1?'Bottom cropped':'Image illegible'}))})})},context);
 assert.equal(pages[0].content.length,16000);assert.equal(pages[0].status,'partial');assert.match(pages[0].limitations,/shortened/);assert.equal(pages[1].status,'partial');assert.equal(pages[1].limitations,'Bottom cropped');assert.equal(pages[2].status,'unreadable');assert.equal(pages[2].content,'');
});

test('summary reads every image beyond the former 32-page limit and identifies missing files',()=>fixture(async dir=>{
 const path=join(dir,'post'),raw='Caption';await writeFile(path,raw);const bytes=await sharp({create:{width:8,height:8,channels:3,background:'white'}}).png().toBuffer();await writeFile(join(dir,'page'),bytes);
 const attachments=Array.from({length:35},(_,i)=>({key:i===7?'missing':'page',filename:'page'+i+'.png',mimeType:'image/png',size:bytes.length,mediaKey:'media'+i}));
 const observed=[];let synthesis;
 const result=await artifactEnrichment({status:async()=>({configured:true}),generateText:async r=>{
  const input=JSON.parse(r.input);if(r.purpose==='artifact.read-images'){assert.ok(r.images.length<=2);observed.push(...input.pages.map(p=>p.index));return {text:JSON.stringify({pages:input.pages.map(p=>({index:p.index,text:'Read page '+p.index,visualDescription:'',status:'read',limitations:''}))})};}
  synthesis=input;return {text:JSON.stringify({title:'All pages',summary:'Read all available images.',eventDate:null})};
 }}).generate({filename:'post.txt',mimeType:'text/plain',size:raw.length,source:{attachments}},path);
 assert.deepEqual(observed.sort((a,b)=>a-b),Array.from({length:35},(_,i)=>i).filter(i=>i!==7));assert.equal(synthesis.imageReadings.length,35);assert.equal(synthesis.imageReadings[34].content,'Read page 34');assert.equal(synthesis.imageReadings[7].status,'unreadable');assert.equal(result.summaryGeneration.imagesRead,34);assert.equal(result.summaryGeneration.partial,true);
}));
