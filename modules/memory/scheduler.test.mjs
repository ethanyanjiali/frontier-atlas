import {dreamSource} from '../projects/dream-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,appendFile,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {codexBoundary,codexDelta} from '../agent-sessions/codex-import.mjs';
import {Memory} from './index.mjs';
import {Projects} from '../projects/service.mjs';

async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'dream-'));
 const f={now:100000000,bytes:30,onAC:true,calls:0,provider:'fixture',mtime:0};
 const now=()=>f.now,canWrite=async()=>true;
 const opts={directory:join(dir,'Memory'),scheduleDirectory:join(dir,'prefs'),graphId:'graph',canWrite,
  now,onAC:async()=>f.onAC,provider:async()=>f.provider,generation:{async generateText({input}){
   f.calls++;if(f.error)throw Error('sensitive message');
   return {text:JSON.stringify({changes:[{kind:'decision',text:'Keep catalog',sources:[JSON.parse(input).evidence[0].key],replaces:''}]})};
  }}};
 const memory=new Memory(opts);
 const sessions={activity:async()=>({identity:'same',bytes:f.bytes,modifiedAt:f.mtime}),codexBoundary:async()=>({identity:'same',bytes:f.bytes,hash:'example'}),
 codexDelta:async(id,range)=>({messages:[{role:'user',text:'Keep catalog '+range.to.bytes}]}),supports:()=>false};
 const host=await new Projects({graphId:'graph',directory:join(dir,'Projects'),sessions,now,memories:memory}).init();
 const p=await host.create({name:'Fixture'});
 const project=await host.addSession(p.id,{client:'codex',version:p.version,reference:randomUUID()});
 const scheduler=memory.scheduler;
 const tick=async(minutes=6)=>{f.now+=minutes*60000;await host.auto.tick();await Promise.all([...memory.jobs.values()].map(j=>j.promise));};
 const enable=async()=>host.longTerm(p.id,{action:'schedule',enabled:true,provider:'fixture',quiet:10,limit:1,scheduleVersion:(await scheduler.settings(project)).version});
 t.after(async()=>{await host.close();await rm(dir,{recursive:true,force:true});});
 return Object.assign(f,{scheduler,memory,tick,enable,host,id:p.id,opts});
}
test('idle-only on one agent, automatic saving per range, unchanged months require no calls',async t=>{
 const f=await setup(t);
 await f.tick(30);assert.equal(f.calls,0);
 await f.enable();
 for(let month=0;month<3;month++)await f.tick(30*24*60);
 assert.equal(f.calls,0);
 f.bytes+=10;f.mtime=f.now;
 await f.tick();assert.equal(f.calls,0);
 f.onAC=false;await f.tick();assert.equal(f.calls,0);
 f.onAC=true;await f.tick();assert.equal(f.calls,1);
 const view=await f.host.longTerm(f.id);
 assert.equal(view.claims.length,1);assert.equal(view.pending,undefined);
 f.bytes+=10;
 assert.equal((await f.memory.summary(f.id)).runs[0].mode,'dream');
 await f.tick(65);assert.equal(f.calls,1);
 await f.tick(24*60);assert.equal(f.calls,2);
 assert.equal((await f.host.memory(f.id,{})).total,0);
});
test('provider changes, interrupted runs and restart never silently resubmit a paid job',async t=>{
 const f=await setup(t);await f.enable();f.bytes+=10;
 f.provider='other';await f.tick(20);assert.equal(f.calls,0);
 f.provider='fixture';f.error=true;await f.tick();assert.equal(f.calls,1);
 assert.doesNotMatch(JSON.stringify(await f.host.longTerm(f.id)),/sensitive message/);
 const reopened=new Memory(f.opts);
 f.now+=90000000;await reopened.scheduler.tick(async id=>dreamSource(f.host,await f.host.store.get(id)));assert.equal(f.calls,1);
 await reopened.close();
});

