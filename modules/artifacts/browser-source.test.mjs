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
test('local Chrome reports require a PDF and URL-free print provenance',()=>{
 const capture={local:true,protocolVersion:1,method:'chrome-print',title:'Report'};
 const input={mimeType:'application/pdf',capture};
 const source=browserUploadSource(input);
 assert.equal(source.originalUrl,undefined);assert.equal(source.pageTitle,'Report');assert.equal(source.captureMethod,'chrome-print');
 for(const override of [{url:'file:///private/report.html'},{url:'https://example.org/'},{title:'/private/report.html'},{method:'chrome-pdf'},{protocolVersion:2}]){
  assert.throws(()=>browserUploadSource({...input,capture:{...capture,...override}}),/Invalid local report/);
 }
 assert.throws(()=>browserUploadSource({...input,mimeType:'text/html'}),/Invalid local report/);
});

test('browser print retains valid publisher metadata and ignores malformed values',()=>{
 const input={mimeType:'application/pdf',capture:{protocolVersion:1,method:'chrome-print',url:'https://example.com/p/article',title:'Example',publishedAt:'2026-12-16T09:11:17+00:00'}};
 assert.equal(browserUploadSource(input).documentMetadata.publishedAt,input.capture.publishedAt);
 input.capture.publishedAt='2026 was an interesting year';
 assert.equal(browserUploadSource(input).documentMetadata,undefined);
});
