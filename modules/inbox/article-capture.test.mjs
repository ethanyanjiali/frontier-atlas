import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {gzipSync} from 'node:zlib';
import sharp from 'sharp';
import {ArtifactStore} from '../artifacts/store.mjs';
import {captureUrl,captureArtifactUrl} from '../artifacts/capture.mjs';
import {articleContent} from '../artifacts/article.mjs';
import {readingPdf} from '../artifacts/reading-pdf.mjs';
import {extractArtifact} from '../artifacts/extract.mjs';
import {artifactRoutes} from '../artifacts/routes.mjs';
import {createApplication} from '../../lib/application.mjs';
import {request,response} from '../../test/http-fixture.mjs';
import {inboxDrafts} from './drafts.mjs';
// Synthetic text in the reported sites' DOM shapes: no publisher body or live requests.
const cases=[
 {name:'EO Magazine editorial divs and lightbox deal sheets',url:'https://www.eomag.io/article/biggest-rounds-nov-23-27',images:10,html:n=>'<title>Weekly funding fixture</title><article><div><div class="block-content text-block">Editorial opening evidence explaining the financing round and business risks.</div></div><h2>Company fixture</h2><dl><div><dt>Round</dt><dd>Series F</dd></div><div><dt>Raised</dt><dd>$1.75B</dd></div></dl>'+Array.from({length:n},(_,i)=>'<button><img src="/images/chart-'+i+'.png" alt="Chart '+i+'"></button>').join('')+'<div class="text-block">Final editorial evidence.</div></article>',check:a=>{assert.match(a.text,/Editorial opening evidence/);assert.match(a.text,/Round: Series F/);assert.match(a.text,/Final editorial evidence/);}},
 {name:'Tiltas technical article with code, tables and relative images',url:'https://blog.tiltastech.com/projects/looped-qwen38-recurrent-depth/',images:11,html:n=>'<title>Looped model fixture</title><article><h1>Looped model fixture</h1><div class="post-content"><p>Technical introduction explaining recurrent depth, frozen weights and benchmark caveats.</p><pre><code>for step in range(depth):\n    state = block(state)\n    output = state</code></pre><table><tr><th>Depth</th><th>Score</th></tr><tr><td>2</td><td>50.0%</td></tr></table>'+Array.from({length:n},(_,i)=>'<figure><img src="benchmark-'+i+'.png"><figcaption>Benchmark '+i+'</figcaption></figure>').join('')+'<p>Final technical caveat.</p></div></article>',check:a=>{assert.match(a.text,/Final technical caveat/);assert.match(a.text,/Depth \| Score/);assert.match(a.blocks.find(b=>b.type==='code').text,/\n    state = block\(state\)/);}}
];
for(const fixture of cases)test('Inbox capture and refetch: '+fixture.name,async()=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-inbox-article-'));let drafts,saved;
 try{
  const png=await sharp({create:{width:60,height:40,channels:3,background:'#457862'}}).png().toBuffer();let imageCount=fixture.images,fail=false;const fetched=[];
  const capture=input=>captureArtifactUrl(input,{capture:url=>captureUrl(url,{resolver:async()=>[{address:'93.184.216.34',family:4}],openRequest:async resolved=>{
   fetched.push(resolved.href);if(fail&&resolved.href===fixture.url)throw Object.assign(Error('Fixture private connection details'),{code:'ECONNRESET'});
   const image=resolved.pathname.endsWith('.png');const stream=Readable.from([image?png:gzipSync(fixture.html(imageCount))]);return Object.assign(stream,{statusCode:200,headers:{'content-type':image?'image/png':'text/html; charset=utf-8',...(image?{}:{'content-encoding':'gzip'})}});
  }})});
  saved=await new ArtifactStore(join(root,'Artifacts'),{capture}).init();drafts=await new ArtifactStore(join(root,'Inbox/Drafts'),{capture,makePdf:readingPdf({capture})}).init();const manager=inboxDrafts({saved,drafts});
  const item=await manager.ingest({intakeId:'1234567890abcdef',url:fixture.url});await drafts.settled();let result=await drafts.get(item.id);
  assert.equal(result.inboxState,'pending');assert.deepEqual(await saved.all({deleted:true}),[]);assert.equal(result.pdf.status,'ready');assert.equal(result.pdf.images,fixture.images);assert.equal(result.pdf.missingImages,0);
  fixture.check(articleContent(await readFile(drafts.objectPath(item.id),'utf8')));
  assert.ok(fetched.includes(new URL(fixture.name.startsWith('EO')?'/images/chart-0.png':'benchmark-0.png',fixture.url).href));
  const app=createApplication({port:4173,assets:new Map(),readAsset:()=>{},handlers:[artifactRoutes({ready:Promise.resolve(saved),getNodes:async()=>[],resolveStore:async id=>drafts.has(id)?drafts:saved})]});
  const before=result.sha256;imageCount++;let res=response();await app(request('POST','/api/artifacts/'+item.id+'/refetch','{}'),res);assert.equal(res.status,202);await drafts.settled();result=await drafts.get(item.id);
  assert.notEqual(result.sha256,before);assert.equal(result.pdf.images,fixture.images+1);assert.equal(result.inboxState,'pending');assert.deepEqual(await saved.all({deleted:true}),[]);
  const refreshedBytes=await readFile(drafts.objectPath(item.id));fail=true;
  await assert.rejects(drafts.refetch(item.id),error=>error.code==='CAPTURE_NETWORK'&&!error.message.includes('private connection details'));
  assert.deepEqual(await drafts.get(item.id),result);assert.deepEqual(await readFile(drafts.objectPath(item.id)),refreshedBytes);assert.deepEqual(await saved.all({deleted:true}),[]);fail=false;
  const kept=await manager.keep(item.id);assert.equal(kept.id,item.id);assert.equal(drafts.has(item.id),false);assert.equal((await saved.get(item.id)).pdf.images,fixture.images+1);
 }finally{await Promise.all([drafts?.settled(),saved?.settled()]);await rm(root,{recursive:true,force:true});}
});

