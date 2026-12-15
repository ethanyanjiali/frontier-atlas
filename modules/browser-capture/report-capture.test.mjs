import test from 'node:test';
import assert from 'node:assert/strict';
import {saveMode} from './extension/modes.js';
import {captureMetadata} from './extension/capture.js';
import {browserSource} from './extension/source-pages.js';

const graphId='11111111-1111-4111-8111-111111111111';
const local='file:///private/library/Example%20Report.html?secret#part';
const published='https://claude.ai/artifact/Sample_123';
const frame='https://example.frame.claudeusercontent.com/_f/123/';
function fixture(url,{allowed=true,src=frame,copies=1}={}){
 const tab={id:1,url,title:url,active:true,status:'complete'};
 const messages=[],printed=[],html=[],removed=[];
 const chrome={
  extension:{isAllowedFileSchemeAccess:async()=>allowed},
  tabs:{get:async id=>id===1?tab:{id,status:'complete'},create:async()=>({id:2}),remove:async id=>removed.push(id),
   onUpdated:{addListener(){},removeListener(){}}},
  runtime:{getURL:path=>'chrome-extension://fixture/'+path,sendMessage:async input=>{html.push(input.html);return {ready:true};}},
  scripting:{executeScript:async ({target,args})=>{
   if(!target.allFrames)return [{frameId:0,result:src}];
   assert.deepEqual(args,[frame]);
   return [{frameId:0,result:null},...Array.from({length:copies},(_,i)=>({frameId:i+1,result:'<main>Report body</main>'}))];
  }},
  debugger:{attach:async target=>printed.push(target.tabId),detach:async()=>{},
   sendCommand:async(_,method)=>method==='Page.printToPDF'?{data:btoa('%PDF-fixture')}:{result:{value:960}}}
 };
 const request=async input=>{
  messages.push(input);
  if(input.action==='capabilities')return {version:2,graphId,maxBytes:33554432};
  assert.equal(input.action,'upload');return {id:graphId};
 };
 return {chrome,tab,messages,printed,html,removed,save:mode=>saveMode(chrome,tab,mode,{request})};
}

for(const mode of ['auto','print']){
 test(mode+' prints only the active local HTML tab and sends no source path',async()=>{
  const f=fixture(local);await f.save(mode);
  assert.deepEqual(f.printed,[1]);assert.deepEqual(f.messages.map(m=>m.action),['capabilities','upload']);
  assert.doesNotMatch(JSON.stringify(f.messages),/file:|private|library|secret/);
  const {metadata}=f.messages[1];assert.equal(metadata.filename,'Example Report.pdf');
  assert.deepEqual(metadata.capture,{protocolVersion:1,method:'chrome-print',title:'Example Report',local:true});
 });
 test(mode+' prints only a detached copy of the Claude report and retains the published URL',async()=>{
  const f=fixture(published);await f.save(mode);
  assert.deepEqual(f.html,['<main>Report body</main>']);assert.deepEqual(f.printed,[2]);assert.deepEqual(f.removed,[2]);
  assert.deepEqual(f.messages.map(m=>m.action),['capabilities','upload']);
  assert.equal(f.messages[1].metadata.capture.url,published);assert.doesNotMatch(JSON.stringify(f.messages),/claudeusercontent/);
 });
}
test('file access is opt-in, limited to HTML and cancelled on navigation',async()=>{
 const denied=fixture(local,{allowed:false});await assert.rejects(denied.save(),/Allow access to file URLs/);
 assert.deepEqual(denied.messages,[]);
 for(const url of ['file://remote/share/report.html','file:///folder/','file:///private/notes.txt','file:///private/notes.pdf','chrome://settings'])assert.throws(()=>captureMetadata({url}));
 const f=fixture(local);await assert.rejects(f.save('screenshot'),/local HTML/);
 f.tab.active=false;await assert.rejects(f.save(),/selected/);assert.deepEqual(f.printed,[]);
 f.tab.active=true;let reads=0;f.chrome.tabs.get=async()=>++reads===1?f.tab:{...f.tab,url:'file:///other.html'};
 await assert.rejects(f.save(),/changed/);assert.ok(f.messages.every(m=>m.action==='capabilities'));
});
test('skip viewer shell, unexpected hosts, unavailable and ambiguous reports',async()=>{
 for(const url of ['https://claude.ai/chat/id','https://claude.ai.example/artifact/id','http://claude.ai/artifact/id'])assert.equal(browserSource(url),null);
 for(const options of [{src:null},{src:frame.replace('.com/','.com.example/')},{src:frame.replace('https:','http:')},{copies:0},{copies:2}]){
  const f=fixture(published,options);await assert.rejects(f.save(),/Claude/);
  assert.deepEqual(f.printed,[]);assert.deepEqual(f.messages.map(m=>m.action),['capabilities']);
 }
});

test('declining optional Claude access stops before reading content or contacting desktop',async()=>{
 let click;const prompts=[],errors=[];
 const event={addListener(){}};
 globalThis.chrome={
  runtime:{onInstalled:event,onStartup:event,onMessage:event,onUpdateAvailable:event,getURL:name=>'chrome-extension://fixture/'+name},
  storage:{local:{get:async()=>({})}},
  permissions:{request:async input=>{prompts.push(input);return false;}},
  action:{onClicked:{addListener:fn=>{click=fn;}},setBadgeText:async()=>{},setTitle:async()=>{}},
  contextMenus:{onClicked:event},tabs:{create:async ({url})=>errors.push(new URLSearchParams(new URL(url).hash.slice(1)).get('message'))}
 };
 try{
  await import('./extension/background.js');
  await click({id:1,url:published});
  assert.deepEqual(prompts,[{origins:['https://*.frame.claudeusercontent.com/*']}]);
  assert.equal(errors.length,1);assert.match(errors[0],/Allow access to Claude artifact frames/);
 }finally{delete globalThis.chrome;}
});
