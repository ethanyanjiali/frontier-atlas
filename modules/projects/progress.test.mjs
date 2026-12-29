import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Projects} from './service.mjs';
import {projectRoutes} from './routes.mjs';
import {dreamSource} from './dream-source.mjs';

test('legacy checks stay dormant on restart and agent checkpoints remain writable',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-overview-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 let calls=0;
 const fail=async()=>{calls++;throw Error('Unexpected poll');};
 const options={directory,graphId:'test',sessions:{activity:fail,ask:fail},generation:{generateText:fail}};
 const old=await new Projects(options).init();
 let p=await old.create({name:'Draft'});
 p=await old.addSession(p.id,{version:p.version,client:'codex',reference:'11111111-2222-4333-8444-555555555555'});
 const summary={summary:'Drafted',blockers:'',nextStep:'Edit',sessionId:p.currentSessionId,checkedAt:new Date().toISOString()};
 await old.store.change(p.id,p.version,d=>{
  d.currentState=summary;
  d.autoProgress=true;
  d.progressCheck={status:'running',sessionId:p.currentSessionId,startedAt:summary.checkedAt};
 });
 await old.close();
 const service=await new Projects({...options,automatic:true}).init();
 try{
  await service.auto.tick();
  const saved=await service.store.get(p.id);
  assert.deepEqual(saved.currentState,summary);
  assert.equal(await projectRoutes({ready:service})({method:'POST'},{},'/api/projects/'+p.id+'/check-progress'),false);
  assert.ok(service.adapters().every(a=>!a.capabilities.progressCheck));
  assert.equal(await service.busy(),false);
  assert.equal(calls,0);
  const source=dreamSource(service,saved);
  const next=await service.progress(p.id,{text:'Review requested.'},p.currentSessionId);
  assert.equal(next.progress.at(-1).text,'Review requested.');
  assert.equal(await source.onSaved({...summary,summary:'Stale'}),'blocked');
  assert.deepEqual((await service.store.get(p.id)).currentState,summary);
 }finally{await service.close();}
});
