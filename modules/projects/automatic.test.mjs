import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {AutomaticProgress,dueForCheck,CHECK_INTERVAL,RETRY_INTERVAL,ACTIVITY_BYTES,ACTIVITY_COOLDOWN,QUIET_INTERVAL} from './automatic.mjs';
import {Projects} from './service.mjs';import {ProjectStore} from './store.mjs';
const at=Date.parse('2026-12-05T12:00:00Z'),iso=n=>new Date(n).toISOString();
function project(){return {status:'active',sessions:[{id:'s',reference:'ref',client:'codex',createdAt:iso(at)}],currentSessionId:'s',progress:[],activityBaseline:{sessionId:'s',identity:'file',bytes:100,modifiedAt:at}};}
const activity=(now,bytes=ACTIVITY_BYTES+100)=>({identity:'file',bytes,modifiedAt:now-QUIET_INTERVAL});
test('automatic checks use elapsed time or quiet session growth, never selected-source changes',()=>{
 const p=project();assert.equal(dueForCheck(p,at+CHECK_INTERVAL-1),false);assert.equal(dueForCheck(p,at+CHECK_INTERVAL),true);
 const now=at+ACTIVITY_COOLDOWN;assert.equal(dueForCheck(p,now,activity(now)),true);assert.equal(dueForCheck(p,now-1,activity(now)),false);
 assert.equal(dueForCheck(p,now,activity(now,100+32*1024-1)),false,'Growth below 32 KiB waits.');
 assert.equal(dueForCheck(p,now,activity(now,100+32*1024)),true,'32 KiB of new session activity triggers a check without waiting for 64 KiB.');
 assert.equal(dueForCheck(p,at+60*60*1000-1,activity(at+60*60*1000-1)),false,'Wait until the one-hour gap has elapsed.');
 assert.equal(dueForCheck(p,at+60*60*1000,activity(at+60*60*1000)),true,'Quiet session growth can trigger after one hour.');
 assert.equal(dueForCheck(p,now,activity(now,ACTIVITY_BYTES+99)),false);assert.equal(dueForCheck(p,now,{...activity(now),modifiedAt:now-1}),false);
 assert.equal(dueForCheck({...p,updatedAt:iso(now),sharedContext:{new:'source'}},now),false);
 assert.equal(dueForCheck(p,now,{...activity(now),identity:'replacement'}),false);assert.equal(dueForCheck(p,now,activity(now,99)),false);
 assert.equal(dueForCheck({...p,activityBaseline:{...p.activityBaseline,sessionId:'old'}},now,activity(now)),false);
});
test('completed, abandoned, disabled, unconnected and in-flight projects never auto-check',()=>{
 for(const patch of [{status:'completed'},{status:'abandoned'},{autoProgress:false},{sessions:[]},{currentSessionId:'missing'},{progressCheck:{status:'running'}}])assert.equal(dueForCheck({...project(),...patch},at+CHECK_INTERVAL),false);
 const p={...project(),progressCheck:{status:'error',finishedAt:iso(at+CHECK_INTERVAL)}};
 assert.equal(dueForCheck(p,at+CHECK_INTERVAL+RETRY_INTERVAL-1),false);assert.equal(dueForCheck(p,at+CHECK_INTERVAL+RETRY_INTERVAL),true);
});
async function setup(t){const directory=await mkdtemp(join(tmpdir(),'atlas-auto-projects-'));const store=await new ProjectStore(directory).init();t.after(()=>rm(directory,{recursive:true,force:true}));let p=await store.create({name:'Fixture'});await store.change(p.id,undefined,d=>Object.assign(d,project()));return {store,id:p.id,directory};}
test('scheduler baselines new/replaced files, deduplicates ticks and falls back when metadata is unavailable',async t=>{
 const {store,id}=await setup(t);let now=at+ACTIVITY_COOLDOWN,observed={...activity(now),identity:'new'},starts=0,writable=true,release;
 const gate=new Promise(r=>release=r);const checks={sessions:{supports:()=>true,activity:async()=>{await gate;return observed;}},start:async()=>{starts++;}};
 const auto=new AutomaticProgress({store,checks,canWrite:async()=>writable,now:()=>now});const a=auto.tick(),b=auto.tick();assert.equal(a,b);release();await a;assert.equal(starts,0);assert.equal((await store.get(id)).activityBaseline.identity,'new');
 observed={...observed,bytes:observed.bytes+ACTIVITY_BYTES};await auto.tick();assert.equal(starts,1);
 writable=false;now+=CHECK_INTERVAL;await auto.tick();assert.equal(starts,1);
 writable=true;checks.sessions.activity=async()=>{throw Error('Unavailable metadata');};await auto.tick();assert.equal(starts,2);
 await auto.close();await auto.tick();assert.equal(starts,2);
});
test('activity baseline and no-change summary survive restart without repeated timeline entries',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-auto-integration-'));let now=at,observed=activity(now,100),changed=true,askCount=0;
 const config={directory,graphId:'fixture',now:()=>now,knowledge:{catalog:async()=>({nodes:[],artifacts:[]})},sessions:{supports:()=>true,activity:async()=>({...observed}),ask:async()=>{askCount++;observed.bytes+=ACTIVITY_BYTES;return {text:'Actual report',client:'codex',sessionId:'exact'};}},generation:{generateText:async r=>({text:JSON.stringify(r.purpose==='projects.progress-question'?{question:'What changed?'}:{summary:changed?'Outline ready.':'Outline still awaiting review.',delta:changed?'Drafted outline.':'',hasChanges:changed,blockers:'Review',nextStep:'Review outline'})})}};
 let service=await new Projects(config).init();t.after(async()=>{await service.close();await rm(directory,{recursive:true,force:true});});let p=await service.create({name:'Resume'});p=await service.addSession(p.id,{version:p.version,client:'codex',reference:'exact'});
 await service.checks.start(p.id);await service.checks.close();p=await service.store.get(p.id);assert.equal(p.currentState.summary,'Outline ready.');assert.equal(p.activityBaseline.bytes,100);assert.equal(p.progress.length,1);
 changed=false;now+=ACTIVITY_COOLDOWN;observed.modifiedAt=now-QUIET_INTERVAL;await service.auto.tick();await service.checks.close();p=await service.store.get(p.id);assert.equal(askCount,2);assert.equal(p.progress.length,1);assert.equal(p.currentState.summary,'Outline still awaiting review.');assert.equal(p.progressCheck.changed,false);
 await service.close();service=await new Projects(config).init();await service.auto.tick();assert.equal(askCount,2);assert.equal((await service.store.get(p.id)).currentState.checkedAt,iso(now));
});
test('status derives from a connected session; explicit closure survives progress and old paused data is preserved',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-project-status-'));let service=await new Projects({directory,graphId:'fixture',knowledge:{catalog:async()=>({nodes:[],artifacts:[]})}}).init();t.after(async()=>{await service.close();await rm(directory,{recursive:true,force:true});});let p=await service.create({name:'Resume'});
 p=await service.update(p.id,{version:p.version,scope:[{type:'artifact',id:'a'}]});assert.equal(p.status,'planned');
 p=await service.addSession(p.id,{version:p.version,client:'codex',reference:'session'});assert.equal(p.status,'active');assert.ok(p.startedAt);
 for(const status of ['completed','abandoned']){p=await service.update(p.id,{version:p.version,status});await assert.rejects(service.progress(p.id,{text:'Late checkpoint'},p.currentSessionId),e=>e.status===409);assert.equal((await service.store.get(p.id)).progress.at(-1).kind,'closure');p=await service.store.get(p.id);assert.equal(p.status,status);p=await service.update(p.id,{version:p.version,status:'planned'});assert.equal(p.status,'active');}
 await service.close();const file=join(directory,'projects.json'),legacy=JSON.parse(await readFile(file,'utf8'));legacy.projects[0].status='paused';const bytes=JSON.stringify(legacy);await writeFile(file,bytes);service=await new Projects({directory,graphId:'fixture',knowledge:{}}).init();assert.equal((await service.store.get(p.id)).status,'active');assert.equal(await readFile(file,'utf8'),bytes);
});

