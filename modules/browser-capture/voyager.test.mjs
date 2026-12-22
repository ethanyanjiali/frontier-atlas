import test from 'node:test';
import assert from 'node:assert/strict';
import {browserSource} from './extension/source-pages.js';
import {voyagerSnapshot} from './extension/voyager.js';

const tab={windowId:1,id:4,url:'https://openai.com/index/voyager/',active:true};
const box={x:50,y:100,w:400,h:260,vw:800,vh:600,visible:true,ready:true};
function fixture(){
 const state={active:true,restored:false};
 const chrome={
  tabs:{get:async()=>({...tab,active:state.active}),captureVisibleTab:async()=>{if(state.switchTab)state.active=false;return 'pixels';}},
  scripting:{executeScript:async({args:[action,index]})=>{
   if(action==='restore')state.restored=true;
   const result=action===null?index:action==='start'?2:index===0?{...box,visible:false}:box;
   return [{result}];
  }}
 };
 return {chrome,state};
}
test('Voyager keeps figure positions when a panel is obscured',async()=>{
 assert.equal(browserSource(tab.url),'voyager');
 assert.equal(browserSource(tab.url+'other'),null);
 assert.equal(browserSource('https://example.org/index/voyager/'),null);
 const {chrome,state}=fixture();
 const result=await voyagerSnapshot(chrome,tab,()=>{},{wait:async()=>{},cropImage:async()=>'crop'});
 assert.deepEqual(result,[null,'crop']);assert.ok(state.restored);
});
test('Voyager discards screenshots on tab change and restores position',async()=>{
 const {chrome,state}=fixture();state.switchTab=true;
 await assert.rejects(voyagerSnapshot(chrome,tab,()=>{},{wait:async()=>{},cropImage:()=>assert.fail()}),/Keep Voyager/);
 assert.ok(state.restored);
});
