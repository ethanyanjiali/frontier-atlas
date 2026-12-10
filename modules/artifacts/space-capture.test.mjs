import test from 'node:test';import assert from 'node:assert/strict';import {Readable} from 'node:stream';
import {captureArtifactUrl,dedicatedCapture} from './capture.mjs';
const url='https://huggingface.co/spaces/author/article',embedded='https://author-article.hf.space/?__theme=system';
const page=html=>({stream:Readable.from([html]),mimeType:'text/html'});
test('Space capture resolves the observed public iframe and preserves wrapper provenance',async()=>{
 const calls=[];const result=await captureArtifactUrl(url,{capture:async u=>{calls.push(u);return {...page(u===url?`<iframe src="${embedded}"></iframe>`:'<article>Actual content</article>'),finalUrl:u};}});
 assert.deepEqual(calls,[url,embedded]);assert.equal(result.originalUrl,url);assert.equal(result.finalUrl,embedded);assert.equal(result.captureMethod,'huggingface-space');assert.equal(result.sourceMetadata.embeddedUrl,embedded);assert.equal(await dedicatedCapture(url),true);assert.equal(await dedicatedCapture(url+'/tree/main'),false);
 let text='';for await(const chunk of result.stream)text+=chunk;assert.match(text,/Actual content/);
});
test('invalid or ambiguous embeds fail without fetching arbitrary hosts or saving the wrapper',async()=>{
 for(const html of ['<iframe src="http://localhost/"></iframe>','<iframe src="https://foo.hf.space.evil.test/"></iframe>','<iframe src="https://u:p@foo.hf.space/"></iframe>','<iframe src="https://a.hf.space/"></iframe><iframe src="https://b.hf.space/"></iframe>']){let calls=0;await assert.rejects(captureArtifactUrl(url,{capture:async()=>{calls++;return page(html);}}),/identify/);assert.equal(calls,1);}
});
test('embedded retrieval errors propagate, and wrapper size is bounded',async()=>{
 await assert.rejects(captureArtifactUrl(url,{capture:async u=>{if(u===embedded)throw Error('HTTP 503');return page(`<iframe src="${embedded}"></iframe>`);}}),/503/);
 await assert.rejects(captureArtifactUrl(url,{capture:async()=>page('x'.repeat(2*1024*1024+1))}),/limit/);
});

test('Space capture discovers a same-origin publisher PDF without replacing saved HTML',async()=>{
 const result=await captureArtifactUrl(url,{capture:async u=>({...page(u===url?`<iframe src="${embedded}"></iframe>`:'<article><pre>  indented code</pre><svg></svg><a href="/original.pdf">PDF</a><a href="https://foreign.test/file.pdf">Other</a></article>'),finalUrl:u})});
 assert.equal(result.sourceMetadata.publisherPdfUrl,'https://author-article.hf.space/original.pdf');let html='';for await(const c of result.stream)html+=c;assert.match(html,/<pre>  indented code/);assert.match(html,/<svg>/);
});
