import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {ArtifactStore} from './store.mjs';
import {GraphStore} from '../../store.mjs';

async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-artifacts-'));try{await run(dir);}finally{await rm(dir,{recursive:true,force:true});}}

test('flat artifact values, exact bytes, provenance and metadata links survive reopening independently of graph',()=>fixture(async dir=>{
  const graph=await new GraphStore(join(dir,'graph.json')).init(),before=await readFile(join(dir,'graph.json'),'utf8');
  let store=await new ArtifactStore(join(dir,'artifacts')).init();
  const bytes=Buffer.from([0,255,42,23,128]);
  const item=await store.put(Readable.from([bytes]),{title:'Screenshot',tags:['inference','inference'],nodeIds:['infra','technology']},{filename:'image.png',mimeType:'image/png',source:{type:'upload'}});
  await store.update(item.id,{title:'Renamed evidence',tags:['interview'],nodeIds:['models']});
  store=await new ArtifactStore(join(dir,'artifacts')).init();
  const restored=await store.get(item.id);
  assert.deepEqual(await readFile(store.objectPath(item.id)),bytes);
  assert.equal(restored.sha256,createHash('sha256').update(bytes).digest('hex'));
  assert.equal(restored.createdAt,item.createdAt);assert.equal(restored.title,'Renamed evidence');assert.deepEqual(restored.nodeIds,['models']);
  assert.equal(await readFile(join(dir,'graph.json'),'utf8'),before);
  const index=JSON.parse(await readFile(join(dir,'artifacts/index.json'),'utf8'));
  assert.deepEqual(Object.keys(index.artifacts),[item.id]);
  assert.equal((await graph.read()).nodes.length,25);
}));

test('parallel captures retain all artifacts; failed streams and limits leave no partial records/files',()=>fixture(async dir=>{
  const store=await new ArtifactStore(dir).init();
  await Promise.all(Array.from({length:12},(_,i)=>store.text({title:'Note '+i,text:'Exact body '+i})));
  assert.equal((await store.all()).length,12);
  await assert.rejects(store.put(Readable.from([Buffer.alloc(9)]),{title:'Too large'},{limit:4}),/limit/);
  await assert.rejects(store.put(Readable.from((async function*(){yield Buffer.from('partial');throw Error('disconnected');})()),{title:'Broken'}),/disconnected/);
  assert.equal((await store.all()).length,12);
  assert.equal((await readdir(join(dir,'objects'))).length,12);
  await assert.rejects(store.update((await store.all())[0].id,{tags:[123]}),/tags/);
  assert.equal((await new ArtifactStore(dir).init().then(s=>s.all())).length,12);
}));

test('URL captures save returned content once and remain readable without the source',()=>fixture(async dir=>{
  let requests=0;
  const store=await new ArtifactStore(dir,{capture:async url=>{requests++;return {stream:Readable.from(['<html><p>Source evidence</p></html>']),mimeType:'text/html',filename:'paper.html',originalUrl:url,finalUrl:url+'?version=1'};}}).init();
  const item=await store.url({url:'https://example.com/paper',title:'Paper'});
  const offline=await new ArtifactStore(dir,{capture:async()=>{throw Error('offline');}}).init();
  assert.equal((await offline.get(item.id)).source.originalUrl,'https://example.com/paper');
  assert.match(await readFile(offline.objectPath(item.id),'utf8'),/Source evidence/);assert.equal(requests,1);
  await assert.rejects(offline.url({url:'https://example.com/missing'}),/Could not fetch/);
  assert.equal((await offline.all()).length,1);
}));

test('corrupt artifact records fail initialization without rewriting their index or touching graph data',()=>fixture(async dir=>{
  const graphFile=join(dir,'graph.json');await new GraphStore(graphFile).init();const graph=await readFile(graphFile,'utf8');
  const directory=join(dir,'artifacts'),store=await new ArtifactStore(directory).init(),item=await store.text({title:'Note',text:'Original evidence'});
  const valid=JSON.parse(await readFile(join(directory,'index.json'),'utf8'));
  for(const corrupt of [record=>record.id='wrong-id',record=>record.nodeIds='not-a-list',record=>record.size=-1,record=>record.source={type:'url',originalUrl:'javascript:alert(1)'}]){
    const data=structuredClone(valid);corrupt(data.artifacts[item.id]);const bytes=JSON.stringify(data);await writeFile(join(directory,'index.json'),bytes);
    await assert.rejects(new ArtifactStore(directory).init(),/Invalid artifact index/);
    assert.equal(await readFile(join(directory,'index.json'),'utf8'),bytes);assert.equal(await readFile(graphFile,'utf8'),graph);
    assert.equal(await readFile(store.objectPath(item.id),'utf8'),'Original evidence');
  }
}));

