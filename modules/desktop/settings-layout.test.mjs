import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {load} from 'cheerio';
test('all Settings tab panels belong to the scrolling content above one footer',async()=>{
 const $=load(await readFile(new URL('../../desktop/ui/index.html',import.meta.url),'utf8'));
 const tabs=$('.settings-tabs [role=tab]').toArray();assert.equal(tabs.length,4);
 for(const tab of tabs){const panel=$('#'+$(tab).attr('aria-controls'));assert.equal(panel.length,1);assert.ok(panel.parent().hasClass('settings-content'));assert.equal(panel.attr('aria-labelledby'),$(tab).attr('id'));}
 assert.equal($('#setup>.settings-footer').length,1);assert.ok($('#setup').children().last().hasClass('settings-footer'));
 assert.equal(new Set(tabs.map(t=>$(t).attr('data-icon'))).size,4);assert.ok(tabs.every(t=>$(t).attr('data-icon')));
});
