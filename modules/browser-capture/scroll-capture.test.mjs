import test from 'node:test';import assert from 'node:assert/strict';import {scrollingScreenshot,stitchPlan} from './extension/scroll-capture.js';
const tab={id:1,windowId:2,active:true,url:'https://example.com'};
function fixture({fail=false,navigate=false}={}){let top=0,captures=0;const actions=[],draws=[],g={x:10,y:20,width:800,height:600,total:1400,viewportWidth:1000,viewportHeight:800,dpr:2};const chrome={tabs:{get:async()=>({...tab,url:navigate&&captures?'https://other.example':tab.url}),captureVisibleTab:async()=>{captures++;if(fail)throw Error('capture failed');return 'data:image/png;base64,YQ==';}},scripting:{executeScript:async({args:[action,token,value]})=>{actions.push(action);if(action==='move')top=Math.min(value,800);return [{result:action==='restore'?true:{...g,top}}];}}};return {chrome,actions,draws,options:{wait:async ms=>assert.ok(ms>=500),makeCanvas:()=>({getContext:()=>({drawImage:(...a)=>draws.push(a)}),convertToBlob:async()=>new Blob(['png'])}),decode:async()=>({width:2000,height:1600,close(){}})}};}
test('scrolling capture crops a nested pane, removes overlap and restores position',async()=>{const f=fixture(),result=await scrollingScreenshot(f.chrome,tab,f.options);assert.equal(result.frames,3);assert.equal(result.partial,false);assert.equal(f.actions.at(-1),'restore');assert.deepEqual(f.draws.map(a=>a[6]),[0,1200,2240]);assert.deepEqual(f.draws.map(a=>a[8]),[1200,1040,560]);});
test('capture failure or tab navigation restores surface and yields no image',async()=>{for(const flags of [{fail:true},{navigate:true}]){const f=fixture(flags);await assert.rejects(scrollingScreenshot(f.chrome,tab,f.options));assert.equal(f.actions.at(-1),'restore');}});
test('long pages have bounded canvas memory and explicit partial coverage',()=>{const p=stitchPlan({width:2000,height:800,total:100000,viewportWidth:2000,viewportHeight:800,dpr:3});assert.equal(p.partial,true);assert.ok(p.pixelWidth*p.pixelHeight<=32100000);assert.ok(p.height<=16000);assert.throws(()=>stitchPlan({width:0}));});

test('every injected argument is JSON-serializable, including begin, measure and restore',async()=>{
 const f=fixture(),execute=f.chrome.scripting.executeScript,calls=[];
 f.chrome.scripting.executeScript=async injection=>{
  // Chrome rejects undefined arguments rather than converting them to JSON null.
  const serialized=JSON.parse(JSON.stringify(injection.args));
  assert.deepEqual(injection.args,serialized,'Chrome scripting arguments must survive JSON serialization unchanged');
  calls.push(injection.args);return execute(injection);
 };
 await scrollingScreenshot(f.chrome,tab,f.options);
 for(const action of ['begin','measure','restore']){const matches=calls.filter(args=>args[0]===action);assert.ok(matches.length);assert.ok(matches.every(args=>args.length===2));}
 assert.ok(calls.filter(args=>args[0]==='move').every(args=>args.length===3&&Number.isFinite(args[2])));
});
