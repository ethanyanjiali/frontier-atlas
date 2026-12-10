import test from 'node:test';import assert from 'node:assert/strict';
import {artifactDateResearch} from './date-research.mjs';
test('web date requires a real search and an observed supporting source; no artifact text is sent',async()=>{
 let request;const runtime={models:async()=>({models:[{id:'gpt-6-luna'}]}),generateText:async r=>{request=r;await r.onActivity({tool:'web_search',status:'complete',sources:[{url:'https://publisher.test/story'}]});return {text:JSON.stringify({value:'2026-11-15',basis:'publication',evidence:'Published November 15',sourceUrl:'https://publisher.test/story'})};}};
 const date=await artifactDateResearch(runtime)({title:'Public story',source:{originalUrl:'https://publisher.test/story'},summary:'Private notes',text:'Private full text'});
 assert.equal(date.method,'web');assert.equal(date.sourceUrl,'https://publisher.test/story');assert.ok(!request.input.includes('Private'));assert.equal(request.modelClass,'economy');
 runtime.generateText=async()=>({text:JSON.stringify({value:'2026-11-15',sourceUrl:'https://unseen.test'})});assert.equal(await artifactDateResearch(runtime)({title:'Story'}),null);
});
test('versioned documentation release proxy retains estimate and observed release provenance',async()=>{
 const sourceUrl='https://vendor.test/releases/v3.2';let request;
 const runtime={models:async()=>({}),generateText:async r=>{request=r;await r.onActivity({tool:'web_search',status:'complete',sources:[{url:sourceUrl}]});return {text:JSON.stringify({value:'2026-11-10',basis:'publication',evidence:'Example SDK 3.2 release date used as proxy for undated documentation.',sourceUrl})};}};
 const research=artifactDateResearch(runtime),item={title:'Example SDK documentation',createdAt:'2026-11-22T00:00:00Z',source:{originalUrl:'https://vendor.test/docs/3.2'}};
 const found=await research(item);assert.equal(found.estimated,true);assert.equal(found.sourceUrl,sourceUrl);assert.match(found.evidence,/proxy/);assert.equal(JSON.parse(request.input).allowVersionFallback,true);
 await research(item,{allowVersionFallback:false});assert.equal(JSON.parse(request.input).allowVersionFallback,false);assert.equal(JSON.parse(request.input).capturedAt,item.createdAt);
});
