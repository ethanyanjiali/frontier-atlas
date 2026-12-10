import test from 'node:test';
import assert from 'node:assert/strict';
import {captureMetadata,savePage,uploadInAtlas,checkCompatibility,printableSnapshot,originalPdf} from './extension/capture.js';
const capabilities={application:'frontier-atlas',protocolVersions:[1],uploadPath:'/api/artifacts/upload',maxBytes:33554432};
const fetcher=async()=>({ok:true,json:async()=>capabilities});
const tab={id:1,url:'https://example.com/article',title:'An article / with diagrams'};
function fixture({printError,navigated=false}={}){
 const calls=[],pdf=Buffer.from('%PDF-fixture').toString('base64');let gets=0;
 return {calls,chrome:{debugger:{attach:async()=>calls.push('attach'),detach:async()=>calls.push('detach'),sendCommand:async(target,method,params)=>{calls.push({method,params});if(printError)throw Error('Printing failed');return {data:pdf};}},tabs:{get:async id=>id===2?{status:'complete'}:{...tab,url:navigated&&++gets>1?'https://example.com/other':tab.url},create:async value=>{calls.push({create:value});return {id:2};},update:async(id,value)=>calls.push({update:value}),onUpdated:{addListener(){},removeListener(){}}},scripting:{executeScript:async input=>{calls.push({upload:input.args});return [{result:{id:'11111111-1111-4111-8111-111111111111'}}];}}}};
}
test('browser capture records source but never automatically assigns topics',()=>{
 const metadata=captureMetadata(tab);assert.deepEqual(metadata.nodeIds,[]);assert.equal(metadata.capture.url,tab.url);assert.equal(metadata.autoTitle,true);assert.equal(metadata.autoSummary,true);assert.ok(!metadata.filename.includes('/'));
 for(const url of ['chrome://settings','file:///secret','https://name:password@example.com','http://localhost:4173'])assert.throws(()=>captureMetadata({...tab,url}));
});
test('one click prints background graphics, detaches, uploads locally and opens saved artifact',async()=>{
 const {chrome,calls}=fixture();await savePage(chrome,tab,{fetcher});
 const print=calls.find(c=>c.method==='Page.printToPDF');assert.equal(print.params.printBackground,true);assert.ok(calls.includes('detach'));assert.equal(calls.find(c=>c.create).create.url,'http://127.0.0.1:4173/artifacts');assert.equal(calls.find(c=>c.upload).upload[1].capture.url,tab.url);assert.match(calls.find(c=>c.update).update.url,/\/artifact\//);
});
test('capture failure and mid-print navigation detach without uploading',async()=>{
 for(const options of [{printError:true},{navigated:true}]){const {chrome,calls}=fixture(options);await assert.rejects(savePage(chrome,tab,{fetcher}));assert.ok(calls.includes('detach'));assert.ok(!calls.some(c=>c.upload||c.create));}
});
test('transfer refuses a destination that navigated away from Atlas',async()=>{
 const previous=globalThis.location;try{globalThis.location={origin:'https://example.com'};assert.match((await uploadInAtlas('','')).error,/cancelled/);}finally{globalThis.location=previous;}
});

test('protocol negotiation accepts additive versions and fails before capture on incompatible servers',async()=>{
 assert.equal(checkCompatibility({...capabilities,protocolVersions:[1,2],maxBytes:1024}),1024);
 assert.throws(()=>checkCompatibility({...capabilities,protocolVersions:[2]}),/mismatch/);
 assert.throws(()=>checkCompatibility({}),/Update Atlas/);
 const {chrome,calls}=fixture();await assert.rejects(savePage(chrome,tab,{fetcher:async()=>({ok:false,status:404})}),/update/);assert.deepEqual(calls,[]);
});

test('foreign-extension conflict prints an isolated copy and removes its temporary tab',async()=>{
 const {chrome,calls}=fixture();let next=2;
 chrome.runtime={getURL:file=>'chrome-extension://atlas/'+file,sendMessage:async msg=>{assert.equal(msg.type,'atlas:prepare-print');assert.equal(msg.html,'<html>Loaded article</html>');return {ready:true};}};
 chrome.debugger.attach=async target=>{calls.push({attach:target.tabId});if(target.tabId===1)throw Error('Cannot access a chrome-extension:// URL of different extension');};
 chrome.tabs.create=async value=>{calls.push({create:value});return {id:next++};};
 chrome.tabs.get=async id=>id===1?tab:{status:'complete'};
 chrome.tabs.remove=async id=>calls.push({removed:id});
 chrome.scripting.executeScript=async input=>input.target.tabId===1?[{result:'<html>Loaded article</html>'}]:[{result:{id:'11111111-1111-4111-8111-111111111111'}}];
 await savePage(chrome,tab,{fetcher});
 assert.ok(calls.some(c=>c.create?.url.startsWith('chrome-extension://atlas/print.html#')));assert.ok(calls.some(c=>c.removed===2));assert.ok(calls.some(c=>c.attach===2));assert.ok(calls.some(c=>c.update?.url.includes('/artifact/')));
});
test('failed printable-copy preparation cleans up and never uploads',async()=>{
 const {chrome,calls}=fixture();chrome.debugger.attach=async()=>{throw Error('different extension');};
 chrome.runtime={getURL:file=>'chrome-extension://atlas/'+file,sendMessage:async()=>({error:'Copy failed'})};chrome.tabs.remove=async id=>calls.push({removed:id});chrome.scripting.executeScript=async()=>[{result:'<html>Article</html>'}];
 await assert.rejects(savePage(chrome,tab,{fetcher}),/Copy failed/);assert.ok(calls.some(c=>c.removed===2));assert.ok(!calls.some(c=>c.upload||c.update));
});

test('negotiated dedicated import bypasses debugger and PDF upload entirely',async()=>{
 const {chrome,calls}=fixture();await savePage(chrome,tab,{fetcher:async()=>({ok:true,json:async()=>({...capabilities,urlImportPath:'/api/artifacts/browser-capture/url'})})});
 assert.ok(!calls.includes('attach'));assert.ok(!calls.some(c=>c.method==='Page.printToPDF'));assert.deepEqual(calls.find(c=>c.upload).upload,[tab.url]);assert.ok(calls.some(c=>c.update?.url.includes('/artifact/')));
});
test('unsupported source falls back to PDF; provider failure never silently falls back',async()=>{
 const nativeFetch=async()=>({ok:true,json:async()=>({...capabilities,urlImportPath:'/api/artifacts/browser-capture/url'})});
 for(const unsupported of [true,false]){
  const {chrome,calls}=fixture();let count=0;
  chrome.scripting.executeScript=async input=>{calls.push({transfer:input.args});return [{result:++count===1?(unsupported?{unsupported:true}:{error:'X API quota exceeded'}):{id:'11111111-1111-4111-8111-111111111111'}}];};
  if(unsupported){await savePage(chrome,tab,{fetcher:nativeFetch});assert.ok(calls.includes('attach'));assert.equal(count,2);assert.equal(calls.filter(c=>c.create).length,1);}
  else{await assert.rejects(savePage(chrome,tab,{fetcher:nativeFetch}),/quota/);assert.ok(!calls.includes('attach'));assert.equal(count,1);}
 }
});

test('fallback chooses article content over navigation and preserves tables/images without mutating source',()=>{
 const previousDocument=globalThis.document,previousLocation=globalThis.location;
 let clones=0,cleaned=false;
 const copy={outerHTML:'<article><h1>Results</h1><p>Article content</p><table><tr><td>Revenue</td></tr></table><img src="https://example.com/chart.png"></article>',removeAttribute(){},hasAttribute(){return false;},closest(){return null;},querySelectorAll(selector){if(selector.startsWith('style,link,nav'))return [{getAttribute(){return null;},remove(){cleaned=true;}}];return [];},querySelector(selector){return selector==='h1'?{}:null;}};
 const candidate=(length,links,article)=>({closest:()=>null,textContent:'x'.repeat(length),matches:()=>article,querySelectorAll:s=>s==='a'?[{textContent:'x'.repeat(links)}]:s==='p'?[{},{},{}]:[],cloneNode(){assert.equal(article,true);clones++;return copy;}});
 try{
  globalThis.location={href:'https://example.com/results'};
  globalThis.document={title:'Results',baseURI:'https://example.com/',images:[],documentElement:{cloneNode(){throw Error('Must not copy site navigation');}},querySelectorAll:()=>[candidate(20000,19000,false),candidate(5000,100,false),candidate(2000,50,true)]};
  const html=printableSnapshot();assert.match(html,/data-atlas-reader="true"/);assert.match(html,/<table>/);assert.match(html,/<img /);assert.match(html,/https:\/\/example.com\/results/);assert.equal(clones,1);assert.equal(cleaned,true);
 }finally{globalThis.document=previousDocument;globalThis.location=previousLocation;}
});

test('PDF tabs upload original bytes without touching the PDF viewer or dedicated API',async()=>{
 const {chrome,calls}=fixture(),pdfTab={...tab,url:'https://example.com/report.PDF?download=1#page=2'};
 chrome.tabs.get=async id=>id===1?pdfTab:{status:'complete'};
 await savePage(chrome,pdfTab,{fetcher:async()=>({ok:true,json:async()=>({...capabilities,originalPdfUpload:true,urlImportPath:'/api/artifacts/browser-capture/url'})}),pdfFetcher:async(url,options)=>{assert.equal(url,pdfTab.url);assert.equal(options.credentials,'include');return new Response('%PDF-original-source');}});
 assert.ok(!calls.includes('attach'));assert.ok(!calls.some(c=>c.method));
 const upload=calls.find(c=>c.upload).upload;assert.equal(atob(upload[0]),'%PDF-original-source');assert.equal(upload[1].capture.method,'chrome-pdf');assert.deepEqual(upload[1].nodeIds,[]);
});
test('PDF download refuses challenge HTML, HTTP failures and oversized streams',async()=>{
 await assert.rejects(originalPdf('https://example.com/a.pdf',1024,{fetcher:async()=>new Response('<html>Challenge</html>')}),/web page instead/);
 await assert.rejects(originalPdf('https://example.com/a.pdf',1024,{fetcher:async()=>new Response('Denied',{status:403})}),/HTTP 403/);
 let cancelled=false;const body=new ReadableStream({pull(c){c.enqueue(new Uint8Array(20));},cancel(){cancelled=true;}});
 await assert.rejects(originalPdf('https://example.com/a.pdf',10,{fetcher:async()=>new Response(body)}),/size limit/);assert.equal(cancelled,true);
 const {chrome,calls}=fixture();chrome.tabs.get=async()=>({...tab,url:'https://example.com/a.pdf'});
 await assert.rejects(savePage(chrome,{...tab,url:'https://example.com/a.pdf'},{fetcher}),/Update Atlas/);assert.ok(!calls.includes('attach'));
});
