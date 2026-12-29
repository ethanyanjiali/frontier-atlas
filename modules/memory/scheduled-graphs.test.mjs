import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Ledger} from './store.mjs';
import {scheduleSwitch,startScheduledGraphs} from './scheduled-graphs.mjs';

async function setup(t){
 const config=await mkdtemp(join(tmpdir(),'dream-catalog-'));
 t.after(()=>rm(config,{force:true,recursive:true}));
 const catalog={libraryId:randomUUID(),graphs:[]},projects=[];
 for(const mode of ['manual','scheduled','delayed','automatic']){
  const graph={id:randomUUID(),name:mode};
  catalog.graphs.push(graph);
  const ledger=new Ledger({graphId:graph.id,directory:join(config,'dreaming',catalog.libraryId,graph.id),canWrite:async()=>true});
  const id=randomUUID();
  await ledger.change(id,null,d=>{
   d.schedule={flow:true,mode,afterSlot:0,provider:'old',effort:'high',calendar:{time:'02:00'},from:{bytes:1290}};
   d.files=mode==='automatic'?{disabled:true}:{provider:'old',consult:false};
   d.resume={stale:true};
  });
  projects.push({ledger,id});
 }
 return {config,catalog,projects};
}
test('cold launch opens only missing recurring graphs and isolates one unavailable graph',async t=>{
 const {catalog,config}=await setup(t);
 const opened=[];
 const failed=await startScheduledGraphs(config,catalog,id=>{
  opened.push(id);
  if(id===catalog.graphs[1].id)throw Error('unavailable');
 },id=>id===catalog.graphs[2].id,new Date(2026,11,29,2).getTime());
 assert.equal(failed,1);
 assert.deepEqual(opened.sort(),[catalog.graphs[1].id,catalog.graphs[3].id].sort());
});
test('inactive graphs wait until a calendar slot approaches, while readiness stays live',async t=>{
 const {config,catalog,projects}=await setup(t);
 const at=(hour,minute)=>new Date(2026,11,29,hour,minute).getTime();
 const check=async now=>{
  const opened=[];
  assert.equal(await startScheduledGraphs(config,catalog,id=>opened.push(catalog.graphs.find(g=>g.id===id).name),undefined,now),0);
  return opened.sort();
 };
 assert.deepEqual(await check(at(0,20)),['automatic']);
 assert.deepEqual(await check(at(1,49)),['automatic']);
 assert.deepEqual(await check(at(1,50)),['automatic','delayed','scheduled']);
 assert.deepEqual(await check(at(2,15)),['automatic','delayed','scheduled']);
 const {ledger,id}=projects[1];
 const before=await ledger.read(id);
 assert.equal(before.schedule.afterSlot,0);
 await ledger.change(id,before.version,d=>{d.schedule.afterSlot=at(2,1);});
 assert.deepEqual(await check(at(2,15)),['automatic','delayed']);
 // Another project in the same graph still needs to wake it.
 await ledger.change(randomUUID(),null,d=>{d.schedule={...before.schedule,calendar:{time:'02:20'}};});
 assert.deepEqual(await check(at(2,15)),['automatic','delayed','scheduled']);
});

test('a single reviewed provider switch keeps each recurring trigger and unread cursor',async t=>{
 const {catalog,config,projects}=await setup(t);
 const saved={id:'latest',extraction:{claims:[{id:'validated'}]}};
 const pending=projects[1];
 await pending.ledger.change(pending.id,(await pending.ledger.read(pending.id)).version,d=>{
  d.resume=saved;d.lastHints={rows:['provider-specific']};
 });
 const plan=await scheduleSwitch(config,catalog,'new','fast');
 assert.equal(plan.count,3);
 const {ledger,id}=projects[1];
 assert.equal((await ledger.read(id)).schedule.provider,'old');
 await plan.apply();
 for(const [i,{ledger,id}] of projects.entries()){
  const data=await ledger.read(id);
  assert.equal(data.schedule.provider,i?'new':'old');
  assert.equal(data.schedule.from.bytes,1290);
  assert.equal(data.schedule.calendar.time,'02:00');
  assert.equal(data.schedule.mode,catalog.graphs[i].name);
  if(!i)continue;
  assert.equal(data.schedule.model,'fast');
  assert.equal(data.schedule.effort,undefined);
  assert.deepEqual(data.resume,i===1?saved:undefined);
  assert.equal(data.lastHints,undefined);
  assert.deepEqual(data.files,i===3?{disabled:true}:{provider:'new',consult:false});
 }
 assert.equal((await scheduleSwitch(config,catalog,'new','fast')).count,0);
});
test('a changed project invalidates the entire provider plan before rewriting shared defaults',async t=>{
 const {config,catalog,projects}=await setup(t);
 const defaults=new Ledger({directory:join(config,'dream-defaults'),graphId:'defaults',canWrite:async()=>true});
 const key='00000000-0000-0000-0000-000000000001';
 await defaults.change(key,null,d=>{d.settings={provider:'old',threshold:'early',limits:{merge:8}};});
 const plan=await scheduleSwitch(config,catalog,'new','fast');
 assert.equal(plan.changeDefaults,true);
 const {ledger,id}=projects.at(-1);
 await ledger.change(id,(await ledger.read(id)).version,d=>{d.schedule.from.bytes++;});
 await assert.rejects(plan.apply(),/schedule changed/);
 assert.equal((await defaults.read(key)).settings.provider,'old');
 assert.equal((await projects[1].ledger.read(projects[1].id)).schedule.provider,'old');
 await (await scheduleSwitch(config,catalog,'new','fast')).apply();
 assert.equal((await ledger.read(id)).schedule.from.bytes,1291);
 assert.deepEqual((await defaults.read(key)).settings,{provider:'new',model:'fast',threshold:'early',limits:{merge:8}});
});

test('startup reminders include unopened graphs but exclude work started in this launch',async t=>{
 const {pendingDreams}=await import('./scheduled-graphs.mjs');
 const {config,catalog,projects}=await setup(t);
 for(const [i,{ledger,id}] of projects.entries()){
  const d=await ledger.read(id);
  await ledger.change(id,d.version,v=>{v.dreamNotice={id:'run-'+i,started:100+i};});
 }
 const notices=await pendingDreams(config,catalog,102);
 assert.deepEqual(notices.map(n=>n.notice),['run-0','run-1']);
 assert.equal(notices[0].graph,catalog.graphs[0].id);
});
