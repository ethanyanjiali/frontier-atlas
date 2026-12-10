import test from 'node:test';import assert from 'node:assert/strict';import {googlePdfUrl} from './extension/google-export.js';import {saveDesktopPage} from './extension/desktop.js';
test('Google editor exports preserve account/resource keys and export whole documents',()=>{
 assert.equal(googlePdfUrl('https://docs.google.com/document/d/abc_12/edit'),'https://docs.google.com/document/d/abc_12/export?format=pdf');
 assert.equal(googlePdfUrl('https://docs.google.com/presentation/d/abc/edit#slide=id.x'),'https://docs.google.com/presentation/d/abc/export/pdf');
 const sheet=new URL(googlePdfUrl('https://docs.google.com/spreadsheets/u/1/d/abc/edit?authuser=1&resourcekey=key#gid=22'));assert.equal(sheet.searchParams.get('authuser'),'1');assert.equal(sheet.searchParams.get('resourcekey'),'key');assert.equal(sheet.searchParams.get('gid'),null);assert.equal(sheet.searchParams.get('fitw'),'true');
 for(const u of ['https://docs.google.com.evil.com/document/d/abc/edit','https://docs.google.com/document/d/e/published','https://example.com'])assert.equal(googlePdfUrl(u),null);
});
test('Google capture exports in signed-in tab and uses browser export when no source integration claims it',async()=>{
 const tab={id:4,url:'https://docs.google.com/document/d/abc/edit',title:'Private document'},messages=[],data=btoa('%PDF-google'),graphId='11111111-1111-4111-8111-111111111111';
 const chrome={tabs:{get:async()=>tab},scripting:{executeScript:async input=>{assert.equal(input.target.tabId,4);assert.match(input.args[0],/export\?format=pdf/);return [{result:{data}}];}}};
 await saveDesktopPage(chrome,tab,{request:async m=>{messages.push(m);return m.action==='capabilities'?{version:2,graphId,maxBytes:1000}:m.action==='import-url'?{unsupported:true}:{id:graphId};}});
 assert.deepEqual(messages.map(m=>m.action),['capabilities','import-url','upload']);assert.equal(messages[2].data,data);assert.equal(messages[2].metadata.capture.url,tab.url);
 chrome.scripting.executeScript=async()=>[{result:null}];await assert.rejects(saveDesktopPage(chrome,tab,{request:async m=>m.action==='import-url'?{unsupported:true}:{version:2,graphId,maxBytes:1000}}),/Google PDF export failed/);
});
import {browserSource} from './extension/source-pages.js';
test('authenticated source routing recognizes Slack, Google Chat and GitHub without matching lookalikes',()=>{
 for(const [url,type] of [['https://team.slack.com/archives/C123/p1234567890123456','slack'],['https://app.slack.com/client/T/C','slack'],['https://chat.google.com/room/id','google-chat'],['https://github.com/org/repo/pull/42','github-pr'],['https://github.com/org/repo/commit/abcdef','github-commit'],['https://github.com/org/repo','github-repository']])assert.equal(browserSource(url),type);
 assert.equal(browserSource('https://github.com.evil.org/org/repo'),null);
 assert.equal(browserSource('https://slack.com.evil.org/archives/C'),null);
});

test('Google account path remains selected when authuser query is absent',()=>{assert.equal(new URL(googlePdfUrl('https://docs.google.com/document/u/2/d/abc/edit')).searchParams.get('authuser'),'2');});
test('Google source plugin imports before PDF export and preserves the selected graph',async()=>{const tab={id:1,url:'https://docs.google.com/document/d/abc/edit'},id='11111111-1111-4111-8111-111111111111',calls=[];const result=await saveDesktopPage({tabs:{get:async()=>tab},scripting:{executeScript:async()=>{throw Error('Should not export');}}},tab,{request:async m=>{calls.push(m);return m.action==='capabilities'?{version:2,graphId:id,maxBytes:10000}:{id};}});assert.equal(result,id);assert.equal(calls[1].graphId,id);assert.deepEqual(calls.map(m=>m.action),['capabilities','import-url']);});
