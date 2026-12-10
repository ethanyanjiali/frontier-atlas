import test from 'node:test';import assert from 'node:assert/strict';import {withSpacePage} from './extension/space-page.js';import {decodeScreenshot} from './extension/scroll-capture.js';
test('screenshot decoder needs no fetch under restrictive connect-src',async()=>{
 const oldFetch=globalThis.fetch,oldBitmap=globalThis.createImageBitmap;
 try{globalThis.fetch=()=>{throw Error('CSP blocked');};globalThis.createImageBitmap=async blob=>{assert.equal(blob.type,'image/png');assert.equal(await blob.text(),'abc');return 'bitmap';};assert.equal(await decodeScreenshot('data:image/png;base64,YWJj'),'bitmap');await assert.rejects(decodeScreenshot('https://example.com'),/invalid/);}finally{globalThis.fetch=oldFetch;globalThis.createImageBitmap=oldBitmap;}
});
test('Space scrolling uses its own active article tab and cleans up after success or failure',async()=>{
 for(const fail of [false,true]){const actions=[],source={id:2,windowId:4,url:'https://author-article.hf.space/',active:true,status:'complete'};
 const chrome={debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async(_target,method)=>{assert.equal(method,"Page.captureScreenshot");return {data:"YWJj"};}},scripting:{executeScript:async()=>[{result:[source.url]}]},tabs:{create:async o=>{actions.push(o);return source;},get:async()=>source,remove:async id=>actions.push(['remove',id]),update:async(id,o)=>actions.push(['update',id,o]),onUpdated:{addListener(){},removeListener(){}}}};
 const run=withSpacePage(chrome,{id:1,windowId:4,url:'https://huggingface.co/spaces/author/article'},async (tab,scoped)=>{assert.equal(tab.id,2);assert.equal(await scoped.tabs.captureVisibleTab(),"data:image/png;base64,YWJj");if(fail)throw Error('capture failed');return 'image';});if(fail)await assert.rejects(run,/capture failed/);else assert.equal(await run,'image');assert.deepEqual(actions.at(-2),['remove',2]);assert.deepEqual(actions.at(-1),['update',1,{active:true}]);}
});
test('Space scrolling rejects foreign embeds before opening any tab',async()=>{
 await assert.rejects(withSpacePage({scripting:{executeScript:async()=>[{result:['https://evil.test/']}]},tabs:{create:()=>assert.fail('must not open')}},{url:'https://huggingface.co/spaces/a/b'},()=>assert.fail()),/identify/);
});

test('Space capture detaches debugger but preserves a temporary tab navigated by the user',async()=>{
 const article='https://author-article.hf.space/',actions=[];
 let current={id:2,url:article,status:'complete',active:true};
 const chrome={
  scripting:{executeScript:async()=>[{result:[article]}]},
  debugger:{attach:async target=>actions.push(['attach',target.tabId]),detach:async target=>actions.push(['detach',target.tabId])},
  tabs:{create:async()=>current,get:async()=>current,remove:async()=>assert.fail('must preserve navigated tab'),update:async()=>assert.fail('must not steal focus'),onUpdated:{addListener(){},removeListener(){}}}
 };
 await withSpacePage(chrome,{id:1,windowId:4,url:'https://huggingface.co/spaces/author/article'},async()=>{current={...current,url:'https://example.com/'};});
 assert.deepEqual(actions,[['attach',2],['detach',2]]);
});

test('Space capture cleans up after debugger permission failure without attempting a screenshot',async()=>{
 const article='https://author-article.hf.space/',actions=[];
 const source={id:2,url:article,status:'complete',active:true};
 const chrome={
  scripting:{executeScript:async()=>[{result:[article]}]},
  debugger:{attach:async()=>{throw Error('debugger unavailable');},detach:async()=>assert.fail('not attached')},
  tabs:{create:async()=>source,get:async()=>source,remove:async id=>actions.push(['remove',id]),update:async(id,opts)=>actions.push(['update',id,opts]),onUpdated:{addListener(){},removeListener(){}}}
 };
 await assert.rejects(withSpacePage(chrome,{id:1,windowId:4,url:'https://huggingface.co/spaces/author/article'},()=>assert.fail('must not capture')),/debugger unavailable/);
 assert.deepEqual(actions,[['remove',2],['update',1,{active:true}]]);
});