test('multiple ticks coalesce after wake, background extraction always excludes working notes',async t=>{
 const {prepareMemory}=await import('../projects/memory.mjs');
 const {writeFile,realpath}=await import('node:fs/promises');
 const f=await setup(t);
 const root=await realpath(join(f.opts.directory,".."));
 const p=await f.host.store.get(f.id);
 await prepareMemory(root,p);
 await f.host.store.change(f.id,p.version,d=>{Object.assign(d.sessions[0],{directory:root,memoryFolder:true});});
 const file=join(root,'.atlas',p.id,'STATE.md');
 await writeFile(file,'Specific working note');
 const calls=[];
 f.opts.generation.generateText=async({input})=>{calls.push(JSON.parse(input));return {text:'{"changes":[]}'};};
 await f.enable();f.bytes+=10;
 await Promise.all([f.tick(20),f.tick(20)]);
 assert.equal(calls.length,1);assert.doesNotMatch(JSON.stringify(calls),/Specific working note/);
 await f.host.longTerm(p.id,{action:'schedule',enabled:true,provider:'fixture',quiet:10,limit:5,notes:true,scheduleVersion:(await f.scheduler.settings(p)).version});
 f.bytes+=10;await f.tick(70);
 assert.doesNotMatch(JSON.stringify(calls[1]),/Specific working note/);
 f.bytes+=10;await f.tick(70);
 assert.doesNotMatch(JSON.stringify(calls[2]),/Specific working note/);
 await writeFile(file,'New correction');
 f.bytes+=10;await f.tick(70);
 assert.doesNotMatch(JSON.stringify(calls[3]),/New correction/);
});

test('dreaming uses the chosen model and existing schedules retain their economy tier',async t=>{
 const f=await setup(t);
 const calls=[];
 f.opts.generation.models=async()=>({provider:'fixture',models:[{id:'primary'},{id:'other'},{id:'small'}],defaultModel:'primary',economyModel:'small'});
 f.opts.generation.generateText=async request=>{calls.push(request.model);return {text:'{"changes":[]}'};};
 await f.host.longTerm(f.id,{action:'schedule',enabled:true,model:'other',provider:'fixture',quiet:5,limit:5,scheduleVersion:null});
 assert.equal((await f.host.longTerm(f.id)).schedule.model,'other');
 f.bytes+=10;await f.tick(10);
 assert.deepEqual(calls,['other']);
 const d=await f.scheduler.local.read(f.id);
 await f.scheduler.local.change(f.id,d.version,v=>{delete v.schedule.model;});
 f.bytes+=10;await f.tick(70);
 assert.deepEqual(calls,['other','small']);
});

test('Dream Flow previews text around screenshots, commits once and keeps the cursor on real gaps',async t=>{
 const f=await setup(t);
 const action=(action,extra)=>f.host.longTerm(f.id,{action,...extra});
 const position=async()=>(await f.scheduler.local.read(f.id)).schedule.from.bytes;
 await action('schedule',{enabled:true,flow:true,scheduleVersion:null,provider:'fixture',mode:'manual',threshold:'balanced',leads:5});
 const start=f.bytes;
 f.bytes+=10;
 const range={messages:[{role:'user',text:'Keep catalog'}],partial:true,textIncomplete:false,omittedImages:6};
 f.host.sessions.codexDelta=async()=>range;
 const {settings}=await action('dream-view');
 assert.ok(settings.key);
 assert.equal(settings.inputs.omittedImages,6);
 const preview=await action('dream-preview');
 assert.equal(preview.once,false);
 assert.equal(preview.inputs.omittedImages,6);
 assert.equal(f.calls,0);
 assert.equal(await position(),start);
 await action('dream-now',{key:preview.key});
 await f.scheduler.flow.pending.get(f.id);
 assert.equal(f.calls,1);
 assert.equal((await f.memory.dream(f.id)).latest.flow.omittedImages,6);
 assert.equal(await position(),f.bytes);
 const saved=f.bytes;
 f.bytes+=10;
 for(const textIncomplete of [true,undefined]){
  range.textIncomplete=textIncomplete;
  const {settings}=await action('dream-view');
  assert.match(settings.reason,/could not read all the new chat text/);
  assert.ok(!settings.restart&&!settings.key);
  await assert.rejects(action('dream-preview'),/saved position is unchanged/);
  await assert.rejects(action('dream-now',{key:preview.key}));
 }
 f.host.sessions.codexDelta=async()=>{throw Error('Private source path');};
 const blocked=(await action('dream-view')).settings;
 assert.doesNotMatch(blocked.reason,/Private source|rebuild/i);
 assert.match(blocked.reason,/Refresh/);
 assert.equal(await position(),saved);
 assert.equal(f.calls,1);
});

