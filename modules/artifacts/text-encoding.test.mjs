import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import {ArtifactStore} from './store.mjs';
import {extractArtifact} from './extract.mjs';
import {sourceContent} from './content.mjs';
import {decodeEntities,decodeCaptionText} from '../../lib/text-entities.mjs';

test('caption references decode bounded layers without corrupting multilingual text or literal unknown entities',async t=>{
 const cases=[
  ["OpenAI&#39;s &#x27;chip&#X27;", "OpenAI's 'chip'"],
  ['&amp;#39; &amp;quot; &amp;amp; &amp;amp;amp;', "' \" & &amp;"],
  ['中文 Piñata e\u0301 👩🏽‍💻 &#128640; &#x1F680;', '中文 Piñata e\u0301 👩🏽‍💻 🚀 🚀'],
  ['&nbsp;&mdash;&ndash;&lsquo;&rsquo;&ldquo;&rdquo;&hellip;', ' —–‘’“”…'],
  ['&unknown; &#xD800; &#xDFFF; &#1114112; &#0; &#-1; &#xZZ;', '&unknown; &#xD800; &#xDFFF; &#1114112; &#0; &#-1; &#xZZ;'],
  ['&lt;script&gt;not executed&lt;/script&gt;', '<script>not executed</script>'],
  ['keep\r\n\tspacing &amp; punctuation', 'keep\r\n\tspacing & punctuation']
 ];
 for(const [input,expected] of cases)await t.test(input,()=>{assert.equal(decodeCaptionText(input),expected);assert.ok(decodeCaptionText(input).isWellFormed());});
 assert.equal(decodeEntities('&amp;#39;'),'&#39;','ordinary HTML text decoding is one layer');
});

test('fetching HTML across UTF-8 chunk boundaries preserves characters, code, tables and immutable originals',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-fetch-encoding-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const html='<!doctype html><article><h1>Piñata &#39;design&#39; 中文 🚀</h1><h2>作者的章节</h2><p>OpenAI&#39;s &amp; &quot;GPU&quot; e\u0301 👩🏽‍💻</p><pre>if x &lt; 3:\n    print(&quot;literal &amp;#39;&quot;)</pre><table><tr><th>指标</th><th>Value</th></tr><tr><td>吞吐量</td><td>1 &lt; 2</td></tr></table><script>SHOULD_NOT_APPEAR</script></article>';
 const bytes=Buffer.from(html),chunks=Array.from(bytes,b=>Buffer.from([b]));
 const store=await new ArtifactStore(directory,{capture:async url=>({stream:Readable.from(chunks),mimeType:'text/html',filename:'source.html',originalUrl:url,finalUrl:url})}).init({resume:false});
 const item=await store.url({url:'https://fixture.example/article',title:'Fixture',autoTitle:false,autoSummary:false});
 const extracted=await extractArtifact(item,store.objectPath(item.id));
 assert.match(extracted.text,/Piñata 'design' 中文 🚀/);assert.match(extracted.text,/作者的章节/);assert.match(extracted.text,/OpenAI's & "GPU" e\u0301 👩🏽‍💻/);
 assert.match(extracted.text,/if x < 3:\n    print\("literal &#39;"\)/);assert.match(extracted.text,/指标 \| Value\n吞吐量 \| 1 < 2/);
 assert.ok(!extracted.text.includes('SHOULD_NOT_APPEAR'));assert.ok(!extracted.text.includes('�'));assert.ok(extracted.text.isWellFormed());
 assert.deepEqual(await readFile(store.objectPath(item.id)),bytes);
});

test('already-plain captions, plain text and Markdown retain literal entity notation while fetched embed markup decodes once',()=>{
 const literal='Document explains &#39;, &amp; and <img onerror="example()">. 中文 🚀';
 for(const mime of ['text/plain','text/markdown'])assert.equal(sourceContent(literal,mime).text,literal);
 const json=JSON.stringify({schema:'atlas.youtube.v1',metadata:{},transcript:{textEncoding:'plain',segments:[{text:literal,offset:0}]}});
 assert.equal(sourceContent(json,'application/json').text,literal);
 const embed=sourceContent(JSON.stringify({provider_name:'Example',html:'<blockquote>OpenAI&#39;s &amp; literal &amp;#39;</blockquote>'}),'application/json');
 assert.equal(embed.text.trim(),"OpenAI's & literal &#39;");
});
