import test from 'node:test';import assert from 'node:assert/strict';import {saveMode,saveCustom} from './extension/modes.js';
const graphId='12345678-1234-1234-1234-123456789012',id='87654321-1234-1234-1234-123456789012',tab={id:1,windowId:3,active:true,title:'Page',url:'https://example.com'};
test('screenshot captures visible pixels without printing and pins graph on transfer',async()=>{const calls=[],chrome={tabs:{get:async()=>tab,captureVisibleTab:async(window,options)=>{assert.equal(window,3);assert.equal(options.format,'png');return 'data:image/png;base64,aGVsbG8=';}}};await saveMode(chrome,tab,'screenshot',{request:async m=>{calls.push(m);return m.action==='capabilities'?{customCapture:true,graphId}:{id};}});assert.equal(calls[1].action,'custom-capture');assert.equal(calls[1].graphId,graphId);assert.equal(calls[1].mode,'screenshot');assert.equal(calls[1].files[0].mimeType,'image/png');});
test('screenshot refuses background tabs and old apps reject new optional mode clearly',async()=>{await assert.rejects(saveMode({tabs:{get:async()=>({...tab,active:false})}},tab,'screenshot'),/selected/);await assert.rejects(saveCustom({}, {url:tab.url},{request:async()=>({version:2,graphId})}),/Update Atlas/);});
test('explicit print bypasses dedicated URL import',async()=>{const calls=[],chrome={tabs:{get:async()=>tab},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async()=>({data:Buffer.from('%PDF-print').toString('base64')})}};await saveMode(chrome,tab,'print',{request:async m=>{calls.push(m);return m.action==='capabilities'?{version:2,graphId,maxBytes:32000000}:{id};}});assert.deepEqual(calls.map(m=>m.action),['capabilities','upload']);});

test('explicit print recovers from foreign extension conflict and cleans up its copy',async()=>{
 for(const ready of [true,false]){
  const calls=[],chrome={
   tabs:{onUpdated:{addListener(){},removeListener(){}},get:async n=>n===1?tab:{status:'complete'},create:async()=>({id:2}),remove:async n=>calls.push(['remove',n])},
   scripting:{executeScript:async()=>[{result:'<html>Loaded article</html>'}]},
   runtime:{getURL:f=>'chrome-extension://atlas/'+f,sendMessage:async()=>ready?{ready:true}:{error:'Copy failed'}},
   debugger:{attach:async t=>{if(t.tabId===1)throw Error('Cannot access a chrome-extension:// URL of different extension');},detach:async()=>{},sendCommand:async()=>({data:Buffer.from('%PDF-copy').toString('base64')})}
  };
  const request=async m=>{calls.push([m.action,m]);return m.action==='capabilities'?{version:2,graphId,maxBytes:32000000}:{id};};
  if(ready){assert.equal(await saveMode(chrome,tab,'print',{request}),id);assert.equal(calls.find(c=>c[0]==='upload')[1].graphId,graphId);}
  else{await assert.rejects(saveMode(chrome,tab,'print',{request}),/Copy failed/);assert.ok(!calls.some(c=>c[0]==='upload'));}
  assert.ok(calls.some(c=>c[0]==='remove'&&c[1]===2));
 }
});
test('unavailable Google export falls back to labeled scrolling pixels, not a fake PDF',async()=>{
 const source={...tab,url:'https://docs.google.com/document/d/abc/edit'},messages=[];let top=0;
 const chrome={tabs:{get:async()=>source,captureVisibleTab:async()=> 'data:image/png;base64,YQ=='},scripting:{executeScript:async ({func,args})=>{if(func.name==='originalPdf')return [{result:null}];if(args[0]==='move')top=args[2];return [{result:args[0]==='restore'?true:{x:0,y:0,width:800,height:600,total:600,top,viewportWidth:800,viewportHeight:600,dpr:1}}];}}};
 await saveMode(chrome,source,'auto',{request:async m=>{messages.push(m);return m.action==='capabilities'?{version:2,graphId,maxBytes:32000000,customCapture:true}:m.action==='import-url'?{unsupported:true}:{id};},scrollOptions:{wait:async()=>{},decode:async()=>({width:800,height:600,close(){}}),makeCanvas:()=>({getContext:()=>({drawImage(){}}),convertToBlob:async()=>new Blob(['png'])})}});
 assert.equal(messages.filter(m=>m.action==='capabilities').length,1);
 const saved=messages.at(-1);assert.equal(saved.action,'custom-capture');assert.equal(saved.mode,'scrolling-screenshot');assert.match(saved.files[0].name,/google-export-unavailable/);assert.ok(!messages.some(m=>m.action==='upload'));
});

test('Space PDF mode uses the dedicated article capture instead of printing the iframe wrapper',async()=>{
 const source={...tab,url:'https://huggingface.co/spaces/author/article'},calls=[];
 await saveMode({tabs:{get:async()=>source},scripting:{executeScript:async()=>[]}},source,'print',{request:async m=>{calls.push(m.action);return m.action==='capabilities'?{version:2,graphId,maxBytes:32000000}:{id};}});
 assert.deepEqual(calls,['capabilities','import-url']);
});
