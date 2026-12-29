import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Projects} from './service.mjs';
import {projectRoutes} from './routes.mjs';
import {dreamSource} from './dream-source.mjs';

test('legacy checks stay dormant on restart and agent reports cannot be submitted',async t=>{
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
  assert.ok(service.adapters().every(a=>!a.capabilities.progressCheck&&!a.capabilities.progressReports));
  assert.equal(await service.busy(),false);
  assert.equal(calls,0);
  const source=dreamSource(service,saved);
  await assert.rejects(service.progress(p.id,{text:'Blocked'},p.currentSessionId),e=>e.status===403);
  const next=await service.progress(p.id,{text:'Review requested.'});
  assert.equal(next.progress.at(-1).text,'Review requested.');
  assert.equal(await source.onSaved({...summary,summary:'Stale'}),'blocked');
  assert.deepEqual((await service.store.get(p.id)).currentState,summary);
 }finally{await service.close();}
});

test('retire session reports once on writable open without changing Dream status, user notes or outcomes',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-retire-reports-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const options={directory,graphId:'test'};
 const old=await new Projects(options).init();
 const p=await old.create({name:'Draft'});
 const at=p.createdAt;
 const note={actor:'user',text:'Keep this',id:'u',at};
 const outcome={...note,id:'c',kind:'closure',outcome:'completed',artifacts:[]};
 const state={sessionId:'s',origin:'dream',checkedAt:at,summary:'Published',blockers:'',nextStep:''};
 const previous=await old.store.change(p.id,p.version,d=>{
  d.sessions=[{id:'s',client:'codex',label:'Legacy'}];
  d.currentState=state;
  const report={actor:'agent',sessionId:'s',text:'Retired',id:'a',at};
  d.progress=[report,note,{...report,id:'b',report:{summary:'Old delta'}},outcome];
  return d;
 });
 const file=old.store.file;
 await old.close();
 const raw=await readFile(file,'utf8');
 const reader=await new Projects({...options,canWrite:async()=>false}).init();
 const visible=await reader.store.get(p.id);
 assert.equal(visible.status,'active');
 assert.deepEqual(visible.progress,[note,outcome]);
 await reader.close();
 assert.equal(await readFile(file,'utf8'),raw);
 const writer=await new Projects(options).init();
 assert.deepEqual(await writer.store.get(p.id),visible);
 await writer.close();
 const clean=await readFile(file,'utf8');
 assert.deepEqual(JSON.parse(clean).projects[0],{...previous,startedAt:at,progress:[note,outcome]});
 const again=await new Projects(options).init();
 await again.close();
 assert.equal(await readFile(file,'utf8'),clean);
});
