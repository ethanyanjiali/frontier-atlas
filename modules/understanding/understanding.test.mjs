import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {UnderstandingStore} from './store.mjs';import {documentDiff} from '../../dist/understanding/diff.js';
async function fixture(fn){const dir=await mkdtemp(join(tmpdir(),'atlas-understanding-'));try{await fn(await new UnderstandingStore(join(dir,'understanding.json')).init(),dir);}finally{await rm(dir,{recursive:true,force:true});}}
const proposal=(markdown='First understanding')=>({markdown,summary:'Explain the idea.',evidence:[{type:'understanding',id:'child',revisionId:'child-v1',text:'Frozen child evidence'}]});
test('approval creates immutable official revisions; refinement invalidates old approval and preserves source evidence',()=>fixture(async(store,dir)=>{
 assert.equal((await store.get('topic')).revisions.length,0);assert.equal((await store.all()).length,0);
 let d=await store.start('topic','Build it');await store.complete('topic',d.run.id,proposal());d=await store.get('topic');const old=d.proposal.id;assert.equal(d.revisions.length,0);
 d=await store.start('topic','Refine');await assert.rejects(store.approve('topic',old),e=>e.status===409);await store.complete('topic',d.run.id,proposal('Refined'));
 await assert.rejects(store.approve('topic',old),e=>e.status===409);d=await store.get('topic');d=await store.approve('topic',d.proposal.id);assert.equal(d.revisions[0].markdown,'Refined');assert.equal(d.proposal,null);
 const first=structuredClone(d.revisions[0]);d=await store.start('topic','Next');await store.complete('topic',d.run.id,proposal('Next'));d=await store.get('topic');await store.approve('topic',d.proposal.id);d=await store.restore('topic',first.id);assert.equal(d.proposal.markdown,'Refined');assert.equal(d.revisions.length,2);d=await store.approve('topic',d.proposal.id);assert.equal(d.revisions.length,3);assert.deepEqual(d.revisions[0],first);
 const reopen=await new UnderstandingStore(join(dir,'understanding.json')).init();assert.deepEqual((await reopen.get('topic')).revisions,d.revisions);assert.match(await readFile(join(dir,'understanding.json'),'utf8'),/Frozen child evidence/);
}));
test('concurrent requests, stale bases, discard and restart never silently approve or erase approved history',()=>fixture(async(store,dir)=>{
 const d=await store.start('topic','Build');await assert.rejects(store.start('topic','Another'),e=>e.status===409);await store.complete('topic',d.run.id,proposal());const p=(await store.get('topic')).proposal;
 await assert.rejects(store.discard('topic','stale'),e=>e.status===409);await store.discard('topic',p.id);assert.equal((await store.get('topic')).proposal,null);
 const running=await store.start('topic','Again');const reopened=await new UnderstandingStore(join(dir,'understanding.json')).init();assert.equal((await reopened.get('topic')).run.status,'error');assert.equal((await reopened.get('topic')).revisions.length,0);
 await store.update('topic',d=>d.revisions.push({id:'newer'}));await assert.rejects(store.complete('topic',running.run.id,proposal()),e=>e.status===409);
}));
test('change review retains full fenced diagrams and reconstructs both source documents',()=>{
 const before='# Topic\n\nOld claim\n\n```mermaid\ngraph LR\nA-->B\n```',after='# Topic\n\nNew claim\n\n```mermaid\ngraph LR\nA-->C\n```';const diff=documentDiff(before,after);
 assert.equal(diff.filter(d=>d.type!=='add').map(d=>d.text).join('\n\n'),before);assert.equal(diff.filter(d=>d.type!=='remove').map(d=>d.text).join('\n\n'),after);assert.equal(diff.filter(d=>d.text.includes('mermaid')).length,2);assert.equal(documentDiff(before,before).every(d=>d.type==='equal'),true);
});

test('route resolves UUIDs, hides agent history, validates approval identity and reports newer child evidence',()=>fixture(async(store)=>{
 const {understandingRoutes}=await import('./routes.mjs');const {Readable,Writable}=await import('node:stream');
 const nodes=[{id:'topic',uuid:'topic-uuid'},{id:'child',uuid:'child-uuid'},{id:'archived',archivedAt:'y'}];
 const handler=understandingRoutes({ready:Promise.resolve(store),getNodes:async()=>nodes,agent:{send:(id,text)=>store.start(id,text)}});
 const call=async(method,path,body)=>{const req=Object.assign(Readable.from([JSON.stringify(body||{})]),{method}),chunks=[];const res=new Writable({write(c,e,cb){chunks.push(c);cb();}});res.writeHead=status=>res.status=status;await handler(req,res,path);return {status:res.status,data:JSON.parse(Buffer.concat(chunks))};};
 let response=await call('POST','/api/understanding/topic-uuid/revise',{text:'Build'});assert.equal(response.status,202);assert.equal(response.data.nodeId,'topic');assert.equal(response.data.conversation,undefined);
 await store.complete('topic',response.data.run.id,proposal());const p=(await store.get('topic')).proposal;
 await assert.rejects(call('POST','/api/understanding/topic/approve',{proposalId:'wrong'}),e=>e.status===409);
 await call('POST','/api/understanding/topic/approve',{proposalId:p.id});
 const child=await store.start('child','Build');await store.complete('child',child.run.id,proposal('Child'));await store.approve('child',(await store.get('child')).proposal.id);
 response=await call('GET','/api/understanding/topic');assert.equal(response.data.newerSources.length,1);
 await assert.rejects(call('POST','/api/understanding/archived/revise',{text:'Edit'}),e=>e.status===409);
 await assert.rejects(call('GET','/api/understanding/missing'),e=>e.status===404);
}));

test('refresh observes pending revisions without requesting document snapshots',()=>fixture(async store=>{
 const start=store.start('topic','Build it');
 assert.equal(await store.hasActiveRun(),true);
 const doc=await start;
 const finish=store.complete('topic',doc.run.id,proposal());
 await store.settled();
 assert.equal(await store.hasActiveRun(),false);
 await finish;
}));