test('a single imported chat shows only messages after the verified build, without enabling a schedule',async t=>{
 const f=await setup(t);
 const original=[{role:'user',text:'First message'},{role:'assistant',text:'First reply'}];
 const p=await f.host.store.change(f.id,undefined,d=>{d.sessions[0].imported=true;return d;});
 f.host.sessions.transcript=async()=>({messages:original});
 f.host.sessions.codexBoundary=async(_,bytes=f.bytes)=>({identity:'same',bytes,hash:'boundary-'+bytes});
 f.host.sessions.codexDelta=async()=>({messages:original});
 f.host.lifecycle.enqueue(p,'import');
 await f.host.lifecycle.settled(p.id);
 assert.equal((await f.memory.summary(f.id)).runs[0].status,'completed');
 const view=async()=>(await f.host.longTerm(f.id,{action:'dream-view'})).settings;
 const after=await view();
 assert.equal(after.mode,'manual');
 assert.equal(after.empty,true);
 assert.ok(!after.canPreview);
 // Older completed imports have numbered revisions without a transcript copy.
 const state=await f.memory.store.read(f.id);
 await f.memory.store.change(f.id,state.version,d=>{delete d.prefixes;});
 assert.equal((await view()).empty,true);
 original[1].text='Edited old reply';
 assert.equal((await view()).inputs.messages,2);
 original[1].text='First reply';
 f.bytes+=20;
 original.push({role:'user',text:'Only this message is new'});
 const next=await view();
 assert.equal(next.inputs.messages,1);
 assert.ok(next.key&&!next.canPreview);
 assert.equal((await f.scheduler.local.read(f.id)).schedule,undefined);
 await f.host.longTerm(f.id,{action:'dream-now',key:next.key,unreadOnly:true});
 await f.scheduler.flow.pending.get(f.id);
 assert.equal((await view()).empty,true);
});

test('an open diagram follows chat metadata and direct runs never fall back to prior chat',async t=>{
 const f=await setup(t);
 const act=(action,extra)=>f.host.longTerm(f.id,{action,...extra});
 await act('schedule',{enabled:true,flow:true,scheduleVersion:null,provider:'fixture',mode:'manual',threshold:'balanced',leads:5});
 let reads=0,replays=0;
 const delta=f.host.sessions.codexDelta;
 f.host.sessions.codexDelta=async(...args)=>{reads++;return delta(...args);};
 f.host.sessions.codexRecent=async()=>{replays++;return {messages:[{role:'user',text:'Previous'}]};};
 const probe=f.host.sessions.activity;
 let probes=0;
 f.host.sessions.activity=async(...args)=>{probes++;return probe(...args);};
 const snapshot=await act('dream-view',{snapshot:true});
 assert.equal(snapshot.settings.checking,true);
 assert.ok(!snapshot.settings.key&&!snapshot.settings.canPreview);
 assert.equal(probes,0);
 const empty=await act('dream-view');
 assert.equal(probes,1);
 assert.equal(empty.settings.canPreview,true);
 assert.ok(empty.watch);
 f.bytes+=10;
 const unread=await act('dream-view',{watch:empty.watch});
 assert.equal(probes,2);
 assert.equal(unread.settings.inputs.messages,1);
 assert.equal(unread.settings.nextRun.provider,'fixture');
 assert.equal(reads,1);
 assert.deepEqual(await act('dream-view',{watch:unread.watch}),{unchanged:true});
 assert.equal(reads,1);
 const direct={key:unread.settings.key,unreadOnly:true};
 assert.equal(f.calls,0);
 await act('dream-now',direct);
 await f.scheduler.flow.pending.get(f.id);
 assert.equal(f.calls,1);
 const complete=await act('dream-view',{watch:unread.watch});
 assert.equal(complete.settings.canPreview,true);
 await assert.rejects(act('dream-now',direct),/unread batch changed/);
 assert.equal(replays,0);
 assert.equal(f.calls,1);
});

