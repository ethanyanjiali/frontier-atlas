import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {saveCapturedAttachments,removeCapturedAttachments} from './captured-attachments.mjs';
test('capture attachment failure rolls back only new files',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-captured-files-'));try{
 await mkdir(join(dir,'objects'));await writeFile(join(dir,'objects','existing'),'keep');
 await assert.rejects(saveCapturedAttachments(dir,[{bytes:Buffer.from('one'),mimeType:'image/png'},{bytes:Buffer.from('two'),mimeType:'text/html'}]),/Invalid/);
 assert.deepEqual(await readdir(join(dir,'objects')),['existing']);assert.equal(await readFile(join(dir,'objects','existing'),'utf8'),'keep');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('captured attachments persist exact bytes with independent immutable keys and hashes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-captured-files-'));try{
 await mkdir(join(dir,'objects'));const file={bytes:Buffer.from('image-fixture'),mimeType:'image/png',filename:'chart.png',alt:'Original chart',sourceUrl:'https://example.test/chart.png'};
 const a=await saveCapturedAttachments(dir,[file]),b=await saveCapturedAttachments(dir,[file]);assert.notEqual(a[0].key,b[0].key);assert.equal(a[0].sha256,b[0].sha256);assert.equal(a[0].alt,file.alt);assert.deepEqual(await readFile(join(dir,'objects',a[0].key)),file.bytes);
 await removeCapturedAttachments(dir,a);assert.deepEqual(await readFile(join(dir,'objects',b[0].key)),file.bytes);
 }finally{await rm(dir,{recursive:true,force:true});}
});
