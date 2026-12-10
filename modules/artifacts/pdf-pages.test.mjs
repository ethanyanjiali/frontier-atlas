import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import PDFDocument from 'pdfkit';import sharp from 'sharp';import {pdfPageRenderer} from './pdf-pages.mjs';import {extractArtifact} from './extract.mjs';import {artifactRoutes} from './routes.mjs';import {request,response} from '../../test/http-fixture.mjs';
import {type3PdfFixture} from '../../test/pdf-type3-fixture.mjs';
import {verifiedPageItems} from '../../dist/studies/pdf-reader.js';
test('Type 3 PDFs retain selectable geometry and exact Study anchors without font metrics',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-type3-page-'));
 try{
  const bytes=type3PdfFixture(),path=join(dir,'source.pdf');await writeFile(path,bytes);
  const source=await extractArtifact({mimeType:'application/pdf',size:bytes.length},path);
  const layer=JSON.parse(await pdfPageRenderer()(path,'type3',1,'text'));
  assert.equal(layer.text,source.text);
  const words=layer.items.filter(i=>i.text.trim());assert.equal(words.length,2);
  for(const item of words)for(const field of ['x','y','width','height','angle'])assert.ok(Number.isFinite(item[field]),field+' must stay finite');
  const selected=verifiedPageItems(source.pageRanges[0],layer,source.text);
  assert.equal(selected.filter(i=>i.text.trim()).length,2,'Study must not silently discard Type 3 text');
  assert.equal(source.text.slice(selected[0].start,selected[0].end),'ATLAS');
  assert.equal(words[0].angle,0);assert.equal(words[1].angle,0);
  assert.ok(words[0].x===60&&words[0].y>60&&words[0].y<100,'horizontal glyphs cover their visible baseline');
  assert.ok(words[1].x===60&&words[1].y>160&&words[1].y<200,'the second line stays separately selectable');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('PDF page rendering preserves colored figures and extraction provides exact page anchors',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-page-'));try{const doc=new PDFDocument({size:[300,300],margin:20}),chunks=[];const done=new Promise(r=>{doc.on('data',c=>chunks.push(c));doc.on('end',r);});doc.text('Original page one');doc.rect(30,60,100,100).fill('#ff0000');doc.addPage().fillColor('black').text('Source: Figure attribution');doc.rect(30,60,100,100).fill('#00ff00');doc.end();await done;const bytes=Buffer.concat(chunks),path=join(dir,'source.pdf');await writeFile(path,bytes);
 const extracted=await extractArtifact({mimeType:'application/pdf',size:bytes.length},path);assert.equal(extracted.pageRanges.length,2);assert.match(extracted.text.slice(extracted.pageRanges[1].start,extracted.pageRanges[1].end),/Source: Figure attribution/);
 const render=pdfPageRenderer();const layer=JSON.parse(await render(path,'hash',2,'text'));assert.equal(layer.text,extracted.text.slice(extracted.pageRanges[1].start,extracted.pageRanges[1].end));assert.equal(layer.width,300);assert.ok(layer.items.some(i=>i.text.includes('Source:')&&i.width>0&&i.height>0&&i.x>=0&&i.y>=0));
 const [first,duplicate]=await Promise.all([render(path,'hash',2),render(path,'hash',2)]);assert.deepEqual(first,duplicate);const {data,info}=await sharp(first).raw().toBuffer({resolveWithObject:true});const i=(Math.floor(info.height/3)*info.width+Math.floor(info.width/3))*info.channels;assert.ok(data[i]<10&&data[i+1]>240&&data[i+2]<10);
 const sharper=await render(path,'hash',2,'image',2200);assert.equal((await sharp(sharper).metadata()).width,2200);assert.equal((await sharp(first).metadata()).width,1400);
 await Promise.all(Array.from({length:8},(_,i)=>render(path,'version-'+i,1+i%2)));
 await assert.rejects(render(path,'hash',0),/Invalid PDF page/);await assert.rejects(render(path,'hash',3),/page/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('page endpoint binds images to the saved source hash and validates page bounds',async()=>{
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',sha256='a'.repeat(64);let calls=0;
 const handler=artifactRoutes({ready:Promise.resolve({get:async()=>({id,sha256,mimeType:'application/pdf'}),objectPath:()=>'/fixture.pdf'}),renderPdfPage:async()=>{calls++;return Buffer.from('PNG');}});
 const path='/api/artifacts/'+id+'/page/2',res=response();await handler(request('GET',path+'?source='+sha256),res,path);assert.equal(res.status,200);assert.equal(calls,1);
 await assert.rejects(handler(request('GET',path+'?source=stale'),response(),path),/changed/);assert.equal(calls,1);
 await assert.rejects(handler(request('GET',path),response(),'/api/artifacts/'+id+'/page/201'),/not found/);
});
test('text layer uses the same hash guard and explicit JSON response',async()=>{
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',sha256='b'.repeat(64);let mode;
 const handler=artifactRoutes({ready:Promise.resolve({get:async()=>({id,sha256,mimeType:'application/pdf'}),objectPath:()=>'/fixture.pdf'}),renderPdfPage:async(_path,_hash,_page,m)=>{mode=m;return Buffer.from(JSON.stringify({text:'Original'}));}});
 const path='/api/artifacts/'+id+'/page/1',res=response();await handler(request('GET',path+'?source='+sha256+'&layer=text'),res,path);assert.equal(res.status,200);assert.equal(mode,'text');
 await assert.rejects(handler(request('GET',path+'?source=changed&layer=text'),response(),path),/changed/);
});
