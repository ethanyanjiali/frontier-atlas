import test from 'node:test';import assert from 'node:assert/strict';
import {browserUploadSource} from './browser-source.mjs';
test('ordinary uploads remain unchanged; browser PDFs keep validated provenance',()=>{
 assert.deepEqual(browserUploadSource({}),{type:'upload'});
 const input={mimeType:'application/pdf',capture:{protocolVersion:1,method:'chrome-print',url:'https://example.com/article',title:'Article'}};
 const source=browserUploadSource(input);assert.equal(source.type,'upload');assert.equal(source.originalUrl,input.capture.url);assert.equal(source.captureMethod,'chrome-print');
 for(const url of ['file:///secret','javascript:alert(1)','https://user:password@example.com'])assert.throws(()=>browserUploadSource({...input,capture:{...input.capture,url}}));
 assert.throws(()=>browserUploadSource({...input,capture:{...input.capture,protocolVersion:2}}),e=>e.status===426);
 assert.throws(()=>browserUploadSource({...input,mimeType:'text/html'}));assert.throws(()=>browserUploadSource({...input,capture:null}));
});