test('one dream call projects grounded status without a checkpoint or a durable claim',async t=>{
 const f=await setup(t);
 const act=(action,options)=>f.host.longTerm(f.id,{action,...options});
 await act('schedule',{enabled:true,flow:true,scheduleVersion:null,provider:'fixture',mode:'manual',threshold:'balanced',leads:5});
 const state={summary:'Draft ready',blockers:'Awaiting approval',nextStep:'Publish'};
 let overview={...state,sources:['S1']};
 f.opts.generation.generateText=async({jsonSchema})=>{
  f.calls++;
  assert.ok(jsonSchema.required.includes('overview'));
  return {text:JSON.stringify({changes:[],overview})};
 };
 f.host.sessions.codexDelta=async()=>({messages:[{role:'user',text:'Draft ready. Awaiting approval, then publish.',at:'2026-12-23T13:00:00Z'}]});
 const project=()=>f.host.store.get(f.id);
 const before=await project();
 const run=async()=>{
  f.bytes+=10;
  const {settings}=await act('dream-view');
  await act('dream-now',{key:settings.key,unreadOnly:true});
  await f.scheduler.flow.pending.get(f.id);
 };
 await run();
 assert.equal(f.calls,1);
 const saved=await project();
 assert.equal(saved.currentState?.origin,'dream');
 assert.equal(saved.currentState.asOf,'2026-12-23T13:00:00.000Z');
 for(const key of Object.keys(state))assert.equal(saved.currentState[key],state[key]);
 assert.deepEqual(saved.progress,before.progress);
 assert.equal((await f.memory.dream(f.id)).available.permitted.length,0);
 for(const invalid of [{...state,sources:['S99']},{...state,summary:'password=secret-data',sources:['S1']},null]){
  overview=invalid;
  await run();
  assert.deepEqual((await project()).currentState,saved.currentState);
 }
 assert.equal(f.calls,4);
});

test('automatic dreams count readable characters across a large compaction and commit only the processed range',async t=>{
 const root=await mkdtemp(join(tmpdir(),'dream-raw-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 for(const [threshold,limit] of [['balanced',12000],['patient',20000]]){
  const f=await setup(t);
  const path=join(root,threshold+'.jsonl');
  const activity=async()=>({path,identity:threshold,bytes:(await stat(path)).size,modifiedAt:0});
  const {sessions}=f.host;
  sessions.activity=activity;
  sessions.codexBoundary=id=>codexBoundary(activity,id);
  sessions.codexDelta=(id,range)=>codexDelta(activity,id,range);
  const act=(action,options)=>f.host.longTerm(f.id,{action,...options});
  const line=(type,payload)=>JSON.stringify({type,payload})+'\n';
  const msg=text=>line('response_item',{type:'message',role:'user',content:[{type:'input_text',text}]});
  const id=(await f.host.store.get(f.id)).sessions[0].reference;
  await writeFile(path,line('session_meta',{id}));
  await act('schedule',{enabled:true,flow:true,scheduleVersion:null,provider:'fixture',mode:'automatic',threshold,leads:5});
  await appendFile(path,msg('a'.repeat(limit-1))+'{"type":"compacted","payload":{"message":"');
  const chunk='x'.repeat(1024*1024);
  for(let i=0;i<65;i++)await appendFile(path,chunk);
  await appendFile(path,'"}}\n'+line('response_item',{type:'custom_tool_call_output',output:chunk.repeat(5)}));
  await f.tick(15);
  assert.equal(f.calls,0);
  assert.equal((await act('dream-view')).settings.pressure.characters,limit-1);
  await appendFile(path,msg('b'));
  const end=(await stat(path)).size;
  await f.tick(15);
  assert.equal(f.calls,1);
  assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,end);
  await appendFile(path,msg('still unread'));
  assert.equal((await act('dream-view')).settings.pressure.characters,12);
 }
});

