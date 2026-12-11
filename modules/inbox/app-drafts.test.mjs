import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {ArtifactStore} from '../artifacts/store.mjs';import {InboxStore} from './store.mjs';import {inboxDrafts} from './drafts.mjs';import {inboxService} from './service.mjs';import {appItem} from './app-item.mjs';
const payload={filename:'conversation.md',mimeType:'text/markdown',text:'# Example\nQuestion and answer',kind:'codeviz-conversation',source:{app:'codeviz',kind:'conversation',codeviz_url:'codeviz://open?source=%2Ftmp%2Fexample',codebases:[{name:'Example',revision:'abc',source:'/tmp/example'}]},idempotencyKey:'a'.repeat(64)};
async function fixture(run){const root=await mkdtemp(join(tmpdir(),'atlas-app-drafts-'));let service;try{const saved=await new ArtifactStore(join(root,'Artifacts')).init(),drafts=await new ArtifactStore(join(root,'Inbox','Drafts')).init(),manager=inboxDrafts({saved,drafts});let locked=false;
 const open=async()=>{const receipts=await new InboxStore(join(root,'Inbox','receipts.json')).init();service=await inboxService({store:receipts,configFile:join(root,'config.json'),defaultFolder:join(root,'Incoming'),isReadOnly:async()=>locked,ingestApp:manager.ingestApp,keepArtifact:manager.keep,removeArtifact:manager.discard}).init();return receipts;};let receipts=await open();
 await run({root,saved,drafts,manager,receipts,get service(){return service;},reopen:async()=>{await service.close();receipts=await open();return receipts;},lock:value=>locked=value});await Promise.all([saved.settled(),drafts.settled()]);
 }finally{await service?.close();await rm(root,{recursive:true,force:true});}}
test('app draft deduplication is atomic, survives restart and Keep preserves original bytes/provenance',()=>fixture(async f=>{
 const results=await Promise.all([f.service.receive(payload),f.service.receive(payload)]);assert.equal(results[0].id,results[1].id);assert.equal(results[1].duplicate,true);assert.equal((await f.saved.all()).length,0);const draft=await f.drafts.get(results[0].id);assert.equal(draft.source.app,'codeviz');assert.deepEqual(draft.source.codebases,payload.source.codebases);assert.equal(await readFile(f.drafts.objectPath(draft.id),'utf8'),payload.text);
 await f.drafts.settled();await f.service.action(appItem(payload).id,'accept');assert.equal(f.drafts.has(draft.id),false);assert.equal((await f.saved.all()).length,1);assert.equal(await readFile(f.saved.objectPath(draft.id),'utf8'),payload.text);await f.reopen();const retry=await f.service.receive({...payload,source:{...payload.source,exported_at:1}});assert.equal(retry.status,'accepted');assert.equal(retry.id,draft.id);assert.equal(retry.duplicate,true);
 await assert.rejects(f.service.receive({...payload,text:'changed'}),e=>e.status===409);
}));
test('discarded app exports do not resurrect, read-only is enforced and provenance cannot inject attachments',()=>fixture(async f=>{
 f.lock(true);await assert.rejects(f.service.receive(payload),e=>e.status===403);f.lock(false);
 const data={...payload,source:{...payload.source,attachments:[{key:'../../private'}],type:'url'}},result=await f.service.receive(data);const draft=await f.drafts.get(result.id);assert.equal(draft.source.type,'app');assert.equal(draft.source.attachments,undefined);assert.deepEqual(draft.source.provenance,data.source);
 await f.drafts.settled();await f.service.action(appItem(data).id,'discard');await f.reopen();assert.equal((await f.service.receive(data)).status,'discarded');assert.equal(f.drafts.has(result.id),false);assert.equal((await f.saved.all()).length,0);
}));
test('retry recovers a draft saved before its receipt and SVG/PNG bytes remain unchanged',()=>fixture(async f=>{
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
 for(const [index,patch] of [{filename:'diagram.svg',mimeType:'image/svg+xml',text:'<svg xmlns="http://www.w3.org/2000/svg"><text>Example</text></svg>'},{filename:'diagram.png',mimeType:'image/png',text:undefined,contentBase64:png}].entries()){
 const input={...payload,...patch,kind:'codeviz-diagram',idempotencyKey:String(index+1).repeat(64)},parsed=appItem(input),draft=await f.manager.ingestApp(parsed);const recovered=await f.service.receive(input);assert.equal(recovered.id,draft.id);assert.deepEqual(await readFile(f.drafts.objectPath(draft.id)),parsed.bytes);await f.drafts.settled();await f.service.action(parsed.id,'accept');assert.deepEqual(await readFile(f.saved.objectPath(draft.id)),parsed.bytes);
 }
}));

test('Codeviz source dates survive Keep and retries; export time never supplies a date',()=>fixture(async f=>{
 const eventDate={value:'2026-12-10T14:02:11-08:00',basis:'event',evidence:'First question'},documentMetadata={createdAt:eventDate.value,modifiedAt:'2026-12-10T15:30:05-08:00'};
 const input={...payload,eventDate,documentMetadata,exportedAt:'2026-12-10T22:00:00-08:00',text:payload.text+'\n> Exported from Codeviz: 2026-12-10T22:00:00-08:00\n'},result=await f.service.receive(input);
 await f.drafts.settled();let draft=await f.drafts.get(result.id);assert.equal(draft.eventDate.value,eventDate.value);assert.equal(draft.eventDate.method,'source');assert.equal(draft.eventDate.estimated,false);assert.deepEqual(draft.source.documentMetadata,documentMetadata);
 await f.service.action(appItem(input).id,'accept');await f.saved.update(result.id,{eventDate:'2026-12-09'});
 const retry=await f.service.receive({...input,text:input.text.replace('22:00:00','23:00:00')});assert.equal(retry.duplicate,true);assert.equal((await f.saved.get(result.id)).eventDate.value,'2026-12-09');
 for(const [i,date] of [undefined,{value:'invalid'}].entries()){const item=await f.service.receive({...payload,idempotencyKey:String(i+4).repeat(64),eventDate:date,exportedAt:input.exportedAt});await f.drafts.settled();assert.equal((await f.drafts.get(item.id)).eventDate,undefined);}
}));

test('background enrichment cannot replace a source date and later manual edits win',async()=>{
 const {Readable}=await import('node:stream'),root=await mkdtemp(join(tmpdir(),'atlas-source-date-'));
 try{const store=await new ArtifactStore(root,{titles:{generate:async()=>({summary:'Generated summary',summaryGeneration:{status:'ready'},eventDate:{value:'2025',precision:'year',method:'llm',estimated:true}})}}).init();const item=await store.put(Readable.from(['Source text']),{title:'Source',autoSummary:true},{filename:'source.md',mimeType:'text/markdown',sourceEventDate:{value:'2026-12-10',basis:'event'}});await store.settled();assert.equal((await store.get(item.id)).eventDate.value,'2026-12-10');await store.update(item.id,{eventDate:'2026-12-01'});store.scheduleTitle(await store.get(item.id));await store.settled();assert.equal((await store.get(item.id)).eventDate.method,'manual');assert.equal((await store.get(item.id)).eventDate.value,'2026-12-01');
 }finally{await rm(root,{recursive:true,force:true});}
});
