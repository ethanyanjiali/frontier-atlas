import test from 'node:test';
import assert from 'node:assert/strict';
import {articleContent} from './article.mjs';

test('one article split by full-width media retains its last section and excludes page chrome',()=>{
 const result=articleContent(`<header>outside</header><figure><video poster="demo.png"></video><figcaption>Demo</figcaption></figure>
 <article><p>Opening</p></article><figure><img src="a.jpg"><figcaption>Diagram</figcaption></figure>
 <aside><p>outside</p></aside><article><h2>Results</h2><table><tr><td>42</td></tr></table><p>Conclusion</p></article>
 <article><h2>References</h2><ol><li>Final marker</li></ol></article><footer><p>outside</p></footer>`);
 assert.match(result.text,/Demo.*Opening.*Diagram.*Results.*42.*Conclusion.*Final marker/s);
 assert.doesNotMatch(result.text,/outside|Open the original/);
 assert.deepEqual(result.blocks.filter(b=>b.type==='image').map(b=>b.src),['demo.png','a.jpg']);
 assert.equal(result.partial,true);
});
test('a contents list can connect separate prose sections without figures',()=>{
 const a=articleContent('<nav><a href="#a">A</a><a href="#b">B</a></nav><main><article><h2 id="a">One</h2><p>Start</p></article><article><h2 id="b">Two</h2><p>End</p></article></main>');
 assert.match(a.text,/Start.*End/s);
});
test('feeds, teasers and other independent posts stay separate',()=>{
 for(const html of [
 '<article><p>Wanted</p></article><article><p>Other</p></article>',
 '<article><p>Wanted</p></article><figure></figure><article><h2><a href="/other">Other</a></h2><p>Other</p></article>',
 '<div role="feed"><article><p>Wanted</p></article><figure></figure><article><p>Other</p></article></div>'
 ])assert.equal(articleContent(html).text,'Wanted');
});
test('empty graphics never count as captured and static values remain available',()=>{
 const a=articleContent('<article><figure id="plot"><svg role="img"></svg><div><b>Alpha</b><span>17 ms</span></div><figcaption>Timing</figcaption></figure></article>');
 assert.equal(a.partial,true);
 assert.match(a.text,/Alpha 17 ms/);
 assert.equal(a.blocks.some(b=>b.type==='image'),false);
 assert.equal(a.blocks.find(b=>b.type==='unsupported').href,'#plot');
});
