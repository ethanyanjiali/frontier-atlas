import test from 'node:test';import assert from 'node:assert/strict';import {Readable} from 'node:stream';import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import sharp from 'sharp';
import {articleContent,arxivPdfUrl} from './article.mjs';import {readingPdf} from './reading-pdf.mjs';import {ArtifactStore} from './store.mjs';import {extractArtifact} from './extract.mjs';
test('article extraction retains author and chart ordering while excluding navigation/scripts',()=>{const a=articleContent('<head><meta name="author" content="Kevin Coldiron"><title>Profits</title></head><nav>Ignore nav</nav><article><p>Evidence</p><img src="/chart.png"><figcaption>Chart source</figcaption><script>bad()</script></article>');assert.equal(a.author,'Kevin Coldiron');assert.deepEqual(a.blocks.map(b=>b.type),['text','image','caption']);assert.ok(!a.text.includes('Ignore nav'));assert.ok(!a.text.includes('bad()'));});
test('arxiv routes preserve version and reject lookalike hosts and credentials',()=>{assert.equal(arxivPdfUrl('https://arxiv.org/html/2610.24161v2'),'https://arxiv.org/pdf/2610.24161v2');assert.equal(arxivPdfUrl('https://arxiv.org/abs/hep-th/9901001'),'https://arxiv.org/pdf/hep-th/9901001');assert.equal(arxivPdfUrl('https://arxiv.org.evil.test/abs/2610.24161'),null);assert.equal(arxivPdfUrl('https://u:p@arxiv.org/abs/2610.24161'),null);});
test('reading PDF embeds fetched chart bytes and reports missing images without losing source',async()=>{const dir=await mkdtemp(join(tmpdir(),'atlas-pdf-'));try{const path=join(dir,'source.html');await writeFile(path,'<title>Test article</title><article><p>'+('Readable evidence about profits. '.repeat(20))+'</p><img src="/chart.png"><img src="/missing.png"></article>');const png=await sharp({create:{width:300,height:150,channels:3,background:'#427a66'}}).png().toBuffer();const build=readingPdf({capture:async url=>{if(url.endsWith('missing.png'))throw Error('blocked');return {stream:Readable.from([png]),mimeType:'image/png'};}});const result=await build({title:'Article',size:1000,mimeType:'text/html',source:{originalUrl:'https://example.com/post'}},path);assert.equal(result.images,1);assert.equal(result.missingImages,1);assert.ok(result.bytes.includes(Buffer.from('/Subtype /Image')));const pdf=join(dir,'reading.pdf');await writeFile(pdf,result.bytes);const extracted=await extractArtifact({mimeType:'application/pdf',size:result.bytes.length},pdf);assert.match(extracted.text,/Readable evidence/,JSON.stringify(extracted));assert.match(await readFile(path,'utf8'),/<img/);}finally{await rm(dir,{recursive:true,force:true});}});
test('PDF sidecars persist separately; failures preserve source and links and can retry',async()=>{const dir=await mkdtemp(join(tmpdir(),'atlas-sidecar-'));try{let fail=true;const store=await new ArtifactStore(dir,{makePdf:async()=>{if(fail)throw Error('offline');return {bytes:Buffer.from('%PDF-fixture'),method:'fixture',images:1};}}).init();const item=await store.put(Readable.from(['<article>source</article>']),{nodeIds:['n'],autoSummary:false},{mimeType:'text/html',source:{type:'url',originalUrl:'https://example.com'}});await store.settled();assert.equal((await store.get(item.id)).pdf.status,'error');fail=false;await store.createPdf(item.id);await store.settled();const saved=await store.get(item.id);assert.equal(saved.pdf.status,'ready');assert.deepEqual(saved.nodeIds,['n']);assert.equal(saved.sha256,item.sha256);assert.equal(await readFile(store.objectPath(item.id),'utf8'),'<article>source</article>');assert.equal((await (await new ArtifactStore(dir).init()).get(item.id)).pdf.key,saved.pdf.key);}finally{await rm(dir,{recursive:true,force:true});}});

