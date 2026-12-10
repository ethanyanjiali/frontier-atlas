import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {Readable} from 'node:stream';import {ArtifactStore} from './store.mjs';
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-refetch-'));try{await run(dir);}finally{await rm(dir,{recursive:true,force:true});}}
test('refetch replaces source metadata and regenerates dates while preserving identity and user organization',()=>fixture(async dir=>{
 const url='https://docs.google.com/document/d/example/edit';let captures=0;
 const store=await new ArtifactStore(dir,{capture:async input=>{assert.equal(input,url);captures++;return {stream:Readable.from(['Latest document']),mimeType:'text/markdown',filename:'latest.md',captureMethod:'provider-plugin',sourceMetadata:{createdAt:'2020-01-02T00:00:00Z'},coverage:'All comments',finalUrl:url};},titles:{generate:async(item,path)=>{assert.equal(await readFile(path,'utf8'),'Latest document');return {summary:'New summary',summaryGeneration:{status:'ready'},eventDate:{value:'2020-01-02',precision:'day',basis:'publication',estimated:true}};}}}).init();
 const original=await store.put(Readable.from(['Old PDF']),{title:'My title',nodeIds:['topic'],tags:['keep'],read:true,starred:true},{mimeType:'application/pdf',filename:'old.pdf',source:{type:'browser',originalUrl:url,captureMethod:'chrome-pdf'}});
 await store.settled();
 await store.commit(items=>{items[original.id].eventDate={value:'2025',estimated:true};items[original.id].pdf={status:'ready',key:'old-preview'};return null;});
 const refreshed=await store.refetch(original.id);await store.settled();const saved=await store.get(original.id);
 assert.equal(captures,1);assert.equal(saved.id,original.id);assert.equal(saved.createdAt,original.createdAt);assert.equal(saved.title,'My title');assert.deepEqual(saved.nodeIds,['topic']);assert.deepEqual(saved.tags,['keep']);assert.equal(saved.read,true);assert.equal(saved.starred,true);
 assert.equal(saved.summary,'New summary');assert.equal(saved.eventDate.value,'2020-01-02');assert.equal(saved.source.documentMetadata.createdAt,'2020-01-02T00:00:00Z');assert.equal(saved.pdf,undefined);assert.equal(saved.contentHistory[0].pdf.key,'old-preview');assert.equal(await readFile(join(dir,'objects',original.id),'utf8'),'Old PDF');assert.equal(refreshed.eventDate,undefined);
 const reopened=await new ArtifactStore(dir).init();assert.equal(await readFile(reopened.objectPath(original.id),'utf8'),'Latest document');
 await store.update(original.id,{eventDate:{value:'2022',basis:'event'}});await store.refetch(original.id);await store.settled();assert.equal((await store.get(original.id)).eventDate.value,'2022');
}));
test('failed or concurrent refetch never overwrites the current capture',()=>fixture(async dir=>{
 let release,fail=true;const store=await new ArtifactStore(dir,{capture:async()=>{if(fail)throw Error('Access denied');await new Promise(r=>release=r);return {stream:Readable.from(['new']),mimeType:'text/plain',filename:'new.txt'};}}).init();
 const item=await store.put(Readable.from(['old']),{title:'Source'},{source:{type:'url',originalUrl:'https://example.com'}});
 await assert.rejects(store.refetch(item.id),error=>error.code==='CAPTURE_FETCH'&&!error.message.includes('Access denied'));assert.deepEqual(await store.get(item.id),item);
 fail=false;const task=store.refetch(item.id);while(!release)await new Promise(r=>setImmediate(r));assert.equal(store.isBusy(),true);await store.remove(item.id);release();await assert.rejects(task,/changed/);assert.equal(await readFile(store.objectPath(item.id),'utf8'),'old');
 const upload=await store.text({text:'Local only',title:'Local'});await assert.rejects(store.refetch(upload.id),/no source URL/);
}));
