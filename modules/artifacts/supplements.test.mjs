import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {ArtifactStore} from './store.mjs';
import {extractArtifact} from './extract.mjs';
import {addSupplement} from './supplements.mjs';
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-supplements-'));try{await run(dir);}finally{await rm(dir,{recursive:true,force:true});}}
test('deleting a supplement preserves the original and other files, refreshes evidence and persists across restart',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir,{titles:{generate:async(item,path)=>({summary:(await extractArtifact(item,path)).text,summaryGeneration:{status:'ready'}})}}).init();
 const original=await store.text({text:'Original evidence',title:'Manual title',nodeIds:['topic'],autoSummary:false});
 await store.update(original.id,{eventDate:'2026-01-01'});
 await store.addSupplement(original.id,Readable.from(['Discarded evidence']),{filename:'remove.txt',mimeType:'text/plain'});await store.settled();
 const before=await store.addSupplement(original.id,Readable.from(['Remaining evidence']),{filename:'keep.txt',mimeType:'text/plain'});await store.settled();
 const [removed,kept]=before.source.attachments;
 const result=await store.removeSupplement(original.id,removed.key);assert.equal(result.summary,undefined);await store.settled();
 const after=await store.get(original.id);assert.equal(after.title,original.title);assert.deepEqual(after.nodeIds,original.nodeIds);assert.deepEqual(after.eventDate,before.eventDate);assert.deepEqual(after.source.attachments,[kept]);
 assert.match(after.summary,/Original evidence/);assert.match(after.summary,/Remaining evidence/);assert.doesNotMatch(after.summary,/Discarded evidence/);
 assert.equal(await readFile(store.objectPath(original.id),'utf8'),'Original evidence');assert.equal(await readFile(join(dir,'objects',kept.key),'utf8'),'Remaining evidence');
 await assert.rejects(readFile(join(dir,'objects',removed.key)),{code:'ENOENT'});
 const reopened=await new ArtifactStore(dir).init();assert.deepEqual((await reopened.get(original.id)).source.attachments,[kept]);
 await reopened.removeSupplement(original.id,kept.key);await reopened.settled();assert.deepEqual((await reopened.get(original.id)).source.attachments,[]);assert.equal((await reopened.get(original.id)).summary,undefined,'No stale summary survives without a configured provider');
 assert.equal((await extractArtifact(await reopened.get(original.id),reopened.objectPath(original.id))).text,'Original evidence');
}));
test('deletion during summary generation rejects the old result and regenerates from remaining evidence',()=>fixture(async dir=>{
 let entered,release,calls=0;const started=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 const store=await new ArtifactStore(dir,{titles:{generate:async(item,path)=>{const text=(await extractArtifact(item,path)).text;if(++calls===1){entered();await gate;}return {summary:text,summaryGeneration:{status:'ready'}};}}}).init();
 const item=await store.text({text:'Original',title:'Title',autoSummary:false});
 const supplemented=await store.addSupplement(item.id,Readable.from(['Removed evidence']),{filename:'remove.txt',mimeType:'text/plain'});await started;
 try{await store.removeSupplement(item.id,supplemented.source.attachments[0].key);}finally{release();}
 await store.settled();assert.equal(calls,2);assert.equal((await store.get(item.id)).summary,'Original');
}));
test('removal rejects originals, foreign keys, missing or trashed artifacts; failed persistence retains bytes',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init(),a=await store.text({text:'Original A',title:'A',autoSummary:false}),b=await store.text({text:'Original B',title:'B',autoSummary:false});
 const extra=await store.addSupplement(a.id,Readable.from(['Keep bytes']),{filename:'extra.txt',mimeType:'text/plain'});await store.settled();const file=extra.source.attachments[0];
 for(const [id,key,status] of [[b.id,file.key,404],[a.id,'../../index.json',404],['00000000-0000-0000-0000-000000000000',file.key,404]])await assert.rejects(store.removeSupplement(id,key),{status});
 await store.commit(items=>{items[b.id].source.attachments=[{...file,supplemental:false}];return items[b.id];});
 await assert.rejects(store.removeSupplement(b.id,file.key),{status:409});
 await store.remove(a.id);await assert.rejects(store.removeSupplement(a.id,file.key),{status:404});await store.restore(a.id);
 const before=structuredClone(store.data),persist=store.persist;store.persist=async()=>{throw Error('Disk full');};
 await assert.rejects(store.removeSupplement(a.id,file.key),/Disk full/);store.persist=persist;
 assert.deepEqual(store.data,before);assert.equal(await readFile(join(dir,'objects',file.key),'utf8'),'Keep bytes');
 // Another saved record still references these bytes, so deletion must not reclaim them.
 await store.removeSupplement(a.id,file.key);await store.settled();assert.equal(await readFile(join(dir,'objects',file.key),'utf8'),'Keep bytes');
}));
test('deletion after refetch preserves historical capture integrity without exposing the removed supplement',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir,{capture:async url=>({stream:Readable.from(['Refetched']),filename:'source.txt',mimeType:'text/plain',originalUrl:url})}).init();
 const item=await store.put(Readable.from(['Original']),{title:'Source',autoSummary:false},{mimeType:'text/plain',source:{type:'url',originalUrl:'https://example.com/source'}});
 const extra=await store.addSupplement(item.id,Readable.from(['Historical evidence']),{filename:'history.txt',mimeType:'text/plain'});await store.settled();const key=extra.source.attachments[0].key;
 await store.refetch(item.id);await store.settled();await store.removeSupplement(item.id,key);await store.settled();
 const after=await store.get(item.id);assert.deepEqual(after.source.attachments,[]);assert.equal(after.contentHistory[0].source.attachments[0].key,key);assert.equal(await readFile(join(dir,'objects',key),'utf8'),'Historical evidence');
 assert.equal((await extractArtifact(after,store.objectPath(item.id))).text,'Refetched');
}));
test('removing the last text supplement restores original creator chapters for future Study reads',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir).init();
 const raw=JSON.stringify({schema:'atlas.youtube.v1',metadata:{description:'00:00 Intro\n00:10 Middle\n00:20 Last'},transcript:{textEncoding:'plain',segments:[{offset:0,text:'Opening'},{offset:10,text:'Middle'},{offset:20,text:'Closing'}]}});
 const item=await store.put(Readable.from([raw]),{title:'Episode',autoSummary:false},{mimeType:'application/json',filename:'youtube.json'});
 const before=await extractArtifact(item,store.objectPath(item.id));assert.equal(before.chapters.length,3);
 const extra=await store.addSupplement(item.id,Readable.from(['Secondary transcript']),{filename:'transcript.txt',mimeType:'text/plain'});await store.settled();
 assert.equal((await extractArtifact(extra,store.objectPath(item.id))).chapters,undefined);
 await store.removeSupplement(item.id,extra.source.attachments[0].key);await store.settled();
 const after=await extractArtifact(await store.get(item.id),store.objectPath(item.id));assert.deepEqual(after.chapters,before.chapters);assert.equal(after.text,before.text);
}));
test('supplements preserve original and metadata, combine evidence and regenerate summary',()=>fixture(async dir=>{
 const seen=[];
 const store=await new ArtifactStore(dir,{titles:{generate:async(item,path)=>{const text=(await extractArtifact(item,path)).text;seen.push(text);return {summary:text,summaryGeneration:{status:'ready'},eventDate:null};}}}).init();
 let original=await store.text({text:'Original evidence',title:'Keep title',autoSummary:false,nodeIds:['topic'],eventDate:{value:'2026-01-01',precision:'day'}});
 original=await store.update(original.id,{eventDate:'2026-01-01'});
 await store.addSupplement(original.id,Readable.from(['Supplement one']),{filename:'one.md',mimeType:'text/markdown'});await store.settled();
 await store.addSupplement(original.id,Readable.from(['Supplement two']),{filename:'two.txt',mimeType:'text/plain'});await store.settled();
 const item=await store.get(original.id);assert.equal((await store.all()).length,1);assert.equal(item.title,'Keep title');assert.deepEqual(item.eventDate,original.eventDate);assert.deepEqual(item.nodeIds,['topic']);assert.match(item.summary,/Original evidence/);assert.match(item.summary,/Supplement one/);assert.match(item.summary,/Supplement two/);assert.equal(await readFile(store.objectPath(item.id),'utf8'),'Original evidence');
 const reopened=await new ArtifactStore(dir).init();assert.equal((await reopened.get(item.id)).source.attachments.length,2);
}));
test('an old in-flight summary cannot win after supplementary content is added',()=>fixture(async dir=>{
 let release,started;const gate=new Promise(r=>release=r),ready=new Promise(r=>started=r);let calls=0;
 const store=await new ArtifactStore(dir,{titles:{generate:async(item,path)=>{calls++;const text=(await extractArtifact(item,path)).text;if(calls===1){started();await gate;}return {summary:text,summaryGeneration:{status:'ready'}};}}}).init();
 const original=await store.text({text:'Original',title:'Title',autoSummary:true});await ready;
 await store.addSupplement(original.id,Readable.from(['New evidence']),{filename:'extra.txt',mimeType:'text/plain'});release();await store.settled();
 assert.equal(calls,2);assert.match((await store.get(original.id)).summary,/New evidence/);
}));
test('failed supplemental upload leaves no files or metadata and refetch preserves manual supplements',()=>fixture(async dir=>{
 const store=await new ArtifactStore(dir,{capture:async url=>({stream:Readable.from(['New source']),filename:'source.txt',mimeType:'text/plain',originalUrl:url,finalUrl:url})}).init();
 const item=await store.put(Readable.from(['Old source']),{title:'Source',autoSummary:false},{mimeType:'text/plain',source:{type:'url',originalUrl:'https://example.com'}});
 await assert.rejects(addSupplement(store,item.id,Readable.from(['too big']),{filename:'x',mimeType:'text/plain'},2),/limit/);assert.equal((await readdir(join(dir,'objects'))).length,1);
 await store.addSupplement(item.id,Readable.from(['Keep supplement']),{filename:'extra.txt',mimeType:'text/plain'});await store.settled();
 await store.refetch(item.id);await store.settled();const refreshed=await store.get(item.id);assert.equal(refreshed.source.attachments.length,1);assert.equal(await readFile(join(dir,'objects',refreshed.source.attachments[0].key),'utf8'),'Keep supplement');
}));