async function conversationFixture(t){
 const {replayMessages}=await import('../agent-sessions/message-replay.mjs');
 const f=await setup(t);
 const act=(action,other)=>f.host.longTerm(f.id,{action,...other});
 const first=(await f.host.store.get(f.id)).sessions[0];
 const second={id:randomUUID(),reference:randomUUID(),client:'antigravity',surface:'desktop',imported:true,createdAt:new Date().toISOString()};
 const logs=new Map([[first.id,[{role:'user',text:'Old request'}]],[second.id,
  Array.from({length:94},(_,i)=>({role:i%2?'assistant':'user',text:i===0?'Build for iOS':'Detail '+i}))]]);
 const read=s=>replayMessages(s.id,{messages:logs.get(s.id)},()=>Error('Changed'));
 f.host.sessions.antigravityReader=s=>({
  activity:async()=>({...read(s).boundary(),modifiedAt:0}),
  boundary:async()=>read(s).boundary(),boundaryAt:async n=>read(s).boundary(n),
  range:async r=>read(s).range(r)
 });
 let oldReads=0;
 f.host.sessions.activity=async()=>{oldReads++;return {...read(first).boundary(),modifiedAt:0};};
 f.host.sessions.codexBoundary=async(_,n)=>{oldReads++;return read(first).boundary(n);};
 f.host.sessions.codexDelta=async(_,range)=>{oldReads++;return read(first).range(range);};
 const select=async s=>f.host.changePrimary(f.id,(await f.host.store.get(f.id)).version,p=>{
  if(!p.sessions.some(x=>x.id===s.id))p.sessions.push(s);
  p.currentSessionId=s.id;
 });
 return {f,act,first,second,logs,select,oldReads:()=>oldReads};
}

test('Switch drains the outgoing prefix once and follows only the primary until switching back',async t=>{
 const {f,act,first,second,logs,select,oldReads}=await conversationFixture(t);
 const send=async count=>{
  const {settings}=await act('dream-view');
  assert.equal(settings.inputs?.messages,count,settings.reason);
  const preview=await act('dream-preview');
  assert.equal(preview.once,false);
  assert.equal(preview.key,settings.key);
  await act('dream-now',{key:settings.key,unreadOnly:true});
  await f.scheduler.flow.pending.get(f.id);
  const next=(await act('dream-view')).settings;
  assert.equal(next.empty,true,next.reason);
  assert.ok(!next.key&&!next.canPreview);
 };
 await select(second);
 assert.equal(oldReads(),1);
 logs.get(first.id).push({role:'user',text:'Later reply outside the pinned prefix'});
 await send(95);
 assert.equal(f.calls,1);
 const reads=oldReads();
 logs.get(second.id).push({role:'user',text:'More iOS details'});
 await send(1);
 assert.equal(oldReads(),reads);
 await select(first);
 await send(1);
 await select(second);
 assert.equal((await act('dream-view')).settings.empty,true);
 assert.equal(f.calls,3);
 assert.equal((await f.memory.view(f.id)).claims.length,1);
});

for(const back of [false,true])test('Nightly Dream follows a newly linked conversation'+(back?' even after switching back':''),async t=>{
 const {f,act,first,second,logs,select}=await conversationFixture(t);
 const read=()=>f.scheduler.local.read(f.id);
 f.now=new Date(2026,11,28,21,45).getTime();
 const calendar={time:'22:00'};
 await act('schedule',{enabled:true,flow:true,scheduleVersion:null,provider:'fixture',mode:'scheduled',calendar,threshold:'early'});
 const before=await read();
 logs.get(first.id).push({role:'user',text:'Pending before switching'});
 await select(second);
 if(back){
  await select(first);
  logs.get(first.id).push({role:'user',text:'After returning'});
  logs.get(second.id).push({role:'user',text:'Wait until second is primary'});
 }else logs.get(first.id).push({role:'user',text:'Wait until first is primary'});
 const expected=['Pending before switching',...(back?['After returning']:[]),...logs.get(second.id).slice(0,94).map(m=>m.text)];
 // Skip opening the panel in one case. Background scheduling must work
 // with only the original single-conversation settings on disk.
 if(back){
  const {settings}=await act('dream-view');
  assert.equal(settings.mode,'scheduled');
  assert.equal(settings.inputs.messages,expected.length);
  assert.equal(settings.threads.find(t=>t.paused).messages,94);
  assert.deepEqual(await read(),before);
 }
 const actual=[];
 f.opts.generation.generateText=async({input})=>{
  actual.push(...JSON.parse(input).evidence.map(e=>e.text));
  return {text:'{"changes":[]}'};
 };
 await f.tick(10);
 assert.deepEqual(actual,[]);
 await f.tick(10);
 await f.scheduler.flow.pending.get(f.id);
 assert.deepEqual(actual,expected);
 const {schedule}=await read();
 assert.equal(schedule.mode,'scheduled');
 assert.deepEqual(schedule.calendar,before.schedule.calendar);
 assert.equal(schedule.threshold,'early');
 assert.equal(schedule.members.length,2);
 assert.equal((await act('dream-view')).settings.empty,true);
 await select(back?second:first);
 const {settings}=await act('dream-view');
 assert.equal(settings.inputs.messages,1);
 assert.equal(settings.mode,'scheduled');
});

