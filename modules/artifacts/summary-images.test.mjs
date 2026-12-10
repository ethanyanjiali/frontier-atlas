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
 let request;const enrichment=artifactEnrichment({status:async()=>({configured:true}),generateText:async r=>{request=r;return {text:JSON.stringify({title:'Chip claims',summary:'The images compare chip performance.',eventDate:null})};}});
 const result=await enrichment.generate(item,path),input=JSON.parse(request.input);
 assert.equal(request.images.length,4);assert.equal(input.imageCount,4);assert.equal(input.partial,false);assert.equal(input.savedSummary,undefined);assert.doesNotMatch(input.content,/No text extracted/);assert.ok(input.imageEvidence.every(e=>e.status==='provided'));assert.equal(result.summaryGeneration.imageCount,4);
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
