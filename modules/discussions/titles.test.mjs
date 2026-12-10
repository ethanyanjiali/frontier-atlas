import test from 'node:test';
import assert from 'node:assert/strict';
import {discussionTitles} from './titles.mjs';
import {toolActivityHtml} from '../../dist/discussions/message-view.js';
test('titles select a small restricted model and bound supplied conversation evidence',async()=>{
 let request;const title=discussionTitles({models:async()=>({models:[{id:'large'},{id:'gpt-6-luna',efforts:['low']}]}),generateText:async r=>{request=r;return {text:'{"title":"Understanding datacenter power"}',model:r.model,provider:'codex'};}});
 const result=await title([{role:'user',text:'x'.repeat(7000)},{role:'tool',text:'private tool payload'},{role:'assistant',text:'Answer'}]);
 assert.equal(result.title,'Understanding datacenter power');assert.equal(request.modelClass,'economy');assert.equal(JSON.parse(request.input)[0].text.length,6000);assert.ok(!request.input.includes('private tool'));assert.equal(request.onActivity,undefined);
});
test('web evidence starts collapsed and rejects unsafe links',()=>{
 const html=toolActivityHtml(JSON.stringify({tool:'web_search',arguments:{query:'test'},result:{sources:[{title:'Source',url:'https://example.org'},{title:'bad',url:'javascript:alert(1)'}]}}));
 assert.match(html,/<details class="discussion-web-sources">/);assert.ok(!html.includes(' open'));assert.match(html,/1 sources/);assert.ok(!html.includes('javascript:'));
});
