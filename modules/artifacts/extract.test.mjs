import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,truncate,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import PDFDocument from 'pdfkit';
import {extractArtifact} from './extract.mjs';

test('PDFs above the old 20 MiB limit extract text without changing saved bytes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-large-pdf-'));
 try{
  const doc=new PDFDocument({compress:false}),chunks=[];
  const complete=new Promise((resolve,reject)=>{doc.on('data',chunk=>chunks.push(chunk));doc.on('end',resolve);doc.on('error',reject);});
  doc.text('Large source evidence remains readable.');
  const payload=doc.ref({Type:'EmbeddedFile'});payload.end(Buffer.alloc(21*1024*1024,65));doc.end();await complete;
  const bytes=Buffer.concat(chunks),path=join(dir,'large.pdf');await writeFile(path,bytes);
  assert.ok(bytes.length>20*1024*1024);
  const result=await extractArtifact({mimeType:'application/pdf',size:bytes.length},path);
  assert.match(result.text,/Large source evidence remains readable/);assert.equal(result.pagesRead,1);assert.equal(result.partial,false);
  const {readFile}=await import('node:fs/promises');assert.deepEqual(await readFile(path),bytes);
  // The worker checks actual file size even if indexed metadata is stale.
  await truncate(path,256*1024*1024+1);
  assert.equal((await extractArtifact({mimeType:'application/pdf',size:100},path)).reason,'pdf-too-large');
  assert.equal((await extractArtifact({mimeType:'application/pdf',size:256*1024*1024+1},path)).reason,'pdf-too-large');
 }finally{await rm(dir,{recursive:true,force:true});}
});
