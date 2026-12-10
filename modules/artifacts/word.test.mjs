import test from 'node:test';import assert from 'node:assert/strict';
import {extractWord,wordFormat} from './word.mjs';
test('Word extraction uses explicit format and bounded local process, never a shell or original URL',async()=>{
 const item={filename:'notes.docx',mimeType:'application/octet-stream',size:100};let calls=0;
 const result=await extractWord(item,'/saved/uuid',{convert:async(binary,args,options)=>{calls++;assert.equal(binary,'/usr/bin/textutil');assert.deepEqual(args,['-convert','txt','-stdout','-format','docx','/saved/uuid']);assert.equal(options.timeout,15000);assert.ok(options.maxBuffer<=2*1024*1024);return {stdout:'Evidence '.repeat(40000)};}});
 assert.equal(calls,1);assert.equal(result.basis,'document');assert.equal(result.partial,true);assert.equal(result.text.length,250000);assert.equal(wordFormat({mimeType:'application/msword'}),'doc');
});
test('oversize and unreadable documents return coverage errors without inventing content',async()=>{
 assert.equal((await extractWord({size:21*1024*1024},'file')).reason,'document-too-large');
 const result=await extractWord({filename:'bad.doc',size:10},'file',{convert:async()=>{throw Error('bad source');}});assert.equal(result.text,'');assert.equal(result.reason,'document-unreadable');
});
