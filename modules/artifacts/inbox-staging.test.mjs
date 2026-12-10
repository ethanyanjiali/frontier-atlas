import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm,readFile} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {Readable} from 'node:stream';import {ArtifactStore} from './store.mjs';
const intakeId='11111111-1111-4111-8111-111111111111';
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-staging-'));let captures=0;const options={capture:async url=>{captures++;return{stream:Readable.from(['Saved content']),mimeType:'text/plain',filename:'page.txt',originalUrl:url,finalUrl:url};}};try{await run({dir,options,store:await new ArtifactStore(dir,options).init(),captures:()=>captures});}finally{await rm(dir,{recursive:true,force:true});}}
test('pending capture survives reopening, stays previewable but unlisted, Keep publishes same saved bytes once',()=>fixture(async({dir,options,store,captures})=>{
 const a=await store.url({url:'https://example.com/a',autoTitle:true},{intakeId,stageInbox:true});await store.settled();assert.deepEqual(await store.all(),[]);assert.equal((await store.get(a.id)).inboxState,'pending');assert.equal(await readFile(store.objectPath(a.id),'utf8'),'Saved content');
 store=await new ArtifactStore(dir,options).init();assert.equal((await store.all()).length,0);assert.equal((await store.all({includeInbox:true})).length,1);await store.keepInbox(a.id);await store.keepInbox(a.id);assert.equal((await store.all())[0].id,a.id);assert.equal(captures(),1);
 await store.discardInbox(a.id);assert.equal((await store.all()).length,1);await store.settled();
}));
test('discard affects only pending capture, while duplicate published URLs stay published',()=>fixture(async({store,captures})=>{
 const input={url:'https://example.com/a',autoTitle:true},a=await store.url(input);await store.settled();
 const duplicate=await store.url(input,{intakeId,stageInbox:true});assert.equal(duplicate.id,a.id);await store.discardInbox(a.id);assert.equal((await store.all()).length,1);assert.equal(captures(),1);
 const pending=await store.url({...input,url:'https://example.com/b'},{intakeId:'22222222-2222-4222-8222-222222222222',stageInbox:true});await store.settled();await store.discardInbox(pending.id);await assert.rejects(store.get(pending.id));assert.equal((await store.all()).length,1);assert.equal((await store.all({deleted:true}))[0].id,pending.id);
}));
test('legacy migration stages only new unprocessed Inbox captures, never older published or already-kept artifacts',()=>fixture(async({store})=>{
 const a=await store.url({url:'https://example.com/a',autoTitle:true},{intakeId});await store.settled();const receipt={artifactId:a.id,intakeId,status:'review',at:'2000-01-01T00:00:00Z'};
 await store.migrateInbox([{...receipt,at:'2099-01-01T00:00:00Z'}]);assert.equal((await store.all()).length,1);await store.migrateInbox([receipt]);assert.equal((await store.all()).length,0);await store.keepInbox(a.id);await store.migrateInbox([receipt]);assert.equal((await store.all()).length,1);
}));
test('explicit capture through artifact store publishes an already staged URL without refetching',()=>fixture(async({store,captures})=>{
 const input={url:'https://example.com/a',autoTitle:true};const a=await store.url(input,{intakeId,stageInbox:true});await store.settled();const added=await store.url(input);assert.equal(added.id,a.id);assert.equal((await store.all()).length,1);assert.equal(captures(),1);
}));

test('first Keep records durable recent activity without rewriting capture time or bumping repeated Keep',()=>fixture(async({store,dir,options})=>{
 const item=await store.url({url:'https://example.com/kept',autoSummary:false},{intakeId,stageInbox:true});await store.settled();
 assert.equal(item.keptAt,undefined);const kept=await store.keepInbox(item.id);assert.ok(Number.isFinite(Date.parse(kept.keptAt)));assert.equal(kept.createdAt,item.createdAt);
 const reopened=await new ArtifactStore(dir,options).init();assert.equal((await reopened.get(item.id)).keptAt,kept.keptAt);assert.equal((await reopened.keepInbox(item.id)).keptAt,kept.keptAt);
}));
