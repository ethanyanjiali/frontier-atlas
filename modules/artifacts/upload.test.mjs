import test from 'node:test';import assert from 'node:assert/strict';
import {captureUpload} from '../../dist/artifacts/upload.js';
test('simple intake requests generated titles and summaries instead of accidentally assigning manual filenames/URLs',async()=>{
 const calls=[],api={upload:async(file,metadata)=>{calls.push({file,...metadata});return {id:'file'};},create:async value=>{calls.push(value);return {id:'url'};}};
 const file=new File(['evidence'],'notes.docx');await captureUpload(api,{mode:'file',file});await captureUpload(api,{mode:'url',url:'https://example.com'});await captureUpload(api,{mode:'text',text:'Note content'});
 for(const request of calls){assert.equal(request.autoTitle,true);assert.equal(request.autoSummary,true);assert.ok(!Object.hasOwn(request,'title'));assert.deepEqual(request.nodeIds,[]);}
 assert.equal(calls[0].file,file);assert.equal(calls[1].url,'https://example.com');assert.equal(calls[2].text,'Note content');
});