test('Trash hides artifacts and denies reads/edits while preserving bytes and links for restore',()=>fixture(async dir=>{
 let store=await new ArtifactStore(dir).init();const item=await store.text({title:'Old copy',text:'Original bytes',nodeIds:['topic'],autoSummary:false});
 await store.remove(item.id);await store.remove(item.id);assert.equal((await store.all()).length,0);assert.equal((await store.all({deleted:true})).length,1);
 await assert.rejects(store.get(item.id),e=>e.status===404);await assert.rejects(store.update(item.id,{title:'Changed'}),e=>e.status===404);
 assert.equal((await readFile(store.objectPath(item.id))).toString(),'Original bytes');
 store=await new ArtifactStore(dir).init();assert.equal((await store.all()).length,0);const restored=await store.restore(item.id);
 assert.equal(restored.sha256,item.sha256);assert.deepEqual(restored.nodeIds,['topic']);assert.equal((await store.all({deleted:true})).length,0);assert.equal((await store.get(item.id)).title,'Old copy');
}));

test('new ingestion schedules persistent suggestions without changing links or waiting for enrichment',()=>fixture(async dir=>{
 let finish;const gate=new Promise(resolve=>finish=resolve);let count=0;
 const store=await new ArtifactStore(dir,{suggestLinks:async(item,path)=>{count++;assert.equal(await readFile(path,'utf8'),'Saved source');await gate;return {suggestions:[{id:'child',path:'AI / Child',reason:'Relevant'}]};}}).init();
 const item=await store.text({text:'Saved source',nodeIds:['parent']});assert.equal(item.topicSuggestions.status,'pending');
 await store.update(item.id,{nodeIds:['manual']});finish();await store.settled();
 const saved=await store.get(item.id);assert.equal(saved.topicSuggestions.status,'ready');assert.deepEqual(saved.nodeIds,['manual']);assert.equal(count,1);
 const reopened=await new ArtifactStore(dir,{suggestLinks:async()=>{throw Error('Should not rerun completed suggestions');}}).init();assert.equal((await reopened.get(item.id)).topicSuggestions.suggestions[0].id,'child');
}));
test('suggestion failures preserve saved artifacts and pending jobs resume after restart',()=>fixture(async dir=>{
 let store=await new ArtifactStore(dir,{suggestLinks:async()=>{throw Error('offline');}}).init();
 const item=await store.text({text:'Keep this'});await store.settled();assert.equal((await store.get(item.id)).topicSuggestions.status,'error');assert.equal(await readFile(store.objectPath(item.id),'utf8'),'Keep this');
 await store.commit(items=>{items[item.id].topicSuggestions={status:'pending'};return items[item.id];});
 let calls=0;store=await new ArtifactStore(dir,{suggestLinks:async()=>{calls++;return {suggestions:[]};}}).init();await store.settled();assert.equal(calls,1);assert.equal((await store.get(item.id)).topicSuggestions.status,'ready');
}));

test('Inbox intake receipt survives restart and Trash, preventing capture duplication after interrupted cleanup',()=>fixture(async dir=>{
 let captures=0;const options={capture:async url=>{captures++;return{stream:Readable.from(['Saved evidence']),mimeType:'text/plain',filename:'article.txt',originalUrl:url,finalUrl:url};}};
 let store=await new ArtifactStore(dir,options).init();const input={url:'https://example.com/inbox',title:'Shared'},intakeId='12345678-1234-4123-8123-123456789012';
 const first=await store.url(input,{intakeId});store=await new ArtifactStore(dir,options).init();assert.equal((await store.url(input,{intakeId})).id,first.id);assert.equal(captures,1);
 await store.remove(first.id);assert.ok((await store.url(input,{intakeId})).deletedAt);assert.equal(captures,1);
 await assert.rejects(store.url({...input,url:'https://example.com/other'},{intakeId}),/reused/);
}));

test('source plugin attribution and document dates survive capture and reopen',()=>fixture(async dir=>{
 const {normalizeCapture}=await import('../provider-plugins/capture.mjs');
 const source=normalizeCapture({title:'Shared document',text:'Original body',mimeType:'text/markdown',metadata:{createdAt:'2024-02-03T12:00:00Z',owners:[{name:'Owner',email:'owner@example.com'}]},comments:[{text:'Review',author:{name:'Reviewer'},replies:[{text:'Response',author:{name:'Editor'}}]}]});
 const url='https://docs.google.com/document/d/example/edit';
 let store=await new ArtifactStore(dir,{capture:async()=>({stream:Readable.from([source.text]),mimeType:source.mimeType,filename:'document.md',originalUrl:url,finalUrl:url,captureMethod:'provider-plugin',sourceMetadata:source.metadata})}).init();
 const item=await store.url({url});store=await new ArtifactStore(dir).init();
 const saved=await store.get(item.id);assert.deepEqual(saved.source.documentMetadata,source.metadata);assert.equal(saved.eventDate,undefined);
 const text=await readFile(store.objectPath(item.id),'utf8');assert.match(text,/Reviewer/);assert.match(text,/Reply — Editor/);assert.match(text,/owner@example.com/);
}));

