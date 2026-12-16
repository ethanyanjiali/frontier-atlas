import test from 'node:test';
import assert from 'node:assert/strict';
import {savePage,captureMetadata} from './extension/capture.js';
import {saveDesktopPage} from './extension/desktop.js';
import {sourceProgress} from './extension/progress.js';
const id='11111111-1111-4111-8111-111111111111';
// Validate after the call as well: best-effort progress intentionally catches API errors.
function assertArguments(calls){
 assert.ok(calls.length);
 for(const {args} of calls)if(args!==undefined)assert.deepEqual(args,JSON.parse(JSON.stringify(args)),'Injection arguments must survive JSON without omissions or coercion');
}
test('Google export injects a concrete URL and bounded numeric limit, even without a tab title',async()=>{
 const tab={id:1,url:'https://docs.google.com/document/d/example/edit'},calls=[];
 const chrome={tabs:{get:async()=>tab},scripting:{executeScript:async input=>{calls.push(input);return [{result:{data:'JVBERi0='}}];}}};
 await saveDesktopPage(chrome,tab,{request:async m=>m.action==='capabilities'?{version:2,graphId:id,maxBytes:33554432}:m.action==='import-url'?{unsupported:true}:{id}});
 assertArguments(calls);const exported=calls.find(c=>c.func.name==='originalPdf');assert.equal(exported.args[1],33554432);assert.match(exported.args[0],/export\?format=pdf/);
});
test('legacy URL import and PDF upload inject JSON-safe metadata with missing optional tab title',async()=>{
 const tab={id:1,url:'https://example.com/source'},calls=[];
 const chrome={tabs:{get:async n=>n===1?tab:{status:'complete'},create:async()=>({id:2}),update:async()=>{},onUpdated:{addListener(){},removeListener(){}}},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async()=>({data:'JVBERi0='})},scripting:{executeScript:async input=>{calls.push(input);return [{result:input.func.name==='importUrlInAtlas'?{unsupported:true}:input.func.name==='pagePublicationDate'?'2026-12-16T09:11:17Z':{id}}];}}};
 await savePage(chrome,tab,{fetcher:async()=>({ok:true,json:async()=>({application:'frontier-atlas',protocolVersions:[1],uploadPath:'/api/artifacts/upload',urlImportPath:'/api/artifacts/browser-capture/url',maxBytes:33554432})})});
 assertArguments(calls);assert.equal(calls.length,3);assert.equal(calls[1].target.tabId,tab.id);
 const expected=captureMetadata(tab);expected.capture.publishedAt='2026-12-16T09:11:17Z';
 assert.deepEqual(calls[2].args[1],expected);
});
test('progress start and cleanup have JSON-safe arguments on success and failure',async()=>{
 for(const fail of [false,true]){
  const calls=[],chrome={scripting:{executeScript:async input=>{calls.push(input);}}};
  const run=sourceProgress(chrome,{id:1},async()=>{if(fail)throw Error('fixture failure');});
  if(fail)await assert.rejects(run,/fixture failure/);else await run;
  assertArguments(calls);assert.equal(typeof calls[0].args[1],'string');assert.deepEqual(calls.at(-1).args,[false]);
 }
});
