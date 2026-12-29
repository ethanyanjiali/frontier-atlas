import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,access} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {Readable} from 'node:stream';
import {ArtifactStore} from '../artifacts/store.mjs';import {inboxDrafts} from './drafts.mjs';
async function fixture(run){const root=await mkdtemp(join(tmpdir(),'atlas-drafts-'));try{const capture=async url=>({stream:Readable.from(['Saved evidence']),mimeType:'text/plain',originalUrl:url,filename:'article.txt'});const saved=await new ArtifactStore(join(root,'Artifacts'),{capture}).init(),drafts=await new ArtifactStore(join(root,'Inbox','Drafts'),{capture}).init();await run({root,saved,drafts,manager:inboxDrafts({saved,drafts})});await Promise.all([saved.settled(),drafts.settled()]);}finally{await rm(root,{recursive:true,force:true});}}
const input={intakeId:'1234567890abcdef',url:'https://example.com/article'};
test('draft remains outside saved index and Trash even after a normal capture of the same URL',()=>fixture(async({saved,drafts,manager,root})=>{
 const draft=await manager.ingest(input);await drafts.settled();assert.equal(saved.has(draft.id),false);assert.equal((await saved.all({deleted:true})).length,0);
 const captured=await saved.url({url:input.url,autoTitle:true});assert.notEqual(captured.id,draft.id);await saved.remove(captured.id);
 assert.equal((await manager.get(draft.id)).id,draft.id);assert.equal((await manager.get(draft.id)).inboxState,'pending');
 const index=JSON.parse(await readFile(join(root,'Artifacts/index.json'),'utf8'));assert.equal(index.artifacts[draft.id],undefined);
 await manager.discard(draft.id);assert.equal(drafts.has(draft.id),false);assert.equal(saved.has(draft.id),false);await assert.rejects(access(drafts.objectPath(draft.id)));
}));
test('Keep copies verified bytes exactly once, then removes the Inbox draft; retries survive restart',()=>fixture(async({saved,drafts,manager,root})=>{
 const item=await manager.ingest(input);const kept=await manager.keep(item.id);assert.equal(kept.id,item.id);assert.equal(kept.inboxState,'kept');assert.equal(drafts.has(item.id),false);assert.equal(await readFile(saved.objectPath(item.id),'utf8'),'Saved evidence');
 assert.equal((await manager.keep(item.id)).id,item.id);assert.equal((await saved.all()).length,1);
 const reopened=await new ArtifactStore(join(root,'Artifacts')).init();assert.equal((await reopened.get(item.id)).id,item.id);
 assert.deepEqual(await manager.migrate([{id:'receipt',status:'review',artifactId:item.id}]),['receipt']);
}));
test('legacy unpublished captures migrate physically, retaining ID and bytes and removing saved-store objects',()=>fixture(async({saved,drafts,manager})=>{
 const item=await saved.url({url:input.url,autoTitle:true},{...input,stageInbox:true});await saved.settled();
 await manager.migrate([{id:'receipt',status:'review',artifactId:item.id}]);assert.equal(saved.has(item.id),false);assert.equal(drafts.has(item.id),true);await assert.rejects(access(saved.objectPath(item.id)));
 assert.equal(await readFile(drafts.objectPath(item.id),'utf8'),'Saved evidence');
}));

test('a URL already saved warns in Inbox without creating a draft or modifying the artifact',()=>fixture(async({saved,drafts,manager})=>{
 const existing=await saved.url({url:input.url,autoSummary:false});await saved.settled();const before=JSON.stringify(saved.data);
 await assert.rejects(manager.ingest(input),error=>error.duplicateArtifactId===existing.id);
 assert.equal(Object.keys(drafts.data.artifacts).length,0);assert.equal(JSON.stringify(saved.data),before);
}));
test('a recording in use stays in the Inbox until its transcript is attached',()=>fixture(async({drafts,saved})=>{
 let busy=true;
 const manager=inboxDrafts({drafts,saved,beforeMove:()=>{if(busy)throw Error('transcribing');}});
 const {id}=await manager.ingest(input);
 await assert.rejects(manager.keep(id),/transcribing/);await assert.rejects(manager.discard(id),/transcribing/);
 assert.equal(manager.isLocked(id),false);assert.ok(drafts.has(id));assert.ok(!saved.has(id));
 busy=false;await manager.keep(id);assert.ok(saved.has(id));
}));
