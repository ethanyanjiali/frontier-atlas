import test from 'node:test';
import assert from 'node:assert/strict';
import {storedMessageHtml} from '../../dist/discussions/message-view.js';
import {readFile} from 'node:fs/promises';

test('stored Study answers retain TeX in lists across reload with local narrow-view styling',async()=>{
 const message={text:String.raw`- \(x_1+2\)
- \[\sum_{i=1}^n \frac{1}{i}\]
- $x^2$ and $$\frac{1}{2}$$`};
 const original=JSON.stringify(message),html=storedMessageHtml(message);
 assert.equal(JSON.stringify(message),original);assert.equal(storedMessageHtml(JSON.parse(original)),html);
 assert.match(html,/<msub>/);assert.match(html,/<mfrac>/);assert.match(html,/∑/);assert.equal(html.match(/class="chat-equation/g).length,4);
 const css=await readFile(new URL('../../dist/discussions/vendor/math.css',import.meta.url),'utf8');
 assert.match(css,/data:font\/woff2/);assert.match(css,/overflow-x:auto/);assert.doesNotMatch(css,/url\(https?:/);
});
test('currency, fenced code and code spans stay literal and unsafe or invalid math is escaped',()=>{
 const literal='$10 to $20 and `\\(x_1\\)`\n\n```\n$$x$$\n```';
 const html=storedMessageHtml({text:literal});assert.doesNotMatch(html,/katex/);assert.match(html,/\$10 to \$20/);
 for(const text of [String.raw`\(\href{https://example.org}{x}\)`,String.raw`\(\includegraphics{test}\)`,String.raw`\(\bad{<img>}\)`,String.raw`\(\def\x{\x}\x\)`]){
  const failed=storedMessageHtml({text});assert.doesNotMatch(failed,/<img|<a |class="katex"/);assert.ok(failed.includes(text.replace('<img>','&lt;img&gt;')));
 }
});