test('failed automatic checks back off, preserve the activity baseline and clear old failure on reconnect',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-auto-error-'));let now=at+CHECK_INTERVAL,calls=0;
 const service=await new Projects({directory,graphId:'fixture',now:()=>now,knowledge:{catalog:async()=>({nodes:[],artifacts:[]})},sessions:{supports:()=>true,activity:async()=>activity(now),ask:async()=>{calls++;throw Error('Session offline');}},generation:{generateText:async()=>({text:JSON.stringify({question:'Progress?'})})}}).init();t.after(async()=>{await service.close();await rm(directory,{recursive:true,force:true});});let p=await service.create({name:'Fixture'});await service.store.change(p.id,undefined,d=>Object.assign(d,project()));
 await service.auto.tick();await service.checks.close();p=await service.store.get(p.id);assert.equal(calls,1);assert.equal(p.activityBaseline.bytes,100);assert.equal(p.progressCheck.status,'error');
 now+=RETRY_INTERVAL-1;await service.auto.tick();assert.equal(calls,1);now++;await service.auto.tick();await service.checks.close();assert.equal(calls,2);
 p=await service.store.get(p.id);p=await service.addSession(p.id,{version:p.version,client:'codex',reference:'different'});assert.equal(p.progressCheck,undefined);assert.equal(p.activityBaseline,undefined);
});
