import test from 'node:test';import assert from 'node:assert/strict';import {createPlugin} from './plugin.mjs';
test('document adapter uses literal arguments and passes metadata/comments without invoking a model',async()=>{
 let args;const plugin=createPlugin({apiVersion:1},{run:async(...values)=>{args=values;return {stdout:JSON.stringify({title:'Plan',text:'# Body',metadata:{modifiedAt:'2026-11-19T12:00:00Z'},comments:[{text:'Review',author:'Reader'}]})};}});
 const result=await plugin.capture.fetch({settings:{executable:'/example/bin/document-cli'}},{url:'https://docs.google.com/document/d/example/edit',maxBytes:10000});assert.equal(args[0],'/example/bin/document-cli');assert.equal(args[2].shell,false);assert.equal(args[2].timeout,45000);assert.equal(result.comments[0].text,'Review');assert.equal(result.metadata.modifiedAt,'2026-11-19T12:00:00Z');
 await assert.rejects(plugin.capture.fetch({settings:{}},{url:'https://other.example/document',maxBytes:1000}),/Unsupported/);
});
