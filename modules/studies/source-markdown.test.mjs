import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from 'cheerio';
import {renderSourceMarkdown,isMarkdownSource,markdownPassages,markdownLinks} from '../../dist/studies/source-markdown.js';
import {sourceOffset} from '../../dist/studies/selection.js';
const render=text=>load(renderSourceMarkdown({text,start:0}));

test('Study shares GFM parsing for headings, emphasis, nested/task lists, quotes, rules and code',()=>{
 const text='# Title\n\nPlain **bold 🧪 text** and *italic* and ~~old~~.\n\n3. First\n4. Second\n   - Nested\n\n- [x] Done\n- [ ] Next\n\n> Quoted **point**\n> continuation\n\n---\n\n```js\nconst text = "<script>";\n```\n\nUse `inline code`.\n';
 const $=render(text);assert.equal($('h1').text(),'Title');assert.equal($('strong').first().text(),'bold 🧪 text');assert.equal($('em').text(),'italic');assert.equal($('del').text(),'old');
 assert.equal($('ol').attr('start'),'3');assert.equal($('ol ul li').text(),'Nested');assert.equal($('input[checked]').length,1);assert.equal($('input[disabled]').length,2);
 assert.equal($('blockquote').text(),'Quoted point continuation');assert.equal($('hr').length,1);assert.equal($('pre code').text(),'const text = "<script>";');assert.equal($('script').length,0);assert.equal($('code').last().text(),'inline code');
 const bold=$('strong .source-block').first();assert.equal(Number(bold.attr('data-start')),text.indexOf('bold'));assert.equal(text.slice(Number(bold.attr('data-start')),Number(bold.attr('data-start'))+bold.text().length),bold.text());
});

test('multiline nesting, CRLF and decoded entities retain precise source ranges',()=>{
 const text='> **Quoted** &amp; value\r\n> second line\r\n\r\n- Entry\r\n  continuation\r\n\r\n```text\r\nline one\r\nline two\r\n```';
 const $=render(text);assert.equal($('blockquote').text(),'Quoted & value second line');assert.equal($('li').text(),'Entry continuation');assert.equal($('pre code').text(),'line one\nline two');
 for(const el of $('.source-block').toArray()){
  const leaf=$(el),dataset={start:leaf.attr('data-start'),sourceMap:leaf.attr('data-source-map')};
  const ranges=dataset.sourceMap?JSON.parse(dataset.sourceMap):Array.from(leaf.text(),()=>null);
  if(dataset.sourceMap)assert.equal(ranges.length,leaf.text().length);
  const start=sourceOffset({dataset},0),end=sourceOffset({dataset},leaf.text().length,true);assert.ok(start>=0&&end<=text.length&&end>=start);
  if(leaf.text().includes('&')){const i=leaf.text().indexOf('&');assert.equal(text.slice(sourceOffset({dataset},i),sourceOffset({dataset},i+1,true)),'&amp;');}
 }
});

test('tables render inline Markdown and links without executing HTML or fetching images',()=>{
 const text='| Name | Detail |\n|---|---|\n| **Alpha** | [safe](https://example.org) |\n\n[unsafe](javascript:alert(1)) ![image](https://example.org/tracker.png)\n\n<script>alert(1)</script>\n';
 const $=render(text);assert.equal($('table strong').text(),'Alpha');assert.equal($('a').length,1);assert.equal($('a').attr('rel'),'noopener noreferrer');assert.equal($('img,script,iframe').length,0);assert.ok($.text().includes('<script>alert(1)</script>'));
});

test('whole-document references survive section rendering and Markdown passages keep source intact',()=>{
 const text='[Reference][ref]\n\n[ref]: https://example.org\n\n## Section\n\n**Bold**\n';
 const parts=markdownPassages(text,15);assert.equal(parts.map(p=>p.text).join(''),text);for(const p of parts)assert.equal(p.text,text.slice(p.start-15,p.end-15));
 const $=load(parts.map(p=>renderSourceMarkdown(p,[],markdownLinks(text))).join(''));assert.equal($('a').text(),'Reference');assert.equal($('a').attr('href'),'https://example.org/');assert.equal($('h2').text(),'Section');
});

test('Markdown is explicit for md files or detected in legacy text, never guessed from PDF/transcript punctuation',()=>{
 assert.equal(isMarkdownSource({text:'Just prose',textFormat:'markdown'}),true);assert.equal(isMarkdownSource({text:'Just prose',filename:'notes.md'}),true);
 assert.equal(isMarkdownSource({text:'# Title\n\nBody',basis:'text'}),true);assert.equal(isMarkdownSource({text:'# Caption',basis:'transcript'}),false);assert.equal(isMarkdownSource({text:'1. Extracted PDF',basis:'document'}),false);assert.equal(isMarkdownSource({text:'Ordinary sentence.',basis:'text'}),false);
 for(const text of ['Title\n=====','Only *emphasis* here.','Use `code`.','**x**','~~removed~~'])assert.equal(isMarkdownSource({text,basis:'text'}),true,text);
});

test('highlight markers follow visible Markdown text while the pinned raw source stays unchanged',()=>{
 const text='Before **bold** after',start=text.indexOf('bold');const $=load(renderSourceMarkdown({text,start:0},[{id:'annotation',highlighted:true,start,end:start+4}]));
 assert.equal($('strong mark').text(),'bold');assert.equal($('mark').attr('data-annotation'),'annotation');assert.equal(text,'Before **bold** after');
});