test('slow provider discovery and generation never block opening storage or saving and reopening a URL',()=>fixture(async dir=>{
 let releaseStatus,releaseGenerate;
 const status=new Promise(resolve=>releaseStatus=resolve),generation=new Promise(resolve=>releaseGenerate=resolve);
 const store=new ArtifactStore(dir,{titles:{status:()=>status,generate:()=>generation},capture:async url=>({stream:Readable.from(['Saved source body']),mimeType:'text/plain',filename:'source.txt',originalUrl:url,finalUrl:url})});
 const promptly=async work=>{let timer;try{return await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Local operation waited for model')),500);})]);}finally{clearTimeout(timer);}};
 try{
  await promptly(store.init());
  const item=await promptly(store.url({url:'https://source.test/post',autoTitle:true,autoSummary:true}));
  assert.equal(item.summaryGeneration.status,'pending');assert.equal((await promptly(store.all())).length,1);
  await store.commit(items=>{items[item.id].summaryGeneration={status:'error'};return items[item.id];});
  const duplicate=await promptly(store.url({url:'https://source.test/post',autoTitle:true}));
  assert.equal(duplicate.id,item.id);assert.equal(duplicate.summaryGeneration.status,'pending');
 }finally{releaseStatus({configured:true});releaseGenerate({summary:'Finished',summaryGeneration:{status:'ready'}});await store.settled();}
}));

test('a successful manual suggestion retry replaces cached failure and survives reopening',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir,{suggestLinks:async()=>{throw Error('offline');}}).init();
 const item=await store.text({text:'Evidence'});await store.settled();assert.equal((await store.get(item.id)).topicSuggestions.status,'error');
 await store.suggestionTasks.remember(item,{suggestions:[{id:'child',path:'AI / Child',reason:'Relevant'}]});
 const reopened=await new ArtifactStore(dir).init();assert.equal((await reopened.get(item.id)).topicSuggestions.status,'ready');assert.equal((await reopened.get(item.id)).topicSuggestions.suggestions[0].id,'child');assert.deepEqual((await reopened.get(item.id)).nodeIds,[]);
}));

test('artifact processing reports active summary, date and suggestion work without persisting transient state',()=>fixture(async dir=>{
 let finish;const gate=new Promise(resolve=>finish=resolve);
 const store=await new ArtifactStore(dir,{titles:{generate:async()=>{await gate;return {summaryGeneration:{status:'ready'}};},estimateDate:async()=>{await gate;return null;}},suggestLinks:async()=>{await gate;return {suggestions:[]};}}).init();
 const item=await store.text({text:'Evidence',autoSummary:true});const date=store.estimateDate(item.id);
 try{await new Promise(resolve=>setImmediate(resolve));assert.deepEqual((await store.get(item.id)).processing,['summary','date','topics']);assert.equal(JSON.parse(await readFile(join(dir,'index.json'),'utf8')).artifacts[item.id].processing,undefined);}finally{finish();await date;await store.settled();}
 assert.deepEqual((await store.get(item.id)).processing||[],[]);
}));

test('discard during summary generation keeps the tombstone and ignores the late result',()=>fixture(async dir=>{
 let finish;const gate=new Promise(resolve=>finish=resolve);
 const store=await new ArtifactStore(dir,{titles:{generate:async()=>{await gate;return {title:'Late title',summary:'Late summary',summaryGeneration:{status:'ready'}};}}}).init();
 const item=await store.put(Readable.from(['Evidence']),{autoSummary:true},{mimeType:'text/plain',filename:'evidence.txt',stageInbox:true});
 try{await store.discardInbox(item.id);}finally{finish();await store.settled();}
 await assert.rejects(store.get(item.id),/not found/i);
 const saved=JSON.parse(await readFile(join(dir,'index.json'),'utf8')).artifacts[item.id];
 assert.ok(saved.deletedAt);assert.equal(saved.inboxState,'discarded');assert.notEqual(saved.summary,'Late summary');assert.equal(store.isBusy(),false);
}));

test('image capability failure gives safe topic guidance and keeps the original',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir,{suggestLinks:async()=>{throw Object.assign(Error('sensitive details'),{code:'unsupported-input'});}}).init();
 const item=await store.text({text:'Keep this'});await store.settled();
 const cached=(await store.get(item.id)).topicSuggestions;
 assert.equal(cached.status,'error');assert.match(cached.reason,/vision model/);assert.doesNotMatch(cached.reason,/sensitive/);
 assert.equal(await readFile(store.objectPath(item.id),'utf8'),'Keep this');
}));