test('static inline SVG retains class colors and labels, strips external resources, and enters reading PDF',async()=>{
 const {safeSvg}=await import('./svg.mjs');const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><defs><style>.bit{fill:#d9a066;stroke:#333}.label{fill:#000;font-size:16px}</style></defs><rect class="bit" x="2" y="2" width="50" height="50"/><text class="label" x="15" y="30">1</text><script>bad()</script><image href="file:///private/secret"/><use href="https://example.com/private"/></svg>';
 const clean=safeSvg(svg);assert.doesNotMatch(clean.toString(),/script|file:|https:\/\/example/);assert.match(clean.toString(),/#d9a066/);
 const pixels=await sharp(clean).removeAlpha().raw().toBuffer({resolveWithObject:true});const offset=(10*pixels.info.width+10)*pixels.info.channels;assert.deepEqual([...pixels.data.subarray(offset,offset+3)],[217,160,102]);
 const dir=await mkdtemp(join(tmpdir(),'atlas-svg-pdf-'));try{const file=join(dir,'source.html');await writeFile(file,'<article><h1>Colored bits</h1><p>'+('Evidence '.repeat(20))+'</p>'+svg+'</article>');const result=await readingPdf({capture:async()=>{throw Error('Inline SVG must not fetch');}})({mimeType:'text/html',size:1000,source:{originalUrl:'https://example.com/post'}},file);assert.equal(result.images,1);assert.equal(result.unsupportedEmbeds,0);assert.equal(result.missingImages,0);assert.ok(result.bytes.includes(Buffer.from('/Subtype /Image')));}finally{await rm(dir,{recursive:true,force:true});}
});

test('refetch rebuilds the reading PDF from new HTML and retains the previous copy',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-refetch-pdf-'));
 try{
 let revision=1;const seen=[];
 const store=await new ArtifactStore(dir,{capture:async()=>({originalUrl:'https://example.com/article',stream:Readable.from(['<article>Version '+revision+'</article>']),mimeType:'text/html',filename:'article.html'}),makePdf:async(item,path)=>{seen.push(await readFile(path,'utf8'));return {bytes:Buffer.from('%PDF-fixture '+revision),images:1,missingImages:0};}}).init();
 const item=await store.url({url:'https://example.com/article'});await store.settled();
 const before=await store.get(item.id);revision=2;await store.refetch(item.id);await store.settled();const after=await store.get(item.id);
 assert.equal(after.pdf.status,'ready');assert.notEqual(after.pdf.key,before.pdf.key);assert.equal(after.contentHistory.at(-1).pdf.key,before.pdf.key);assert.deepEqual(seen,['<article>Version 1</article>','<article>Version 2</article>']);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('PDF output overflow rejects safely while asynchronous image rendering is in progress',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-pdf-limit-'));try{const path=join(dir,'source');await writeFile(path,'<article><p>'+('Evidence '.repeat(20))+'</p><img src="/one.png"><img src="/two.png"></article>');const png=await sharp({create:{width:20,height:20,channels:3,background:'red'}}).png().toBuffer();const build=readingPdf({pdfByteLimit:100,capture:async()=>({mimeType:'image/png',stream:Readable.from([png])})});await assert.rejects(build({size:1000,title:'Bounded PDF',mimeType:'text/html',source:{originalUrl:'https://example.com/'}},path),/PDF exceeds/);}finally{await rm(dir,{recursive:true,force:true});}
});

test('Space reading copy uses publisher PDF verbatim, retaining vector figures and code layout',async()=>{
 const bytes=Buffer.from('%PDF-original layout and figures');const requests=[];
 const result=await readingPdf({capture:async url=>{requests.push(url);return{stream:Readable.from([bytes]),finalUrl:url};}})({source:{captureMethod:'huggingface-space',finalUrl:'https://author-article.hf.space/',documentMetadata:{publisherPdfUrl:'https://author-article.hf.space/original.pdf'}}},'must-not-read-reformatted-html');
 assert.deepEqual(result.bytes,bytes);assert.equal(result.method,'publisher-original');assert.deepEqual(requests,['https://author-article.hf.space/original.pdf']);
});

test('reading extraction preserves code indentation and blank lines',()=>{
 const code='def forward(x):\n    if x:\n        return x\n\n    return None';
 const blocks=articleContent('<article><pre><code>'+code+'</code></pre></article>').blocks;
 assert.equal(blocks[0].type,'code');assert.equal(blocks[0].text,code);
});

test('editorial div paragraphs, deal-sheet definitions, and lightbox images survive extraction in source order',()=>{
 const html='<title>Weekly rounds</title><nav><div>Ignore navigation</div></nav><article><div class="frame"><div class="text-block">First paragraph with <strong>important evidence</strong>.</div></div><h2>Company A</h2><dl><div><dt>Round</dt><dd>Series F</dd></div><div><dt>Raised</dt><dd>$1.75B</dd></div></dl><button onclick="unsafe()"><img src="/chart.png" alt="Funding chart"><span>Zoom</span></button><div>Chart caption</div><div><p>Normal paragraph</p></div><button>Subscribe</button><div><script>unsafe()</script></div></article>';
 const result=articleContent(html);
 assert.deepEqual(result.blocks.map(b=>b.text||b.src),['First paragraph with important evidence.','Company A','Round: Series F\nRaised: $1.75B','/chart.png','Chart caption','Normal paragraph']);
 assert.doesNotMatch(result.text,/unsafe|Subscribe|Zoom|Ignore navigation/);
});
