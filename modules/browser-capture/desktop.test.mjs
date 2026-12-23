import test from 'node:test';import assert from 'node:assert/strict';import {saveDesktopPage,nativeRequest} from './extension/desktop.js';
const graphId='12345678-1234-1234-1234-123456789012',id='87654321-1234-1234-1234-123456789012',tab={id:1,url:'https://example.com/article',title:'Article'};
test('desktop API import uses native transport and opens no localhost tab',async()=>{const messages=[],chrome={tabs:{get:async()=>tab}};const result=await saveDesktopPage(chrome,tab,{request:async m=>{messages.push(m);return m.action==='capabilities'?{version:2,graphId,maxBytes:32000000}:{id};}});assert.equal(result,id);assert.deepEqual(messages.map(m=>m.action),['capabilities','import-url']);assert.equal(messages[1].graphId,graphId);});
test('desktop PDF fallback preserves captured bytes and graph destination',async()=>{const messages=[],chrome={tabs:{get:async()=>tab},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async()=>({data:Buffer.from('%PDF-fixture').toString('base64')})}};await saveDesktopPage(chrome,tab,{request:async m=>{messages.push(m);return m.action==='capabilities'?{version:2,graphId,maxBytes:32000000}:m.action==='import-url'?{unsupported:true}:{id};}});assert.equal(messages[2].action,'upload');assert.equal(messages[2].graphId,graphId);assert.deepEqual(messages[2].metadata.nodeIds,[]);});
test('native errors do not silently fall back to localhost',async()=>{await assert.rejects(nativeRequest({runtime:{sendNativeMessage:async()=>{throw Error('missing')}}},{action:'capabilities'}),/updated Atlas/);await assert.rejects(saveDesktopPage({tabs:{get:async()=>tab}},tab,{request:async()=>{throw Error('read-only')}}),/read-only/);});
test('duplicate native capture is not reported as a new successful save',async()=>{await assert.rejects(nativeRequest({runtime:{sendNativeMessage:async()=>({id,duplicate:true})}},{action:'import-url'}),error=>error.code==='ALREADY_SAVED'&&error.message==='Already saved in Atlas.');});
test('automatic RedNote media capture transfers observed media URL and context without PDF fallback',async()=>{
 const tab={id:1,url:'https://www.rednote.com/discovery/item/abc',title:'Video'},messages=[];
 const chrome={tabs:{get:async()=>tab},scripting:{executeScript:async options=>options.func.name==='inspectMedia'?[{result:{hasMedia:true,title:'Video',text:'Post publication label: Nov 6 湖北\nPost published time (note.time): 2026-11-06T09:49:17.000Z\n\nDescription',candidates:[{url:'https://sns-v11.rednotecdn.com/video.mp4',kind:'video'}]}}]:[]}};
 const request=async m=>{messages.push(m);return m.action==='capabilities'?{version:2,maxBytes:32*1024*1024,graphId:'11111111-1111-4111-8111-111111111111'}:{id:'22222222-2222-4222-8222-222222222222'};};
 await saveDesktopPage(chrome,tab,{request});assert.equal(messages.at(-1).mode,'rednote-media');assert.equal(messages.at(-1).text,'Post publication label: Nov 6 湖北\nPost published time (note.time): 2026-11-06T09:49:17.000Z\n\nDescription');assert.equal(messages.some(m=>m.action==='upload'||m.action==='import-url'),false);
});

test('automatic authenticated page capture checks the connected body reader before printing',async()=>{
 const page={...tab,url:'https://mail.google.com/mail/u/0/#inbox/example'},messages=[];
 const saved=await saveDesktopPage({tabs:{get:async()=>page}},page,{request:async m=>{
  messages.push(m);return m.action==='capabilities'?{version:2,graphId,bodyReader:true,maxBytes:32000000}:{id};
 }});
 assert.equal(saved,id);assert.deepEqual(messages[1],{action:'import-url',graphId,url:page.url,readerOnly:true});
});
