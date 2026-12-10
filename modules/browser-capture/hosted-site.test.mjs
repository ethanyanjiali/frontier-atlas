import test from 'node:test';
import assert from 'node:assert/strict';
import {browserSource} from './extension/source-pages.js';
import {savePage,printableSnapshot} from './extension/capture.js';
import {saveDesktopPage} from './extension/desktop.js';
const id='11111111-1111-4111-8111-111111111111';
const tab={id:1,url:'https://pinata-team-directory.example.chatgpt.site/',title:'Team directory'};
test('ChatGPT Sites use browser-owned capture, never lookalike domains',()=>{
 assert.equal(browserSource(tab.url),'chatgpt-site');assert.equal(browserSource('https://example.chatgpt.site.evil.test/'),null);assert.equal(browserSource('http://example.chatgpt.site/'),null);
});
for(const transport of ['desktop','local'])test(transport+': authenticated Site captures loaded content without server fetch or source print stylesheet',async()=>{
 const messages=[],pdf=btoa('%PDF-directory');let next=2;
 const chrome={tabs:{get:async n=>n===1?tab:{id:n,status:'complete'},create:async v=>{messages.push(v);return {id:next++};},remove:async id=>messages.push({removed:id}),update:async()=>{},onUpdated:{addListener(){},removeListener(){}}},scripting:{executeScript:async r=>{
  if(r.target.tabId===1){assert.equal(r.func,printableSnapshot);return [{result:'<html data-atlas-reader="true"><body>Loaded team directory</body></html>'}];}
  assert.equal(atob(r.args[0]),'%PDF-directory');return [{result:{id}}];
 }},runtime:{getURL:f=>'chrome-extension://test/'+f,sendMessage:async m=>{assert.match(m.html,/Loaded team directory/);return {ready:true};}},debugger:{attach:async t=>assert.notEqual(t.tabId,1),detach:async()=>{},sendCommand:async(_t,method)=>method==='Page.printToPDF'?{data:pdf}:{result:{value:816}}}};
 const request=async m=>{messages.push(m);assert.notEqual(m.action,'import-url');return m.action==='capabilities'?{version:2,graphId:id,maxBytes:32000000}:{id};};
 const fetcher=async()=>({ok:true,json:async()=>({application:'frontier-atlas',protocolVersions:[1],uploadPath:'/api/artifacts/upload',urlImportPath:'/api/artifacts/browser-capture/url',maxBytes:32000000})});
 assert.equal(await (transport==='desktop'?saveDesktopPage(chrome,tab,{request}):savePage(chrome,tab,{fetcher})),id);
 assert.ok(messages.some(m=>m.removed===2));assert.ok(messages.some(m=>m.url?.startsWith('chrome-extension://test/print.html#')));
 if(transport==='desktop')assert.equal(messages.find(m=>m.action==='upload').metadata.capture.url,tab.url);
});
