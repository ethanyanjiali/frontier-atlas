import test from 'node:test';import assert from 'node:assert/strict';import {storedMessageHtml,sourceBadgesHtml} from '../../dist/discussions/message-view.js';
test('saved provider sources and inline citations share pills, with escaped titles and safe URLs',()=>{
 const sources=[{url:'https://example.com/report',title:'<visual_element id="e1"> Report & evidence'},{url:'https://example.com/report',title:'Duplicate'},{url:'javascript:alert(1)',title:'bad'},{url:'https://user:password@example.org',title:'bad'}];
 for(const provider of ['codex','custom','api']){const html=storedMessageHtml({provider,text:'Read [the report](https://example.org).',sources});assert.equal((html.match(/class="chat-source-badge"/g)||[]).length,2);assert.match(html,/Report &amp; evidence/);assert.doesNotMatch(html,/visual_element|javascript:|password|Duplicate/);}
 assert.equal(sourceBadgesHtml(null),'');assert.equal(sourceBadgesHtml([{url:'https://example.org',title:'x'.repeat(1000)}]).match(/>(x+)… ↗</)[1].length,117);
});