test('An old conversation alone can satisfy delayed readiness while the new primary is empty',async t=>{
 const {f,act,first,second,logs,select}=await conversationFixture(t);
 f.now=new Date(2026,11,28,21,45).getTime();
 await act('schedule',{enabled:true,flow:true,scheduleVersion:null,provider:'fixture',mode:'delayed',calendar:{time:'22:00'},threshold:'balanced'});
 logs.get(first.id).push({role:'user',text:'x'.repeat(12000)});
 logs.get(second.id).length=0;
 await select(second);
 await f.tick(20);
 await f.scheduler.flow.pending.get(f.id);
 assert.equal(f.calls,1);
 const {settings}=await act('dream-view');
 assert.equal(settings.mode,'delayed');
 assert.equal(settings.empty,true);
});

test('Linking preserves a disabled schedule and its saved type, even on the first switch',async t=>{
 const {f,act,second,select}=await conversationFixture(t);
 await act('schedule',{enabled:true,flow:true,scheduleVersion:null,provider:'fixture',mode:'manual',scheduleType:'delayed',calendar:{time:'22:00'},threshold:'early'});
 const before=await f.scheduler.local.read(f.id);
 await select(second);
 const {settings}=await act('dream-view');
 assert.equal(settings.mode,'manual');
 assert.deepEqual(settings.paused,before.schedule.paused);
 assert.equal(settings.paused.mode,'delayed');
 await f.tick(1440);
 assert.equal(f.calls,0);
});

test('Stopping tracking on a single chat holds when another chat is linked',async t=>{
 const {f,act,second,select}=await conversationFixture(t);
 await act('schedule',{enabled:true,flow:true,scheduleVersion:null,provider:'fixture',mode:'automatic',threshold:'early'});
 await act('schedule',{enabled:false,scheduleVersion:(await f.scheduler.local.read(f.id)).version});
 await select(second);
 assert.equal((await act('dream-view')).settings.enabled,false);
});

test('Link changes keep the project memory provider and never activate stopped tracking',async t=>{
 const {f,act,first,second,select}=await conversationFixture(t);
 await act('schedule',{enabled:true,flow:true,scheduleVersion:null,provider:'fixture',mode:'automatic',threshold:'balanced'});
 f.provider='changed';
 await select(second);
 const {settings}=await act('dream-view');
 assert.equal(settings.mode,'automatic');
 assert.deepEqual(settings.providerChange,{from:'fixture',to:'changed'});
 await f.tick(20);
 assert.equal(f.calls,0);
 await act('schedule',{enabled:false,scheduleVersion:settings.version});
 await select(first);
 assert.equal((await act('dream-view')).settings.enabled,false);
});

