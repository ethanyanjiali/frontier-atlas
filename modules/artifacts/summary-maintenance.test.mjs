import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ArtifactStore} from './store.mjs';
import {summaryMaintenance} from './summary-maintenance.mjs';

async function fixture(t,count){
 const dir=await mkdtemp(join(tmpdir(),'atlas-maintenance-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=await new ArtifactStore(dir).init(),ids=new Set();
 for(let i=0;i<count;i++){
  const {id}=await store.text({text:'PRIVATE SOURCE',title:'Article '+i,autoSummary:false});
  await store.update(id,{summary:'The complete saved summary '+i});
  ids.add(id);
 }
 const calls=[];
 const llm={async generateText(request){
  calls.push(request);
  return {text:JSON.stringify({items:JSON.parse(request.input).map(({index,title})=>({index,shortSummary:title+' result.'})).reverse()})};
 }};
 const config={ready:store,projectIds:async()=>ids,llm,canWrite:async()=>true};
 const service=summaryMaintenance(config);
 const start=async()=>service.request({action:'start',revision:(await service.request()).preview.revision});
 return {store,service,config,ids,start,calls,llm,dir};
}
test('project-only backfill sends minimal data, skips unsupported records, saves once and survives restart',async t=>{
 const {store,service,ids,start,calls,dir}=await fixture(t,7);
 const [a,b,c,d,e,f,g]=[...ids];ids.delete(g);
 await store.commit(items=>{
  items[b].source.note=true;items[c].source.calibre={};items[d].shortSummary='Already done.';
  delete items[e].summary;items[f].inboxState='pending';
 });
 const original=await store.get(a);
 assert.equal((await service.request()).preview.total,1);
 assert.equal((await service.request({scope:'graph'})).preview.total,2);
 assert.equal(calls.length,0);
 await start();await service.settled();
 assert.equal(calls.length,1);
 assert.deepEqual(JSON.parse(calls[0].input),[{title:original.title,index:0,summary:original.summary}]);
 const reopened=await new ArtifactStore(dir).init(),saved=await reopened.get(a);
 assert.equal(saved.shortSummary,original.title+' result.');
 assert.equal(saved.updatedAt,original.updatedAt);assert.equal(saved.summary,original.summary);
 assert.equal((await service.request()).preview.total,0);
 assert.equal((await reopened.get(g)).shortSummary,undefined);
 await start();assert.equal(calls.length,1);
});
test('stopping finishes one batch, ignores concurrent edits and resumes only gaps',async t=>{
 const {store,service,start,ids,llm}=await fixture(t,10);
 const generate=llm.generateText,gate=Promise.withResolvers(),entered=Promise.withResolvers();
 llm.generateText=async req=>{entered.resolve(JSON.parse(req.input)[0].title);await gate.promise;return generate(req);};
 await start();const title=await entered.promise;
 assert.equal(service.busy(),true);
 await assert.rejects(service.request({action:'start'}),/already running/);
 const a=(await store.all()).find(a=>a.title===title);
 await store.update(a.id,{summary:'Correction.'});ids.delete(a.id);
 await service.request({action:'stop'});gate.resolve();await service.settled();
 assert.equal((await service.request()).job.saved,7);
 assert.equal((await store.get(a.id)).shortSummary,undefined);
 assert.equal((await service.request()).preview.total,2);
 await start();await service.settled();
 assert.equal((await service.request()).preview.total,0);
 for(const a of await store.all())if(ids.has(a.id))assert.equal(a.shortSummary,a.title+' result.');
});
test('read-only, stale preview, ambiguous model results and failed calls never overwrite saved content',async t=>{
 const {store,service,start,ids,llm,config}=await fixture(t,1),[id]=ids;
 const {preview}=await service.request();
 await store.update(id,{summary:'Revised.'});
 await assert.rejects(service.request({action:'start',revision:preview.revision}),/Sources changed/);
 await assert.rejects(summaryMaintenance({...config,canWrite:async()=>false}).request({action:'start'}),/read-only/);
 for(const result of [JSON.stringify({items:[{index:0,shortSummary:'First.'},{index:0,shortSummary:'Second.'}]}),'bad JSON']){
  llm.generateText=async()=>({text:result});
  await start();await service.settled();
  assert.equal((await service.request()).job.failed,true);
  assert.equal((await store.get(id)).summary,'Revised.');
  assert.equal((await store.get(id)).shortSummary,undefined);
 }
});

test('preview uses committed summaries without queueing a full inventory read',async t=>{
 const {store,service,calls}=await fixture(t,1);
 store.all=()=>assert.fail('full inventory read');
 assert.equal((await service.request()).preview.total,1);assert.equal(calls.length,0);
});
