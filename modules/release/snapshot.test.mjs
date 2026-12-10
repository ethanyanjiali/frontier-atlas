import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {GraphStore} from '../../store.mjs';
import {ArtifactStore} from '../artifacts/store.mjs';
import {assets} from '../../lib/assets.mjs';
import {buildSnapshot} from './build.mjs';
import {createSnapshotHandler} from './snapshot.mjs';

async function fixture(run){
  const root=await mkdtemp(join(tmpdir(),'atlas-release-')),source=fileURLToPath(new URL('../../',import.meta.url));
  try{
    for(const [file] of assets.values()){
      await mkdir(join(root,'dist',file,'..'),{recursive:true});
      await writeFile(join(root,'dist',file),await readFile(join(source,'dist',file)));
    }
    const graph=await new GraphStore(join(root,'.local/graph.json')).init();
    const store=await new ArtifactStore(join(root,'.local/artifacts')).init();
    await run({root,graph,store});
  }finally{await rm(root,{recursive:true,force:true});}
}

test('snapshot includes saved data and original bytes, strips undo history, and never copies secrets or mutates local stores',()=>fixture(async({root,graph,store})=>{
  await graph.add({title:'Saved topic',parent:'technology'});
  const item=await store.text({title:'Saved evidence',text:'Offline source evidence',nodeIds:['technology']});
  await store.update(item.id,{read:true,starred:true,eventDate:'2026-11-16'});
  await writeFile(join(root,'.env.local'),'OPENAI_API_KEY=secret-fixture-that-must-not-ship');
  await mkdir(join(root,'.local/Workspace'),{recursive:true});
  await writeFile(join(root,'.local/Workspace/state.json'),JSON.stringify({schema:1,revision:1,value:{'atlas.workspace.node-codebase.fixture':'/private-codebase-fixture-do-not-publish/repo'}}));
  const before=await Promise.all(['graph.json','artifacts/index.json'].map(p=>readFile(join(root,'.local',p),'utf8')));
  const built=await buildSnapshot({root,capturedAt:'2026-11-15T20:00:00.000Z'});
  assert.equal(built.nodes,26);assert.equal(built.artifacts,1);
  const source=await readFile(built.output,'utf8');assert.ok(!source.includes('secret-fixture-that-must-not-ship'));assert.ok(!source.includes('"history":'));
  assert.ok(!source.includes('/private-codebase-fixture-do-not-publish/repo'));
  assert.deepEqual(await Promise.all(['graph.json','artifacts/index.json'].map(p=>readFile(join(root,'.local',p),'utf8'))),before);
  const worker=(await import(pathToFileURL(built.output))).default;
  const request=path=>worker.fetch(new Request('https://atlas.test'+path));
  const data=await (await request('/api/graph')).json();assert.equal(data.nodes.at(-1).title,'Saved topic');assert.equal(data.canUndo,false);
  assert.equal(await (await request('/api/artifacts/'+item.id+'/download')).text(),'Offline source evidence');
  assert.equal((await (await request('/api/artifacts/'+item.id+'/preview')).json()).text,'Offline source evidence');
  const exported=await (await request('/api/artifacts/'+item.id)).json();assert.equal(exported.artifact.read,true);assert.equal(exported.artifact.starred,true);assert.equal(exported.artifact.eventDate.value,'2026-11-16');
  for(const path of ['/artifacts/timeline.js','/artifacts/presentation.js','/graph-map.js','/graph-map-render.js'])assert.equal((await request(path)).status,200);
  assert.equal((await request('/api/discussions')).status,404);
  const html=await (await request('/')).text();assert.match(html,/data-read-only="true"/);assert.match(html,/Read-only snapshot/);
  assert.equal((await request('/node/technology')).status,200);
  assert.equal((await request('/node/technology/unknown')).status,404);
  assert.equal((await request('/.env.local')).status,404);assert.equal((await request('/.local/graph.json')).status,404);
  const remote=await worker.fetch(new Request('https://atlas.test/api/nodes',{method:'POST',body:'{}'}));assert.equal(remote.status,405);assert.equal(remote.headers.get('allow'),'GET, HEAD');
  assert.equal((await worker.fetch(new Request('https://atlas.test/api/nodes/topic/codebase/open',{method:'POST',body:'{}'}))).status,405);
}));

test('snapshot packaging refuses corrupt/missing artifact bytes rather than publishing incomplete data',()=>fixture(async({root,store})=>{
  const item=await store.text({title:'Keep source',text:'Exact saved bytes'});
  await writeFile(store.objectPath(item.id),'changed');
  await assert.rejects(buildSnapshot({root}),/integrity check/);
  await assert.rejects(readFile(join(root,'dist/server/index.js')),e=>e.code==='ENOENT');
  await assert.rejects(buildSnapshot({root,output:join(root,'dist/index.html')}),/dist\/server/);
}));

