import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {ArtifactStore} from './store.mjs';
import {artifactTitles} from './titles.mjs';
import {captureArtifactUrl} from './capture.mjs';

async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-titles-'));try{await run(dir);}finally{await rm(dir,{recursive:true,force:true});}}

test('one-step capture saves immediately, generates a title later, and preserves bytes and node links',()=>fixture(async dir=>{
  let finish;
  const titles=artifactTitles({status:async()=>({configured:true}),generateText:()=>new Promise(resolve=>finish=resolve)});
  const store=await new ArtifactStore(dir,{titles}).init();
  const body='<meta property="og:title" content="Inference &amp; memory"><article>KV cache observations</article>';
  const item=await store.put(Readable.from([body]),{autoTitle:true,nodeIds:['infra']},{mimeType:'text/html',filename:'article.html'});
  assert.equal(item.title,'Inference & memory');assert.equal(item.titleGeneration.status,'pending');
  while(!finish)await new Promise(resolve=>setImmediate(resolve));
  finish({text:JSON.stringify({title:'Memory Tradeoffs in LLM Inference',summary:'A summary grounded in the saved source evidence.'}),provider:'test',model:'small'});await store.settled();
  const saved=await store.get(item.id);assert.equal(saved.title,'Memory Tradeoffs in LLM Inference');assert.equal(saved.titleGeneration.method,'llm');assert.deepEqual(saved.nodeIds,['infra']);
  assert.equal(await readFile(store.objectPath(item.id),'utf8'),body);
}));

test('manual renames win over late model results; missing keys and model failures never lose the artifact',()=>fixture(async dir=>{
  let finish;
  const store=await new ArtifactStore(dir,{titles:artifactTitles({status:async()=>({configured:true}),generateText:()=>new Promise(resolve=>finish=resolve)})}).init();
  const item=await store.text({autoTitle:true,text:'My original interview notes',nodeIds:['infra']});
  while(!finish)await new Promise(resolve=>setImmediate(resolve));
  await store.update(item.id,{title:'My chosen name'});finish({text:JSON.stringify({title:'Too late',summary:'A summary grounded in the saved source evidence.'}),provider:'test',model:'small'});await store.settled();assert.equal((await store.get(item.id)).title,'My chosen name');
  const fallback=await new ArtifactStore(join(dir,'offline'),{titles:artifactTitles({status:async()=>({configured:false})})}).init();
  const note=await fallback.text({autoTitle:true,text:'Keep this without a key'});await fallback.settled();assert.equal((await fallback.get(note.id)).titleGeneration.reason,'not-configured');
  const failed=await new ArtifactStore(join(dir,'failed'),{titles:artifactTitles({status:async()=>({configured:true}),generateText:async()=>{throw Error('offline');}})}).init();
  const preserved=await failed.text({autoTitle:true,text:'Saved despite model outage'});await failed.settled();assert.equal((await failed.get(preserved.id)).title,'Saved despite model outage');
}));

test('X links preserve public oEmbed post content and provenance without embedding remote scripts',async()=>{
  const original='https://x.com/author/status/123';
  const value=await captureArtifactUrl(original,{capture:async endpoint=>{
    assert.equal(new URL(endpoint).hostname,'publish.x.com');
    return {stream:Readable.from([JSON.stringify({html:'<blockquote><p>Post evidence</p></blockquote>',provider_name:'Twitter',author_name:'Author'})]),finalUrl:endpoint};
  }});
  assert.equal(value.originalUrl,original);assert.equal(value.captureMethod,'x-oembed');assert.equal(value.mimeType,'application/json');
  let saved='';for await(const c of value.stream)saved+=c;assert.match(saved,/Post evidence/);
  await assert.rejects(captureArtifactUrl(original,{capture:async()=>{throw Error('restricted post');}}),/could not provide/);
});

test('pasting an already captured URL into another node links the saved copy without another fetch',()=>fixture(async dir=>{
  let requests=0;
  const store=await new ArtifactStore(dir,{capture:async url=>{requests++;return {stream:Readable.from(['<title>Saved post</title>']),mimeType:'text/html',filename:'post.html',originalUrl:url,finalUrl:url};}}).init();
  const first=await store.url({url:'https://x.com/example/status/123?s=20',nodeIds:['infra'],autoTitle:true});
  await store.settled();
  const second=await store.url({url:'https://twitter.com/example/status/123',nodeIds:['models'],autoTitle:true});
  assert.equal(first.id,second.id);assert.equal(requests,1);assert.deepEqual(second.nodeIds,['infra','models']);assert.equal((await store.all()).length,1);
}));

test('after configuring a key, explicit re-paste can title a cached artifact without refetching it',()=>fixture(async dir=>{
  let configured=false,requests=0;
  const store=await new ArtifactStore(dir,{titles:artifactTitles({status:async()=>({configured}),generateText:async()=>({text:JSON.stringify({title:'Generated from cached evidence',summary:'A summary grounded in the saved source evidence.'}),provider:'test',model:'small'})}),capture:async url=>{requests++;return {stream:Readable.from(['<title>Cached evidence</title>']),mimeType:'text/html',filename:'page.html',originalUrl:url,finalUrl:url};}}).init();
  const input={url:'https://example.com/evidence',autoTitle:true,nodeIds:['infra']};
  const first=await store.url(input);await store.settled();configured=true;
  await store.url(input);await store.settled();
  assert.equal((await store.get(first.id)).title,'Generated from cached evidence');assert.equal(requests,1);
}));
