import test from 'node:test';
import assert from 'node:assert/strict';
import {articleContent} from './article.mjs';
import {reflectionFigures} from './reflection-figures.mjs';

test('Reflection captures chart positions, rejects redirects and ignores unrelated frames',async()=>{
 const src='/api/interactive-app/file-'+'a'.repeat(40)+'-html',base='https://reflection.ai/blog/example';
 const {blocks}=articleContent(`<article><figure data-interactive-app><iframe src="${src}" style="--app-height:550px"></iframe><figcaption>Figure one</figcaption></figure><iframe src="https://elsewhere.test"></iframe></article>`);
 assert.equal(blocks[0].src,src);assert.equal(blocks[1].text,'Figure one');
 const open=async()=>({render:async(html,height)=>html+height,close:async()=>{}});
 const run=(url,redirect)=>reflectionFigures(blocks,url,async finalUrl=>({mimeType:'text/html',finalUrl:redirect||finalUrl,stream:{destroy(){}}}),async()=>Buffer.from('figure'),open);
 assert.equal((await run(base)).get(src),'figure550');
 assert.equal((await run(base,'https://other.test')).size,0);
 assert.equal((await run('https://other.test')).size,0);
});
