import test from 'node:test';import assert from 'node:assert/strict';import {cleanupText} from './cleanup.mjs';
test('cleanup removes whitespace-equivalent long repeated paragraphs but preserves numbers, short labels and unique prose',()=>{
 const paragraph='This is a repeated paragraph with technical detail: 42.5 GB/s.';
 const result=cleanupText(`Heading\r\n\r\n${paragraph}   \r\n\r\nHeading\n\n${paragraph.replace('technical detail','technical\n detail')}\n\nA unique statement: 42.6 GB/s.`);
 assert.equal(result.duplicates,1);assert.equal(result.text,`Heading\n\n${paragraph}\n\nHeading\n\nA unique statement: 42.6 GB/s.`);
});

test('model cleanup receives combined text and glossary descriptions, rejects incomplete output',async()=>{
 const {combinedTextCleaner}=await import('./extraction.mjs');let request;
 const glossary=[{term:'SFU',aliases:'S F U',meaning:'Special function unit'}],text='Page one: S F U\n\nPage two: S F U with a unique measurement.';
 const clean=combinedTextCleaner({generateText:async r=>{request=r;return {text:JSON.stringify({text:'SFU with a unique measurement.',summary:'Merged overlap.'})};}});
 const result=await clean(text,glossary);assert.deepEqual(JSON.parse(request.input),{text,glossary});assert.equal(request.purpose,'import.cleanup');assert.equal(request.modelClass,'main');assert.equal(result.text,'SFU with a unique measurement.');
 for(const output of ['{"text":','null','{}',JSON.stringify({text:'',summary:'empty'})]){
  const invalid=combinedTextCleaner({generateText:async()=>({text:output})});await assert.rejects(invalid(text,glossary));
 }
});