test('Inbox Inco-shaped SVG article retains chart styling on refetch and remains outside the saved store',async()=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-inbox-svg-'));let drafts,saved;
 try{
  let revision=1;const fetched=[];
  const html=()=>'<title>Inference stack fixture</title><link rel="stylesheet" href="/article.css"><article><p>'+('Long source prose\n should wrap continuously in the saved reading copy. '.repeat(3))+'</p><h2>Growth comparison</h2><figure><svg viewBox="0 0 200 100"><line class="trend" x1="10" x2="190" y1="80" y2="20"/><text x="10" y="95">Revision '+revision+'</text></svg><figcaption>Chart evidence.</figcaption></figure></article>';
  const capture=input=>captureArtifactUrl(input,{capture:url=>captureUrl(url,{resolver:async()=>[{address:'93.184.216.34',family:4}],openRequest:async resolved=>{fetched.push(resolved.href);const css=resolved.pathname.endsWith('.css'),stream=Readable.from([gzipSync(css?':root{--trend:#f88c73}.trend{stroke:var(--trend);stroke-width:4px}':html())]);return Object.assign(stream,{statusCode:200,headers:{'content-type':css?'text/css':'text/html','content-encoding':'gzip'}});}})});
  saved=await new ArtifactStore(join(root,'Artifacts'),{capture}).init();drafts=await new ArtifactStore(join(root,'Inbox/Drafts'),{capture,makePdf:readingPdf({capture})}).init();const manager=inboxDrafts({saved,drafts});
  const item=await manager.ingest({intakeId:'abcdef0123456789',url:'https://inco.ai/blog/introducing-inco-ai/'});await drafts.settled();const before=await drafts.get(item.id);
  assert.equal(before.pdf.images,1);assert.equal(before.pdf.missingStylesheets,0);assert.ok(fetched.includes('https://inco.ai/article.css'));assert.deepEqual(await saved.all({deleted:true}),[]);
  assert.equal(articleContent(await readFile(drafts.objectPath(item.id),'utf8')).blocks[0].text.includes('\n'),false);
  const app=createApplication({port:4173,assets:new Map(),readAsset:()=>{},handlers:[artifactRoutes({ready:Promise.resolve(saved),getNodes:async()=>[],resolveStore:async id=>drafts.has(id)?drafts:saved})]});
  revision++;const res=response();await app(request('POST','/api/artifacts/'+item.id+'/refetch','{}'),res);assert.equal(res.status,202);await drafts.settled();const after=await drafts.get(item.id);
  assert.notEqual(after.pdf.sha256,before.pdf.sha256);assert.equal(after.pdf.missingStylesheets,0);assert.equal(after.inboxState,'pending');assert.deepEqual(await saved.all({deleted:true}),[]);assert.equal(after.contentHistory.at(-1).pdf.key,before.pdf.key);
  await manager.keep(item.id);assert.equal(drafts.has(item.id),false);assert.equal((await saved.get(item.id)).pdf.sha256,after.pdf.sha256);
 }finally{await Promise.all([drafts?.settled(),saved?.settled()]);await rm(root,{recursive:true,force:true});}
});