test('snapshot excludes trashed sources and preserves verified reading PDF ranges',()=>fixture(async({root,store})=>{
  const removed=await store.text({text:'PRIVATE TRASH CONTENT'});await store.remove(removed.id);
  const pdfStore=await new ArtifactStore(join(root,'.local/artifacts'),{makePdf:async()=>({bytes:Buffer.from('%PDF-saved-sidecar'),method:'fixture'})}).init();
  const item=await pdfStore.put(Readable.from(['<article>Saved source</article>']),{autoSummary:false},{mimeType:'text/html',source:{type:'url',originalUrl:'https://example.com'}});await pdfStore.settled();
  const saved=await pdfStore.get(item.id);assert.equal(saved.pdf.status,'ready');
  const built=await buildSnapshot({root});assert.equal(built.artifacts,1);
  assert.ok(!(await readFile(built.output,'utf8')).includes('PRIVATE TRASH CONTENT'));
  const worker=(await import(pathToFileURL(built.output))).default;
  assert.equal((await worker.fetch(new Request('https://atlas.test/api/artifacts/'+removed.id))).status,404);
  const pdf=await worker.fetch(new Request('https://atlas.test/api/artifacts/'+item.id+'/pdf',{headers:{range:'bytes=0-3'}}));
  assert.equal(pdf.status,206);assert.equal(pdf.headers.get('content-type'),'application/pdf');assert.equal(await pdf.text(),'%PDF');
  await writeFile(join(root,'.local/artifacts/objects',saved.pdf.key),'corrupt');
  await assert.rejects(buildSnapshot({root}),/Reading PDF integrity/);
}));

test('read-only handler blocks every write and serves byte ranges without contacting a source',async()=>{
  const id='11111111-1111-4111-8111-111111111111';
  const handle=createSnapshotHandler({assets:{},graph:{nodes:[],revision:0},artifacts:[{id,filename:'source.html',mimeType:'text/html'}],objects:{[id]:btoa('<script>data</script>')},previews:{},capturedAt:'2026-11-15'});
  for(const method of ['POST','PATCH','PUT','DELETE'])for(const path of ['/api/nodes','/api/graph/undo','/api/artifacts/upload','/api/artifacts/'+id+'/analyze','/api/artifacts/'+id+'/suggestions','/api/artifacts/'+id+'/refetch','/api/artifacts/'+id,'/api/discussions/open'])assert.equal((await handle(new Request('https://atlas.test'+path,{method}))).status,405);
  const url='https://atlas.test/api/artifacts/'+id+'/content';
  const response=await handle(new Request(url,{headers:{range:'bytes=0-6'}}));
  assert.equal(response.status,206);assert.equal(await response.text(),'<script');assert.equal(response.headers.get('content-type'),'application/octet-stream');assert.match(response.headers.get('content-disposition'),/attachment/);assert.match(response.headers.get('content-security-policy'),/sandbox/);
  assert.equal((await handle(new Request(url,{headers:{range:'bytes=-'}}))).status,416);
  assert.equal((await handle(new Request(url,{headers:{range:'bytes=999-'}}))).status,416);
  const head=await handle(new Request('https://atlas.test/api/graph',{method:'HEAD'}));assert.equal(head.status,200);assert.equal(await head.text(),'');
});

test('text-only release omits original/PDF bytes and retains saved layout without private history or camera',()=>fixture(async({root,store})=>{
 const item=await store.text({text:'Readable saved evidence'});
 const cache={version:8,nodes:[{id:'world',parent:null,q:0,r:0,ownTiles:['0,0']}]};
 const layout={schema:1,cache,history:[],signature:'fixture',camera:{scale:1,pan:{x:42,y:99},overviewScale:1}};
 await writeFile(join(root,'.local/tile-layout.json'),JSON.stringify({schema:1,revision:3,value:layout}));
 const built=await buildSnapshot({root,includeFiles:false});assert.equal(built.artifactBytes,0);assert.equal(built.includeFiles,false);
 const generated=await readFile(built.output,'utf8');assert.ok(!generated.includes(Buffer.from('Readable saved evidence').toString('base64')));
 const worker=(await import(pathToFileURL(built.output))).default;const request=path=>worker.fetch(new Request('https://atlas.test'+path));
 const record=(await (await request('/api/artifacts/'+item.id)).json()).artifact;assert.equal(record.filesAvailable,false);
 assert.equal((await request('/api/artifacts/'+item.id+'/download')).status,404);assert.equal((await request('/api/artifacts/'+item.id+'/content')).status,404);
 assert.equal((await (await request('/api/artifacts/'+item.id+'/preview')).json()).text,'Readable saved evidence');
 const state=await (await request('/api/presentation/tiles')).json();assert.deepEqual(state.value.cache,cache);assert.deepEqual(state.value.history,[]);assert.equal(state.value.camera,null);
 assert.equal((await request('/api/presentation/workspace')).status,404);
 assert.equal((await worker.fetch(new Request('https://atlas.test/api/presentation/tiles',{method:'PUT',body:'{}'}))).status,405);
 assert.deepEqual(JSON.parse(await readFile(join(root,'.local/tile-layout.json'))).value,layout);
}));

test('public snapshots omit Inbox pending items while preserving them in the local store',()=>fixture(async({root,store})=>{
 const pending=await store.text({title:'Pending private review',text:'Not accepted'});await store.commit(items=>{items[pending.id].inboxState='pending';return items[pending.id];});
 const kept=await store.text({title:'Kept',text:'Published evidence'});
 const built=await buildSnapshot({root});const worker=(await import(pathToFileURL(built.output))).default;
 const response=await worker.fetch(new Request('https://atlas.test/api/artifacts'));const result=await response.json();assert.deepEqual(result.artifacts.map(a=>a.id),[kept.id]);assert.equal((await store.get(pending.id)).inboxState,'pending');
}));
