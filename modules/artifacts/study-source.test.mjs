import sharp from 'sharp';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import PDFDocument from 'pdfkit';
import {artifactStudySources} from './study-source.mjs';
import {pdfPageRenderer} from './pdf-pages.mjs';
import {artifactRoutes} from './routes.mjs';
import {request,response} from '../../test/http-fixture.mjs';
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',a='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',b='cccccccc-cccc-cccc-cccc-cccccccccccc';
async function pdf(text){const doc=new PDFDocument({margin:30}),parts=[];const done=new Promise(resolve=>{doc.on('data',p=>parts.push(p));doc.on('end',resolve);});doc.fontSize(10).text(text);doc.end();await done;return Buffer.concat(parts);}
test('Study receives Markdown format metadata without changing source bytes or ordinary text',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-study-markdown-'));try{
  const text='Plain prose with no formatting.',path=join(dir,id);await writeFile(path,text);
  const item={id,title:'Source',filename:'notes.md',mimeType:'text/plain',size:Buffer.byteLength(text),source:{}};
  const adapter=artifactStudySources({ready:Promise.resolve({directory:dir,get:async()=>item,objectPath:()=>path})});
  assert.equal((await adapter.readSource(id)).textFormat,'markdown');
  item.filename='notes.txt';assert.equal((await adapter.readSource(id)).textFormat,undefined);
  item.mimeType='text/markdown';const before=JSON.stringify(item),result=await adapter.readSource(id);
  assert.equal(result.textFormat,'markdown');assert.equal(result.text,text);assert.equal(JSON.stringify(item),before);assert.equal(await readFile(path,'utf8'),text);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('PDF choices read only the selected full file, with exact page anchors and no source-store writes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-pdf-choices-'));try{
  await mkdir(join(dir,'objects'));const text='Primary source text.',files={[id]:Buffer.from(text),[a]:await pdf('First supplement evidence. '.repeat(2200)),[b]:await pdf('Second supplement only.')};
  for(const [key,bytes] of Object.entries(files))await writeFile(join(dir,'objects',key),bytes);
  const item={id,title:'Artifact',filename:'source.txt',mimeType:'text/plain',size:files[id].length,source:{attachments:[a,b].map(key=>({key,filename:key===a?'first.pdf':'second.pdf',mimeType:'application/pdf',size:files[key].length,sha256:createHash('sha256').update(files[key]).digest('hex'),supplemental:true}))}};
  const before=JSON.stringify(item),store={directory:dir,get:async key=>{assert.equal(key,id);return item;},objectPath:()=>join(dir,'objects',id)},adapter=artifactStudySources({ready:Promise.resolve(store)});
  assert.deepEqual((await adapter.listSources(id)).map(s=>s.key),['',a,b]);
  const first=await adapter.readSource(id,a),second=await adapter.readSource(id,b),combined=await adapter.readSource(id);
  assert.ok(first.text.length>48000);assert.match(first.text,/First supplement/);assert.doesNotMatch(first.text,/Primary source|Second supplement|Attachment:/);
  assert.match(second.text,/Second supplement only/);assert.doesNotMatch(second.text,/First supplement/);assert.equal(first.contentKey,a);
  assert.ok(first.pdfPages.length>1);assert.equal(first.pdfPages[0].url,'/api/artifacts/'+id+'/attachment/'+a+'/page/1?source='+item.source.attachments[0].sha256);
  assert.equal(first.pdfPages.map(p=>first.text.slice(p.start,p.end)).join('\n\n'),first.text);assert.deepEqual(combined.pdfPages,[]);
  const page=first.pdfPages[1],layer=JSON.parse(await pdfPageRenderer()(join(dir,'objects',a),first.sha256,page.page,'text'));assert.equal(layer.text,first.text.slice(page.start,page.end));
  await assert.rejects(adapter.readSource(id,id),/not found/);assert.equal(JSON.stringify(item),before);
  for(const [key,bytes] of Object.entries(files))assert.deepEqual(await readFile(join(dir,'objects',key)),bytes);
  item.source.attachments.shift();await assert.rejects(adapter.readSource(id,a),/not found/);assert.equal((await adapter.listSources(id)).length,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('attachment PDF page and text-layer routes require current ownership, PDF type and matching bytes',async()=>{
 const file={key:a,mimeType:'application/pdf',sha256:'a'.repeat(64)},item={id,mimeType:'text/plain',source:{attachments:[file]}};const calls=[];
 const route=artifactRoutes({ready:Promise.resolve({directory:'/fixture',get:async()=>item}),renderPdfPage:async(...args)=>{calls.push(args);return Buffer.from('page');}});
 const path='/api/artifacts/'+id+'/attachment/'+a+'/page/2';
 for(const suffix of ['','&layer=text&width=2200']){const res=response();await route(request('GET',path+'?source='+file.sha256+suffix),res,path);assert.equal(res.status,200);}
 assert.deepEqual(calls.map(c=>c.slice(0,4)),[['/fixture/objects/'+a,file.sha256,2,'image'],['/fixture/objects/'+a,file.sha256,2,'text']]);
 await assert.rejects(route(request('GET',path+'?source=old'),response(),path),/changed/);
 file.mimeType='text/plain';await assert.rejects(route(request('GET',path+'?source='+file.sha256),response(),path),/not found/);
 file.mimeType='application/pdf';item.source.attachments=[];await assert.rejects(route(request('GET',path+'?source='+file.sha256),response(),path),/not found/);assert.equal(calls.length,2);
});

test('Study image pixels require current attachment ownership and hash; normalization never changes saved bytes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-study-image-source-'));try{
  await mkdir(join(dir,'objects'));const bytes=await sharp({create:{width:2400,height:1200,channels:3,background:'#446236'}}).png().toBuffer(),hash=createHash('sha256').update(bytes).digest('hex');
  await writeFile(join(dir,'objects',a),bytes);const attachment={key:a,mediaKey:'photo',mimeType:'image/png',sha256:hash},item={id,source:{attachments:[attachment]}},adapter=artifactStudySources({ready:Promise.resolve({directory:dir,get:async()=>item})});
  const image=await adapter.readImage(id,a,hash);assert.match(image,/^data:image\/webp;base64,/);const dimensions=await sharp(Buffer.from(image.split(',')[1],'base64')).metadata();assert.equal(dimensions.width,2048);
  assert.deepEqual(await readFile(join(dir,'objects',a)),bytes);
  await assert.rejects(adapter.readImage(id,a,'wrong hash'),/changed/);await assert.rejects(adapter.readImage(id,b,hash),/changed/);
  await writeFile(join(dir,'objects',a),'corrupt');await assert.rejects(adapter.readImage(id,a,hash),/changed/);
  item.source.attachments=[];await assert.rejects(adapter.readImage(id,a,hash),/changed/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