test('Linked schedule keeps an old checkpoint, tolerates a missing thread, and keeps unlinked chats out',async t=>{
 const {replayMessages}=await import('../agent-sessions/message-replay.mjs');
 const f=await setup(t);
 const act=(action,other)=>f.host.longTerm(f.id,{action,...other});
 const get=()=>f.host.store.get(f.id);
 const first=(await get()).sessions[0],old=[{role:'user',text:'Old chat'}],more=[{role:'user',text:'Brand new'}];
 let unavailable=false;
 const oldLog=()=>replayMessages('first',{messages:old},()=>Error('Changed'));
 f.host.sessions.activity=async()=>unavailable?null:{...oldLog().boundary(),modifiedAt:0};
 f.host.sessions.codexBoundary=async(_,n)=>unavailable?null:oldLog().boundary(n);
 f.host.sessions.codexDelta=async(_,range)=>oldLog().range(range);
 f.host.sessions.claudeReader=()=>{
  const next=()=>replayMessages('second',{messages:more},()=>Error('Changed'));
  return {activity:async()=>({...next().boundary(),modifiedAt:0}),boundary:async()=>next().boundary(),
   boundaryAt:async n=>next().boundary(n),range:async r=>next().range(r)};
 };
 const schedule=async()=>act('schedule',{enabled:true,flow:true,scheduleVersion:(await f.scheduler.local.read(f.id)).version,provider:'fixture',mode:'automatic',threshold:'balanced'});
 await schedule();
 const p=await f.host.addSession(f.id,{version:(await get()).version,reference:randomUUID(),client:'claude-code'});
 const second=p.currentSessionId;
 const view=async()=>(await act('dream-view')).settings;
 assert.equal((await view()).mode,'automatic');
 assert.equal((await view()).inputs.messages,1);
 unavailable=true;
 const send=async n=>{
  const state=await view();
  assert.equal(state.inputs?.messages,n,state.reason);
  await act('dream-now',{key:state.key,unreadOnly:true});
  await f.scheduler.flow.pending.get(f.id);
  assert.equal((await view()).empty,true);
 };
 assert.equal((await view()).threads[0].paused,true);
 await send(1);
 unavailable=false;
 old.push({role:'user',text:'Late old message'});
 assert.equal((await view()).empty,true);
 const select=async sessionId=>f.host.selectSession(f.id,{version:(await get()).version,sessionId});
 await select(first.id);
 assert.equal((await view()).mode,'automatic');
 old.push({role:'user',text:'a'.repeat(12000)});
 more.push({role:'assistant',text:'b'.repeat(6000)});
 const calls=f.calls;
 await f.tick(15);
 assert.equal(f.calls,calls+1);
 assert.equal((await view()).empty,true);
 const remove=async sessionId=>f.host.disconnect(f.id,{version:(await get()).version,sessionId});
 await remove(second);
 more.push({role:'user',text:'Unlinked message'});
 assert.equal((await view()).empty,true);
 await select(second);
 await send(2);
 assert.equal((await remove(second)).currentSessionId,first.id);
 await remove(first.id);
 assert.equal((await view()).available,false);
 assert.equal((await f.memory.view(f.id)).claims.length,1);
});

test('Projects lists local recurring triggers without reading chats or counting paused manual tracking',async t=>{
 const f=await setup(t);
 const expected={};
 assert.deepEqual(await f.host.schedules(),expected);
 for(const mode of ['manual','scheduled','delayed','automatic','legacy','off']){
  const {id}=await f.host.create({name:mode});
  await f.scheduler.local.change(id,null,d=>{
   if(mode!=='off')d.schedule=mode==='legacy'?{quiet:10}:{flow:true,mode,paused:{mode:'scheduled'}};
  });
  if(!['manual','off'].includes(mode))expected[id]=mode;
 }
 await f.scheduler.local.change(randomUUID(),null,d=>{d.schedule={flow:true,mode:'scheduled'};});
 const broken=await f.host.create({name:'Unavailable'});
 await writeFile(f.scheduler.local.path(broken.id),'bad data');
 f.host.sessions.activity=assert.fail;
 f.memory.store.read=assert.fail;
 assert.deepEqual(await f.host.schedules(),expected);
 assert.equal(f.calls,0);
});

test('pausing a project holds its schedule and unread position until resumed',async t=>{
 const f=await setup(t);
 await f.enable();
 const before=await f.scheduler.local.read(f.id);
 const change=async status=>f.host.update(f.id,{status,version:(await f.host.store.get(f.id)).version});
 await change('paused');
 f.bytes+=15;f.mtime=f.now;
 await f.tick(60);
 assert.equal(f.calls,0);
 assert.deepEqual(await f.scheduler.local.read(f.id),before);
 const view=await f.host.longTerm(f.id,{action:'dream-view'});
 assert.equal(view.settings.available,false);
 assert.match(view.settings.reason,/Resume the project/);
 assert.ok(!view.settings.restart);
 await change('active');
 await f.tick(60);
 assert.equal(f.calls,1);
});
