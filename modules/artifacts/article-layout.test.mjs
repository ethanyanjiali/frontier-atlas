import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import sharp from 'sharp';
import {articleContent} from './article.mjs';
import {safeSvg} from './svg.mjs';
import {readingPdf,figureUrl} from './reading-pdf.mjs';
import {getDocumentProxy,getResolvedPDFJS} from 'unpdf';
import {articleStylesheets} from './article-svg.mjs';
import {boundedBytes} from './reading-pdf.mjs';

const chart='<svg viewBox="0 0 200 100" aria-label="Model and chip growth"><line class="grid" x1="0" x2="200" y1="75" y2="75"/><line x1="10" x2="190" y1="50" y2="50" stroke="var(--primary)" stroke-width="6"/><rect x="10" y="10" width="20" height="20" fill="var(--ink)"/><text class="tick" x="150" y="90">Year</text></svg>';
const css=String.raw`@layer utilities{.content-\[\'\{\'\]{content:'{'} .quoted-\'{color:red}}:root{--coral:#f88c73;--primary:var(--coral);--ink:#0f0f0f;--line:#e2ddd3}.grid{stroke:var(--line);stroke-width:2px}.tick{fill:var(--ink);font-size:11px}`;
const fixture=extra=>'<title>Inference fixture</title><link rel="stylesheet" href="/article.css"><article><p>Source lines\n wrap naturally\t across the reading copy.</p><figure>'+chart+'<figcaption>Figure 1: Model growth.</figcaption></figure><pre>for x in data:\n    print(x)\n\n    next(x)</pre><p>Explicit break<br>Second line</p>'+extra+'</article>';
test('article prose collapses source whitespace while explicit breaks and code retain structure',()=>{
 const a=articleContent(fixture(''));
 assert.equal(a.blocks[0].text,'Source lines wrap naturally across the reading copy.');
 assert.equal(a.blocks.find(b=>b.type==='code').text,'for x in data:\n    print(x)\n\n    next(x)');
 assert.equal(a.blocks.at(-1).text,'Explicit break\nSecond line');
});
test('saved SVG resolves page classes, inherited variables and label sizes to real raster pixels',async()=>{
 const a=articleContent('<style>'+css+'</style>'+fixture(''));
 const diagram=a.blocks.find(b=>b.svg);assert.equal(diagram.alt,'Model and chip growth');
 const clean=safeSvg(diagram.svg),{data,info}=await sharp(clean).flatten({background:'#fff'}).raw().toBuffer({resolveWithObject:true});
 const pixel=(x,y)=>[...data.subarray((y*info.width+x)*info.channels,(y*info.width+x)*info.channels+3)];
 assert.deepEqual(pixel(100,50),[248,140,115],'trend line must retain its coral color');
 assert.deepEqual(pixel(100,75),[226,221,211],'grid must be visible');
 assert.deepEqual(pixel(20,20),[15,15,15]);assert.match(clean.toString(),/font-size="11px"/);
});
test('reading PDF fetches bounded page CSS and embeds the colored chart without executing other resources',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-css-pdf-'));let pdf;
 try{
  const path=join(dir,'article.html'),html=fixture('<script src="/never.js"></script><link rel="stylesheet" href="https://other.test/private.css">');await writeFile(path,html);
  const requested=[],capture=async url=>{requested.push(url);assert.equal(url,'https://example.test/article.css');return {mimeType:'text/css',stream:Readable.from([css+' @import url(/never.css); @font-face{src:url(/never.woff)}'])};};
  const result=await readingPdf({capture})({mimeType:'text/html',size:html.length,source:{originalUrl:'https://example.test/blog/post/'}},path);
  assert.deepEqual(requested,['https://example.test/article.css']);assert.equal(result.images,1);assert.equal(result.missingImages,0);assert.equal(result.missingStylesheets,0);
  pdf=await getDocumentProxy(new Uint8Array(result.bytes));const {OPS}=await getResolvedPDFJS();let sawCoral=false;
  for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n),ops=await page.getOperatorList();for(let i=0;i<ops.fnArray.length;i++)if(ops.fnArray[i]===OPS.paintImageXObject){const image=await new Promise(r=>page.objs.get(ops.argsArray[i][0],r));for(let j=0;j<image.data.length-2;j++)if(image.data[j]===248&&image.data[j+1]===140&&image.data[j+2]===115)sawCoral=true;}}
  assert.ok(sawCoral,'actual PDF must embed the resolved chart colors');assert.equal(await readFile(path,'utf8'),html);
 }finally{await pdf?.loadingTask.destroy();await rm(dir,{recursive:true,force:true});}
});
test('failed CSS remains explicit without losing article text or immutable source',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-css-missing-'));try{const path=join(dir,'article.html'),html=fixture('');await writeFile(path,html);const result=await readingPdf({capture:async()=>{throw Error('offline');}})({mimeType:'text/html',size:html.length,source:{originalUrl:'https://example.test/post'}},path);assert.equal(result.missingStylesheets,1);assert.equal(result.images,1);assert.equal(await readFile(path,'utf8'),html);}finally{await rm(dir,{recursive:true,force:true});}
});
test('SVG page styling respects specificity, inheritance and stylesheet order, while rejecting active CSS',()=>{
 const html='<style>:root{--tone:#123456;--loop:var(--loop)} .chart{--tone:#234567}.chart rect{fill:var(--tone)} #point{fill:#345678}.chart text{fill:var(--loop,#456789)}</style><link rel="stylesheet" href="/later.css"><style>.chart line{stroke:#abcdef!important}@media(max-width:1px){#point{fill:red!important}}.chart:hover rect{fill:red!important}</style><article><svg class="chart" viewBox="0 0 100 60"><rect id="point" width="20" height="20"/><line x1="0" x2="100" y1="40" y2="40" style="stroke:blue"/><text y="55">Safe label</text><script>bad()</script><image href="file:///private/secret"/></svg></article>';
 const svg=safeSvg(articleContent(html,{stylesheets:[{href:'/later.css',css:'.chart rect{fill:#ffffff}.chart line{stroke:#bcdef0!important}'}]}).blocks.find(b=>b.svg).svg).toString();
 assert.match(svg,/fill="#345678"/);assert.match(svg,/stroke="#abcdef"/);assert.match(svg,/fill="#456789"/);assert.doesNotMatch(svg,/bad\(|file:|<script|var\(/);
});
test('CSS retrieval bounds bytes/count and skips imports, credentials, disabled and unrelated hosts',async()=>{
 let calls=0;const html='<svg/>'+Array.from({length:10},(_,i)=>'<link rel="stylesheet" href="/sheet-'+i+'.css">').join('')+'<link rel="stylesheet" href="https://other.test/x.css"><link rel="stylesheet" href="https://u:p@example.test/private.css"><link rel="stylesheet" disabled href="/disabled.css"><link rel="stylesheet" media="print" href="/print.css">';
 const result=await articleStylesheets(html,'https://example.test/post',{readBytes:boundedBytes,capture:async()=>{calls++;return {mimeType:'text/css',stream:Readable.from(['x'.repeat(512*1024+1)])};}});
 assert.equal(calls,8);assert.equal(result.missing,10);assert.deepEqual(result.stylesheets,[]);
 const wrong=await articleStylesheets('<svg/><link rel="stylesheet" href="/login">','https://example.test/',{readBytes:boundedBytes,capture:async()=>({mimeType:'text/html',stream:Readable.from(['<p>Sign in</p>'])})});assert.equal(wrong.missing,1);
});

test('linked project cards stay together and full-size diagrams require an exact same-origin match',async t=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-cards-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const base='https://example.org/article',src='/_next/image?url=%2Fdiagram.png&w=640&q=90';
 for(const full of ['https://elsewhere.example/diagram.png','/other.png','/diagram.png?other=1']){
  assert.equal(figureUrl({src,full},base).href,new URL(src,base).href);
 }
 const cards=['Delta','Echo','Foxtrot'].map(name=>'<a href="/project/'+name+'"><p>Layer</p><h3>'+name+'</h3><p>A change to the existing project.</p></a>').join('');
 const html='<article><h1>Stack</h1><div>'+cards+'</div><a href="/diagram.png"><figure><img src="'+src+'"><figcaption>The stack</figcaption></figure></a></article>';
 const path=join(root,'source');await writeFile(path,html);
 const requests=[],png=await sharp({create:{width:50,height:80,channels:3,background:'#01479a'}}).png().toBuffer();
 const pdf=await readingPdf({capture:async url=>{requests.push(url);return {stream:Readable.from([png]),mimeType:'image/png'};}})({source:{originalUrl:base},size:html.length,mimeType:'text/html'},path);
 assert.deepEqual(requests,['https://example.org/diagram.png']);assert.equal(pdf.images,1);
 const doc=await getDocumentProxy(new Uint8Array(pdf.bytes));
 try{
  const page=await doc.getPage(1),links=await page.getAnnotations(),labels=(await page.getTextContent()).items.filter(i=>['Delta','Echo','Foxtrot'].includes(i.str));
  assert.equal(labels.length,3);assert.equal(new Set(labels.map(i=>i.transform[4])).size,3);
  assert.ok(links.some(link=>link.url==='https://example.org/project/Echo'));
 }finally{await doc.loadingTask.destroy();}
});
