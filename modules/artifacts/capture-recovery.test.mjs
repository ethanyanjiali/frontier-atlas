import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {captureRecovery} from './capture-recovery.mjs';
import {articleContent} from './article.mjs';
import {ArtifactStore} from './store.mjs';
import {extractArtifact} from './extract.mjs';
import {readingPdf} from './reading-pdf.mjs';
import {extractText} from 'unpdf';

const opening='<article><h2>Opening</h2><p>Private full body text retained in the saved original and read without alteration.</p></article>';
const missing='<section><h2>Measurements</h2><p>Exact concluding marker.</p><table><tr><td>Score</td><td>76</td></tr></table></section>';
const extra='<aside><p>Unrelated</p></aside><article><h2><a href="/story">Next post</a></h2><p>Unrelated</p></article>';
const html=opening+missing+extra;
const model=fn=>({generateText:async request=>({text:JSON.stringify({include:fn(request)})})});
test('fast path avoids generation on conventional stories and already recovered split layouts',async()=>{
 let calls=0;
 const check=captureRecovery(model(()=>{calls++;return []}));
 for(const source of [opening+extra,opening+'<figure><img src="/diagram.png"></figure>'+opening]){
  assert.equal((await check(source)).status,'checked');
 }
 assert.equal(calls,0);
});
test('only structural hints leave the parser and approved IDs preserve exact evidence',async()=>{
 let input;
 const plan=await captureRecovery(model(r=>{input=r;return [0,0];}))(html);
 assert.equal(input.purpose,'artifact.capture-recovery');assert.equal(input.modelClass,'economy');
 assert.doesNotMatch(input.input,/Private full|concluding marker|Unrelated|Next post/);
 assert.equal(plan.status,'recovered');assert.equal(plan.after.tables,1);
 const article=articleContent(html,{plan});
 assert.match(article.text,/Opening.*Exact concluding marker.*Score \| 76/s);
 assert.doesNotMatch(article.text,/Unrelated/);
 assert.equal(articleContent(html+' ',{plan}).text,articleContent(html).text);
});
test('disabled, failing, malformed, timed-out and content-losing plans keep deterministic output',async()=>{
 const old=articleContent(html).text;
 for(const check of [captureRecovery(model(()=>[0]),async()=>false),captureRecovery(model(()=>[9])),
  captureRecovery(model(()=>['body'])),captureRecovery({generateText:async()=>{throw Error('offline');}}),
  captureRecovery({generateText:()=>new Promise(()=>{})},async()=>true,5)]){
  const plan=await check(html);assert.equal(plan.remaining,1);assert.deepEqual(plan.ids,[]);
  assert.equal(articleContent(html,{plan}).text,old);
 }
 assert.equal((await captureRecovery(model(()=>[0]))(missing.replace('Measurements','Keep reading')+opening)).status,'unavailable');
});
test('manual repair updates PDF and extraction together, preserves original bytes, history and summary, and rolls back failure',async t=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-recover-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const store=await new ArtifactStore(root,{makePdf:readingPdf(),recover:captureRecovery(model(()=>[0]),async()=>false)}).init();
 const source={type:'url',originalUrl:'https://example.org/article'};
 const item=await store.put(Readable.from([Buffer.from(html)]),{title:'Original',autoSummary:false},{mimeType:'text/html',source,stageInbox:true});
 await store.settled();
 const before=await store.get(item.id);
 assert.equal(before.source.readingPlan.status,'disabled');assert.equal(before.pdf.status,'ready');
 await store.commit(items=>{items[item.id].summary='Saved summary';});
 const repaired=await store.repairCapture(item.id);
 assert.equal(repaired.summary,'Saved summary');assert.equal(repaired.contentHistory.at(-1).pdf.key,before.pdf.key);
 assert.equal(await readFile(store.objectPath(item.id),'utf8'),html);
 const reopened=await new ArtifactStore(root).init({resume:false});
 const saved=await reopened.get(item.id);
 assert.match((await extractArtifact(saved,reopened.objectPath(item.id))).text,/Exact concluding marker/);
 const pdf=await extractText(new Uint8Array(await readFile(join(root,'objects',saved.pdf.key))));
 assert.match(pdf.text.join(' '),/Exact concluding marker/);
 store.makePdf=async()=>{throw Error('failed');};
 await assert.rejects(store.repairCapture(item.id),/kept/);
 assert.deepEqual(await store.get(item.id),saved);
});
