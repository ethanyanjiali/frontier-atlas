import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {extract} from './dream.mjs';
import {Memory} from './index.mjs';
import {hash,manual,claim,revise,rejection} from './claims.mjs';
import {readiness,pools} from './flow.mjs';
import {attributes,freshness} from './attributes.mjs';
import {recallPage} from './recall.mjs';

const day=86400000;
async function setup(t){
 const root=await mkdtemp(join(tmpdir(),'flow-')),id=randomUUID();
 const state={id,now:day*200,bytes:100,ac:true,calls:[],rows:[]};
 const memory=new Memory({directory:join(root,'memory'),scheduleDirectory:join(root,'schedule'),graphId:'independent',
  now:()=>state.now,onAC:async()=>state.ac,canWrite:async()=>true,provider:async()=>'fixture',generation:{
   models:async()=>({provider:'fixture',models:[{id:'a',efforts:['high','low']},{id:'b',efforts:['low']}],defaultModel:'a'}),
   generateText:async request=>{
    state.calls.push(request);
    const input=JSON.parse(request.input);
    await state.hold;
    const checks=input.checks?.map(id=>({id,result:'supported',source:'S1'}));
    const result=input.groups?{summaries:input.groups.map(g=>g.proposed?
     {id:g.id,faithful:state.audit?.(g)??true}:{id:g.id,...(g.originalKinds?{kind:state.chooseKind?.(g)??g.kind}:{}),text:state.write?.(g)??g.originals.toSorted((a,b)=>a.length-b.length)[0]})}:
     request.jsonSchema?.properties?.relationships?state.consolidate?.(input)||
     {relationships:input.pairs.map(({id})=>({pair:id,relation:'conflict'}))}:
     request.purpose==='memory.reconcile'||request.jsonSchema?.properties?.possible?state.reconcile?.(input)||{possible:[]}:
     state.response?.(input)||{changes:[],checks};
    return {text:JSON.stringify(result),usage:{input_tokens:111,output_tokens:33}};
   }
  }});
 t.after(async()=>{await memory.close();await rm(root,{recursive:true,force:true});});
 const source={id,available:true,identity:{stream:'writing'},busy:()=>false,validate:async()=>{},
  activity:async()=>({identity:'same',bytes:state.bytes,modifiedAt:state.modified}),
  boundary:async()=>({identity:'same',bytes:state.bytes}),
  evidence:async({range})=>({rows:state.rows.filter(r=>(range.recent||r.seq>range.from.bytes)&&r.seq<=range.to.bytes),stamp:'snapshot',coverage:'New notes'}),
  onSaved:async()=>{state.synced=true;return 'updated';}};
 const {scheduler}=memory,flow=scheduler.flow;
 const config={enabled:true,flow:true,threshold:'balanced',mode:'manual',provider:'fixture',model:'a',effort:'high',leads:3};
 const configure=async(input={})=>scheduler.configure(source,{...config,scheduleVersion:(await scheduler.local.read(id)).version,...input});
 const add=(text,role='user')=>{
  state.modified=state.now;
  state.rows.push({id:'delta-'+(++state.bytes),seq:state.bytes,sourceAt:new Date(state.now).toISOString(),role,text});
 };
 const tick=async elapsed=>{state.now+=elapsed;await scheduler.tick(async()=>source);};
 const send=async()=>{const {key}=await flow.details(source);await flow.dispatch(source,{key});};
 const settle=async()=>flow.pending.get(id);
 return Object.assign(state,{memory,source,scheduler,flow,configure,add,tick,send,settle,config});
}

test('readiness depends only on the readable backlog, even after months of inactivity',async t=>{
 assert.equal(readiness({characters:6000}).percent,50);
 assert.equal(readiness({characters:11999}).due,false);
 assert.equal(readiness({characters:12000}).due,true);
 assert.equal(readiness({characters:12000}).percent,100);
 assert.equal(readiness({characters:18000}).percent,150);
 assert.equal(readiness({characters:18000,threshold:'early'}).percent,300);
 assert.equal(readiness({characters:6000,threshold:'early'}).due,true);
 assert.equal(readiness({characters:12000,threshold:'patient'}).percent,60);
 const f=await setup(t);
 await f.configure({mode:'automatic'});
 f.add('x'.repeat(6000));
 await f.tick(180*day);
 assert.equal(f.calls.length,0);
 assert.equal((await f.flow.details(f.source)).pressure.percent,50);
 f.add('x'.repeat(6000));
 await f.tick(600000);
 assert.equal(f.calls.length,1);
});
test('manual readiness grows past the threshold and falls with each processed batch',async t=>{
 const f=await setup(t);
 await f.configure();
 f.add('a'.repeat(12000));f.add('b'.repeat(12000));f.add('c'.repeat(9000));
 await f.tick(day);
 assert.equal(f.calls.length,0);
 const before=await f.flow.details(f.source);
 assert.equal(before.pressure.percent,275);
 assert.equal(before.pressure.due,true);
 await f.send();await f.settle();
 const after=await f.flow.details(f.source);
 assert.equal(after.pressure.percent,0);
 assert.equal(after.pressure.due,false);
 assert.equal((await f.memory.dream(f.id)).latest.flow.pressure.percent,275);
});
test('manual and automatic consent, idle, power, cooldown and settings changes preserve the unread range',async t=>{
 const f=await setup(t);
 await f.configure();f.add('first'.repeat(2400));
 await f.tick(day*4);
 assert.equal(f.calls.length,0);
 assert.equal((await f.flow.details(f.source)).pressure.due,true);
 await f.configure({mode:'automatic'});
 f.ac=false;await f.tick(600000);
 assert.equal(f.calls.length,0);
 f.ac=true;await f.tick(600000);
 assert.equal(f.calls.length,1);
 assert.equal(f.calls[0].reasoningEffort,'high');
 assert.equal(f.synced,true);
 const snapshot=await f.memory.dream(f.id);
 assert.equal(snapshot.history[0].tokens,144);
 assert.equal(snapshot.latest.flow.trigger,'automatic');
 assert.deepEqual(snapshot.latest.ports,['schedule']);
 assert.equal(snapshot.latest.id,(await f.flow.details(f.source)).projection.id);
 f.add('b'.repeat(12000));
 await f.tick(600000);
 assert.equal(f.calls.length,1);
 await f.tick(day);
 assert.equal(f.calls.length,2);
 await f.tick(day*30);assert.equal(f.calls.length,2);
});
test('one shared request shows allowed comparisons, checks and immutable history without retaining source text',async t=>{
 const f=await setup(t);
 const flagged=Array.from({length:6},(_,i)=>claim('procedure','Verify rice step '+i,'inferred',[{role:'assistant',revision:'old',key:'earlier@0'}]));
 const excluded=flagged.at(-1);
 await f.memory.store.change(f.id,null,d=>{revise(d,flagged,'test');d.priorIds=flagged.slice(0,-1).map(c=>c.id);});
 await f.configure();
 f.add('Verify rice step 1, source marker xyz');
 const {promise,resolve}=Promise.withResolvers();f.hold=promise;
 try{
  await f.send();
  for(let i=0;i<50&&!f.calls.length;i++)await new Promise(r=>setTimeout(r,5));
  const live=await f.memory.dream(f.id);
  assert.equal(live.latest.flow.phase,'analyzing');
  assert.equal(live.latest.flow.checks.length,3);
  assert.ok(!live.latest.flow.compared.includes(excluded.id));
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].agentPolicy.toolAccess,'none');
  assert.doesNotMatch(f.calls[0].input,/step 5/);
 }finally{resolve();}
 await f.settle();
 const report=await f.memory.dream(f.id);
 assert.equal(report.latest.flow.phase,'completed');
 assert.equal(report.latest.flow.outcomes.length,3);
 assert.equal(report.available.review.length,2);
 assert.equal(report.latest.flow.review.length,5);
 assert.equal(report.latest.flow.reviewAfter,2);
 assert.equal(report.latest.calls,1);
 assert.equal(report.latest.duration,0);
 assert.ok(!report.available.permitted.includes(excluded.id));
 assert.ok(!report.names[excluded.id]);
 assert.doesNotMatch(JSON.stringify(report),/source marker xyz/);
 assert.equal((await f.memory.view(f.id)).history.length,2);
 const first=report.latest.flow.checks[0],view=await f.memory.view(f.id);
 await f.memory.operate(f.id,{action:'forget',id:first,version:view.version});
 assert.equal((await f.memory.dream(f.id)).names[first],undefined);
 await f.memory.store.change(f.id,(await f.memory.view(f.id)).version,d=>{d.priorIds=[];});
 const changed=await f.memory.dream(f.id);
 assert.equal(changed.available.review.length,0);
 assert.equal(changed.latest.flow.reviewAfter,2);
});
test('stale trigger, provider citation failure, and interruption cannot advance or silently retry',async t=>{
 const f=await setup(t);
 const c=claim('fact','Rice is checked','inferred',[{role:'assistant',revision:'old'}]);
 await f.memory.store.change(f.id,null,d=>revise(d,[c],'test'));
 await f.configure();f.add('rice check');
 const {key}=await f.flow.details(f.source);
 f.add('later');
 await assert.rejects(f.flow.dispatch(f.source,{key,unreadOnly:true}),/Refresh Dream Flow/);
 assert.equal(f.calls.length,0);
 f.response=()=>({changes:[],checks:[{id:'M999',result:'supported',source:'S1'}]});
 await f.send();await f.settle();
 assert.equal((await f.memory.dream(f.id)).latest.status,'failed');
 assert.equal((await f.flow.details(f.source)).restart,true);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
 await f.tick(5*day);assert.equal(f.calls.length,1);
});
test('inherited defaults follow the host, an explicit override stays pinned, unsupported effort fails',async t=>{
 const f=await setup(t);
 await f.configure({inherit:true,defaultsVersion:null});
 await assert.rejects(f.flow.setDefaults({...f.config,model:'b',defaultsVersion:null}),/effort/);
 await f.flow.setDefaults({...f.config,model:'b',effort:'low',defaultsVersion:null});
 f.add('message');
 const {nextRun}=await f.flow.details(f.source);
 assert.equal(nextRun.model,'b');assert.equal(nextRun.effort,'low');
 await f.send();await f.settle();
 assert.equal(f.calls[0].model,'b');assert.equal(f.calls[0].reasoningEffort,'low');
 await f.configure();await f.tick(day*2);
 f.add('different');await f.send();await f.settle();
 assert.equal(f.calls[1].model,'a');
});

test('large dreams read every message through the pinned end and hold later appends',async t=>{
 const f=await setup(t);await f.configure();
 for(let i=0;i<5;i++)f.add('row'+i+'x'.repeat(11000));
 assert.equal((await f.flow.details(f.source)).remaining,1);
 const gate=Promise.withResolvers();
 f.hold=gate.promise;
 await f.send();
 f.add('late addition');
 gate.resolve();await f.settle();
 assert.equal(f.calls.length,1);
 assert.deepEqual(JSON.parse(f.calls[0].input).evidence.map(e=>e.text.slice(0,4)),['row0','row1','row2','row3','row4']);
 assert.equal((await f.flow.details(f.source)).pressure.characters,'late addition'.length);
});

test('changing inherited settings during a provider request blocks publication and keeps the boundary',async t=>{
 const f=await setup(t);
 await f.configure({inherit:true,defaultsVersion:null});
 f.add('Retain the existing checkpoint.');
 const {promise,resolve}=Promise.withResolvers();f.hold=promise;
 try{
  await f.send();
  for(let i=0;i<80&&!f.calls.length;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(f.calls.length,1);
  await f.flow.setDefaults({...f.config,threshold:'early',defaultsVersion:null});
 }finally{resolve();}
 await f.settle();
 assert.equal((await f.memory.dream(f.id)).latest.status,'failed');
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
 assert.equal(f.synced,undefined);
});

test('linked notes default on for new projects and trigger-only saves preserve the Budget choice',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 f.source.notes=true;
 await f.configure();
 assert.equal((await f.flow.details(f.source)).notes,true);
 await f.configure({notes:false});
 await f.configure({mode:'automatic'});
 assert.equal((await f.flow.details(f.source)).notes,false);
 await f.configure({notes:true});
 await f.configure();
 assert.equal((await f.flow.details(f.source)).notes,true);
 f.source.notes=false;
 await f.configure();
 assert.equal((await f.flow.details(f.source)).notes,false);
});

test('working notes stay out of extraction on imports, rebuilds and Dreams',async()=>{
 const {plan}=await import('./dream.mjs');
 const data={cursor:{},revisions:[]};
 const rows=[{role:'workspace',id:'STATE',text:'Military redesign'},
  {role:'workspace',id:'PREFERENCES',text:'Player control'},
  {role:'workspace',id:'DECISIONS',text:'Reserve goods on request.'}];
 const preview=options=>plan(data,{rows},options,'fixture','a','keywords');
 const dream=preview({range:{notes:true}});
 assert.equal(dream.batches.length,0);
 assert.deepEqual(dream.cursor,{});
 assert.deepEqual(dream.baseline.map(n=>n.source),rows.map(r=>r.id));
 assert.deepEqual(preview({range:{notes:false}}).baseline,[]);
 rows.push({role:'user',id:'message-1',text:'Project instruction'});
 for(const options of [{},{rebuild:true},{range:{notes:true}}]){
  const result=preview(options);
  assert.deepEqual(result.batches.flat().map(r=>r.text),['Project instruction']);
  assert.deepEqual(Object.keys(result.cursor),['message-1']);
 }
});

test('a Dream keeps separate transitions and their decision, with dated sources, without routine updates',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 await f.configure();
 f.add('Automatic assignment hid urgent jobs. Switch the queue to explicit ownership.');
 f.now+=day;
 f.add('Workers missed blocked jobs. Show waiting reasons on the board instead of in reports.');
 f.add('Fixed a typo.');
 f.response=input=>input.candidates?{changes:[],links:[],checks:[]}:{changes:[
  {kind:'decision',text:'Assign queue owners explicitly.',sources:['S1']},
  {kind:'episode',text:'Hidden urgent jobs prompted the move from automatic to explicit ownership.',importance:'medium',volatility:'low',sources:['S1']},
  {kind:'episode',text:'Missed blockers led the team to move waiting reasons from reports to the board.',importance:'medium',volatility:'low',sources:['S2']},
  {kind:'episode',basis:'routine',text:'Corrected spelling.',sources:['S3']}
 ]};
 await f.send();await f.settle();
 const data=await f.memory.store.read(f.id);
 assert.equal(data.runs[0].status,'completed');
 const entries=data.revisions.at(-1).claims;
 assert.deepEqual(entries.map(c=>c.kind),['decision','episode','episode']);
 assert.deepEqual(entries.slice(1).map(c=>c.evidence[0].sourceAt),f.rows.slice(0,2).map(r=>r.sourceAt));
});

test('new and edited notes reach Current state only, with chat-only readiness, claims and citations',async t=>{
 const f=await setup(t);
 f.source.staged=f.source.notes=true;
 const prior=claim('decision','Food reservations are visible.','inferred',[{role:'user',key:'old',revision:'old',sourceAt:new Date(f.now).toISOString()}]);
 await f.memory.store.change(f.id,null,d=>revise(d,[prior],'setup'));
 await f.configure({notes:true});
 const read=f.source.evidence;
 let note='Earlier housing decision.';
 f.source.evidence=async options=>{
  const snapshot=await read(options);
  snapshot.rows.push({id:'DECISIONS',role:'workspace',text:note});
  return snapshot;
 };
 f.response=input=>input.candidates?{changes:[],links:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))}:
  {changes:[{kind:'decision',text:input.evidence[0].text,sources:['S1']}]};
 for(const chat of ['Remove hidden food reservations.','Make food reservations adjustable.']){
  f.add(chat);
  const before=await f.flow.details(f.source);
  assert.equal(before.pressure.characters,chat.length);
  assert.deepEqual(before.inputs.files,[]);
  const from=f.calls.length;
  await f.send();await f.settle();
  const data=await f.memory.store.read(f.id);
  const run=data.runs[0];
  assert.equal(run.status,'completed');
  assert.deepEqual(run.flow.files,[]);
  assert.deepEqual(run.flow.baseline,['DECISIONS']);
  assert.equal(data.cursor.DECISIONS,undefined);
  const calls=f.calls.slice(from).map(r=>JSON.parse(r.input));
  const extraction=calls.find(i=>i.evidence&&!i.candidates);
  assert.deepEqual(extraction.evidence.map(e=>e.text),[chat]);
  assert.deepEqual(calls.find(i=>i.candidates?.length).currentState.notes,[{source:'DECISIONS',text:note}]);
  assert.ok(data.revisions.at(-1).claims.every(c=>c.evidence.every(e=>e.role==='user')));
  note+=' New military design.';
  f.now+=1000;
 }
});

test('working notes alone cannot trigger a request, and only a catalog default is allowed without a model list',async t=>{
 const f=await setup(t);
 f.source.notes=true;
 f.memory.generation.models=async()=>({provider:'fixture',models:[],defaultModel:'a'});
 await assert.rejects(f.configure({model:'unknown',effort:null}),/settings changed/);
 await f.configure({mode:'automatic',notes:true,effort:null});
 f.add('working note','workspace');
 await f.tick(day*8);assert.equal(f.calls.length,0);
 assert.equal((await f.flow.details(f.source)).pressure.percent,0);
 f.add('New decision'.repeat(1000));
 await f.tick(day*4);assert.equal(f.calls.length,1);
 assert.equal((await f.memory.dream(f.id)).latest.status,'completed');
});

test('only contradicted low-importance historical episodes retire, with the event retained in revision history',async t=>{
 const f=await setup(t);
 const events=['low','high'].map(importance=>({...claim('episode','Rice delivery test '+importance,'inferred',[
  {role:'user',revision:'old',sourceAt:new Date(f.now-95*day).toISOString()}
 ]),importance,volatility:'low'}));
 await f.memory.store.change(f.id,null,d=>revise(d,events,'history'));
 await f.configure();
 f.add('Neither rice delivery test took place.');
 f.response=input=>({changes:[],checks:input.checks.map(id=>({id,result:'contradicted',source:'S1'}))});
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.deepEqual(latest.flow.retired,[events[0].id]);
 const data=await f.memory.store.read(f.id);
 assert.equal(data.revisions[0].claims.length,2);
 assert.deepEqual(data.revisions.at(-1).claims.map(c=>c.id),[events[1].id]);
});

test('the next automatic trigger counts only messages after the processed range',async t=>{
 const f=await setup(t);
 await f.configure({mode:'automatic'});
 f.add('a'.repeat(12000));f.add('b'.repeat(12000));f.add('c'.repeat(9000));
 await f.tick(600000);
 assert.equal(f.calls.length,1);
 await f.tick(day*5);
 assert.equal(f.calls.length,1);
 f.add('new'.repeat(1000));
 const before=await f.flow.details(f.source);
 assert.equal(before.pressure.percent,25);
 assert.equal(before.remaining,1);
 await f.tick(600000);
 assert.equal(f.calls.length,1);
 f.add('d'.repeat(9000));await f.tick(600000);
 assert.deepEqual(JSON.parse(f.calls[1].input).evidence.map(e=>e.text[0]),['n','d']);
 assert.equal((await f.flow.details(f.source)).pressure.percent,0);
});

test('Run once previews recent chat without charging and allows immediate repeats on battery',async t=>{
 const f=await setup(t);
 const preview=()=>f.flow.previewOnce(f.source);
 await assert.rejects(preview(),/No recent chat/);
 f.add('Use the most recent language');
 const first=await preview();
 assert.equal(first.once,true);
 assert.equal(first.inputs.messages,1);
 assert.equal(first.model,'a');
 assert.equal(f.calls.length,0);
 assert.doesNotMatch(JSON.stringify(first),/most recent language/);
 assert.equal((await f.scheduler.local.read(f.id)).version,null);
 f.add('Second message','assistant');
 await assert.rejects(f.flow.dispatch(f.source,{key:first.key}),/Refresh Dream Flow/);
 f.ac=false;
 const onBattery=await preview();
 assert.equal(onBattery.once,true);
 assert.equal((await f.flow.details(f.source)).canPreview,true);
 assert.equal((await f.scheduler.local.read(f.id)).version,null);
 assert.equal(f.calls.length,0);
 const next=onBattery;
 assert.equal(next.eligible,0);
 assert.deepEqual(next.inputs.counts,{user:1,assistant:1});
 f.response=()=>({changes:[{kind:'decision',text:'Use the most recent language',sources:['S1'],basis:'supported',importance:'high',volatility:'low'}]});
 await f.flow.dispatch(f.source,{key:next.key});
 await f.settle();
 const report=await f.memory.dream(f.id);
 assert.equal(report.latest.status,'completed');
 assert.equal(report.latest.flow.trigger,'once');
 assert.deepEqual(report.latest.ports,['trigger']);
 assert.equal(report.latest.flow.messages,2);
 assert.equal((await f.flow.details(f.source)).enabled,false);
 assert.equal((await f.flow.details(f.source)).canPreview,true);
 const again=await preview();
 await assert.rejects(f.flow.dispatch(f.source,{key:next.key}),/Refresh Dream Flow/);
 assert.equal(f.calls.length,1);
 await f.flow.dispatch(f.source,{key:again.key});await f.settle();
 assert.equal(f.calls.length,2);
 assert.equal((await f.scheduler.local.read(f.id)).calls,undefined);
 assert.deepEqual((await f.memory.dream(f.id)).history.map(r=>r.trigger),['once','once']);
 f.add('Another change');
 const evidence=await f.memory.operate(f.id,{action:'evidence',id:report.latest.items[0],version:(await f.memory.view(f.id)).version},f.source.evidence);
 assert.equal(evidence[0].text,'Use the most recent language');
 await f.tick(2*day);
 assert.equal(f.calls.length,2);
 assert.equal((await preview()).eligible,1);
});

test('Run once keeps empty tracking intact and consumes unread evidence first when available',async t=>{
 const f=await setup(t);
 f.add('Prior evidence');
 f.source.notes=true;
 await f.configure({mode:'automatic',notes:true});
 const before=(await f.scheduler.local.read(f.id)).schedule;
 const first=await f.flow.previewOnce(f.source);
 assert.equal(first.once,true);
 await f.flow.dispatch(f.source,{key:first.key});
 await f.settle();
 assert.deepEqual((await f.scheduler.local.read(f.id)).schedule,before);
 f.add('New evidence');
 f.add('New note','workspace');
 const second=await f.flow.previewOnce(f.source);
 assert.equal(second.once,false);
 assert.equal(second.inputs.messages,1);
 assert.deepEqual(second.inputs.files,[]);
 assert.deepEqual((await f.flow.details(f.source)).inputs,second.inputs);
 await f.flow.dispatch(f.source,{key:second.key});
 await f.settle();
 const after=(await f.scheduler.local.read(f.id)).schedule;
 assert.equal(after.mode,'automatic');
 assert.equal(after.from.bytes,f.bytes);
 assert.doesNotMatch(f.calls[1].input,/Prior evidence|New note/);
 assert.deepEqual((await f.memory.dream(f.id)).latest.flow.files,second.inputs.files);
});

test('a project ranks dated evidence independently of time, enrollment and Needs review',async t=>{
 const f=await setup(t);
 const make=(i,role='user')=>claim('fact','Build result '+i,'inferred',[{role,revision:'old',sourceAt:new Date(f.now-(20-i)*60000).toISOString()}]);
 const rows=Array.from({length:20},(_,i)=>make(i,i===0?'assistant':'user'));
 const denied=make(-5),unknown=claim('fact','No date','inferred',[{role:'user'}]);
 await f.memory.store.change(f.id,null,d=>{
  revise(d,[...rows,denied,unknown].reverse(),'test');
  d.priorIds=[...rows,unknown].map(c=>c.id);
 });
 const first=(await f.memory.dream(f.id)).available;
 assert.equal(first.age.dated,20);
 assert.equal(first.age.byTime.length,0);
 assert.deepEqual(first.older,rows.slice(0,5).map(c=>c.id));
 assert.deepEqual(first.review,[rows[0].id]);
 const save=async(percent,version)=>f.memory.operate(f.id,{action:'older-policy',percent,version});
 await assert.rejects(save(95,first.version),/percentile/);
 await save(10,first.version);
 await assert.rejects(save(50,first.version),/changed/);
 const next=(await f.memory.dream(f.id)).available;
 assert.equal(next.older.length,2);
 await save(50,next.version);
 const half=(await f.memory.dream(f.id)).available;
 assert.equal(half.older.length,10);
 await save(0,half.version);
 assert.equal((await f.memory.dream(f.id)).available.older.length,0);
 f.now+=100*day;
 assert.equal((await f.memory.dream(f.id)).available.older.length,20);
 assert.equal((await f.scheduler.snapshot(f.id)).enabled,false);
 assert.equal(f.calls.length,0);
 const tied=rows.map(c=>({...c,evidence:rows[1].evidence}));
 assert.deepEqual(pools({revisions:[{claims:tied}]},f.now-100*day).older,[]);
});

test('a versioned observation carries its scope, overlapping leads are checked once and weak support stays open',async t=>{
 const f=await setup(t);
 const old=claim('fact','助手对 v2.4.6 的五年分析，运输漏送 3 个月。','inferred',[
  {role:'assistant',revision:'old',sourceAt:new Date(f.now-60000).toISOString()}]);
 const newer=claim('preference','Use brief reports','inferred',[{role:'user',sourceAt:new Date(f.now).toISOString()}]);
 const ledger=await f.memory.store.change(f.id,null,d=>revise(d,[old,newer],'test'));
 const recalled=recallPage(ledger,[],{q:'运输'}).claims[0];
 assert.equal(recalled.versionScope,'v2.4.6');
 assert.equal(recalled.verifyCurrent,true);
 await f.configure();
 f.add('运输漏送 3 个月。','assistant');
 await f.send();await f.settle();
 const {latest,names}=await f.memory.dream(f.id);
 assert.equal(names[old.id].versionScope,'v2.4.6');
 assert.ok(latest.flow.older.includes(old.id)&&latest.flow.review.includes(old.id));
 assert.deepEqual(latest.flow.checks,[old.id]);
 assert.deepEqual(latest.flow.outcomes,[{id:old.id,result:'unresolved',reason:'indirect'}]);
 assert.equal(latest.flow.reviewAfter,1);
 assert.equal(f.calls.length,1);
});

test('rank alone cannot retire a recent episode, even when contradicted',async t=>{
 const f=await setup(t);
 const event=dt=>({...claim('episode','Run delivery test '+dt,'inferred',[
  {role:'user',revision:'old',sourceAt:new Date(f.now-dt).toISOString()}]),importance:'low',volatility:'high'});
 const rows=[event(5000),event(0)];
 await f.memory.store.change(f.id,null,d=>revise(d,rows,'test'));
 await f.configure();
 f.add('The delivery test did not run.');
 f.response=input=>({changes:[],checks:input.checks.map(id=>({id,result:'contradicted',source:'S1'}))});
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.flow.outcomes[0].result,'contradicted');
 assert.deepEqual(latest.flow.retired,[]);
 assert.equal((await f.memory.view(f.id)).claims.length,2);
});

async function withFiles(t){
 const f=await setup(t);
 const claims=[claim('fact','Harvest routing uses a local radius','inferred',[{role:'assistant',revision:'old',key:'old@0'}]),
  claim('decision','Harvest routing should allow farm delivery','inferred',[{role:'assistant',revision:'old',key:'old@0'}]),
  claim('fact','Harvest routing benchmark v2.4.6 measured 3 misses','inferred',[{role:'assistant',revision:'old',key:'old@0'}])];
 for(const c of claims)c.options={native:true};
 f.claims=claims;
 await f.memory.store.change(f.id,null,d=>revise(d,claims,'test'));
 const prior=f.source.evidence;
 f.root='a';f.text='harvest.py L5–7\nreturn localRadius';f.reads=0;
 f.source.workspace={
  describe:async()=>({key:f.root,folder:'/fixture/project'}),
  investigate:async leads=>{
   f.leads=leads;
   return {status:'matched',scanned:1,files:[{path:'harvest.py',kind:'code',start:5,end:7,targets:leads.map(c=>c.id),root:f.root}]};
  }
 };
 f.source.evidence=async opts=>{
  if(!opts.range?.file)return prior(opts);
  f.reads++;
  assert.equal(opts.range.stream,'writing');
  return {rows:[{id:'file-x',role:'repository',text:f.text}]};
 };
 f.enable=async(enabled=true)=>f.flow.configureFiles(f.source,{provider:'fixture',key:f.root,enabled,scheduleVersion:(await f.flow.details(f.source)).version});
 f.response=({checks,evidence})=>({changes:[],checks:checks.map(id=>({id,result:'supported',source:evidence.at(-1).key}))});
 return f;
}
test('research choice binds to the workspace and provider at launch, persists and respects disable',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 f.source.consult=async()=> 'Q1: harvest';
 f.source.workspace.search=async()=>({files:[]});
 f.response=input=>input.questions?{actions:[],findings:[]}:{changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep',related:''}))};
 await f.configure();f.add('Check harvest');
 const {key,workspace}=await f.flow.details(f.source);
 assert.equal(workspace.offer,true);
 const research={key:f.root,provider:'fixture',enabled:true};
 for(const wrong of [{provider:'elsewhere'},{key:'other'}]){
  await assert.rejects(f.flow.dispatch(f.source,{key,research:{...research,...wrong}}),e=>e.status===409);
 }
 assert.equal(f.reads,0);
 await f.flow.dispatch(f.source,{key,research});await f.settle();
 const last=(await f.memory.dream(f.id)).latest;
 assert.equal(last.status,'completed');
 assert.equal(last.flow.agent,'consulted');
 assert.ok(last.flow.investigation.branches.corroboration.rounds.length);
 assert.ok(f.reads>0);
 assert.equal((await f.flow.details(f.source)).workspace.enabled,true);
 await f.enable(false);
 const next=await f.flow.details(f.source);
 assert.equal(next.workspace.enabled,false);assert.equal(next.workspace.offer,false);
 await f.configure();
 assert.equal((await f.flow.details(f.source)).workspace.enabled,false);
 await f.configure({research});
 assert.equal((await f.flow.details(f.source)).workspace.enabled,true);
 await f.configure({research:{...research,enabled:false}});
 assert.equal((await f.flow.details(f.source)).workspace.enabled,false);
});

test('a replay can activate research without consuming later messages',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 f.source.workspace.search=async()=>({files:[]});
 f.response=input=>input.questions?{actions:[],findings:[]}:{changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep',related:''}))};
 await f.configure();
 f.add('First batch');await f.send();await f.settle();
 assert.equal(f.reads,0);
 f.add('Later message');
 const {key}=await f.flow.previewOnce(f.source,true);
 await f.flow.dispatch(f.source,{key,rerun:true,research:{key:f.root,provider:'fixture',enabled:true}});
 await f.settle();
 const last=(await f.memory.dream(f.id)).latest;
 assert.equal(last.status,'completed');
 assert.ok(last.flow.investigation.branches.corroboration.rounds.length);
 assert.equal((await f.flow.details(f.source)).inputs.messages,1);
 assert.ok(f.reads>0);
});

test('switching provider can accept research with the schedule while preserving unread chat and agent opt-out',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 f.source.consult=async()=> 'Q1: harvest';
 f.source.workspace.search=async()=>({files:[]});
 await f.enable();await f.configure();
 await f.flow.configureConsult(f.source,{enabled:false,key:f.root,provider:'fixture',scheduleVersion:(await f.flow.details(f.source)).version});
 f.add('Unread message');
 f.memory.provider=async()=>'codex';
 f.memory.generation.models=async()=>({provider:'codex',models:[{id:'a',efforts:['high']}],defaultModel:'a'});
 const s=await f.flow.details(f.source);
 assert.equal(s.workspace.offer,true);assert.equal(s.workspace.enabled,false);
 await f.configure({provider:'codex',switchFrom:'fixture',mode:'automatic',research:{key:f.root,provider:'codex',enabled:true}});
 const next=await f.flow.details(f.source);
 assert.equal(next.workspace.enabled,true);assert.equal(next.workspace.consult,false);
 assert.equal(next.workspace.depth,6);assert.equal(next.inputs.messages,1);
 assert.equal(f.reads,0);
});

test('optional file reads honor consent, stale previews, source changes and single-call budgets',async t=>{
 const f=await withFiles(t);
 f.add('Harvest routing status?','assistant');
 const preview=await f.flow.previewOnce(f.source);
 assert.equal(preview.files,false);assert.equal(f.reads,0);
 await f.enable();
 assert.equal((await f.flow.details(f.source)).enabled,false);
 await assert.rejects(f.flow.dispatch(f.source,{key:preview.key}),/Refresh Dream Flow/);
 f.root='other';
 assert.equal((await f.flow.details(f.source)).workspace.enabled,false);
 f.root='a';
 const next=await f.flow.previewOnce(f.source);
 assert.equal(next.files,true);assert.equal(f.reads,0);
 await f.flow.dispatch(f.source,{key:next.key});await f.settle();
 assert.equal(f.calls.length,1);assert.equal(f.reads,2);
 assert.equal(f.calls[0].agentPolicy.toolAccess,'none');
 assert.equal(f.leads.length,2);
 assert.ok(!f.leads.some(c=>c.text.includes('v2.4.6')));
 const input=JSON.parse(f.calls[0].input);
 assert.deepEqual(input.evidence.at(-1).targets.length,2);
 assert.doesNotMatch(f.calls[0].input,/fixture\/project/);
 assert.deepEqual(f.calls[0].jsonSchema.properties.changes.items.properties.sources.items.enum,['S1']);
 const data=await f.memory.store.read(f.id);
 assert.doesNotMatch(JSON.stringify(data),/return localRadius/);
 const report=await f.memory.dream(f.id);
 assert.equal(report.latest.flow.outcomes.find(o=>o.id===f.claims[0].id).file.path,'harvest.py');
 assert.deepEqual(new Set(report.available.review),new Set(f.claims.slice(1).map(c=>c.id)));
 const c=data.revisions.at(-1).claims.find(c=>c.id===f.claims[0].id);
 assert.equal(c.evidence.at(-1).options.range.file.path,'harvest.py');
 await f.enable(false);
 assert.equal((await f.flow.details(f.source)).workspace.enabled,false);
});
test('changed file evidence after dispatch prevents publication and advancing the unread range',async t=>{
 const f=await withFiles(t);
 await f.configure();f.add('Harvest routing status?','assistant');
 const preview=await f.flow.previewOnce(f.source);
 await f.enable();
 await assert.rejects(f.flow.dispatch(f.source,{key:preview.key}),/Refresh Dream Flow/);
 const reply=f.response;
 f.response=input=>{f.text='different';return reply(input);};
 await f.send();await f.settle();
 const data=await f.memory.store.read(f.id);
 assert.equal(data.revisions.length,1);
 assert.equal(data.runs[0].status,'failed');
 assert.equal(data.runs[0].flow.failedRange,0);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
 assert.equal(f.calls.length,1);
});
for(const drift of ['once','twice','denied'])test('staged final file validation with workspace drift '+drift,async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 let consultations=0;
 f.source.consult=async()=>{consultations++;return 'Q1: inspect HarvestRoute';};
 await f.enable();await f.configure();f.add('Review the route');
 let checks=0,extractions=0;
 const evidence=f.source.evidence;
 f.source.evidence=async opts=>{
  if(opts.range?.file&&checks&&drift==='denied')throw Object.assign(Error('access'),{status:409});
  return evidence(opts);
 };
 f.response=input=>{
  if(!input.checks){
   if(!input.memories)extractions++;
   return {changes:[]};
  }
  checks++;
  if(checks===1||drift==='twice')f.text+=' updated';
  return {changes:[],checks:input.checks.map(id=>({id,result:checks===1?'supported':'unresolved',
   sources:checks===1?[input.evidence.at(-1).key]:[],usefulness:'keep'}))};
 };
 await f.send();await f.settle();
 const data=await f.memory.store.read(f.id),run=data.runs[0],flow=run.flow;
 assert.equal(consultations,1);
 assert.equal(checks,drift==='denied'?1:2);
 assert.equal(extractions,1);
 assert.equal(run.status,drift==='once'?'completed':'failed');
 assert.equal(flow.retryRange?.path,drift==='denied'?undefined:'harvest.py');
 assert.equal(flow.fileChanged,drift==='twice'?true:undefined);
 assert.equal(flow.failedRange,drift==='once'?undefined:0);
 if(drift!=='denied')assert.ok(flow.outcomes.length&&flow.outcomes.every(o=>o.result==='unresolved'));
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,drift==='once'?101:100);
 assert.doesNotMatch(JSON.stringify(run),/localRadius|inspect HarvestRoute/);
 if(drift==='twice'){
  const report=await f.memory.dream(f.id,f.source);
  assert.equal(report.latest.hintRows[0].text,'inspect HarvestRoute');
  await f.enable(false);
  assert.equal((await f.memory.dream(f.id,f.source)).latest.hintRows,undefined);
 }
});

test('automatic runs do not inherit file access and a file cannot create a new memory',async t=>{
 const f=await withFiles(t);
 await f.configure({mode:'automatic'});f.add('Harvest routing status?'.repeat(600),'assistant');
 await f.tick(600000);
 assert.equal(f.calls.length,1);assert.equal(f.reads,0);assert.equal(f.leads,undefined);
 await f.enable();
 f.add('Harvest routing status?'.repeat(600),'assistant');
 const reply=f.response;
 f.response=input=>({...reply(input),changes:[{kind:'fact',text:'Unrelated finding',sources:[input.evidence.at(-1).key]}]});
 await f.tick(day);
 assert.equal(f.calls.length,2);assert.ok(f.reads);
 const d=await f.memory.store.read(f.id);
 assert.equal(d.runs[0].status,'failed');assert.doesNotMatch(JSON.stringify(d),/Unrelated finding/);
});

test('a provider change invalidates file access and code discrepancies preserve the original decision',async t=>{
 const f=await withFiles(t);
 await f.enable();
 f.memory.provider=async()=>'different-provider';
 assert.equal((await f.flow.details(f.source)).workspace.enabled,false);
 f.memory.provider=async()=>'fixture';
 f.add('Harvest routing status?','assistant');
 const reply=f.response;
 f.response=input=>{
  const response=reply(input);
  for(const check of response.checks)check.result='contradicted';
  return response;
 };
 const {key}=await f.flow.previewOnce(f.source);
 await f.flow.dispatch(f.source,{key});await f.settle();
 const report=await f.memory.dream(f.id);
 const decision=f.claims[1];
 const result=report.latest.flow.outcomes.find(o=>o.id===decision.id);
 assert.equal(result.result,'contradicted');
 assert.equal(result.file.path,'harvest.py');
 assert.ok(report.available.review.includes(decision.id));
 assert.deepEqual(report.latest.flow.retired,[]);
 assert.equal(report.names[decision.id].text,decision.text);
});

test('verified file evidence renews both the oldest percentile and the deadline without rewriting history',async t=>{
 const f=await withFiles(t);
 const {version}=await f.memory.store.read(f.id);
 const old=new Date(f.now-95*day).toISOString();
 const other=Array.from({length:3},(_,i)=>claim('fact','Unrelated fact '+i,'inferred',[
  {role:'user',sourceAt:new Date(f.now-(6-i)*day).toISOString()}]));
 const entry={...f.claims[0],evidence:[{...f.claims[0].evidence[0],sourceAt:old}]};
 await f.memory.store.change(f.id,version,d=>revise(d,[entry,...other],'test'));
 const before=await f.memory.dream(f.id);
 assert.deepEqual(before.available.age.byRank,[entry.id]);
 assert.deepEqual(before.available.age.byTime,[entry.id]);
 await f.enable();
 f.add('Harvest routing status?','assistant');
 const {key}=await f.flow.previewOnce(f.source);
 await f.flow.dispatch(f.source,{key});await f.settle();
 const after=await f.memory.dream(f.id);
 assert.deepEqual(after.latest.flow.age.byRank,[entry.id]);
 assert.deepEqual(after.available.age.byRank,[other[0].id]);
 assert.deepEqual(after.available.age.byTime,[]);
 const saved=(await f.memory.view(f.id)).claims.find(c=>c.id===entry.id);
 assert.equal(saved.evidence[0].sourceAt,old);
 assert.equal(saved.evidence[1].sourceAt,undefined);
 assert.equal(saved.evidence[1].verifiedAt,new Date(f.now).toISOString());
 assert.equal(saved.attributes.anchor,saved.evidence[1].verifiedAt);
 assert.equal(saved.attributes.check,'current');
 f.now+=31*day;
 assert.ok((await f.memory.dream(f.id)).available.age.byTime.includes(entry.id));
});
test('owner confirmation renews an old entry, while simply checking one preserves its age',()=>{
 const now=Date.now();
 const rows=Array.from({length:4},(_,i)=>claim('procedure','Procedure '+i,'inferred',[
  {role:'user',sourceAt:new Date(now-(10-i)*day).toISOString()}]));
 const ledger={revisions:[{claims:rows}],runs:[{started:now,flow:{checks:[rows[0].id],outcomes:[{id:rows[0].id,result:'unresolved'}]}}]};
 assert.deepEqual(pools(ledger,now).age.byRank,[rows[0].id]);
 rows[0].approvedAt=new Date(now).toISOString();
 assert.deepEqual(pools(ledger,now).age.byRank,[rows[1].id]);
});

test('the rolling limit belongs to automatic dreams only, including when an owner runs a tracked batch',async t=>{
 const f=await setup(t);
 await f.configure({mode:'automatic'});
 f.add('User requested first pass');
 await f.send();await f.settle();
 assert.equal((await f.scheduler.local.read(f.id)).calls,undefined);
 f.add('automatic evidence '.repeat(800));
 await f.tick(600000);
 const first=f.now;
 assert.deepEqual((await f.scheduler.local.read(f.id)).calls,[first]);
 assert.equal(f.calls.length,2);
 f.add('manual evidence '.repeat(800));await f.tick(600000);
 assert.equal(f.calls.length,2);
 assert.match(await f.flow.dispatch(f.source),/Automatic dream limit/);
 f.ac=false;
 const before=await f.scheduler.local.read(f.id);
 const details=await f.flow.details(f.source);
 assert.equal(details.automaticNext,first+day);
 assert.ok(details.key);assert.equal(details.reason,null);
 const unread=await f.flow.previewOnce(f.source);
 assert.equal(unread.once,false);
 assert.deepEqual(await f.scheduler.local.read(f.id),before);
 await f.flow.dispatch(f.source,{key:unread.key,unreadOnly:true});await f.settle();
 assert.equal((await f.flow.details(f.source)).automaticNext,first+day);
 const recent=await f.flow.previewOnce(f.source);
 assert.equal(recent.once,true);
 await f.flow.dispatch(f.source,{key:recent.key});await f.settle();
 assert.deepEqual((await f.scheduler.local.read(f.id)).calls,[first]);
 assert.equal(f.calls.length,4);
 f.ac=true;
 f.add('next automatic '.repeat(900));
 await f.tick(day-1200000);
 assert.equal(f.calls.length,4);
 await f.tick(600000);
 assert.equal(f.now,first+day);
 assert.equal(f.calls.length,5);
 const {history}=await f.memory.dream(f.id);
 assert.deepEqual(history.map(r=>r.trigger),['automatic','once','manual','automatic','manual']);
 assert.equal(history.reduce((n,r)=>n+r.calls,0),5);
});
test('a previous reservation never blocks manual preview or use, even with the trigger switched off',async t=>{
 const f=await setup(t);
 await f.scheduler.local.change(f.id,null,d=>{d.calls=[f.now];});
 f.add('Previously processed history');
 const snapshot=await f.scheduler.local.read(f.id);
 const preview=await f.flow.previewOnce(f.source);
 assert.deepEqual(await f.scheduler.local.read(f.id),snapshot);
 assert.equal(f.calls.length,0);
 await f.flow.dispatch(f.source,{key:preview.key});await f.settle();
 await f.configure();
 f.add('Next message');
 await f.send();await f.settle();
 assert.equal(f.calls.length,2);
 assert.deepEqual((await f.scheduler.local.read(f.id)).calls,[f.now]);
 assert.equal((await f.flow.details(f.source)).automaticNext,undefined);
});

test('a windowed source advances only to its pinned boundary after all batches commit',async t=>{
 const f=await setup(t);await f.configure();
 const read=f.source.evidence;
 f.add('a'.repeat(18000));f.add('b'.repeat(18000));
 const boundary=await f.source.boundary();
 f.add('c'.repeat(20000));
 f.source.evidence=async({range})=>{
  if(range.from.bytes<boundary.bytes&&range.to.bytes>boundary.bytes){
   assert.equal(range.windowed,true);
   return {...await read({range:{...range,to:boundary}}),nextBoundary:boundary};
  }
  return read({range});
 };
 const cursor=async()=>(await f.memory.scheduler.local.read(f.id)).schedule.from.bytes;
 assert.equal((await f.flow.details(f.source)).more,true);
 await f.send();await f.settle();assert.equal(await cursor(),boundary.bytes);
 assert.equal((await f.flow.details(f.source)).pressure.characters,20000);
 await f.send();await f.settle();assert.equal(await cursor(),f.bytes);
 assert.equal(f.calls.flatMap(r=>JSON.parse(r.input).evidence.map(e=>e.text)).join(''),'a'.repeat(18000)+'b'.repeat(18000)+'c'.repeat(20000));
});

test('unlimited steps cover both entire queues once, including unrelated entries beyond search and request limits',async t=>{
 const f=await setup(t);
 const claims=Array.from({length:63},(_,i)=>claim('fact','Rice estimate '+i,'inferred',[
  {role:'assistant',revision:'old',sourceAt:new Date(f.now-(i+1)*day).toISOString()}
 ]));
 await f.memory.store.change(f.id,null,d=>revise(d,claims,'setup'));
 await f.configure({leads:5});
 f.add('Different subject');
 f.response=input=>({changes:[],checks:input.checks.map(id=>({id,result:'unresolved',source:''}))});
 const next=await f.flow.details(f.source);
 assert.equal(next.nextRun.maxCalls,2);
 await f.send();await f.settle();
 const report=await f.memory.dream(f.id);
 const {flow}=report.latest;
 assert.equal(report.latest.status,'completed');
 assert.equal(flow.corroboration.length,63);
 assert.equal(flow.forgetting.length,flow.older.length);
 assert.ok(flow.forgetting.length>0);
 assert.equal(f.calls.length,2);
 assert.equal(new Set(flow.outcomes.map(o=>o.id)).size,63);
 assert.equal(report.available.human.length,63);
 const inputs=f.calls.map(r=>JSON.parse(r.input));
 assert.equal(inputs.flatMap(i=>i.corroborate).length,63);
 assert.equal(inputs.flatMap(i=>i.assessAge).length,flow.older.length);
 const id=claims[0].id;
 await f.memory.operate(f.id,{action:'approve',id,version:report.available.version});
 assert.ok(!(await f.memory.dream(f.id)).available.human.includes(id));
});
test('numeric limits are independently applied, with one verdict for overlap',async t=>{
 const f=await setup(t);
 const claims=Array.from({length:54},(_,i)=>claim('fact','Rice estimate '+i,'inferred',[
  {role:'assistant',revision:'old',sourceAt:new Date(f.now-(80+i)*day).toISOString()}
 ]));
 await f.memory.store.change(f.id,null,d=>revise(d,claims,'setup'));
 for(const n of [0,-1,2.4,'3',Infinity])await assert.rejects(f.configure({limits:{check:n}}),/positive whole/);
 const limits={merge:31,check:12,retire:7,resolve:4,extract:1};
 await f.configure({limits});
 f.add('Check rice estimate 11');
 f.response=input=>({changes:['Use key A','Use key B'].map(text=>({kind:'decision',text,sources:['S1']})),
  checks:input.checks.map(id=>({id,result:'unresolved',source:''}))});
 await f.send();await f.settle();
 const {flow,items}= (await f.memory.dream(f.id)).latest;
 assert.deepEqual(flow.limits,limits);
 assert.equal(flow.compared.length,31);
 assert.equal(flow.corroboration.length,12);
 assert.equal(flow.forgetting.length,7);
 assert.equal(flow.reconcile.length,4);
 assert.equal(flow.checks.length,new Set([...flow.forgetting,...flow.corroboration]).size);
 assert.equal(items.length,1);
});
test('checkpoint replay replaces the last result atomically without consuming new messages or changing the trigger',async t=>{
 const f=await setup(t);
 await f.configure();f.add('First instruction');
 const save=text=>()=>({changes:[{kind:'decision',text,sources:['S1']}]});
 f.response=save('First decision');
 await f.send();await f.settle();
 const data=await f.memory.store.read(f.id);
 const initial=(await f.scheduler.local.read(f.id)).schedule;
 const preview=()=>f.flow.previewOnce(f.source,true);
 const original=await preview();
 assert.equal(original.rerun,true);
 assert.equal(original.eligible,0);
 assert.equal(f.calls.length,1);
 f.add('Later message');
 f.ac=false;
 f.response=save('Replacement decision');
 await f.flow.dispatch(f.source,{key:original.key,rerun:true});await f.settle();
 assert.equal(f.calls.length,2);
 assert.deepEqual(JSON.parse(f.calls[1].input).evidence.map(e=>e.text),['First instruction']);
 const saved=await f.memory.store.read(f.id);
 assert.deepEqual(saved.revisions.at(-1).claims.map(c=>c.text),['Replacement decision']);
 assert.equal(saved.revisions[0].id,data.revisions[0].id);
 assert.equal(saved.runs[0].flow.replays,data.runs[0].id);
 assert.equal(saved.runs[0].flow.trigger,'rerun');
 assert.deepEqual((await f.scheduler.local.read(f.id)).schedule,initial);
 assert.equal((await f.flow.details(f.source)).inputs.messages,1);
 f.response=()=>{throw Error('fail');};
 await f.flow.dispatch(f.source,{key:(await preview()).key,rerun:true});await f.settle();
 assert.deepEqual((await f.memory.store.read(f.id)).revisions,saved.revisions);
 const key=(await preview()).key;
 const updated=await f.memory.store.read(f.id);
 await f.memory.operate(f.id,{action:'approve',id:saved.runs[0].items[0],version:updated.version});
 await assert.rejects(f.flow.dispatch(f.source,{key,rerun:true}),/checkpoint/);
 assert.equal(f.calls.length,3);
});
test('replay pins the full backlog and rejects modified evidence',async t=>{
 const f=await setup(t);await f.configure();
 for(let i=0;i<5;i++)f.add('row'+i+'x'.repeat(11000));
 await f.send();await f.settle();
 const prior=await f.scheduler.local.read(f.id);
 const {key}=await f.flow.previewOnce(f.source,true);
 await f.flow.dispatch(f.source,{key,rerun:true});await f.settle();
 assert.equal(f.calls[0].input,f.calls[1].input);
 assert.deepEqual((await f.scheduler.local.read(f.id)).schedule,prior.schedule);
 f.rows[2].text='changed';
 await assert.rejects(f.flow.previewOnce(f.source,true),/sources changed/);
});

test('legacy append-only dreams replay only with a matching range and unchanged prior claims',async t=>{
 const f=await setup(t);
 f.now=Date.now();
 await f.configure();f.add('Legacy chat');
 f.response=()=>({changes:[{kind:'decision',text:'One decision',sources:['S1']}]});
 await f.send();await f.settle();
 const data=await f.memory.store.read(f.id);
 const local=await f.scheduler.local.read(f.id);
 await f.scheduler.local.change(f.id,local.version,d=>{delete d.checkpoint;});
 await f.memory.store.change(f.id,data.version,d=>{delete d.runs[0].flow.checkpoint;});
 const preview=await f.flow.previewOnce(f.source,true);
 assert.equal(preview.inputs.messages,1);
 assert.equal(preview.eligible,0);
 assert.equal(f.calls.length,1);
 const version=(await f.scheduler.local.read(f.id)).version;
 await f.scheduler.local.change(f.id,version,d=>{d.schedule.from.bytes++;});
 await assert.rejects(f.flow.previewOnce(f.source,true),/checkpoint/);
});
test('a later page failure does not commit the first page, advance chat or hide actual usage',async t=>{
 const f=await setup(t);
 const claims=Array.from({length:55},(_,i)=>claim('procedure','Run a check '+i,'inferred',[{role:'assistant',revision:'old'}]));
 const initial=await f.memory.store.change(f.id,null,d=>revise(d,claims,'setup'));
 await f.configure({limits:{}});
 f.add('Check each procedure');
 f.response=input=>{
  if(f.calls.length===2)throw Error('second call failed');
  return {changes:[{kind:'decision',text:'New instruction',sources:['S1']}],checks:input.checks.map(id=>({id,result:'supported',source:'S1'}))};
 };
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'failed');
 assert.equal(latest.calls,2);
 assert.deepEqual((await f.memory.store.read(f.id)).revisions,initial.revisions);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
});

test('Consolidation only offers pairs found for that candidate on the current page',async()=>{
 const known=['a','b','c'].map(key=>claim('fact','Observation '+key,'inferred',[{role:'user',key,revision:'v1'}]));
 const [a,b,c]=known.map(x=>x.id);
 const candidates=known.slice(0,2).map((x,i)=>({...x,id:'new'+i}));
 const assessment={compared:[a,b,c],matches:[{ids:[c,b]},{ids:[a]}],checks:[]};
 const votes=[];
 const run=links=>extract({generateText:async({jsonSchema})=>{
  assert.deepEqual(jsonSchema.properties.links.items.properties.pair.enum,['C1:M2','C2:M1']);
  return {text:JSON.stringify({changes:[],links})};
 }},[],known,{items:[]},new AbortController().signal,'fixture',{calls:0,characters:0},'a',known.slice(0,2),undefined,{assessment,candidates,votes});
 const valid={pair:'C1:M2',action:'complementary'};
 for(const [bad,id] of [[{pair:'C2:M2'},'new1'],[{candidate:'C1',target:'M1'},'new0'],[{pair:'C1:M3'},'new0']]){
  await run([valid,{...bad,action:'duplicate'}]);
  assert.deepEqual(votes.splice(0),[{id:'new0',target:b,action:'complementary'},{id,action:'review',invalidLink:true}]);
 }
 await run([valid,{pair:'C2:M1',action:'conflict'}]);
 assert.deepEqual(votes,[{id:'new0',target:b,action:'complementary'},{id:'new1',target:a,action:'conflict'}]);
});

test('project claims drive search before assessment and overlapping checks share evidence',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 const old=claim('procedure','Verify winter supply before declaring campaign complete','inferred',[{role:'assistant',key:'earlier@0',revision:'old',sourceAt:new Date(day).toISOString()}]);
 await f.memory.store.change(f.id,null,d=>revise(d,[old],'setup'));
 await f.configure();
 f.add('Verify winter supply before declaring campaign complete.');
 f.response=input=>input.candidates?.length?{changes:[],links:[{pair:'C1:M1',action:'duplicate'}]}:input.checks?{changes:[],
  checks:[{id:'M1',source:'S1',result:'supported',usefulness:'keep'}]}:
  {changes:[{kind:'procedure',text:'Check winter supply before campaign completion',sources:['S1']}]};
 assert.equal((await f.flow.details(f.source)).nextRun.maxCalls,8);
 await f.send();await f.settle();
 assert.equal(f.calls.length,3);
 const [before,...others]=f.calls.map(c=>JSON.parse(c.input));
 const after=others.find(i=>i.checks);
 assert.deepEqual(before.known,[]);
 assert.deepEqual(others.find(i=>i.candidates?.length).candidates[0].matches,['M1']);
 assert.deepEqual(after.checks,['M1']);
 assert.deepEqual(after.assessAge,['M1']);
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed');
 assert.equal(latest.flow.outcomes[0].result,'supported');
 assert.equal(latest.items.length,0);
 assert.deepEqual(latest.flow.duplicates,[old.id]);
 assert.ok(!JSON.stringify(latest).includes('winter'));
});

test('only completed unchanged investigations skip a repeat and a relevant message reopens the check',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 const old=claim('procedure','Verify winter supplies','inferred',[{role:'assistant',key:'old@0',revision:'old'}]);
 await f.memory.store.change(f.id,null,d=>revise(d,[old],'setup'));
 await f.configure();
 f.response=input=>({changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',source:'',usefulness:'keep'}))});
 for(const [message,total] of [['Other news',2],['More unrelated notes',3],['Verify winter supplies again',5]]){
  f.add(message);
  await f.send();await f.settle();
  const {latest,available}=await f.memory.dream(f.id);
  assert.equal(latest.status,'completed');
  assert.deepEqual(available.human,[]);
  assert.deepEqual(available.review,[old.id]);
  assert.equal(f.calls.length,total);
  assert.equal(latest.flow.deferred.length,total===3?1:0);
 }
});

test('encoder switching stages a separate generation and purges restricted claims',async t=>{
 const f=await setup(t);
 const {memory,source,id,flow}=f;
 const c=claim('decision','Use a compact design','inferred');
 const {version}=await memory.store.change(id,null,d=>revise(d,[c],'setup'));
 let count=0;
 const encoder={id:'fake',revision:'1',encode:async texts=>{count++;return texts.map(()=>({space:'zh',vector:[1,2]}));}};
 memory.encoders.set(encoder.id,encoder);
 const input={version,scheduleVersion:null,encoder:'fake'};
 assert.equal((await flow.configureIndex(source,{...input,preview:true})).requests,1);
 assert.equal(count,0);
 await flow.configureIndex(source,{...input,confirm:'fake'});
 assert.equal(count,1);
 const snapshot=await memory.store.read(id);
 assert.equal(snapshot.version,version);
 const stats=await flow.indexStats(id);
 assert.equal(stats.encoder,'fake');
 assert.equal(stats.version,version);
 assert.equal(stats.eligible,1);
 assert.equal(stats.reusable,1);
 assert.deepEqual(stats.dimensions,[2]);
 assert.equal(stats.bytes,Buffer.byteLength(JSON.stringify(await memory.index.read(id))));
 assert.equal(count,1,'inspecting never calls the encoder');
 assert.ok(!JSON.stringify(stats).includes(c.id)&&!JSON.stringify(stats).includes('vector'));
 assert.equal((await memory.index.preview(snapshot,encoder)).reusable,1);
 assert.equal((await memory.index.preview(snapshot,{...encoder,revision:'2'})).reusable,0);
 assert.ok(!JSON.stringify(await memory.index.read(id)).includes('compact'));
 await memory.index.purge({...snapshot,priorIds:[]});
 assert.equal((await memory.index.preview(snapshot,encoder)).reusable,0);
});

test('an isolated hint is opt-in, cannot verify a claim and an offline fork leaves independent checks intact',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 let asked=0;
 f.source.workspace.investigate=async()=>({status:'none',scanned:2,files:[]});
 f.source.consult=async()=>{asked++;throw Error('Offline');};
 f.add('Harvest routing status?','assistant');
 f.response=input=>({changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',source:'',usefulness:'keep'}))});
 await f.enable();
 const before=await f.flow.previewOnce(f.source);
 await setConsult(f,true);
 await assert.rejects(f.flow.dispatch(f.source,{key:before.key}),/changed/);
 const {key}=await f.flow.previewOnce(f.source);
 assert.equal(asked,0);
 await f.flow.dispatch(f.source,{key});await f.settle();
 assert.equal(asked,1);
 const {latest,available}=await f.memory.dream(f.id);
 assert.equal(latest.flow.agent,'offline');
 assert.equal(latest.status,'completed');
 assert.deepEqual(available.human,[]);
 assert.ok(latest.flow.outcomes.every(o=>o.result==='unresolved'&&!o.signature));
 const preview=await f.flow.previewOnce(f.source,true);
 await f.flow.dispatch(f.source,{key:preview.key,rerun:true});await f.settle();
 assert.equal(asked,2);
 assert.equal((await f.memory.dream(f.id)).latest.flow.replays,latest.id);
});

test('an old example can consolidate into its shorter equivalent while preserving the useful lesson and history',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 const rows=['Verify the campaign actually spans winter before release.','Check winter coverage.'].map(text=>({
  ...claim('procedure',text,'inferred',[{role:'user',key:'source@0',revision:'shared',sourceAt:new Date(day).toISOString()}]),
  importance:'medium',volatility:'medium'
 }));
 await f.memory.store.change(f.id,null,d=>revise(d,rows,'setup'));
 await f.configure();
 f.add('Different subject.');
 f.response=input=>{
  const shorter=input.known.find(c=>c.text===rows[1].text);
  return {changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',source:'',usefulness:'keep',related:id===shorter.id?'':shorter.id}))};
 };
 f.consolidate=input=>relationships(input,'duplicate');
 await f.send();await f.settle();
 const saved=await f.memory.store.read(f.id);
 const created=saved.revisions.at(-1).claims[0];
 assert.ok(!rows.some(c=>c.id===created.id));
 assert.deepEqual(new Set(created.mergedFrom),new Set(rows.map(c=>c.id)));
 assert.deepEqual(saved.runs[0].flow.synthesized,[created.id]);
 assert.equal(saved.revisions[0].claims.length,2);
 assert.equal(saved.revisions.at(-1).claims[0].text,rows[1].text);
});

test('failed encoder migration resumes missing batches and never switches search or advances chat prematurely',async t=>{
 const f=await setup(t);
 const rows=Array.from({length:49},(_,i)=>claim('fact','Item '+i,'inferred'));
 const data=await f.memory.store.change(f.id,null,d=>revise(d,rows,'setup'));
 let requests=0;
 f.memory.encoders.set('fake',{id:'fake',revision:'1',encode:async texts=>{
  if(++requests===2)throw Error('Offline');
  return texts.map(()=>({space:'shared',vector:[0,1]}));
 }});
 const input={scheduleVersion:null,version:data.version,encoder:'fake',confirm:'fake'};
 await assert.rejects(f.flow.configureIndex(f.source,input),/Offline/);
 assert.equal((await f.flow.details(f.source)).embedding,'keywords');
 assert.equal((await f.flow.configureIndex(f.source,{...input,preview:true})).reusable,48);
 await f.flow.configureIndex(f.source,input);
 assert.equal(requests,3);
 assert.equal((await f.flow.details(f.source)).embedding,'fake');
 assert.equal((await f.memory.store.read(f.id)).version,data.version);
 await f.memory.operate(f.id,{action:'forget',id:rows[0].id,version:data.version});
 assert.equal(JSON.stringify(await f.memory.index.read(f.id)).includes(rows[0].id),false);
});

async function setConsult(f,enabled){
 const {workspace,version}=await f.flow.details(f.source);
 await f.flow.configureConsult(f.source,{key:workspace.key,provider:workspace.provider,enabled,scheduleVersion:version});
}
test('consultation defaults on within the workspace grant and honors opt-outs for all runs',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 let calls=0;
 f.source.consult=async()=>{calls++;throw Error('Offline');};
 f.source.workspace.investigate=async()=>({status:'none',scanned:1,files:[]});
 f.response=input=>({changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',source:'',usefulness:'keep'}))});
 await f.enable();
 await f.configure();
 f.add('What changed?');
 await f.flow.dispatch(f.source,{key:(await f.flow.details(f.source)).key,consult:true});
 await f.settle();assert.equal(calls,1);
 await setConsult(f,true);
 await f.configure({mode:'automatic'});
 f.add('Harvest methods. '.repeat(740));
 await f.tick(day);
 assert.equal(calls,2);
 assert.equal((await f.flow.details(f.source)).workspace.consult,true);
 f.root='different';
 assert.equal((await f.flow.details(f.source)).workspace.consult,false);
 await assert.rejects(setConsult(f,true),/changed/);
 f.root='a';
 await setConsult(f,false);
 f.add('Harvest methods again. '.repeat(550));
 await f.tick(day+60000);
 assert.equal((await f.memory.dream(f.id)).latest.flow.agent,'off');
 assert.equal(calls,2);
 await setConsult(f,true);
 await f.enable(false);
 await f.enable();
 assert.equal((await f.flow.details(f.source)).workspace.consult,true);
});

test('a validated retirement bypasses existing consolidation even with a conflicting duplicate suggestion',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 const events=['low','high'].map(importance=>({...claim('episode','Rice delivery test '+importance,'inferred',[
  {role:'user',revision:'old',sourceAt:new Date(f.now-95*day).toISOString()}
 ]),importance,volatility:'low'}));
 await f.memory.store.change(f.id,null,d=>revise(d,events,'history'));
 await f.configure();f.add('Neither rice delivery test took place.');
 f.response=input=>({changes:[],checks:input.checks?.map((id,i)=>({id,result:'contradicted',source:'S1',usefulness:'retire',related:input.checks[1-i]}))});
 f.consolidate=input=>relationships(input,'duplicate');
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 // A newer, explicit user correction applies to both low and high importance.
 assert.deepEqual(latest.flow.retired,events.map(e=>e.id));
 assert.equal(latest.flow.saved.selected,0);
 assert.deepEqual(latest.flow.combined,[]);
});

test('same-provider economy ranking finds previously missed claims and suggests a peer outside the assessment page',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 f.memory.rankingModel=async provider=>provider==='fixture'?'economy':null;
 const rows=['Check winter coverage in every campaign before accepting it.','Verify campaign winter coverage.'].map((text,i)=>({
  ...claim('procedure',text,'inferred',[{role:'user',key:'source@'+i,revision:'source'+i,sourceAt:new Date(i?f.now:day).toISOString()}]),
  importance:'medium',volatility:'medium'
 }));
 await f.memory.store.change(f.id,null,d=>revise(d,rows,'setup'));
 await f.configure();f.add('每一关都要过冬。');
 f.response=input=>{
  if(input.memories)return input.claims?{matches:[{claim:'C1',related:['M1']}]}:{pairs:[{entry:'M1',peer:'M2'}],conflicts:[]};
  if(!input.candidates)return {changes:[{kind:'procedure',text:'每一关都要过冬。',sources:['S1']}]};
  return {changes:[],links:input.candidates.length?[{candidate:'C1',action:'duplicate',target:'M1'}]:[],
   checks:input.checks?.map(id=>({id,result:'unresolved',source:'',usefulness:'keep',related:''}))};
 };
 f.consolidate=input=>relationships(input,'duplicate');
 assert.equal((await f.flow.details(f.source)).nextRun.maxCalls,12);
 await f.send();await f.settle();
 const data=await f.memory.store.read(f.id),run=data.runs[0];
 assert.deepEqual(f.calls.map(c=>c.model).sort(),['a','a','a','a','a','a','economy','economy']);
 const rankings=f.calls.filter(c=>c.model==='economy');
 const ranking=rankings.find(c=>JSON.parse(c.input).claims);
 const peers=rankings.find(c=>!JSON.parse(c.input).claims);
 assert.deepEqual(Object.keys(JSON.parse(peers.input)),['memories']);
 assert.deepEqual(Object.keys(peers.jsonSchema.properties),['pairs','conflicts']);
 assert.deepEqual(Object.keys(ranking.jsonSchema.properties),['matches']);
 assert.equal(run.flow.ranking.pairs,undefined);
 assert.equal(run.flow.peerRanking.pairs.length,1);
 assert.equal(ranking.expectedProvider,'fixture');
 assert.equal(ranking.agentPolicy.toolAccess,'none');
 assert.doesNotMatch(ranking.input,/sourceAt|revision|source0/);
 assert.ok(f.calls.some(c=>JSON.parse(c.input).pairs?.length===1));
 assert.equal(run.status,'completed');assert.equal(run.calls,8);assert.equal(run.tokens,1152);
 assert.equal(run.flow.ranking.recovered,1);
 assert.equal(run.flow.combined.length,2);
 assert.deepEqual(data.revisions.at(-1).claims.map(c=>c.id),run.flow.synthesized);
 assert.deepEqual(data.revisions.at(-1).claims[0].evidence.map(e=>e.key).sort(),['source@0','source@1']);
});

test('file matches do not suppress a permitted fork and checked procedures can retire with current code',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 const rows=Array.from({length:6},(_,i)=>({...claim('procedure','Route harvest '+i+' through the old path','inferred',
  [{role:'assistant',key:'old@0',revision:'old',sourceAt:new Date(day).toISOString()}]),importance:'medium',volatility:'high'}));
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,rows,'history'));
 let questions,cues;
 f.source.consult=async q=>{questions=JSON.parse(q);return 'Q5: newHarvest';};
 f.source.workspace.investigate=async(leads,batch)=>{
  cues=batch.filter(c=>c.role==='hint');
  return {status:'matched',scanned:6,files:leads.map((c,i)=>({path:'route'+i+'.js',kind:'code',start:1,end:2,targets:[c.id],root:f.root}))};
 };
 await f.enable();await setConsult(f,true);await f.configure({limits:{}});f.add('Any updates?');
 f.response=input=>({changes:[],checks:input.checks?.map((id,i)=>({id,result:'contradicted',source:input.evidence.find(e=>e.targets?.includes(id)).key,usefulness:i?'keep':'retire',equivalent:''}))});
 await f.send();await f.settle();
 const data=await f.memory.store.read(f.id),run=data.runs[0];
 assert.equal(run.status,'completed');
 assert.equal(questions.length,6);
 assert.deepEqual(run.flow.questionSources,questions.map(()=>['review','older']));
 assert.equal(cues.length,1);assert.equal(cues[0].target,run.flow.questions[4]);
 assert.equal(run.flow.investigation.covered,6);
 assert.equal(run.flow.retired.length,1);assert.equal(data.revisions.at(-1).claims.length,5);
 assert.equal(run.flow.agent,'consulted');
 assert.doesNotMatch(JSON.stringify(run.flow),/newHarvest/);
 assert.deepEqual((await f.flow.details(f.source)).lastHints.rows,[{target:run.flow.questions[4],text:'newHarvest'}]);
});

test('automatic dreams follow leads across files, bind each citation to the correct check and meter depth',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 let searches=0;
 const previous=f.source.evidence;
 f.source.evidence=async opts=>{
  const file=opts.range?.file;
  if(!file)return previous(opts);
  return {rows:[{id:file.path,role:'repository',text:file.path+' '+({ 'harvest.py':'radius = policy.radius','policy.py':'radius = LIMIT','limits.py':'LIMIT = 4' })[file.path]}]};
 };
 f.source.workspace.search=async requests=>{
  searches++;
  const {id,term}=requests[0];
  assert.equal(id,f.claims[0].id);
  assert.equal(term,searches===1?'policy.radius':'LIMIT');
  return {files:[{path:searches===1?'policy.py':'limits.py',start:1,end:1,targets:[id],kind:'code',root:f.root}]};
 };
 await f.enable();
 await f.configure({mode:'automatic',limits:{}});
 f.add('Explore routing. '.repeat(800));
 const preview=(await f.flow.details(f.source)).nextRun;
 assert.equal(preview.depth,6);assert.equal(preview.branches,5);assert.equal(preview.maxCalls,39);
 assert.equal(f.calls.length,0);
 f.response=input=>{
  if(input.questions){
   const question=input.questions.find(q=>q.text.includes('local radius'));
   assert.doesNotMatch(JSON.stringify(input),/Explore routing/);
   assert.ok(input.corroboration.needsReview.includes(question.check));
   assert.ok(input.currentState.workspace.length);
   if(input.history.length===2)return {actions:[],findings:[{check:question.check,summary:'The policy resolves to four.',refs:['E1','E2','E3']}]};
   return {actions:[{tool:'search',start:1,check:question.check,term:input.currentState.workspace.some(e=>e.text.includes('LIMIT'))?'LIMIT':'policy.radius'}]};
  }
  if(!input.checks)return {changes:[]};
  const sources=input.evidence.filter(e=>e.targets).map(e=>e.key);
  assert.deepEqual(input.research[0].refs,sources);
  return {changes:[],checks:input.checks.map(id=>({id,result:'supported',sources,usefulness:'keep',equivalent:''}))};
 };
 await f.tick(600000);await f.settle();
 const data=await f.memory.store.read(f.id),run=data.runs[0];
 assert.equal(run.status,'completed');
 assert.equal(run.flow.trigger,'automatic');
 assert.equal(searches,2);assert.equal(run.calls,6);assert.equal(run.tokens,864);
 assert.deepEqual(run.flow.investigation.branches.corroboration.rounds.map(v=>v.added),[1,1,0]);
 assert.ok(f.calls.every(c=>c.agentPolicy.toolAccess==='none'));
 const current=data.revisions.at(-1).claims;
 assert.equal(current[0].evidence.filter(e=>e.verifiedAt).length,3);
 assert.equal(run.flow.outcomes.find(o=>o.id===current[0].id).findings,1);
 assert.ok(!pools(data,f.now).review.includes(current[0].id));
 assert.equal(current[2].evidence.length,1);
 assert.equal(run.flow.outcomes.find(o=>o.id===current[2].id).result,'unresolved');
 assert.doesNotMatch(JSON.stringify(run.flow),/policy\.radius|LIMIT|citations|resolves to four/);
});

test('workspace depth is versioned, validates its bounds and allows no follow-up calls',async t=>{
 const f=await withFiles(t);f.source.staged=true;
 f.source.workspace.search=async()=>{throw Error('Unexpected search');};
 const settings={key:f.root,provider:'fixture',enabled:true,scheduleVersion:null};
 await assert.rejects(f.flow.configureFiles(f.source,{...settings,depth:21}),/0 to 20/);
 await f.flow.configureFiles(f.source,{...settings,depth:0});
 await f.configure();
 f.add('Review the route');
 const next=(await f.flow.details(f.source)).nextRun;
 assert.equal(next.depth,0);
 assert.equal(next.maxCalls,9);
 f.response=input=>({changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))});
 await f.send();await f.settle();
 assert.equal(f.calls.length,3);
 assert.equal((await f.memory.dream(f.id)).latest.status,'completed');
});

test('a settled investigation stops early without extra searches or retaining raw planner input',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 f.source.workspace.search=async()=>{throw Error('Unexpected lookup');};
 await f.enable();await f.configure();f.add('Review the route');
 f.response=input=>input.questions?{actions:[],findings:[]}:{changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 await f.send();await f.settle();
 const run=(await f.memory.store.read(f.id)).runs[0];
 assert.equal(run.status,'completed');
 assert.equal(run.calls,4);
 const rounds=run.flow.investigation.branches.corroboration.rounds;
 assert.deepEqual(rounds.map(({requests,added})=>({requests,added})),[{requests:0,added:0}]);
 assert.ok(rounds[0].characters>0);
 assert.ok(f.calls.some(c=>c.purpose==='memory.investigate'));
 assert.doesNotMatch(JSON.stringify(run),/localRadius/);
});

test('recoverable retirement remembers the original evidence even after fresh verification',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 const entry={...f.claims[0],importance:'low',volatility:'high',
  evidence:[{...f.claims[0].evidence[0],sourceAt:new Date(day).toISOString()}]};
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,[entry],'history'));
 await f.enable();await f.configure({limits:{}});f.add('Any updates?');
 f.response=input=>({changes:[],checks:input.checks?.map(id=>({id,result:'supported',
  sources:[input.evidence.find(e=>e.targets?.includes(id)).key],usefulness:'recoverable',equivalent:''}))});
 await f.send();await f.settle();
 const data=await f.memory.store.read(f.id);
 assert.equal(data.runs[0].status,'completed');
 assert.deepEqual(data.runs[0].flow.retired,[entry.id]);
 assert.ok(data.rejected.includes(rejection(entry)));
 assert.equal(data.revisions.at(-1).claims.length,0);
});

test('research input follows the three branch routes and limits comparison peers to selected entries',async()=>{
 const {researchInputs}=await import('./investigation.mjs');
 const leads=['flag','old','both','match'].map(id=>({id,kind:'fact',text:id,evidence:['private']}));
 const flow={corroboration:['flag','both'],forgetting:['old','both'],reconcile:['match'],
  matches:[{ids:['match','flag']}],ranking:{pairs:[{id:'old',target:'peer'},{id:'flag',target:'other'}]}};
 const context={hints:new Map([['old','old.js'],['flag','flag.js'],['match','match.js'],['both','shared.js'],['other','private']]),
  state:{notes:[{source:'STATE',text:'current',options:'private'},{source:'DECISIONS',text:'changed note'}],delta:{summary:'reported'}},
  candidates:[{kind:'decision',text:'new claim',evidence:['private']}]};
 const route=(branch,ids)=>researchInputs(branch,leads.filter(c=>ids.includes(c.id)),flow,context);
 const inputs=route('corroboration',flow.corroboration);
 assert.deepEqual(inputs.corroboration,{needsReview:['Q1','Q2']});
 assert.deepEqual(inputs.projectAgent,[{check:'Q1',hint:'flag.js'},{check:'Q2',hint:'shared.js'}]);
 assert.deepEqual(route('forgetting',flow.forgetting).projectAgent,[{check:'Q1',hint:'old.js'},{check:'Q2',hint:'shared.js'}]);
 assert.deepEqual(route('reconciliation',flow.reconcile).projectAgent,[{check:'Q1',hint:'match.js'}]);
 assert.equal(inputs.forgetting,undefined);
 assert.deepEqual(route('forgetting',flow.forgetting).forgetting,{olderEntries:['Q1','Q2']});
 assert.deepEqual(route('reconciliation',flow.reconcile).reconciliation,{consolidation:[{claim:'C1',matches:['Q1']}]});
 assert.equal(inputs.currentState.extraction.overview.summary,'reported');
 assert.equal(inputs.currentState.extraction.claims[0].text,'new claim');
 assert.deepEqual(inputs.currentState.workingNotes.map(n=>n.text),['current','changed note']);
 assert.doesNotMatch(JSON.stringify(inputs),/private/);
});

test('a research agent can follow a listing with a focused read and stops at the selected depth',async t=>{
 const f=await withFiles(t);f.source.staged=true;
 const actions=[];
 f.source.workspace.search=async ([q])=>{
  actions.push(q.tool);
  if(q.tool==='find')return {files:[],listings:[{id:q.id,term:q.term,names:['src/sim.py']}]};
  return {files:[{path:q.term,start:q.start,end:q.start+3,targets:[q.id],kind:'code',root:f.root}]};
 };
 await f.flow.configureFiles(f.source,{key:f.root,provider:'fixture',enabled:true,scheduleVersion:null,depth:2});
 await f.configure();f.add('New message');
 f.response=input=>{
  if(input.questions){
   const path=input.history.at(-1)?.listings[0].names[0];
   return {actions:[{check:input.questions[0].check,tool:path?'read':'find',term:path||'sim',start:21}],findings:[]};
  }
  return {changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 };
 await f.send();await f.settle();
 const run=(await f.memory.store.read(f.id)).runs[0];
 assert.equal(run.status,'completed');
 assert.deepEqual(actions,['find','read']);
 assert.equal(run.flow.investigation.files.at(-1).path,'src/sim.py');
 assert.equal(run.flow.investigation.files.at(-1).start,21);
 assert.equal(run.calls,5);
});

test('stop targets only the active dream and releases a manual or automatic boundary even if the model ignores cancellation',async t=>{
 for(const mode of ['manual','automatic']){
  const f=await setup(t);
  f.source.staged=true;
  await f.configure({mode});
  const gate=Promise.withResolvers();
  f.hold=gate.promise;
  f.add('Review. '.repeat(1600));
  const ticking=mode==='automatic'?f.tick(day):f.send();
  try{
   for(let n=0;n<100&&!f.calls.length;n++)await new Promise(resolve=>setTimeout(resolve,5));
   const live=await f.memory.dream(f.id);
   assert.equal(live.latest.status,'running');
   assert.throws(()=>f.flow.stopRun(f.id,'old-run'),/changed/);
   assert.equal(f.calls[0].signal.aborted,false);
   f.flow.stopRun(f.id,live.latest.id);
   assert.equal(f.calls[0].signal.aborted,true);
   await ticking;await f.settle();
   const local=await f.scheduler.local.read(f.id);
   assert.equal(local.schedule.inFlight,undefined);
   assert.equal(local.schedule.from.bytes,100);
   assert.equal(local.schedule.mode,mode);
   assert.equal(f.synced,undefined);
   assert.equal((await f.memory.dream(f.id)).latest.status,'canceled');
   assert.ok((await f.flow.details(f.source)).key);
  }finally{gate.resolve();}
 }
});
test('legacy manual source failure can replan the same unread range without clearing the checkpoint',async t=>{
 const f=await setup(t);
 await f.configure();f.add('First');
 await f.send();await f.settle();
 const local=await f.scheduler.local.read(f.id);
 f.add('Second');
 const old=await f.memory.store.read(f.id);
 await f.memory.store.change(f.id,old.version,d=>{
  d.runs.unshift({...d.runs[0],id:randomUUID(),status:'failed',reason:'source'});
 });
 await f.scheduler.local.change(f.id,local.version,v=>{v.schedule.inFlight=true;});
 assert.equal((await f.flow.details(f.source)).inputs.messages,1);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,101);
 await f.send();await f.settle();
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,102);
});

async function overlappingResearch(t){
 const f=await withFiles(t);
 f.source.staged=true;
 const first=f.claims[0];
 first.evidence[0].sourceAt=new Date(day).toISOString();
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,[first],'dated'));
 f.source.workspace.search=async requests=>({files:requests.map(({id,term})=>({
  path:term+'.js',kind:'code',start:3,end:8,targets:[id],root:f.root
 }))});
 const read=f.source.evidence;
 f.source.evidence=async opts=>{
  const path=opts.range?.file?.path;
  if(!path)return read(opts);
  return {rows:[{id:path,role:'repository',text:path+' routing policy'}]};
 };
 await f.enable();await f.configure({limits:{}});
 f.add(first.text);
 return f;
}

test('each research node follows its own leads for the same memory and the assessor receives every finding once',async t=>{
 const f=await overlappingResearch(t);
 const purposes=['corroboration','forgetting','incoming'];
 let consultations=0;
 f.source.consult=async()=>{consultations++;return 'Q1: harvestPaths';};
 const observed=[];
 let reviewed,compared;
 f.response=input=>{
  if(input.questions){
   const {branch,history}=input;
   observed.push(input);
   if(!history.length)return {actions:[{check:'Q1',term:branch,tool:'search',start:1}]};
   return {actions:[],findings:[{check:'Q1',summary:branch+' observation',refs:['E1','E2']}]};
  }
  if(!input.candidates)return {changes:[{kind:'fact',text:f.claims[0].text+' in the current release',sources:['S1']}]};
  if(input.checks)reviewed=input;else compared=input;
  return {changes:[],links:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 };
 assert.equal((await f.flow.details(f.source)).nextRun.maxCalls,38);
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed');
 assert.equal(latest.calls,9);
 assert.deepEqual(reviewed.checks,['M1']);
 assert.equal(reviewed.evidence.filter(e=>e.targets).length,3);
 assert.equal(compared.evidence.filter(e=>e.targets).length,2);
 assert.equal(latest.flow.investigation.files.length,4);
 assert.equal(latest.flow.investigation.findings,3);
 assert.equal(consultations,1);
 assert.doesNotMatch(JSON.stringify([latest,reviewed]),/harvestPaths/);
 assert.doesNotMatch(JSON.stringify(latest),/ observation|routing policy/);
 for(const purpose of purposes){
  const turns=observed.filter(x=>x.branch===purpose);
  assert.equal(turns.length,2);
  const turn=turns[1];
  assert.deepEqual(purposes.filter(k=>k in turn),[purpose]);
  for(const request of turns)assert.deepEqual(request.projectAgent,[{check:'Q1',hint:'harvestPaths'}]);
  assert.equal(latest.flow.investigation.branches[purpose].hints,1);
  assert.deepEqual(turn.currentState.workspace.map(e=>e.text),['harvest.py routing policy',purpose+'.js routing policy']);
  assert.deepEqual(turn.history.map(h=>h.actions[0].term),[purpose]);
  const assessment=purpose==='incoming'?compared:reviewed;
  const result=assessment.research.find(r=>r.branch===purpose);
  assert.deepEqual(result.refs.map(ref=>assessment.evidence.find(e=>e.key===ref).text),turn.currentState.workspace.map(e=>e.text));
  assert.equal(latest.flow.investigation.branches[purpose].status,'done');
 }
});

test('a project agent hint reaches Forgetting after a missed scan but cannot be cited as proof',async t=>{
 const f=await overlappingResearch(t);
 f.source.consult=async()=> 'Q1: newRouting.js';
 f.source.workspace.investigate=async()=>({status:'none',scanned:1,files:[]});
 let branch,assessment;
 f.response=input=>{
  if(input.questions){
   if(input.branch==='forgetting')branch=input;
   return {actions:[],findings:[{check:'Q1',summary:'Obsolete routing',refs:['Q1']}]};
  }
  if(!input.candidates)return {changes:[]};
  assessment=input;
  return {changes:[],links:[],checks:input.checks.map(id=>({id,result:'contradicted',sources:[],usefulness:'retire'}))};
 };
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed');
 assert.deepEqual(branch.projectAgent,[{check:'Q1',hint:'newRouting.js'}]);
 assert.deepEqual(branch.currentState.workspace,[]);
 assert.equal(latest.flow.investigation.branches.forgetting.hints,1);
 assert.equal(latest.flow.investigation.findings,0);
 assert.equal(latest.flow.outcomes[0].result,'unresolved');
 assert.deepEqual(latest.flow.retired,[]);
 assert.doesNotMatch(JSON.stringify([latest,assessment]),/newRouting|Obsolete routing/);
});

test('stopping concurrent research keeps prior guidance and checkpoints and replans all unread chat',async t=>{
 const f=await overlappingResearch(t);
 const gate=Promise.withResolvers();
 const original=f.memory.generation.generateText;
 const paused=[];
 f.memory.generation.generateText=async request=>{
  if(request.purpose==='memory.investigate'){
   paused.push(request);
   await gate.promise;
   return {text:JSON.stringify({actions:[],findings:[]})};
  }
  return original(request);
 };
 f.response=input=>({changes:[{kind:'fact',text:f.claims[0].text+' in the current release',sources:['S1']}]});
 const before=await f.memory.store.read(f.id),local=await f.scheduler.local.read(f.id);
 try{
  await f.send();
  for(let i=0;i<200&&paused.length<3;i++)await new Promise(resolve=>setTimeout(resolve,5));
  const {latest}=await f.memory.dream(f.id);
  assert.equal(paused.length,3);
  assert.equal(latest.flow.phase,'researching');
  f.add('Additional message during research.');
  f.flow.stopRun(f.id,latest.id);
  assert.ok(paused.every(r=>r.signal.aborted));
  await f.settle();
  const saved=await f.memory.store.read(f.id),after=await f.scheduler.local.read(f.id);
  assert.equal(saved.runs[0].status,'canceled');
  for(const key of ['cursor','revisions','rejected','stage','pending','retry'])assert.deepEqual(saved[key],before[key]);
  for(const key of ['schedule','checkpoint','projection'])assert.deepEqual(after[key],local[key]);
  assert.equal(f.synced,undefined);
  f.add('Additional message after Stop.');
  assert.equal((await f.flow.details(f.source)).inputs.messages,3);
 }finally{gate.resolve();f.memory.generation.generateText=original;}
 const index=f.calls.length;
 f.response=input=>input.questions?{actions:[],findings:[]}:{changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 await f.send();await f.settle();
 assert.deepEqual(JSON.parse(f.calls[index].input).evidence.map(e=>e.text),f.rows.map(r=>r.text));
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed');
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,103);
 assert.ok((await f.flow.details(f.source)).empty);
});

async function savedFixture(t,texts,{approved=false,limits={},kind='decision'}={}){
 const f=await setup(t);
 f.source.staged=true;
 const at=new Date(f.now-day).toISOString();
 const entries=texts.map((text,i)=>claim(kind,text,'inferred',[{role:'user',key:'old@'+i,revision:'old'+i,sourceAt:at}]));
 if(approved)entries[0].approvedAt=at;
 await f.memory.store.change(f.id,null,d=>revise(d,entries,'setup'));
 await f.configure({limits});
 f.entries=entries;
 f.play=async (text='An unrelated message')=>{
  f.add(text);
  await f.send();await f.settle();
  return f.memory.store.read(f.id);
 };
 return f;
}
const relationships=(input,relation)=>({relationships:input.pairs.map(({id})=>({pair:id,relation}))});
const savedDecisions=(input,result,source='')=>({decisions:input.pairs.map(({id})=>({pair:id,result,source}))});
const opposing=['Enable automatic warehouse delivery.','Disable automatic warehouse delivery.'];

test('economy model finds opposite saved guidance without keywords, vectors, age, flags or new claims',async t=>{
 const f=await savedFixture(t,['Require manual tax collection.','税款必须自动收取。','Do not send this entry.']);
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>{d.priorIds=f.entries.slice(0,2).map(c=>c.id);});
 f.memory.rankingModel=async ()=>'economy';
 f.response=input=>input.memories?{matches:[],pairs:[],conflicts:[{entry:'M2',peer:'M1'},{entry:'M1',peer:'M2'}]}:{changes:[]};
 f.reconcile=input=>savedDecisions(input,'conflict');
 const data=await f.play(),run=data.runs[0],flow=run.flow;
 assert.equal(run.status,'completed');
 assert.deepEqual(flow.review,[]);assert.deepEqual(flow.older,[]);
 assert.equal(flow.extracted,0);
 assert.equal(flow.saved.lexical,0);assert.equal(flow.saved.vector,0);
 assert.equal(flow.saved.ranked,1);assert.equal(flow.saved.checked,1);
 assert.equal(flow.saved.pairs[0].result,'conflict');
 assert.equal(data.revisions.at(-1).claims.filter(c=>c.needsOwner).length,2);
 const rank=f.calls.find(r=>r.purpose==='memory.rank');
 assert.equal(rank.model,'economy');assert.equal(JSON.parse(rank.input).memories.length,2);
 assert.match(rank.instructions,/potential conflicts/);
 const check=f.calls.find(r=>r.purpose==='memory.reconcile');
 assert.equal(check.model,'a');assert.equal(check.agentPolicy.toolAccess,'none');
 assert.ok(!f.calls.some(c=>c.input.includes(f.entries[2].text)||c.input.includes(f.entries[0].id)));
});

for(const blocked of ['extract','peers'])test('independent searches with a delayed '+blocked,async t=>{
 const f=await savedFixture(t,opposing);
 f.memory.rankingModel=async()=>'economy';
 const hold=Promise.withResolvers(),generate=f.memory.generation.generateText;
 f.memory.generation.generateText=async request=>{
  const input=JSON.parse(request.input);
  if(blocked==='peers'?request.jsonSchema?.properties?.conflicts:!input.memories&&!input.candidates)await hold.promise;
  return generate(request);
 };
 f.response=input=>input.memories?(input.claims?{matches:[{claim:'C1',related:[]}]}:{pairs:[],conflicts:[]}):
  !input.candidates?{changes:[{kind:'decision',text:'Keep the castle.',sources:['S1']}]}:
  {changes:[],links:input.candidates.map(()=>({candidate:'C1',action:'add'})),checks:[]};
 f.add('Keep the castle.');await f.send();
 try{
  const target=blocked==='peers'?'merge':'peers';
  let live;
  for(let i=0;i<150;i++){
   live=(await f.memory.dream(f.id)).latest;
   if(live?.nodes?.[target]==='done')break;
   await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(live.nodes[blocked],'running');
  assert.equal(live.nodes[target],'done');
  assert.equal(live.nodes[blocked==='peers'?'existing':'search'],'waiting');
  assert.equal(live.nodes.result,'waiting');
 }finally{hold.resolve();await f.settle();}
 assert.equal((await f.memory.dream(f.id)).latest.status,'completed');
});

test('exclusions survive unrelated edits, expire on member changes and yield to fresh conflict nominations',async t=>{
 const f=await savedFixture(t,opposing);
 f.memory.rankingModel=async()=>'economy';
 let nominate=false;
 f.response=input=>input.checks?{changes:[],checks:input.checks.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))}:input.memories?{pairs:[],conflicts:nominate?[{entry:'M1',peer:'M2'}]:[]}:{changes:[]};
 const data=await f.play();
 assert.equal(data.runs[0].flow.saved.screened,1);
 assert.equal((await f.memory.dream(f.id)).latest.flow.saved.exclusions,undefined);
 const extra=claim('fact','A castle sits on the hill.','inferred',[{role:'user',key:'extra',revision:'extra',sourceAt:new Date(f.now).toISOString()}]);
 const entries=[...f.entries,extra];
 await f.memory.store.change(f.id,data.version,d=>revise(d,entries,'add'));
 f.now+=1000;
 const next=await f.play('Second message');
 assert.equal(next.runs[0].flow.saved.reused,1);
 assert.equal(next.runs[0].flow.saved.screened,0);
 entries[0]={...entries[0],text:'Enable automatic warehouse delivery in winter.'};
 await f.memory.store.change(f.id,next.version,d=>revise(d,entries,'edit'));
 f.now+=1000;
 const changed=await f.play('Third message');
 assert.equal(changed.runs[0].status,'completed');
 assert.equal(changed.runs[0].flow.saved.screened,1);
 nominate=true;
 f.reconcile=input=>savedDecisions(input,'conflict');
 f.now+=1000;
 const last=await f.play('Another message');
 assert.equal(last.runs[0].flow.saved.checked,1);
 assert.equal(last.runs[0].flow.saved.reused,0);
});

test('screening keeps compatible saved pairs unchanged and reuses identical exclusions',async t=>{
 const f=await savedFixture(t,opposing);
 const data=await f.play(),s=data.runs[0].flow.saved;
 assert.equal(s.lexical,1);assert.equal(s.screened,1);assert.equal(s.selected,0);
 f.now+=1000;
 const next=await f.play('Different chat');
 assert.equal(next.runs[0].flow.saved.reused,1);
 assert.equal(next.runs[0].flow.saved.screened,0);
 assert.deepEqual(next.revisions.at(-1).claims,f.entries);
});

for(const approved of [false,true])test('fresh, explicit saved-pair correction protects approved entries • approved '+approved,async t=>{
 const f=await savedFixture(t,opposing,{approved});
 f.reconcile=input=>input.messages?savedDecisions(input,input.memories[0].text===opposing[1]?'left':'right','U1'):{possible:['P1']};
 const data=await f.play('Correction. Disable automatic warehouse delivery from now on.');
 const run=data.runs[0],pair=run.flow.saved.pairs[0],claims=data.revisions.at(-1).claims;
 assert.equal(run.status,'completed');
 assert.equal(pair.result,approved?'conflict':'superseded');
 if(approved){
  assert.deepEqual(claims[0],f.entries[0]);assert.equal(claims[1].needsOwner,true);
 }else{
  assert.equal(pair.superseded,f.entries[0].id);
  assert.equal(claims.length,1);assert.equal(claims[0].id,f.entries[1].id);
  assert.equal(claims[0].evidence.length,2);assert.ok(data.rejected.includes(rejection(f.entries[0])));
  assert.equal(pair.updated,true);
 }
});

test('invalid saved-pair citation leaves the ledger and unread checkpoint intact',async t=>{
 const f=await savedFixture(t,opposing);
 f.reconcile=input=>input.messages?savedDecisions(input,'right','U9'):{possible:['P1']};
 const data=await f.play();
 assert.equal(data.runs[0].status,'failed');
 assert.deepEqual(data.revisions.at(-1).claims,f.entries);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
});

test('saved pair limits rotate deferred comparisons independently from new claims',async t=>{
 const f=await savedFixture(t,[...opposing,'Allow optional automatic warehouse delivery.'],{limits:{saved:1}});
 f.reconcile=input=>input.messages?savedDecisions(input,'uncertain'):{possible:input.pairs.map(p=>p.id)};
 const first=(await f.play()).runs[0].flow.saved;
 assert.equal(first.checked,1);assert.equal(first.pairs.length,3);
 f.now+=1000;
 const second=(await f.play('next')).runs[0].flow.saved;
 assert.equal(second.checked,1);
 const key=p=>p.id+'|'+p.target;
 assert.notEqual(key(first.pairs[0]),key(second.pairs[0]));
});

test('saved-pair research receives both sides and only its targeted hints and findings',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 const entries=opposing.map((text,i)=>claim('decision',text,'inferred',[{role:'user',key:'note@'+i,revision:'note'+i,sourceAt:new Date(f.now-day).toISOString()}]));
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,entries,'setup'));
 f.source.workspace.search=async()=>({files:[]});
 f.source.consult=async()=> 'Q2: lookForDepotPolicy';
 await f.enable();await f.configure({limits:{}});
 let turn,assessment;
 f.response=input=>{
  if(input.questions){
   turn=input;
   return {actions:[],findings:[{check:'Q2',summary:'Check the delivery radius',refs:['E1']}]};
  }
  return {changes:[]};
 };
 f.reconcile=input=>{
  if(!input.messages)return {possible:['P1']};
  assessment=input;
  return savedDecisions(input,'uncertain');
 };
 f.add('Unrelated change');
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed');
 assert.equal(turn.branch,'saved');
 const order=f.calls.map(r=>r.jsonSchema?.properties?.relationships?'classify':r.purpose);
 const investigate=order.indexOf('memory.investigate'),recheck=order.lastIndexOf('memory.investigate');
 assert.ok(investigate>=0&&investigate<order.indexOf('classify'));
 assert.ok(order.indexOf('classify')<recheck&&recheck<order.indexOf('memory.reconcile'));
 const classifier=JSON.parse(f.calls[order.indexOf('classify')].input);
 assert.equal(classifier.workspace[0].text,f.text);
 assert.equal(classifier.findings[0].summary,'Check the delivery radius');
 assert.deepEqual(classifier.findings[0].refs,['F1']);
 assert.equal(JSON.parse(f.calls[investigate].input).branch,'consolidation');
 assert.equal(turn.questions.length,2);
 assert.deepEqual(latest.consultationRoute,[['existing','agent'],['agent','saved']]);
 assert.deepEqual(latest.flow.questionSources,[['existing'],['existing']]);
 assert.deepEqual(turn.saved.pairs[0].sort(),['Q1','Q2']);
 assert.deepEqual(turn.projectAgent,[{check:'Q2',hint:'lookForDepotPolicy'}]);
 assert.deepEqual(Object.keys(latest.flow.investigation.branches),['consolidation','saved']);
 assert.equal(assessment.currentState.workspace.length,1);
 assert.equal(assessment.currentState.research.length,1);
 assert.deepEqual(assessment.currentState.research[0].refs,['F1']);
 assert.equal(assessment.currentState.workspace[0].text,f.text);
 assert.doesNotMatch(JSON.stringify([latest,assessment]),/lookForDepotPolicy/);
 assert.doesNotMatch(JSON.stringify(latest),/delivery radius|localRadius/);
});

test('replay restores the pre-correction pair and its rejection history before reevaluation',async t=>{
 const f=await savedFixture(t,opposing);
 f.reconcile=input=>input.messages?savedDecisions(input,'left','U1'):{possible:['P1']};
 const data=await f.play('The first policy is final.');
 assert.equal(data.revisions.at(-1).claims.length,1);
 const {key}=await f.flow.previewOnce(f.source,true);
 f.reconcile=input=>input.messages?savedDecisions(input,'compatible'):{possible:['P1']};
 await f.flow.dispatch(f.source,{key,rerun:true});await f.settle();
 const next=await f.memory.store.read(f.id);
 assert.equal(next.runs[0].status,'completed');
 assert.equal(next.runs[0].flow.saved.checked,1);
 assert.deepEqual(next.revisions.at(-1).claims,f.entries);
 assert.deepEqual(next.rejected,[]);
});

test('stopping saved reconciliation ignores a late decision and keeps the same batch unread',async t=>{
 const f=await savedFixture(t,opposing);
 const gate=Promise.withResolvers(),entered=Promise.withResolvers();
 const generate=f.memory.generation.generateText;
 f.memory.generation.generateText=async request=>{
  if(request.purpose==='memory.reconcile'&&JSON.parse(request.input).messages){
   entered.resolve();
   await gate.promise;
  }
  return generate(request);
 };
 f.reconcile=input=>input.messages?savedDecisions(input,'left','U1'):{possible:['P1']};
 f.add('Change the warehouse policy');
 await f.send();
 try{
  await Promise.race([entered.promise,f.settle()]);
  const {latest}=await f.memory.dream(f.id);
  assert.equal(latest.flow.phase,'reconcilingSaved');
  f.flow.stopRun(f.id,latest.id);
  await f.settle();
  const after=await f.memory.store.read(f.id);
  assert.equal(after.runs[0].status,'canceled');
  assert.deepEqual(after.revisions.at(-1).claims,f.entries);
  assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
 }finally{gate.resolve();}
});

for(const relation of ['duplicate','complementary','separate'])test('existing consolidation handles a recent '+relation+' pair without reconciliation',async t=>{
 const texts=['Check the release build before shipping.',relation==='duplicate'?'Verify the release build before shipping.':'Check the release signature before shipping.'];
 const f=await savedFixture(t,texts);
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>{
  revise(d,f.entries.map(c=>({...c,importance:'medium',volatility:'medium'})),'rate');
 });
 f.memory.rankingModel=async ()=>'economy';
 f.response=input=>input.memories?{matches:[],pairs:[{entry:'M1',peer:'M2'},{entry:'M2',peer:'M1'}],conflicts:[]}:{changes:[]};
 f.write=()=>relation==='complementary'?'Verify build and signature before shipping.':'Verify the build before release.';
 f.consolidate=input=>relationships(input,relation);
 const d=await f.play(),run=d.runs[0],flow=run.flow;
 assert.equal(run.status,'completed');
 assert.deepEqual(flow.older,[]);
 assert.deepEqual(flow.review,[]);
 assert.equal(flow.saved.candidates.length,1);
 assert.equal(flow.saved.candidates[0].relation,relation);
 assert.equal(flow.saved.selected,0);
 assert.ok(!f.calls.some(r=>r.purpose==='memory.reconcile'));
 assert.equal(f.calls.filter(r=>r.jsonSchema?.properties?.relationships).length,1);
 const claims=d.revisions.at(-1).claims;
 if(relation==='separate')assert.equal(claims.length,2);
 else{
  assert.equal(claims.length,1);assert.equal(claims[0].evidence.length,2);
  assert.equal(claims[0].text,f.write());
 }
});

test('checks in both discovery queues can nominate the same missed pair for one investigation',async t=>{
 const f=await savedFixture(t,['Enable collection at the warehouse.','严禁粮仓主动取货。']);
 const at=new Date(f.now-day*120).toISOString();
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>{
  revise(d,f.entries.map(c=>({...c,kind:'procedure',evidence:c.evidence.map(e=>({...e,role:'assistant',sourceAt:at}))})),'update');
 });
 let assessment;
 f.response=input=>({changes:[],checks:input.checks?.map((id,i)=>({id,result:'unresolved',sources:[],usefulness:'keep',related:input.checks[1-i]}))});
 f.consolidate=input=>{assessment=input;return relationships(input,'conflict');};
 f.reconcile=input=>savedDecisions(input,'conflict');
 const d=await f.play(),run=d.runs[0];
 assert.equal(run.status,'completed');
 assert.equal(run.flow.saved.total,0);
 assert.equal(assessment.pairs.length,1);
 assert.equal(assessment.checks.length,2);
 assert.ok(assessment.checks.every(c=>c.corroboration&&c.forgetting));
 assert.equal(run.flow.saved.checked,1);
 assert.equal(run.flow.saved.pairs[0].result,'conflict');
 const calls=f.calls.map(r=>r.jsonSchema?.properties?.relationships?'classify':r.purpose);
 assert.deepEqual(calls,['memory.consolidate','memory.consolidate','classify','memory.reconcile']);
});

test('cross-session high importance merges need no ranker or shared citation and retain every source',async t=>{
 const texts=['Check warehouse inventory at departure.','Check warehouse inventory in transit.','Check warehouse inventory on arrival.'];
 const f=await savedFixture(t,texts);
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>{
  revise(d,f.entries.map(c=>({...c,importance:'high'})),'rate');
 });
 f.reconcile=input=>({possible:input.pairs.map(p=>p.id)});
 f.write=({originals})=>{
  assert.deepEqual(new Set(originals),new Set(texts));
  return 'Check warehouse inventory at departure, in transit and upon arrival.';
 };
 f.consolidate=input=>relationships(input,'complementary');
 const d=await f.play(),run=d.runs[0],claims=d.revisions.at(-1).claims;
 assert.equal(run.status,'completed');
 assert.equal(run.flow.saved.candidates.length,3);
 assert.ok(run.flow.saved.candidates.every(p=>p.joined&&!p.held));
 assert.equal(claims.length,1);
 assert.equal(run.flow.combined.length,3);
 assert.ok(run.flow.combined.every(x=>x.target===claims[0].id));
 assert.equal(claims[0].evidence.length,3);
 assert.equal(claims[0].text,f.write({originals:texts}));
 assert.equal(claims[0].importance,'high');
 assert.equal(f.calls.filter(c=>c.jsonSchema.properties.summaries).length,2);
 assert.doesNotMatch(JSON.stringify(run.flow),/Check warehouse/);
});

test('overlapping merges do not pull independent memories into one entry',async t=>{
 const f=await savedFixture(t,['Review warehouse inventory.','Review warehouse inventory for grain.','Review warehouse inventory for timber.']);
 f.reconcile=input=>({possible:input.pairs.map(p=>p.id)});
 f.write=()=> 'Check warehouse inventory for those goods.';
 f.consolidate=input=>({relationships:input.pairs.map(({id},i)=>({pair:id,relation:i?'complementary':'separate'}))});
 const d=await f.play(),flow=d.runs[0].flow;
 assert.equal(flow.combined.length,2);
 assert.ok(flow.saved.candidates.some(p=>p.held==='independent'));
 assert.equal(d.revisions.at(-1).claims.length,2);
});

test('an unknown consolidation pair cannot select a reconciliation target or publish changes',async t=>{
 const f=await savedFixture(t,opposing);
 f.reconcile=()=>({possible:['P1']});
 f.consolidate=()=>({relationships:[{pair:'P9',relation:'duplicate'}]});
 const data=await f.play();
 assert.equal(data.runs[0].status,'failed');
 assert.equal(f.calls.some(c=>c.purpose==='memory.reconcile'),false);
 assert.deepEqual(data.revisions.at(-1).claims,f.entries);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
});

test('consolidation records why a duplicate with approved guidance was kept separate',async t=>{
 const f=await savedFixture(t,['Check the release build before shipping.','Verify the release build before shipping.'],{approved:true});
 f.memory.rankingModel=async ()=>'economy';
 f.response=input=>input.memories?{matches:[],pairs:[{entry:'M1',peer:'M2'}],conflicts:[]}:{changes:[]};
 f.consolidate=input=>relationships(input,'duplicate');
 const d=await f.play();
 assert.equal(d.runs[0].status,'completed');
 assert.equal(d.runs[0].flow.saved.candidates[0].held,'protected');
 assert.equal(d.revisions.at(-1).claims.length,2);
 assert.ok(!f.calls.some(r=>r.purpose==='memory.reconcile'));
});

test('editing a paused rule saves its type and calendar without running or moving the chat boundary',async t=>{
 const f=await setup(t);
 f.now=new Date(2026,11,25,10).getTime(); // Friday
 await f.configure({mode:'automatic'});
 f.add('x'.repeat(12000));
 const calendar={time:'10:00',days:[0,6]};
 for(const scheduleType of ['automatic','scheduled','delayed']){
  await f.configure({mode:'manual',scheduleType,calendar});
  const paused=await f.flow.details(f.source);
  assert.equal(paused.mode,'manual');
  assert.equal(paused.paused.mode,scheduleType);
  assert.deepEqual(paused.paused.calendar,scheduleType==='automatic'?undefined:calendar);
  assert.equal(paused.nextSlot,undefined);
  assert.equal(paused.calendar,undefined);
  assert.equal(paused.pressure.percent,100);
 }
 await f.tick(day+600000); // Saturday's check passed while switched off.
 assert.equal(f.calls.length,0);
 const {paused,pressure}=await f.flow.details(f.source);
 assert.equal(pressure.percent,100);
 await f.configure(paused);
 const active=await f.flow.details(f.source);
 assert.equal(active.paused,undefined);
 assert.equal(active.nextSlot,new Date(2026,11,27,10).getTime());
 await f.tick(600000);
 assert.equal(f.calls.length,0);
 await f.tick(active.nextSlot-f.now);
 assert.equal(f.calls.length,1);
 assert.equal((await f.memory.dream(f.id)).latest.flow.trigger,'delayed');
});

test('paused schedules validate their rules and cannot activate an expired date',async t=>{
 const f=await setup(t);
 f.now=new Date(2026,11,25,10).getTime();
 await assert.rejects(f.configure({scheduleType:'bad'}),/schedule type/);
 await assert.rejects(f.configure({scheduleType:'scheduled',calendar:{time:'27:00'}}),/local time/);
 const calendar={time:'11:00',date:'2026-12-25'};
 await f.configure({mode:'scheduled',calendar});
 await f.configure({mode:'manual',scheduleType:'scheduled',calendar});
 await f.tick(day);
 const {paused}=await f.flow.details(f.source);
 await assert.rejects(f.configure(paused),/future date/);
 assert.equal((await f.flow.details(f.source)).mode,'manual');
 assert.equal(f.calls.length,0);
});

test('delayed readiness waits for the weekend and carries unread chat over a missed threshold',async t=>{
 const f=await setup(t);
 f.now=new Date(2026,11,25,10).getTime(); // Friday
 await f.configure({mode:'delayed',calendar:{time:'10:00',days:[6,0]},threshold:'early'});
 f.add('x'.repeat(5000));
 const first=await f.flow.details(f.source);
 assert.equal(first.nextSlot,f.now+day);
 await f.tick(day);
 assert.equal(f.calls.length,0);
 assert.equal((await f.flow.details(f.source)).nextSlot,f.now+day);
 f.add('y'.repeat(1000));
 await f.tick(day-600000);
 assert.equal(f.calls.length,0);
 await f.tick(600000);
 assert.equal(f.calls.length,1);
 const report=await f.memory.dream(f.id);
 assert.equal(report.latest.flow.trigger,'delayed');
 assert.deepEqual(report.latest.ports,['schedule']);
 assert.equal(report.latest.flow.messages,2);
 assert.equal((await f.flow.details(f.source)).nextSlot,f.now+6*day);
 f.add('z'.repeat(6500));
 await f.tick(day);
 assert.equal(f.calls.length,1);
 await f.send();await f.settle();
 assert.equal(f.calls.length,2);
 assert.equal((await f.flow.details(f.source)).nextSlot,f.now+5*day);
 await f.tick(5*day);
 assert.equal(f.calls.length,2);
});

test('calendar watches roll over at local midnight without reloading for each minute',async t=>{
 const f=await setup(t);
 f.now=new Date(2026,11,25,21).getTime();
 await f.configure({mode:'scheduled',calendar:{time:'22:00'}});
 const watch=await f.flow.watch(f.source);
 f.now+=60000;
 assert.equal(await f.flow.watch(f.source),watch);
 // The host slept through Friday's check.
 f.now=new Date(2026,11,26,0).getTime();
 assert.notEqual(await f.flow.watch(f.source),watch);
 assert.equal((await f.flow.details(f.source)).nextSlot,new Date(2026,11,26,22).getTime());
 assert.equal(f.calls.length,0);
});

test('delayed readiness retries at ten quiet minutes from the last message without consuming the slot',async t=>{
 const f=await setup(t),minute=60000;
 f.now=new Date(2026,11,25,0,53).getTime();
 await f.configure({mode:'delayed',calendar:{time:'01:00'},threshold:'early'});
 f.add('x'.repeat(6300));
 await f.tick(5*minute);
 assert.equal(f.scheduler.next,f.now+2*minute);
 await f.tick(2*minute);
 assert.equal(f.calls.length,0);
 assert.equal(f.scheduler.next,f.now+3*minute);
 await f.tick(minute);
 f.add('One last message');
 await f.tick(2*minute);
 await f.tick(5*minute);
 assert.equal(f.scheduler.next,f.now+3*minute);
 await f.tick(3*minute-1);
 assert.equal(f.calls.length,0);
 await f.tick(1);
 assert.equal(f.calls.length,1);
 assert.equal((await f.memory.dream(f.id)).latest.flow.messages,2);
 await f.tick(5*minute);
 assert.equal(f.calls.length,1);
});

test('time alone handles a small batch, waits for quiet and AC, and respects an expired one-time date',async t=>{
 const f=await setup(t);
 f.now=new Date(2026,11,25,10).getTime();
 for(const calendar of [{time:'99:00'},{time:'11:00',days:[]},{time:'12:00',days:[7]},{time:'10:00',date:'2026-02-30'},{time:'09:00',date:'2026-12-25'}])
  await assert.rejects(f.configure({mode:'scheduled',calendar}),/time|weekday|date/);
 await f.configure({mode:'scheduled',calendar:{time:'10:05',date:'2026-12-25'}});
 f.add('small update');
 await f.tick(300000);assert.equal(f.calls.length,0);
 f.ac=false;
 await f.tick(300000);assert.equal(f.calls.length,0);
 f.ac=true;
 await f.tick(300000);assert.equal(f.calls.length,1);
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.flow.trigger,'scheduled');
 assert.deepEqual(latest.ports,['schedule']);
 assert.equal((await f.flow.details(f.source)).nextSlot,undefined);
 f.add('second update');await f.tick(2*day);
 assert.equal(f.calls.length,1);
 await f.send();await f.settle();assert.equal(f.calls.length,2);
});

test('a failed scheduled dream leaves the same batch for the next eligible day after dismissal',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 f.now=new Date(2026,11,1,1).getTime();
 await f.configure({mode:'scheduled',calendar:{time:'02:00'}});
 f.add('unchanged batch');
 f.response=()=>{throw Object.assign(Error('private'),{code:'provider-timeout'});};
 await f.tick(3600000);
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'failed');assert.equal(latest.reason,'timeout');
 assert.equal(latest.flow.failedNode,'extract');
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
 assert.equal((await f.flow.details(f.source)).restart,undefined);
 f.response=()=>({changes:[]});
 await f.tick(3600000);
 assert.equal(f.calls.length,1);
 const local=await f.scheduler.local.read(f.id);
 const query={notice:local.dreamNotice.id};
 const info=await f.flow.notice(f.source,query);
 assert.equal(info.action,'resume');
 await f.tick(day-3600000);
 assert.equal(f.calls.length,1);
 await f.flow.notice(f.source,{...query,version:info.version,choice:'dismiss'});
 assert.equal(await f.flow.notice(f.source,query),null);
 await f.tick(300000);
 assert.equal(f.calls.length,2);
 assert.equal((await f.memory.dream(f.id)).latest.status,'completed');
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,101);
});

test('a slow search allows both maintenance researchers to finish before ranking returns',async t=>{
 const f=await overlappingResearch(t);
 const peer=claim('fact','Harvest policy for workshops','inferred',[{role:'user',sourceAt:new Date(f.now).toISOString(),revision:'peer'}]);
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,[f.claims[0],peer],'peer'));
 const hold=Promise.withResolvers(),calls=f.memory.generation.generateText;
 f.memory.rankingModel=async()=>'economy';
 f.memory.generation.generateText=async request=>{
  if(request.model==='economy')await hold.promise;
  return calls(request);
 };
 const seen=new Set();
 f.response=input=>{
  if(input.questions){seen.add(input.branch);return {actions:[],findings:[]};}
  if(input.memories)return {matches:[],pairs:[]};
  if(!input.candidates)return {changes:[{kind:'fact',text:f.claims[0].text,sources:['S1']}]};
  return {changes:[],links:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 };
 await f.send();
 try{
  let live;
  for(let i=0;i<120;i++){
   live=(await f.memory.dream(f.id)).latest;
   if(live?.flow?.outcomes?.length)break;
   await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.deepEqual([...seen].sort(),['corroboration','forgetting']);
  assert.equal(live.nodes.search,'running');
  assert.equal(live.nodes.check,'done');assert.equal(live.nodes.retire,'done');
  assert.equal(live.nodes.existing,'waiting');assert.equal(live.nodes.merge,'waiting');
  assert.equal(live.nodes.result,'waiting');
  assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
 }finally{hold.resolve();await f.settle();}
 assert.equal((await f.memory.dream(f.id)).latest.status,'completed');
});

test('a read failure reports its branch and can be retried from the unchanged manual cursor',async t=>{
 const f=await overlappingResearch(t);
 const initial=await f.memory.store.read(f.id);
 f.source.workspace.search=async()=>{throw Error('private file error');};
 f.response=input=>input.questions?{actions:input.branch==='forgetting'?[{check:'Q1',term:'route',tool:'search',start:1}]:[],findings:[]}:{changes:[]};
 await f.send();await f.settle();
 const report=await f.memory.dream(f.id);
 assert.equal(report.latest.status,'failed');
 assert.equal(report.latest.reason,'research');
 assert.equal(report.latest.flow.failedNode,'retire');
 assert.doesNotMatch(JSON.stringify(report),/private file error/);
 assert.deepEqual((await f.memory.store.read(f.id)).revisions,initial.revisions);
 assert.ok((await f.flow.details(f.source)).key);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
});

test('legacy failed manual reservation recovers across cancellations on the same published revision',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 await f.configure();f.add('published');await f.send();await f.settle();f.add('still unread');
 const local=await f.scheduler.local.read(f.id);
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>{
  d.runs.unshift(...['failed','canceled','canceled','failed'].map(status=>({...d.runs[0],id:randomUUID(),status,reason:'provider'})));
 });
 await f.scheduler.local.change(f.id,local.version,v=>{v.schedule.inFlight=true;});
 assert.equal((await f.flow.details(f.source)).inputs.messages,1);
 await f.configure({mode:'delayed',calendar:{time:'09:00',days:[0,6]}});
 const next=await f.scheduler.local.read(f.id);
 assert.equal(next.schedule.inFlight,undefined);assert.deepEqual(next.schedule.from,local.schedule.from);
 assert.equal((await f.flow.details(f.source)).inputs.messages,1);
});

test('post-commit embedding and project projection run independently with a durable cursor',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 const gate=Promise.withResolvers();
 f.memory.encoders.set('fake',{id:'fake',revision:'1',encode:async texts=>{
  if((await f.memory.store.read(f.id)).runs?.[0]?.status==='completed')await gate.promise;
  return texts.map(()=>({space:'test',vector:[0,1]}));
 }});
 await f.flow.configureIndex(f.source,{scheduleVersion:null,version:null,encoder:'fake',confirm:'fake'});
 await f.configure();f.add('Always verify the deployment.');
 f.response=()=>({changes:[{kind:'decision',text:'Verify deployment before handoff',sources:['S1']}]});
 await f.send();
 try{
  for(let i=0;i<100&&!f.synced;i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(f.synced,true);
  assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,101);
 }finally{gate.resolve();await f.settle();}
 const result=(await f.flow.details(f.source)).indexResult;
 assert.equal(result.indexed,1);
});

test('a shared excerpt changing across branches reports only its safe location',async()=>{
 const {joinEvidence}=await import('./investigation.mjs');
 const range={path:'warehouse.js',start:435,end:447};
 const part=revision=>({files:[{...range,targets:['a'],root:'private',hash:revision}],rows:[{revision,text:'private'}]});
 assert.throws(()=>joinEvidence([part('v1'),part('v2')]),error=>{
  assert.equal(error.code,'excerpt-changed');assert.deepEqual(error.range,range);return true;
 });
});
test('a file changing before assessment refreshes workspace dependents and retains extraction',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 await f.enable();await f.configure();f.add('Review the route');
 const evidence=f.source.evidence;
 let invalid=true;
 f.source.evidence=async opts=>{
  if(opts.range?.file&&invalid){
   invalid=false;
   // Let extraction finish first so the retry can reuse a completed port.
   for(let i=0;i<200&&!f.memory.jobs.get(f.id).candidates;i++)await new Promise(resolve=>setTimeout(resolve,1));
   throw Object.assign(Error('changed'),{code:'excerpt-changed',status:409});
  }
  return evidence(opts);
 };
 f.response=({checks})=>({changes:[],checks:checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))});
 await f.send();await f.settle();
 const r=(await f.memory.store.read(f.id)).runs[0];
 assert.equal(r.status,'completed',JSON.stringify([r.reason,r.flow.failedNode,r.flow.execution]));
 assert.equal(r.flow.retryRange.path,'harvest.py');
 assert.equal(f.calls.filter(c=>JSON.parse(c.input).evidence&&!JSON.parse(c.input).currentState).length,1,JSON.stringify(f.calls.map(c=>Object.keys(JSON.parse(c.input)))));
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,101);
});
test('resume pins the failed batch, checks sources again and leaves late messages unread',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 f.source.consult=async()=>{throw Object.assign(Error('private'),{consultFailure:'timeout'});};
 await f.enable();await f.configure();f.add('Check housing');
 const evidence=f.source.evidence;
 let block=true,assessed=false;
 f.source.evidence=async opts=>{
  if(opts.range?.file&&assessed&&block)throw Object.assign(Error('access'),{status:409});
  return evidence(opts);
 };
 f.response=({checks})=>{
  if(checks)assessed=true;
  return {changes:[],checks:checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 };
 await f.send();await f.settle();
 const draft=(await f.memory.dream(f.id)).latest;
 assert.equal(draft.status,'failed');
 assert.equal(draft.flow.agentFailure,'timeout');
 assert.equal(draft.questions[0].id,'Q1');
 assert.equal(draft.questions[0].text,f.claims.find(c=>c.id===draft.flow.questions[0]).text);
 const {schedule,resume}=await f.scheduler.local.read(f.id);
 assert.equal(schedule.from.bytes,100);
 assert.equal(resume.id,draft.id);
 assert.doesNotMatch(JSON.stringify(resume),/housing|harvest|private/i);
 const first=f.calls.length;
 block=false;
 f.add('Discuss the military');
 const s=await f.flow.details(f.source);
 assert.equal(s.resume?.id,draft.id);
 const start=id=>f.flow.dispatch(f.source,{key:s.key,unreadOnly:true,resume:id});
 await assert.rejects(start('stale'),{status:409});
 await start(draft.id);await f.settle();
 const r=(await f.memory.store.read(f.id)).runs[0];
 assert.equal(r.status,'completed',r.reason);
 assert.equal(r.flow.resumedFrom,draft.id);
 assert.ok(r.flow.reusedCalls>0);
 assert.equal(f.calls.length,first);
 assert.equal(r.calls,0);
 assert.equal(r.flow.messages,1);
 assert.equal(r.flow.queue.remaining,2);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,101);
 const next=await f.flow.details(f.source);
 assert.equal(next.inputs.messages,1);
 assert.equal(next.resume,undefined);
});

test('overlapping saved-pair research joins one consistent workspace after an edit',async t=>{
 const f=await overlappingResearch(t);
 const extra=claim('fact','Harvest routing uses a global radius','inferred',[{role:'user',sourceAt:new Date(f.now).toISOString(),revision:'peer'}]);
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,[f.claims[0],extra],'peer'));
 const read=f.source.evidence;
 let reads=0;
 f.source.evidence=async opts=>{
  if(opts.range?.file?.path!=='warehouse.js')return read(opts);
  const version=++reads<3?'old':'current';
  return {rows:[{id:'warehouse-file',role:'repository',text:'warehouse '+version}]};
 };
 f.response=input=>{
  if(input.questions)return {actions:input.history.length?[]:[{check:'Q1',term:'warehouse',tool:'search',start:1}],findings:[]};
  return {changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 };
 f.reconcile=input=>input.messages?savedDecisions(input,'compatible'):{possible:['P1']};
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed',JSON.stringify([latest.reason,latest.flow.failedNode,latest.flow.execution]));
 assert.equal(latest.flow.retryRange?.path,'warehouse.js',JSON.stringify([reads,latest.flow.saved]));
 assert.equal(latest.flow.saved.checked,1);
 assert.equal(f.calls.filter(c=>c.purpose==='memory.rank').length,1);
 const final=JSON.parse(f.calls.find(c=>c.purpose==='memory.reconcile').input);
 assert.match(JSON.stringify(final),/warehouse current/);
 assert.doesNotMatch(JSON.stringify(final),/warehouse old/);
});
test('old failed runs reuse matching pair decisions without any provider reply cache',async t=>{
 const f=await savedFixture(t,opposing);
 f.reconcile=input=>input.messages?savedDecisions(input,'right','U9'):{possible:['P1']};
 const {runs:[failed]}=await f.play();
 assert.equal(failed.status,'failed');
 f.memory.lastDraft.clear();
 const local=await f.scheduler.local.read(f.id);
 await f.scheduler.local.change(f.id,local.version,d=>{delete d.resume;});
 f.reconcile=input=>savedDecisions(input,'compatible');
 const s=await f.flow.details(f.source);
 assert.deepEqual(s.resume,{id:failed.id,legacy:true});
 await f.flow.dispatch(f.source,{key:s.key,unreadOnly:true,resume:s.resume.id});await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed',latest.reason);
 assert.equal(latest.flow.saved.resumed,1);
 assert.equal(latest.flow.saved.restoredClassifications,1);
 assert.equal(f.calls.filter(c=>c.purpose==='memory.rank').length,1);
 assert.equal(f.calls.filter(c=>c.jsonSchema?.properties?.relationships).length,1);
 assert.equal(f.calls.filter(c=>c.purpose==='memory.reconcile').length,2);
});

test('changed evidence blocks a resume and leaves the start and failed draft intact',async t=>{
 const f=await savedFixture(t,opposing);
 f.reconcile=input=>input.messages?savedDecisions(input,'left','U44'):{possible:['P1']};
 const failed=(await f.play()).runs[0];
 f.rows[0].text='A different first message';
 const {key}=await f.flow.details(f.source),calls=f.calls.length;
 await assert.rejects(f.flow.dispatch(f.source,{key,unreadOnly:true,resume:failed.id}),{status:409});
 assert.equal(f.calls.length,calls);
 const local=await f.scheduler.local.read(f.id);
 assert.equal(local.schedule.from.bytes,100);assert.equal(local.resume.id,failed.id);
 assert.equal((await f.memory.store.read(f.id)).runs[0].id,failed.id);
});

test('one tracked dream reaches the newest chat without a fixed extraction quota',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 await f.configure({limits:{},extractionTokens:100000});
 for(let i=0;i<211;i++)f.add('Housing '+i+' '+'文'.repeat(200));
 f.add('Add military logistics');
 f.response=({evidence})=>({changes:evidence.slice(-10).map(({key,text})=>({
  kind:'decision',text:text.slice(0,32),sources:[key]
 }))});
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed');
 assert.equal(f.calls.length,1);
 assert.equal(JSON.parse(f.calls[0].input).evidence.length,212);
 assert.equal(latest.flow.extracted,10);
 assert.equal(latest.flow.matches.length,10);
 assert.equal((await f.memory.store.read(f.id)).revisions.at(-1).claims.at(-1).text,'Add military logistics');
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,f.bytes);
});

for(const code of ['context-length','output-limit'])test('staged '+code+' splits only extraction, then joins once for search and maintenance',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 let consultations=0,checks=0;
 const attempts=[];
 f.source.consult=async()=>{consultations++;return 'Q1: inspect HarvestRoute';};
 await f.enable();await f.configure();
 for(let i=1;i<=4;i++)f.add('Harvest routing decision '+i);
 f.response=input=>{
  if(!input.candidates){
   attempts.push(input.evidence.length);
   if(input.evidence.length>2)throw Object.assign(Error('Size'),{code});
   const row=input.evidence.at(-1);
   return {changes:[{kind:'decision',text:row.text,sources:[row.key]}]};
  }
  if(input.checks)checks++;
  return {changes:[],links:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 };
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed');
 assert.deepEqual(attempts,[4,2,2]);
 assert.equal(latest.flow.extraction.done,2);
 assert.equal(latest.flow.matches.length,2);
 assert.equal(checks,1);
 assert.equal(consultations,1);
 const saved=(await f.memory.store.read(f.id)).revisions.at(-1).claims.slice(-2);
 assert.deepEqual(saved.map(c=>c.text),['Harvest routing decision 2','Harvest routing decision 4']);
 assert.deepEqual(saved.map(c=>c.evidence[0].key),['delta-102@0','delta-104@0']);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,f.bytes);
});

test('resume uses the same split requests after a later assessment failure',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 await f.configure();
 f.add('Harvest routing east');f.add('Harvest routing west');
 let blocked=true,attempts=0;
 f.response=input=>{
  if(!input.candidates){
   attempts++;
   if(input.evidence.length>1)throw Object.assign(Error(),{status:413});
   return {changes:[]};
  }
  if(blocked)throw Object.assign(Error(),{status:429});
  if(input.evidence.length>1)throw Object.assign(Error(),{code:'context-length'});
  const result=input.evidence[0].text.endsWith('east')?'supported':'contradicted';
  return {changes:[],checks:input.checks.map(id=>({id,result,sources:['S1'],usefulness:'keep'}))};
 };
 await f.send();await f.settle();
 const failed=(await f.memory.dream(f.id)).latest;
 assert.equal(failed.status,'failed');
 assert.equal(attempts,3);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
 blocked=false;
 const {key}=await f.flow.details(f.source);
 await f.flow.dispatch(f.source,{key,unreadOnly:true,resume:failed.id});await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed');
 assert.equal(attempts,3);
 assert.ok(latest.flow.outcomes.length);
 assert.ok(latest.flow.outcomes.every(o=>o.result==='unresolved'&&o.human));
});

test('different cited winners across oversized saved-pair evidence cannot replace a memory',async t=>{
 const f=await savedFixture(t,opposing);
 f.add('Enable automatic warehouse delivery.');
 f.reconcile=input=>{
  if(!input.messages)return {possible:['P1']};
  if(input.messages.length>1)throw Object.assign(Error(),{code:'context-length'});
  return savedDecisions(input,input.messages[0].text.startsWith('Enable')?'left':'right','U1');
 };
 const data=await f.play('Disable automatic warehouse delivery.');
 const run=data.runs[0];
 assert.equal(run.status,'completed');
 assert.equal(run.flow.saved.checked,1);
 assert.equal(run.flow.saved.pairs[0].result,'uncertain');
 assert.equal(data.revisions.at(-1).claims.length,2);
});

test('changing providers after a usage failure keeps 230 unread messages through one successful Dream',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 const old={...f.config,limits:{check:7}};
 await f.flow.setDefaults({...old,defaultsVersion:null});
 const defaults=await f.flow.choices();
 await f.configure({inherit:true,defaultsVersion:defaults.defaultsVersion});
 const read=()=>f.scheduler.local.read(f.id);
 const start=(await read()).schedule.from;
 for(let i=0;i<212;i++)f.add('Housing '+i);
 f.response=()=>{throw Object.assign(Error(),{code:'subscription-limit'});};
 await f.send();await f.settle();
 assert.equal((await f.memory.dream(f.id)).latest.status,'failed');
 const previous=(await read()).resume;
 assert.ok(previous);
 for(let i=0;i<18;i++)f.add('Military '+i);
 const watch=await f.flow.watch(f.source);
 f.memory.provider=async()=>'codex';
 f.memory.generation.models=async()=>({provider:'codex',defaultModel:'other',models:[{id:'other',efforts:['high']}]});
 assert.notEqual(await f.flow.watch(f.source),watch);
 const change=await f.flow.details(f.source);
 assert.deepEqual(change.providerChange,{from:'fixture',to:'codex'});
 assert.ok(!change.key&&!change.restart&&!change.canPreview);
 const settings={provider:'codex',model:'other',limits:{check:7},scheduleVersion:change.version};
 await assert.rejects(f.configure(settings),/Confirm/);
 await assert.rejects(f.configure({...settings,restart:true}),/Confirm/);
 await assert.rejects(f.configure({...settings,switchFrom:'other'}),/Confirm/);
 assert.deepEqual((await read()).schedule.from,start);
 await f.configure({...settings,switchFrom:'fixture'});
 assert.deepEqual((await read()).schedule.from,start);
 assert.equal(f.calls.length,1);
 assert.deepEqual(await f.flow.choices(),defaults);
 const ready=await f.flow.details(f.source);
 assert.ok(ready.key&&!ready.resume&&!ready.providerChange);
 assert.equal(ready.inputs.messages,230);
 assert.equal(ready.nextRun.provider,'codex');
 assert.deepEqual(ready.nextRun.limits,{check:7});
 await assert.rejects(f.flow.dispatch(f.source,{key:ready.key,resume:previous.id}),{status:409});
 f.response=()=>({changes:[]});
 await f.send();await f.settle();
 assert.equal(f.calls.length,2);
 assert.equal(f.calls[1].expectedProvider,'codex');
 const rows=JSON.parse(f.calls[1].input).evidence;
 assert.equal(rows.length,230);
 assert.equal(rows[0].text,'Housing 0');
 assert.equal(rows.at(-1).text,'Military 17');
 assert.equal((await read()).schedule.from.bytes,f.bytes);
 assert.equal((await f.flow.details(f.source)).empty,true);
});

test('switching providers rechecks the pinned conversation and retains calendar and file consent boundaries',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 f.source.boundary=async()=>({identity:'same',bytes:f.bytes,hash:'original'});
 let fingerprint='original';
 f.source.boundaryAt=async bytes=>({identity:'same',bytes,hash:fingerprint});
 const rule={mode:'scheduled',calendar:{time:'22:00',days:[0,6]}};
 await f.enable();await f.configure(rule);
 const read=()=>f.scheduler.local.read(f.id);
 const before=await read();
 f.add('Still unread');
 f.memory.provider=async()=>'codex';
 f.memory.generation.models=async()=>({provider:'codex',models:[],defaultModel:'new'});
 const change={...rule,provider:'codex',model:'new',effort:null,switchFrom:'fixture',scheduleVersion:before.version};
 fingerprint='modified';
 assert.equal((await f.flow.details(f.source)).restart,true);
 await assert.rejects(f.configure(change),{status:409});
 fingerprint='original';
 f.source.identity={stream:'another'};
 assert.equal((await f.flow.details(f.source)).restart,true);
 await assert.rejects(f.configure(change),{status:409});
 assert.deepEqual(await read(),before);
 f.source.identity={stream:'writing'};
 await f.tick(2*day);
 assert.equal(f.calls.length,0);
 await f.configure(change);
 const after=await read();
 assert.deepEqual(after.schedule.from,before.schedule.from);
 assert.deepEqual(after.schedule.calendar,before.schedule.calendar);
 assert.equal(after.schedule.afterSlot,before.schedule.afterSlot);
 assert.equal((await f.flow.details(f.source)).workspace.enabled,false);
 await assert.rejects(f.configure(change),{status:409});
});

for(const replaceRoot of [false,true])test('pin research before extraction and keep live authorization, replace root '+replaceRoot,async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 let pins=0,opens=0,checks=0;
 f.source.workspace.snapshot=async key=>{
  pins++;
  assert.equal(f.calls.length,0);
  const text=f.text;
  return {investigate:f.source.workspace.investigate,reopen:async ref=>{
   opens++;
   assert.equal(ref.root,key);
   return {id:'file-x',role:'repository',text};
  }};
 };
 await f.enable();await f.configure();f.add('Review the route');
 f.response=input=>{
  if(!input.checks){
   f.text='edited during extraction';
   return {changes:[]};
  }
  checks++;
  assert.match(JSON.stringify(input.evidence),/localRadius/);
  if(replaceRoot)f.root='b';
  if(checks===1)f.add('New message during research');
  return {changes:[],checks:input.checks.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 };
 await f.send();await f.settle();
 const run=(await f.memory.store.read(f.id)).runs[0];
 assert.equal(run.status,replaceRoot?'failed':'completed');
 assert.equal(pins,1);assert.equal(checks,1);
 assert.ok(opens>=1);assert.equal(f.reads,0);
 assert.equal(run.flow.retryRange,undefined);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,replaceRoot?100:101);
 assert.doesNotMatch(JSON.stringify(run),/localRadius|edited during extraction/);
});

for(const changed of [false,true])test('the commit checks the pinned chat boundary without re-reading chat or working notes, replaced '+changed,async t=>{
 const f=await setup(t);
 f.source.notes=true;f.source.staged=true;
 f.source.boundary=async()=>({identity:'same',bytes:f.bytes,hash:'stable'});
 f.source.boundaryAt=async bytes=>({identity:'same',bytes,hash:changed?'different':'stable'});
 await f.configure({notes:true});
 f.add('new chat');f.add('before','workspace');
 let reads=0;
 const evidence=f.source.evidence;
 f.source.evidence=async options=>{reads++;return evidence(options);};
 let initial;
 f.response=()=>{
  initial??=reads;
  f.rows[1].text='edited note';
  return {changes:[]};
 };
 await f.send();await f.settle();
 const d=await f.memory.store.read(f.id);
 assert.equal(reads,initial);
 assert.equal(d.runs[0].status,changed?'failed':'completed');
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,changed?100:102);
});

for(const switched of [false,true])for(const corrupt of [false,true])test('failed extraction checkpoint survives a backend restart, provider switch '+switched+', edited draft '+corrupt,async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 await f.configure();f.add('Private original message about harvest');
 let fail=true,extractions=0;
 f.response=input=>{
  if(!input.candidates){
   extractions++;
   return {changes:[{kind:'decision',text:'Preserve the farm route',sources:['S1']}]};
  }
  if(fail)throw Object.assign(Error('fixture'),{status:429});
  return {changes:[],links:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 };
 await f.send();await f.settle();
 const prev=(await f.memory.store.read(f.id)).runs[0];
 assert.equal(prev.status,'failed');
 const saved=await f.scheduler.local.read(f.id);
 assert.equal(saved.resume.extraction.claims[0].text,'Preserve the farm route');
 assert.doesNotMatch(JSON.stringify(saved.resume),/Private original message/);
 assert.doesNotMatch(JSON.stringify(prev),/Preserve the farm route/);
 if(corrupt)await f.scheduler.local.change(f.id,saved.version,v=>{v.resume.extraction.claims[0].text='Tampered';});
 f.memory.lastDraft.clear();
 if(switched){
  f.memory.provider=async()=>'codex';
  f.memory.generation.models=async()=>({provider:'codex',models:[],defaultModel:'new'});
  await f.configure({provider:'codex',model:'new',effort:null,switchFrom:'fixture'});
  const prompt=await f.flow.notice(f.source,{notice:saved.dreamNotice.id});
  assert.equal(prompt.provider,'codex');assert.equal(prompt.action,'resume');
 }
 fail=false;f.add('Later chat');
 const details=await f.flow.details(f.source);
 assert.doesNotMatch(JSON.stringify(details),/Preserve the farm route|Tampered/);
 await f.flow.dispatch(f.source,{key:details.key,unreadOnly:true,resume:prev.id});await f.settle();
 const data=await f.memory.store.read(f.id),run=data.runs[0];
 assert.equal(run.status,'completed',run.reason);
 assert.equal(extractions,corrupt?2:1);
 assert.equal(!!run.flow.extraction.restored,!corrupt);
 assert.ok(data.revisions.at(-1).claims.some(c=>c.text==='Preserve the farm route'));
 const after=await f.scheduler.local.read(f.id);
 assert.equal(after.resume,undefined);assert.equal(after.schedule.from.bytes,101);
});

test('a user-backed decision stays settled after correcting an older design unless a conflict needs the owner',()=>{
 const settled=claim('decision','Eight commoner levels and five gentry levels.','inferred',[{role:'user'}],'old');
 const reported={...settled,id:'assistant',evidence:[{role:'assistant'}]};
 const disputed={...settled,id:'conflict',conflict:true};
 const choice={...settled,id:'choice',needsOwner:true};
 const pool=pools({revisions:[{claims:[settled,reported,disputed,choice]}]},Date.now());
 assert.deepEqual(pool.review.sort(),['assistant','choice']);
 assert.deepEqual(pool.human.sort(),['choice','conflict']);
});

test('partial research is visible without treating a lead as a verdict or a referral',async t=>{
 const f=await withFiles(t);f.source.staged=true;
 f.source.workspace.search=async()=>({files:[]});
 await f.enable();await f.configure();f.add('Review harvest routing.');
 f.response=input=>{
  if(input.questions)return {actions:[],findings:[{check:input.questions[0].check,summary:'Partial evidence only',refs:['E1']}]};
  return {changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',gap:'partial',sources:[],usefulness:'keep',related:''}))};
 };
 await f.send();await f.settle();
 const data=await f.memory.store.read(f.id),run=data.runs[0];
 assert.equal(run.status,'completed');
 assert.ok(run.flow.outcomes.some(o=>o.findings===1&&o.reason==='partial'));
 assert.deepEqual(pools(data,f.now).human,[]);
 assert.deepEqual(data.revisions.at(-1).claims,f.claims);
 assert.doesNotMatch(JSON.stringify(run),/Partial evidence only/);
});

for(const preserve of [true,false])test('fact merge '+(preserve?'retains the measured comparison':'refuses silent loss of sample size'),async t=>{
 const f=await savedFixture(t,['In the controlled routing test, 128 layouts were compared.','In the controlled routing test, missed visits fell from 12 to 0.'],{kind:'fact'});
 f.reconcile=input=>({possible:input.pairs.map(p=>p.id)});
 f.consolidate=input=>relationships(input,'complementary');
 const text='In the controlled routing test'+(preserve?' across 128 layouts':'')+', missed visits fell from 12 to 0.';
 f.write=()=>text;
 f.audit=()=>true;
 const d=await f.play();
 assert.equal(d.runs[0].status,'completed');
 assert.deepEqual(d.revisions.at(-1).claims.map(c=>c.text),preserve?[text]:f.entries.map(c=>c.text));
});

for(const issue of ['concatenation','declined','audit','blocked','unsafe'])test('synthesis leaves originals intact on '+issue,async t=>{
 const f=await savedFixture(t,['Check warehouse inventory before dispatch.','Check warehouse inventory on delivery.']);
 f.reconcile=input=>({possible:input.pairs.map(p=>p.id)});
 f.consolidate=input=>relationships(input,'complementary');
 const text='Check inventory at dispatch and delivery.';
 if(issue==='blocked')await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>{
  const prior=claim('decision',text,'inferred');
  revise(d,f.entries.concat(prior),'baseline');
  manual(d,{action:'forget',id:prior.id});
 });
 f.write=g=>issue==='concatenation'?g.originals.join(' '):issue==='declined'?'':issue==='unsafe'?'a\x01b':text;
 f.audit=()=>issue!=='audit';
 const d=await f.play(),flow=d.runs[0].flow;
 assert.equal(d.runs[0].status,'completed');
 assert.deepEqual(d.revisions.at(-1).claims,f.entries);
 assert.deepEqual(flow.combined,[]);
 assert.equal(flow.saved.candidates[0].held,issue==='blocked'?'protected':'synthesis');
});

test('a synthesized entry has independent identity, reversible history and erasable lineage',async t=>{
 const f=await savedFixture(t,['Check warehouse inventory before dispatch.','Check warehouse inventory on delivery.']);
 f.reconcile=input=>({possible:input.pairs.map(p=>p.id)});
 f.consolidate=input=>relationships(input,'complementary');
 f.write=()=> 'Check inventory at dispatch and delivery.';
 const data=await f.play(),row=data.revisions.at(-1).claims[0];
 assert.equal(row.text,f.write());
 assert.equal(row.evidence.length,2);
 assert.deepEqual(data.revisions[0].claims,f.entries);
 const messages=f.calls.filter(r=>r.jsonSchema?.properties.summaries);
 assert.equal(messages.length,2);
 for(const request of messages){
  assert.equal(request.agentPolicy.toolAccess,'none');
  assert.equal(request.model,'a');
  assert.equal(request.reasoningEffort,'high');
  assert.doesNotMatch(request.input,/old@|revision|sourceAt/);
  for(const c of f.entries)assert.ok(!request.input.includes(c.id));
 }
 manual(data,{action:'forget',id:row.id});
 assert.ok(data.revisions.every(r=>!r.claims.length));
});

for(const basis of ['chat','implementation','both','partial','assistant','planned','owner','test only','unrelated','preference']){
 test('corroboration of archive levels · '+basis,async t=>{
  const f=await withFiles(t);
  f.source.staged=true;
  const statement='公开档案设八级，内部档案设五级。';
  const c=claim(basis==='preference'?'preference':'decision',statement,'inferred',
   [{role:'assistant',key:'idea@0',revision:hash(statement)}],'old');
  c.options={native:true};
  if(c.kind==='decision')c.designState=basis==='planned'?'planned':'intent';
  if(basis==='owner')c.needsOwner=true;
  const other=claim('fact','Check the road tax.','inferred',[{role:'assistant',key:'road@0',revision:'oldTax'}]);
  await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,[c,other],'setup'));
  const path=basis==='test only'?'archive.test.js':'archive.js';
  f.source.workspace.investigate=async()=>({status:'matched',scanned:1,files:[{
   path,kind:'code',start:6,end:12,targets:[basis==='unrelated'||basis==='preference'?other.id:c.id],root:f.root
  }]});
  f.source.evidence=async opts=>opts.range?.file?{rows:[{id:'archives',role:'repository',text:'public: 8, internal: 5'}]}:
   {rows:f.rows.filter(r=>r.seq<=opts.range.to.bytes),coverage:'Chat',stamp:'same'};
  await f.enable();await f.configure();
  const user=['chat','both'].includes(basis);
  f.add(user||basis==='assistant'?statement:'Check archive tiers.',basis==='assistant'?'assistant':'user');
  f.response=input=>{
   if(!input.checks)return {changes:[]};
   const keys=input.evidence.filter(e=>basis==='both'||(basis==='chat'||basis==='assistant'?e.role!=='repository':e.role==='repository')).map(e=>e.key);
   return {changes:[],checks:input.checks.map(id=>input.known.find(m=>m.id===id).text===statement?
    {id,result:'supported',sources:keys,implementedRule:!user,gap:basis==='partial'?'partial':'none',usefulness:'keep',related:''}:
    {id,result:'unresolved',sources:[],gap:'missing',implementedRule:false,usefulness:'keep',related:''})};
  };
  await f.send();await f.settle();
  const d=await f.memory.store.read(f.id),run=d.runs[0],available=pools(d,f.now);
  assert.equal(run.status,'completed');
  const saved=d.revisions.at(-1).claims.find(row=>row.id===c.id),outcome=run.flow.outcomes.find(o=>o.id===c.id);
  assert.equal(saved.approvedAt,undefined);
  assert.equal(saved.designState,c.designState);
  assert.equal(saved.text,c.text);
  const resolved=user||basis==='implementation';
  assert.equal(available.review.includes(c.id),!resolved);
  assert.equal(available.human.includes(c.id),basis==='owner');
  assert.equal(outcome.result,resolved?'supported':'unresolved');
  assert.equal(outcome.support,({chat:'user',implementation:'implementation',both:'userAndFiles'})[basis]);
  assert.equal(saved.evidence.length,resolved?basis==='both'?3:2:1);
  if(user)assert.ok(saved.evidence.some(e=>e.role==='user'));
  if(['both','implementation'].includes(basis))assert.ok(saved.evidence.some(e=>e.role==='repository'&&e.verifiedAt));
 });
}


for(const mode of ['verified','no proof','assistant','invalid quote','unrelated','changed meaning','audit','unchanged','protected','stale']){
 test('evidence-based compression · '+mode,async t=>{
  const f=await setup(t);
  f.source.staged=true;
  const rule='Require a winter trial before campaign acceptance.';
  const example='Chapter ten originally ended in August.';
  const c=claim('procedure',rule+' '+example,'inferred',[{role:'assistant',key:'old@0',revision:'old',sourceAt:new Date(day).toISOString()}]);
  c.options={native:true};
  if(mode==='protected')c.approvedAt=new Date(day).toISOString();
  await f.memory.store.change(f.id,null,d=>revise(d,[c],'setup'));
  await f.configure({limits:{}});
  const evidence=(mode==='stale'?'The August win condition has been removed. ':'')+'Every campaign must be played through winter before acceptance.';
  f.add(evidence,mode==='assistant'?'assistant':'user');
  f.response=input=>{
   if(!input.checks)return {changes:[]};
   const first=!!input.assessAge.length;
   return {changes:[],checks:input.checks.map(id=>first?
    {id,result:'unresolved',gap:'history',sources:[],usefulness:'compress',cuts:[{quote:mode==='invalid quote'?'made up':example,
     reason:mode==='stale'?'obsolete':'example',sources:mode==='no proof'?[]:mode==='unrelated'?['S999']:['S1']}]}:
    {id,result:mode==='changed meaning'?'unresolved':'supported',gap:mode==='changed meaning'?'partial':'none',sources:['S1'],usefulness:'keep'})};
  };
  f.write=()=>mode==='unchanged'?c.text:rule;
  f.audit=()=>mode!=='audit';
  await f.send();await f.settle();
  const d=await f.memory.store.read(f.id),{latest,names}=await f.memory.dream(f.id),flow=latest.flow;
  assert.equal(latest.status,'completed');
  const saved=d.revisions.at(-1).claims[0],applied=['verified','stale'].includes(mode);
  assert.equal(saved.id,c.id);
  assert.equal(saved.text,applied?rule:c.text);
  assert.deepEqual(flow.compressed,applied?[c.id]:[]);
  assert.deepEqual(flow.retired,[]);
  assert.deepEqual(flow.combined,[]);
  const requests=f.calls.map(c=>JSON.parse(c.input)).filter(x=>x.groups);
  if(['assistant','invalid quote','protected','unrelated','no proof'].includes(mode))assert.equal(requests.length,0);
  for(const {groups:[g]} of requests){
   assert.equal(g.operation,'compress');
   assert.equal(g.edits[0].evidence[0].text,evidence);
   assert.equal(g.edits[0].cuts[0].quote,example);
  }
  if(applied){
   assert.equal(requests.length,2);
   assert.equal(names[c.id].beforeCompression,c.text);
   assert.equal(d.revisions.at(-2).claims[0].text,c.text);
   assert.equal(saved.evidence.length,2);
   assert.equal(flow.outcomes[0].result,'supported');
   assert.ok(!JSON.stringify(flow).includes(example));
   assert.ok(!JSON.stringify(flow).includes(evidence));
  }else assert.equal(saved.evidence.length,1);
 });
}


test('Consolidation receives Forgetting evidence and can check a second source before compressing',async t=>{
 const f=await overlappingResearch(t);
 const before='Harvest routing uses a local radius. The launch demo showed two villages.';
 const c={...f.claims[0],text:before};
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,[c],'example'));
 let followUp;
 f.response=input=>{
  if(input.questions){
   if(input.branch!=='consolidation')return {actions:[]};
   followUp=input.consolidation.compression;
   if(!input.history.length)return {actions:[{check:'Q1',term:'radius',tool:'search',start:1}]};
   return {actions:[],findings:[{check:'Q1',summary:'Routing radius implementation',refs:['E2']}]};
  }
  if(!input.checks)return {changes:[]};
  const ref=term=>input.evidence.find(r=>r.text.includes(term))?.key;
  return {changes:[],checks:input.checks.map(id=>input.assessAge.length?
   {id,result:'unresolved',gap:'history',usefulness:'compress',sources:[],cuts:[
    {quote:'The launch demo showed two villages.',reason:'example',sources:[ref('harvest.py')]}]}:
   {id,result:'supported',gap:'none',usefulness:'keep',sources:[ref('harvest.py'),ref('radius.js')]})};
 };
 f.write=()=> 'Harvest routing uses a local radius.';
 await f.send();await f.settle();
 const d=await f.memory.store.read(f.id);
 assert.equal(d.runs[0].status,'completed');
 assert.equal(followUp[0].check,'Q1');
 assert.match(followUp[0].evidence[0].text,/harvest.py/);
 const submissions=f.calls.map(r=>JSON.parse(r.input)).filter(r=>r.groups);
 assert.equal(submissions.length,2);
 for(const {groups:[g]} of submissions)assert.match(g.edits[0].followUp[0].text,/radius.js/);
 const result=d.revisions.at(-1).claims[0];
 assert.equal(result.text,f.write());
 assert.deepEqual(result.evidence.slice(1).map(e=>e.options.range.file.path),['harvest.py','radius.js']);
});


test('an evidenced compression that overlaps a merge is written once',async t=>{
 const f=await savedFixture(t,['Require a winter trial for every campaign. Chapter ten previously ended in August.',
  'Require a winter trial with real supplies for every campaign.']);
 f.entries[0].evidence[0].sourceAt=new Date(day).toISOString();
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,f.entries,'age'));
 f.response=input=>({changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',gap:'history',sources:[],usefulness:'compress',
  cuts:[{quote:'Chapter ten previously ended in August.',reason:'example',sources:['S1']}]}))});
 f.reconcile=input=>({possible:input.pairs.map(p=>p.id)});
 f.consolidate=input=>relationships(input,'complementary');
 f.write=()=> 'Test every campaign through winter with real supplies.';
 const d=await f.play('Test every campaign through winter with real supplies.'),flow=d.runs[0].flow;
 const writes=f.calls.flatMap(r=>JSON.parse(r.input).groups||[]).filter(g=>!g.proposed);
 assert.equal(writes.length,1);
 assert.equal(writes[0].operation,'merge');
 assert.equal(writes[0].edits[0].cuts[0].reason,'example');
 assert.deepEqual(flow.compressed,[]);
 assert.equal(flow.combined.length,2);
 assert.equal(d.revisions.at(-1).claims.length,1);
});

const lossRule='暴雨导致车站临时关闭时，重新分配客流，雨停后可以恢复原有运力。';
const rationale='在决定暴雨期间的临时接驳班次时，优先缓解临近车站的客流压力，不能永久减少原有运力。';
const jointRule='暴雨临时关站时重新分配客流，接驳班次应优先缓解邻站压力，雨停后可恢复原有运力。';
async function stormClosure(t,action='complementary',options={}){
 const f=await savedFixture(t,[lossRule],options);
 f.response=input=>input.candidates?{changes:[],links:input.candidates.length?[{candidate:'C1',target:'M1',action}]:[],
  checks:input.checks?.map(id=>({id,result:'unresolved',source:'',usefulness:'keep'}))}:
  {changes:[{kind:'preference',text:rationale,sources:['S1']}]};
 f.write=()=>jointRule;
 return f;
}
test('a new preference enriches a decision once with audited wording, category and both sources',async t=>{
 const f=await stormClosure(t);
 f.audit=g=>g.proposedKind==='decision'&&g.originalKinds.join(',')==='decision,preference';
 const d=await f.play(rationale),r=d.runs[0],match=r.flow.matches[0],claims=d.revisions.at(-1).claims;
 assert.equal(r.status,'completed');
 assert.equal(match.action,'merge');assert.ok(match.joined);assert.equal(match.target,f.entries[0].id);
 assert.equal(claims.length,1);assert.equal(claims[0].kind,'decision');
 assert.equal(claims[0].text,jointRule);assert.equal(claims[0].designState,'intent');
 assert.deepEqual(claims[0].evidence.map(e=>e.key),['old@0','delta-101@0']);
 assert.ok(claims[0].evidence[1].options.range);
 assert.equal(r.items.length,0);assert.deepEqual(r.flow.synthesized,[claims[0].id]);
 assert.equal(r.flow.combined.length,2);assert.equal(r.conflicts,0);
 assert.ok(!JSON.stringify(r).includes(rationale));
});
test('a complementary claim in the same category also gets an audited rewrite',async t=>{
 const f=await stormClosure(t,'complementary',{kind:'preference'});
 const d=await f.play(rationale);
 assert.deepEqual(d.revisions.at(-1).claims.map(c=>[c.kind,c.text]),[['preference',jointRule]]);
});
for(const same of [true,false])test('overlapping chat citations across '+(same?'one stream':'different streams'),async t=>{
 const f=await stormClosure(t);
 const original=f.entries[0],d=await f.memory.store.read(f.id);
 original.evidence.push({role:'user',key:'delta-100-0@0',revision:hash(rationale),
  options:{range:{from:{identity:same?'same':'different',bytes:100},to:{identity:'same',bytes:101}}}});
 await f.memory.store.change(f.id,d.version,data=>revise(data,[original],'cited'));
 f.add(rationale);f.rows[0].id='delta-100-0';
 const after=await f.play('Another new message.');
 const [merged]=after.revisions.at(-1).claims;
 assert.equal(merged.text,jointRule);
 assert.equal(merged.evidence.length,same?2:3);
 assert.equal(merged.evidence[1].options.range.to.bytes,101);
});
test('a cross-category duplicate may improve the label without gaining evidence',async t=>{
 const f=await stormClosure(t,'duplicate');
 f.chooseKind=()=>'preference';f.write=()=>rationale;
 const d=await f.play(rationale),claims=d.revisions.at(-1).claims;
 assert.equal(claims.length,1);assert.equal(claims[0].kind,'preference');
 assert.equal(claims[0].designState,undefined);assert.deepEqual(claims[0].evidence.map(e=>e.key),['old@0']);
});
for(const issue of ['protected','audit','invalid kind','correction'])test('fresh consolidation preserves both claims on '+issue,async t=>{
 const f=await stormClosure(t,issue==='correction'?'replace':'complementary',{approved:issue==='protected'});
 if(issue==='correction')f.reconcile=input=>savedDecisions(input,'left','U1');
 if(issue==='audit')f.audit=()=>false;
 if(issue==='invalid kind')f.chooseKind=()=>'episode';
 const d=await f.play(rationale),r=d.runs[0],claims=d.revisions.at(-1).claims;
 assert.equal(r.status,'completed');assert.equal(claims.length,2);
 assert.deepEqual(claims[0],f.entries[0]);assert.equal(claims[1].text,rationale);
 assert.equal(r.flow.combined.length,0);
 if(issue==='correction')assert.equal(r.flow.matches[0].action,'review');
 else assert.equal(r.flow.matches[0].held,issue==='protected'?'protected':'synthesis');
});
test('the saved branch can nominate and synthesize a preference and a decision',async t=>{
 const f=await savedFixture(t,[lossRule,rationale]);
 const d=await f.memory.store.read(f.id);
 await f.memory.store.change(f.id,d.version,data=>revise(data,[f.entries[0],{...f.entries[1],kind:'preference'}],'labels'));
 f.memory.rankingModel=async ()=>'economy';
 f.response=input=>input.memories?{matches:[],pairs:[{entry:'M1',peer:'M2'}],conflicts:[]}:{changes:[]};
 f.write=()=>jointRule;f.chooseKind=()=>'decision';f.consolidate=input=>relationships(input,'complementary');
 const after=await f.play();
 assert.equal(after.runs[0].flow.peerRanking.pairs.length,1);
 assert.deepEqual(after.revisions.at(-1).claims.map(c=>[c.kind,c.text]),[['decision',jointRule]]);
});

async function reviewFixture(t,size){
 const f=await savedFixture(t,Array.from({length:size},(_,i)=>'Review rule '+i+'.'));
 const at=new Date(f.now-120*day).toISOString();
 const d=await f.memory.store.read(f.id);
 await f.memory.store.change(f.id,d.version,data=>revise(data,f.entries.map(c=>({...c,kind:'procedure',
  evidence:c.evidence.map(e=>({...e,role:'assistant',sourceAt:at}))})),'review'));
 f.consolidate=input=>relationships(input,'separate');
 return f;
}
const keepReview=id=>({id,result:'unresolved',sources:[],usefulness:'keep',related:'',gap:'missing',implementedRule:false,cuts:[]});
test('a 56-entry review recovers malformed CLI output and missing verdicts without repeating extraction',async t=>{
 const f=await reviewFixture(t,56);
 const sizes=[],checked=new Set();
 let extractions=0;
 f.response=input=>{
  if(!input.checks){extractions++;return {changes:[]};}
  sizes.push(input.checks.length);
  if(input.checks.length===48)throw Object.assign(Error('private bad reply'),{code:'invalid-response'});
  if(input.checks.length>12)return {changes:[],checks:input.checks.slice(1).map(keepReview)};
  for(const c of input.known)checked.add(c.text);
  // A list-only answer and a checks-only answer have no changes to apply.
  return input.checks.length===8?{checks:input.checks.map(keepReview)}:input.checks.map(keepReview);
 };
 const d=await f.play(),run=d.runs[0];
 assert.equal(run.status,'completed');
 assert.equal(extractions,1);
 assert.deepEqual(sizes,[48,24,12,12,24,12,12,8]);
 assert.equal(run.flow.reviewRetries,3);
 assert.equal(checked.size,56);
 assert.equal(new Set(run.flow.outcomes.map(o=>o.id)).size,56);
 assert.ok(run.flow.outcomes.every(o=>o.result==='unresolved'));
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,f.bytes);
 assert.ok(!JSON.stringify(run).includes('private bad reply'));
});
test('invalid review IDs cannot publish and resume can finish with fresh valid verdicts',async t=>{
 const f=await reviewFixture(t,2);
 let broken=true,attempts=0,extractions=0;
 f.response=input=>{
  if(!input.checks){extractions++;return {changes:[]};}
  attempts++;
  return {changes:[],checks:input.checks.map(id=>keepReview(broken?'invalid private ID':id))};
 };
 const before=await f.memory.store.read(f.id);
 const d=await f.play(),run=d.runs[0];
 assert.equal(run.status,'failed');assert.equal(run.reason,'format');
 assert.equal(run.flow.failedNode,'assessment');assert.equal(run.flow.reviewFailure,'id');
 assert.equal(attempts,2);
 assert.deepEqual(d.revisions,before.revisions);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
 assert.ok(!JSON.stringify(run).includes('invalid private ID'));
 broken=false;
 const {key}=await f.flow.details(f.source);
 await f.flow.dispatch(f.source,{key,unreadOnly:true,resume:run.id});await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed');
 assert.equal(latest.flow.outcomes.length,2);assert.equal(extractions,1);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,f.bytes);
});
test('a single check retries bad related IDs once and never accepts a fabricated source',async t=>{
 const f=await reviewFixture(t,1);
 let attempts=0;
 f.response=input=>{
  if(!input.checks)return {changes:[]};
  attempts++;
  const id=input.checks[0];
  return {changes:[],checks:[{...keepReview(id),...(attempts===1?{related:id}:{result:'supported',sources:['S789']})}]};
 };
 const d=await f.play(),run=d.runs[0];
 assert.equal(attempts,2);
 assert.equal(run.status,'failed');assert.equal(run.reason,'citation');
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,100);
});

test('new claims research matches in Consolidation and investigate only competing rules in Reconciliation',async t=>{
 const f=await overlappingResearch(t);
 const branches=[],old=f.claims[0];
 f.response=input=>{
  if(input.questions){
   branches.push(input.branch);
   if(input.branch==='incoming')assert.deepEqual(input.incoming.comparisons,[{claim:'C1',matches:['Q1']}]);
   if(input.branch==='reconciliation')assert.deepEqual(input.reconciliation.consolidation,[{claim:'C1',matches:['Q1']}]);
   return {actions:[],findings:[]};
  }
  if(!input.candidates)return {changes:[{kind:'fact',text:old.text+' no longer applies. Harvest routing uses a global radius.',sources:['S1']},
   {kind:'preference',text:'Prefer muted illustrations.',sources:['S1']}]};
  if(input.checks)return {changes:[],checks:input.checks.map(keepReview)};
  return {changes:[],links:[{action:'conflict',candidate:'C1',target:'M1'}]};
 };
 let conflicts;
 f.reconcile=input=>{conflicts=input;return savedDecisions(input,'left','U1');};
 f.rows[0].text='Replace local radius with global radius for harvest routing. Prefer muted illustrations.';
 await f.send();await f.settle();
 const data=await f.memory.store.read(f.id),run=data.runs[0];
 assert.equal(run.status,'completed');
 assert.ok(branches.includes('incoming')&&branches.indexOf('incoming')<branches.indexOf('reconciliation'));
 assert.equal(conflicts.incoming,true);assert.equal(conflicts.pairs.length,1);
 assert.equal(conflicts.memories.length,2);
 assert.doesNotMatch(JSON.stringify(conflicts.memories),/muted/);
 assert.equal(run.flow.incomingConflicts[0].result,'correction');
 assert.deepEqual(run.flow.matches.map(m=>m.action),['replace','add']);
 assert.equal(run.replacements,1);
 assert.equal(data.revisions.at(-1).claims.length,2);
});

for(const role of ['assistant','user'])test('a semantic duplicate from '+role+' cannot renew evidence during Consolidation',async t=>{
 const f=await savedFixture(t,[lossRule]);
 f.response=input=>input.candidates?{changes:[],links:[{candidate:'C1',target:'M1',action:'duplicate'}]}:
  {changes:[{kind:'decision',text:'车站因暴雨临时关闭时重新分配客流，雨停后可恢复原有运力。',sources:['S1']}]};
 f.add(lossRule,role);
 await f.send();await f.settle();
 const d=await f.memory.store.read(f.id),r=d.runs[0],after=d.revisions.at(-1).claims[0];
 assert.equal(r.status,'completed');
 assert.equal(r.flow.matches[0].action,'duplicate');
 assert.equal(r.flow.matches[0].evidenceAdded,undefined);
 assert.deepEqual(after,f.entries[0]);
 assert.equal(freshness(after,f.now,true),freshness(f.entries[0],f.now,true));
 assert.deepEqual(r.flow.exactDuplicates,[]);
 assert.deepEqual(r.flow.incomingConflicts,[]);
 assert.deepEqual(r.flow.reconcile,[]);
 assert.ok(!f.calls.some(c=>c.purpose==='memory.reconcile'));
 assert.equal(d.revisions.at(-1).claims.length,1);
});

for(const mode of ['compatible','independent','disagree','audit'])test('incoming multi-target merge · '+mode,async t=>{
 const texts=['Check warehouse inventory at dispatch.','Check warehouse inventory on delivery.'];
 const incoming='Check warehouse inventory during transit.';
 const f=await savedFixture(t,texts);
 const links=['M1','M2','M1'].map(target=>({candidate:'C1',target,action:'complementary'}));
 if(mode==='disagree')links[2].action='duplicate';
 f.response=input=>input.candidates?{changes:[],links}:
  {changes:[{kind:'decision',text:incoming,sources:['S1']}]};
 f.reconcile=input=>({possible:mode==='independent'?input.pairs.map(p=>p.id):[]});
 f.consolidate=input=>relationships(input,'separate');
 f.write=g=>g.originals.length===3?'Check warehouse inventory at dispatch, in transit and on delivery.':
  'Check warehouse inventory at dispatch and in transit.';
 f.audit=()=>mode!=='audit';
 const d=await f.play(incoming),run=d.runs[0],claims=d.revisions.at(-1).claims;
 assert.equal(run.status,'completed');
 const m=run.flow.matches[0];
 assert.equal(m.ids.length,2);
 if(mode==='disagree'){
  assert.equal(m.action,'review');assert.equal(run.flow.combined.length,0);return;
 }
 assert.equal(m.links.length,2);
 assert.equal(run.flow.incomingConflicts.length,0);
 if(mode==='audit'){
  assert.equal(claims.length,3);assert.equal(m.held,'synthesis');assert.ok(!m.joined);return;
 }
 assert.equal(m.joined,true);
 if(mode==='independent'){
  assert.equal(claims.length,2);assert.equal(run.flow.combined.length,2);
  assert.ok(m.links.some(p=>p.held==='independent'));return;
 }
 assert.ok(m.links.every(p=>p.joined));
 assert.equal(claims.length,1);assert.equal(claims[0].evidence.length,3);
 const activity=(await f.memory.summary(f.id)).runs[0];
 assert.equal(activity.items.length,0);
 assert.deepEqual(activity.mergedItems.map(c=>c.id),[claims[0].id]);
 assert.deepEqual(new Set(claims[0].mergedFrom),new Set([...f.entries.map(c=>c.id),m.candidate]));
 assert.equal(run.flow.combined.length,3);
 assert.equal(f.calls.filter(c=>c.jsonSchema.properties.summaries).length,2);
});

test('Budget preplans staged extraction without repeating maintenance, even with Atlas model defaults',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 let consulted=0,checks=0;
 f.source.consult=async()=>{consulted++;return 'Q1: inspect HarvestRoute';};
 await f.enable();
 await f.configure({inherit:true,defaultsVersion:null,extractionTokens:1600});
 assert.equal((await f.flow.details(f.source)).extractionTokens,1600);
 await f.configure({mode:'manual'});
 assert.equal((await f.flow.details(f.source)).extractionTokens,1600);
 await assert.rejects(f.configure({extractionTokens:72}),/1,024/);
 for(let i=1;i<=6;i++)f.add('Decision '+i+' '+'港'.repeat(420));
 const requests=[];
 f.response=input=>{
  if(!input.candidates){
   requests.push(input.evidence.length);
   return {changes:input.evidence.map(row=>({kind:'decision',text:row.text.slice(0,10),sources:[row.key]}))};
  }
  if(input.checks)checks++;
  return {changes:[],links:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
 };
 await f.send();await f.settle();
 const {latest}=await f.memory.dream(f.id);
 assert.equal(latest.status,'completed');
 assert.deepEqual(requests,[2,2,2]);
 assert.equal(latest.flow.extraction.done,3);
 assert.equal(latest.flow.matches.length,6);
 assert.equal(consulted,1);
 assert.equal(checks,1);
 assert.equal((await f.scheduler.local.read(f.id)).schedule.from.bytes,f.bytes);
 await f.configure({extractionTokens:null});
 assert.equal((await f.flow.details(f.source)).extractionTokens,null);
});

test('two projects scheduled for 2 AM both publish in one scan, without overlapping',async t=>{
 const f=await setup(t);
 f.now=new Date(2026,11,1,1).getTime();
 const second={...f.source,id:randomUUID()};
 const rule={mode:'scheduled',calendar:{time:'02:00'}};
 await f.configure(rule);
 await f.scheduler.configure(second,{...f.config,...rule,scheduleVersion:null});
 f.add('Keep this feature.');
 f.now+=3600000;
 const seen=[];
 await f.scheduler.tick(async id=>{
  if(seen.length)assert.equal((await f.scheduler.local.read(seen[0])).schedule.from.bytes,101);
  seen.push(id);
  return id===f.id?f.source:second;
 });
 assert.deepEqual(new Set(seen),new Set([f.id,second.id]));
 for(const id of seen)assert.equal((await f.scheduler.local.read(id)).schedule.from.bytes,101);
});

test('Run once on an untracked project works while another project is building memory',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 f.add('Support a second platform.');
 const importing=randomUUID();
 f.memory.jobs.set(importing,{});
 try{
  const {key}=await f.flow.previewOnce(f.source);
  await f.flow.dispatch(f.source,{key});
  await f.settle();
  assert.equal((await f.memory.dream(f.id)).latest.status,'completed');
  assert.equal(f.memory.busy(importing),true);
  await assert.rejects(f.flow.previewOnce({...f.source,id:importing}),/This project is updating/);
 }finally{f.memory.jobs.delete(importing);}
});

test('a quoted recommendation cannot corroborate itself but explicit adoption can',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 const text='Verify winter supply before accepting the campaign.';
 const old=claim('procedure',text,'inferred',[{role:'assistant',key:'old@0',revision:hash(text),sourceAt:new Date(day).toISOString()}]);
 await f.memory.store.change(f.id,null,d=>revise(d,[old],'setup'));
 await f.configure();
 for(const message of ['> '+text,'I confirm this as our acceptance rule. '+text]){
  f.add(message);
  await f.send();await f.settle();
  const d=await f.memory.store.read(f.id),current=d.revisions.at(-1).claims[0],r=d.runs[0];
  assert.equal(r.status,'completed');
  const check=r.flow.outcomes.find(o=>o.id===old.id);
  if(message.startsWith('>')){
   assert.equal(check.reason,'repeated');
   assert.deepEqual(current.evidence,old.evidence);
   assert.deepEqual(attributes(current,f.now),attributes(old,f.now));
  }else{
   assert.equal(check.result,'supported');
   assert.deepEqual(current.evidence.map(e=>e.key),['old@0','delta-102@0']);
  }
 }
});

test('project pause preserves an automatic Dream and its unread backlog',async t=>{
 const f=await setup(t);
 await f.configure({mode:'automatic'});
 const before=await f.scheduler.local.read(f.id);
 f.source.projectPaused=true;
 f.source.available=false;
 f.add('x'.repeat(12000));
 await f.tick(day);
 assert.equal(f.calls.length,0);
 assert.deepEqual(await f.scheduler.local.read(f.id),before);
 const paused=await f.flow.details(f.source);
 assert.equal(paused.projectPaused,true);
 assert.ok(!paused.restart&&!paused.key);
 f.source.projectPaused=false;
 f.source.available=true;
 await f.tick(600000);
 assert.equal(f.calls.length,1);
});

for(const scenario of ['verified','fabricated','blocked','private','failed','opt-out'])test('scheduled public verification · '+scenario,async t=>{
 const f=await setup(t);
 f.source.staged=true;
 const statement='RFC 9110 defines HTTP semantics for request methods and response status codes.';
 const fact=claim(scenario==='private'?'decision':'fact',statement,'inferred',[{role:'assistant',revision:hash('original'),key:'old@0'}]);
 fact.options={native:true};
 await f.memory.store.change(f.id,null,d=>revise(d,[fact],'test'));
 const reads=[];
 f.memory.readPublic=async url=>{
  reads.push(url);
  if(scenario==='blocked')throw Error('unavailable');
  return statement;
 };
 f.response=input=>{
  if(input.passages){
   assert.equal(input.fact,statement);
   assert.equal(input.passages.length,1);
   if(scenario==='failed')throw Error('no response');
   return {verdict:'supported',citations:[{id:'W1',basis:'primary',reason:'The RFC defines the protocol semantics.',attribution:'',
    quote:scenario==='fabricated'?statement+' invented':statement}]};
  }
  return {changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep',related:'',gap:'missing'}))};
 };
 await f.configure({mode:'automatic',...(scenario==='opt-out'?{webResearch:false}:{})});
 if(scenario==='opt-out')await f.configure({mode:'automatic'});
 f.add('unrelated private chat '.repeat(620));
 await f.tick(600000);await f.settle();
 const d=await f.memory.store.read(f.id);
 assert.equal(d.runs[0].status,'completed');
 assert.deepEqual(reads,['private','opt-out'].includes(scenario)?[]:['https://www.rfc-editor.org/rfc/rfc9110.txt']);
 const o=d.runs[0].flow.outcomes.find(row=>row.id===fact.id);
 const item=d.revisions.at(-1).claims.find(row=>row.id===fact.id);
 if(scenario==='verified'){
  assert.equal(o.result,'supported');
  assert.equal(o.support,'web');
  assert.deepEqual(d.runs[0].flow.publishers.added,['rfc-editor.org']);
  assert.equal(d.publishers.entries[0].by,'agent');
  const next=await f.memory.dream(f.id);
  assert.deepEqual(next.available.publishers,d.publishers);
  assert.equal(item.evidence.at(-1).web.url,reads[0]);
  assert.ok(item.evidence.at(-1).verifiedAt);
  assert.equal(item.evidence.at(-1).quote,statement);
  const citations=await f.memory.operate(f.id,{action:'evidence',id:item.id,version:d.version},async()=>({
   rows:[{id:'old',role:'assistant',text:'original'}]}));
  assert.equal(citations.at(-1).text,statement);
  assert.equal(citations.at(-1).url,reads[0]);
  assert.equal(citations.at(-1).basis,'primary');
  assert.match(citations.at(-1).reason,/RFC/);
  assert.ok(!pools(d,f.now).review.includes(fact.id));
 }else{
  assert.equal(o.result,'unresolved');
  assert.equal(item.evidence.length,1);
  assert.equal(d.publishers?.entries.length||0,0);
 }
});

test('trigger and manual UI pass a scope-bound full research choice on first use',async t=>{
 const {researchOptions}=await import('../../dist/projects/dream-flow.js');
 const f=await withFiles(t);
 f.source.staged=true;
 f.source.workspace.search=async()=>({files:[]});
 f.response=input=>input.questions?{actions:[],findings:[]}:{changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep',related:''}))};
 const first=await f.flow.details(f.source);
 await f.configure({mode:'automatic',...researchOptions(first)});
 const saved=await f.flow.details(f.source);
 assert.equal(saved.workspace.docs,true);
 assert.equal(saved.workspace.depth,6);
 assert.deepEqual(researchOptions(saved),{});
 await f.configure({mode:'automatic',...researchOptions(saved,{checked:true},{checked:false})});
 const limited=await f.flow.details(f.source);
 assert.equal(limited.workspace.enabled,true);
 assert.equal(limited.workspace.docs,false);
 assert.deepEqual(researchOptions(limited),{});
 await f.enable(false);
 assert.deepEqual(researchOptions(await f.flow.details(f.source)),{});
 assert.deepEqual(researchOptions(first,{checked:false}).research.enabled,false);
});

test('publisher controls work on existing projects and preserve schedules, history and other projects',async t=>{
 const f=await setup(t);
 await f.configure({mode:'automatic'});
 const schedule=await f.scheduler.local.read(f.id);
 const edit=async(operation,domain,onlyListed)=>f.memory.operate(f.id,{action:'dream-publishers',
  version:(await f.memory.dream(f.id)).available.version,operation,domain,onlyListed});
 const before=await f.memory.store.read(f.id);
 await edit('add','https://www.Example.org/press');
 await edit('block','other.example');
 await edit('restrict',undefined,true);
 const saved=await f.memory.store.read(f.id);
 assert.deepEqual(saved.publishers.entries.map(e=>[e.domain,e.by,e.blocked]),[['example.org','user',false],['other.example','user',true]]);
 assert.equal(saved.publishers.onlyListed,true);
 assert.deepEqual((await f.memory.dream(randomUUID())).available.publishers.entries,[]);
 assert.deepEqual(await f.scheduler.local.read(f.id),schedule);
 assert.deepEqual(saved.revisions,before.revisions);
 await assert.rejects(edit('add','https://127.0.0.1/'),/public domain/);
 await assert.rejects(edit('add','news.other.example'),/Unblock/);
 await edit('remove','example.org');
 assert.equal((await f.memory.dream(f.id)).available.publishers.entries.length,1);
});

test('scheduled Dream selects publishers, searches beyond them and learns only after verification',async t=>{
 const f=await setup(t);
 f.source.staged=true;
 f.source.publisherContext={name:'Ecology',objective:'Follow bird populations'};
 f.source.publicLinks=async()=>[{url:'https://ecology.example/paper?private=1',title:'Seabird research'}];
 const statement='Atlantic puffin populations increased across the western coast of Scotland.';
 const fact=claim('fact',statement,'inferred',[{role:'assistant',revision:hash('original'),key:'old@0'}]);
 await f.memory.store.change(f.id,null,d=>revise(d,[fact],'test'));
 const requests=[];
 f.memory.readPublic=async url=>{
  requests.push(url);
  return url.includes('census.example')?statement:'No reports.';
 };
 f.memory.searchPublic=async q=>{
  requests.push(q);
  return [{url:'https://census.example/atlantic-puffin',title:statement}];
 };
 f.response=input=>{
  if(input.project==='Ecology'&&input.sources?.[0].domain==='ecology.example'&&input.topics.includes(statement))
   return {publishers:[{domain:'ecology.example',reason:'Original field studies.'}]};
  if(input.facts?.[0]?.text===statement)return {queries:[{id:'F0',keywords:'Atlantic puffin Scotland'}]};
  if(input.passages)return {verdict:'supported',citations:[{id:'W1',basis:'primary',reason:'Direct field observations from the annual census.',attribution:'',quote:statement}]};
  return {changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep',related:'',gap:'missing'}))};
 };
 await f.configure({mode:'automatic'});
 f.add('unrelated private chat '.repeat(620));
 await f.tick(600000);await f.settle();
 const d=await f.memory.store.read(f.id);
 assert.equal(d.runs[0].status,'completed');
 assert.deepEqual(requests,['https://ecology.example/','Atlantic puffin Scotland','https://census.example/atlantic-puffin']);
 assert.deepEqual(d.publishers.entries.map(e=>[e.domain,e.by]),[['ecology.example','selected'],['census.example','agent']]);
 assert.equal(d.runs[0].flow.publicResearch[0].searches,1);
 assert.equal(d.runs[0].flow.outcomes.find(o=>o.id===fact.id).support,'web');
 assert.equal(JSON.stringify(d).includes('Atlantic puffin Scotland'),false);
});

for(const scenario of ['documented','selected line','two lines','missing file','repair','cross-source line','invented quote','incomplete audit','wrong target','conflict'])test('documentary corroboration · '+scenario,async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 const text='The old trail guide in trails.md was replaced. The assistant reported that the detour in paths.md avoids the bridge.';
 const facts=[text,'A survey estimated the cost of restoration.','The volunteer group arrived first.','The park may need to close.']
  .map((s,i)=>claim('fact',s,'inferred',[{role:'assistant',key:'a'+i,revision:hash(s)}]));
 for(const c of facts)c.options={native:true};
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,facts,'setup'));
 const quotes=['Superseded. Use paths.md for the new detour.','The detour avoids the bridge and uses the meadow.'];
 const paths=['trails.md','paths.md'];
 f.source.workspace.investigate=async()=>({status:'matched',scanned:2,files:paths.map((path,i)=>({
  path,kind:'document',start:101,end:103,targets:[facts[scenario==='wrong target'&&i?1:0].id],root:f.root
 }))});
 const source=f.source.evidence;
 f.source.evidence=async opts=>{
  const path=opts.range?.file?.path;
  if(!path)return source(opts);
  return {rows:[{id:path,role:'repository',text:path+' L101–103\n\n'+quotes[paths.indexOf(path)]+(scenario==='two lines'?'\nCorrection: follow the revised detour.':'')}]};
 };
 await f.enable();await f.configure();
 f.add('Plan another trip.');
 const proposed='The trail guide trails.md is superseded. Use the detour in paths.md that avoids the bridge.';
 f.response=input=>{
  if(input.excerpts&&input.original===text){
   const citations=quotes.map((quote,i)=>({source:'D'+(i+1),quote:scenario==='selected line'?'D'+(i+1)+':102':scenario==='cross-source line'?'D2:102':scenario==='invented quote'?quote+'!':quote}));
   if(scenario==='two lines')citations.push({source:'D1',quote:'D1:103'});
   if(scenario==='missing file'||scenario==='repair'&&!input.draft)citations.pop();
   return {text:proposed,gap:'The author is unknown.',citations};
  }
  if(input.proposed===proposed)return {documentFact:true,faithful:true,complete:scenario!=='incomplete audit'};
  return {changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],implementedRule:false,
   gap:scenario==='conflict'?'disagreement':'partial',usefulness:'keep',related:''}))};
 };
 await f.send();await f.settle();
 const d=await f.memory.store.read(f.id),flow=d.runs[0].flow;
 assert.equal(d.runs[0].status,'completed');
 const ok=['documented','selected line','two lines','repair'].includes(scenario);
 const o=flow.outcomes.find(o=>o.id===facts[0].id);
 assert.equal(o.result,ok?'supported':'unresolved');
 if(scenario==='missing file')assert.equal(o.documentIssue,'coverage');
 if(scenario==='incomplete audit')assert.equal(o.documentIssue,'incomplete');
 if(scenario==='cross-source line')assert.equal(o.documentIssue,'citation');
 assert.equal(pools(d,f.now).review.length,ok?3:4);
 const updated=d.revisions.at(-1).claims.find(c=>c.id===facts[0].id);
 assert.equal(updated.text,ok?proposed:text);
 if(ok){
  assert.equal(o.support,'document');
  assert.equal(flow.reviewAfter,3);
  assert.deepEqual(updated.evidence.filter(e=>e.verifiedAt).map(e=>e.options.range.file.path),paths);
  assert.equal((await f.memory.dream(f.id)).names[facts[0].id].beforeDocument,text);
 }
});

test('a document correction can retain the instruction without certifying reported history',async()=>{
 const {reviewDocuments}=await import('./document-review.mjs');
 const directive='The notice must omit a claim of prior membership.';
 const original=directive+' The assistant reported that new.md replaced old.md after a dispute.';
 const c=claim('fact',original,'inferred',[{role:'assistant',key:'a',revision:hash(original)}]);
 const row=(path,start,body)=>({revision:hash(body),role:'repository',kind:'document',targets:[c.id],
  text:path+' L'+start+'\n'+body,options:{range:{file:{path,start}}}});
 const old='Superseded by new.md section B. Omit membership history.';
 const revised='Correction to old.md section A. Omit membership history. Use only for members.';
 const rows=[row('other.md',1,'Unrelated history.'),row('old.md',4,'Legacy assertion.\n'+old),row('old.md',5,old),row('new.md',6,revised)];
 const change='Use new.md section B in place of old.md section A.';
 const restriction='Use only for members.';
 const draft=change+' The dispute occurred last year. '+restriction;
 const expected=directive+' '+change+' '+restriction;
 for(const outcome of ['supported','independent claim','meaning changed']){
  const plans=new Map(),o={id:c.id,result:'unresolved',reason:'history'},view={outcomes:[o],corroboration:[c.id]};
  const requests=[];
  const generation={generateText:async req=>{
   const input=JSON.parse(req.input);
   requests.push(input);
   const answer=input.proposed?{documentFact:true,faithful:outcome!=='meaning changed',complete:input.proposed===expected&&outcome==='supported'}:
    {text:draft,gap:'The dispute is unconfirmed.',citations:[{source:'D1',quote:'D1:5'},{source:'D2',quote:'D2:6'}]};
   return {text:JSON.stringify(answer)};
  }};
  await reviewDocuments([c],rows,view,{generation,run:{flow:view,calls:0,characters:0},signal:new AbortController().signal,verify:async()=>{}},plans);
  assert.equal(requests[0].excerpts.length,2);
  assert.doesNotMatch(JSON.stringify(requests[0]),/Unrelated|Legacy assertion/);
  assert.equal(requests[1].proposed,draft);
  assert.match(requests[1].evidence[0].passage,/Legacy assertion/);
  if(outcome==='meaning changed')assert.equal(requests.length,2);
  else{
   assert.equal(requests[2].original,original);
   assert.equal(requests[2].proposed,expected);
   assert.deepEqual(requests[2].evidence,requests[1].evidence);
  }
  assert.equal(plans.get(c.id)?.text,outcome==='supported'?expected:undefined);
  assert.equal(o.result,'unresolved');
  assert.equal(c.text,original);
 }
});

test('an explicit late deadline allows a cold scheduler to catch up exactly once',async t=>{
 const f=await setup(t);
 f.now=new Date(2026,11,29,1,30).getTime();
 await f.configure({mode:'delayed',calendar:{time:'02:00',retryUntil:'09:00'},threshold:'early'});
 f.add('x'.repeat(6300));
 f.now=new Date(2026,11,29,8,0).getTime();
 const restart=()=>new f.scheduler.constructor({directory:f.scheduler.local.directory,graphId:'independent',
  memory:f.memory,now:()=>f.now,onAC:async()=>true,canWrite:async()=>true});
 const first=restart();
 assert.equal(await first.tick(async()=>f.source),'scanned');
 assert.equal(f.calls.length,1);
 assert.equal((await f.memory.dream(f.id)).latest.flow.trigger,'delayed');
 await restart().tick(async()=>f.source);
 assert.equal(f.calls.length,1);
});

test('overnight catch-up ends at five, with no provider call or cursor advance',async t=>{
 const f=await setup(t);
 f.now=new Date(2026,11,29,1).getTime();
 await f.configure({mode:'scheduled',calendar:{time:'02:00'}});
 f.add('An unread decision');
 await f.tick(4*3600000);
 assert.equal(f.calls.length,0);
 const state=await f.scheduler.local.read(f.id);
 assert.equal(state.schedule.from.bytes,100);
 assert.equal((await f.flow.details(f.source)).nextSlot,new Date(2026,11,30,2).getTime());
 await f.send();await f.settle();
 assert.equal(f.calls.length,1);
});
test('an overnight window belongs to the selected start day and expires exactly at its deadline',async t=>{
 const f=await setup(t);
 f.now=new Date(2026,11,29,20).getTime();
 const config=calendar=>f.configure({mode:'scheduled',calendar});
 await assert.rejects(config({time:'23:00',retryUntil:'23:00'}),/deadline/);
 await assert.rejects(config({time:'23:00',retryUntil:'27:99'}),/deadline/);
 await config({time:'23:00',date:'2026-12-29',retryUntil:'03:45'});
 f.add('An unread decision');
 f.now=new Date(2026,11,30,3,44).getTime();
 assert.equal((await f.flow.details(f.source)).nextSlot,new Date(2026,11,29,23).getTime());
 await f.tick(60000);
 assert.equal((await f.flow.details(f.source)).nextSlot,undefined);
 assert.equal(f.calls.length,0);
});
test('shutdown retains an explicit decision and one pinned, resumable extraction',async t=>{
 const f=await savedFixture(t,[lossRule]);
 const gate=Promise.withResolvers(),started=Promise.withResolvers();
 const generate=f.memory.generation.generateText;
 let extracts=0;
 f.response=input=>{
  if(input.candidates)return {changes:[],links:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))};
  extracts++;
  return {changes:[{kind:'decision',text:rationale,sources:['S1']}]};
 };
 f.memory.generation.generateText=async req=>{
  if(JSON.parse(req.input).candidates?.length){started.resolve();await gate.promise;}
  return generate(req);
 };
 f.add(lossRule);
 await f.send();
 await Promise.race([started.promise,f.settle()]);
 f.memory.stop();gate.resolve();await f.settle();
 const local=await f.scheduler.local.read(f.id);
 assert.equal(local.dreamNotice.status,'canceled');
 const query={notice:local.dreamNotice.id};
 const info=await f.flow.notice(f.source,query);
 assert.equal(info.action,'resume');
 await assert.rejects(f.flow.notice(f.source,{...query,choice:'resume',version:'old'}),/changed/);
 const answer=await f.flow.notice(f.source,{...query,choice:'resume',version:info.version});
 assert.ok(answer.started);
 await f.settle();
 const r=(await f.memory.store.read(f.id)).runs[0];
 assert.equal(r.status,'completed');
 assert.equal(r.flow.extraction.restored,true);
 assert.equal(extracts,1);
 assert.equal((await f.scheduler.local.read(f.id)).dreamNotice,undefined);
 assert.equal(await f.flow.notice(f.source,query),null);
});
test('a malformed pair cannot invalidate other claims or rewrite a saved entry',async t=>{
 const f=await savedFixture(t,[lossRule]);
 f.response=input=>input.candidates?{changes:[],links:input.candidates.length?[{pair:'C1:M1',action:'duplicate'},{pair:'C1:M999',action:'complementary'}]:[],
  checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))}:
  {changes:[{kind:'preference',text:rationale,sources:['S1']}]};
 f.add(lossRule);
 await f.send();await f.settle();
 const d=await f.memory.store.read(f.id),r=d.runs[0];
 assert.equal(r.status,'completed');
 assert.equal(r.flow.matches[0].invalidLink,true);
 assert.equal(r.flow.matches[0].action,'review');
 assert.equal(r.replacements,0);
 assert.ok(d.revisions.at(-1).claims.some(c=>c.text===lossRule));
});

test('an abandoned reservation needs acknowledgement and dismissal never consumes unread messages',async t=>{
 const f=await setup(t);await f.configure({mode:'automatic'});f.add('More history. '.repeat(1200));
 const ledger=f.scheduler.local,d=await ledger.read(f.id);
 await ledger.change(f.id,d.version,v=>{
  v.schedule.inFlight=true;
  v.dreamNotice={id:'stopped',provider:'fixture',version:null,status:'running'};
 });
 const info=await f.flow.notice(f.source,{notice:'stopped'});
 assert.equal(info.action,'restart');
 await f.tick(600000);
 assert.equal(f.calls.length,0);
 assert.deepEqual(await f.flow.notice(f.source,{notice:'stopped',version:info.version,choice:'dismiss'}),{dismissed:true});
 const after=await ledger.read(f.id);
 assert.equal(after.schedule.inFlight,undefined);
 assert.deepEqual(after.schedule.from,d.schedule.from);
 assert.equal(after.dreamNotice,undefined);
 assert.equal(f.calls.length,0);
});

test('long research keeps new, requested and cited excerpts and preserves handles for every question',async()=>{
 const {researchWindow}=await import('./investigation.mjs');
 const entries=Array.from({length:100},(_,i)=>({ref:'E'+(i+1),for:[i===3?'Q2':'Q1'],text:'x'.repeat(1000)}));
 const first=researchWindow(entries,new Set(entries.map(e=>e.ref)),new Set());
 assert.deepEqual(first,entries);
 const next=researchWindow(entries,new Set(['E2','E100']),new Set(['E1']));
 assert.ok(next.length<20);
 assert.deepEqual(next.slice(0,3).map(e=>e.ref),['E1','E2','E4']);
 assert.equal(next.at(-1).ref,'E100');
 assert.equal(entries.length,100);
});

test('a workspace quota failure stops before assessment and leaves unread input resumable',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 f.source.workspace.search=async()=>assert.fail('no more research after quota');
 await f.enable();await f.configure();f.add('Explore routing.');
 f.response=input=>{
  if(input.questions)throw Object.assign(Error('private diagnostic'),{code:'subscription-limit'});
  if(input.checks?.length)assert.fail('assessment must wait for research');
  return {changes:[]};
 };
 await f.send();await f.settle();
 const run=(await f.memory.store.read(f.id)).runs[0],local=await f.scheduler.local.read(f.id);
 assert.equal(run.reason,'quota');assert.equal(local.schedule.from.bytes,100);
 assert.equal(local.resume.id,run.id);
 assert.doesNotMatch(JSON.stringify(run),/private diagnostic/);
});

test('duplicate synthesis stays independent of a related expansion and reports step usage',async t=>{
 const f=await savedFixture(t,['Check warehouse inventory at dispatch.','Check warehouse inventory upon delivery.']);
 const incoming='At dispatch, check warehouse inventory.';
 f.response=input=>input.candidates?{changes:[],links:[
  {candidate:'C1',target:'M1',action:'duplicate'},
  {candidate:'C1',target:'M2',action:'complementary'}
 ]}:{changes:[{kind:'decision',text:incoming,sources:['S1']}]};
 f.consolidate=input=>relationships(input,'separate');
 f.write=g=>{assert.equal(g.originals.length,2);return 'Verify warehouse inventory at dispatch.';};
 const data=await f.play(incoming),run=data.runs[0];
 assert.equal(run.status,'completed');
 assert.equal(data.revisions.at(-1).claims.length,2);
 assert.equal(run.flow.matches[0].links.find(e=>e.relation==='complementary').held,'duplicateFirst');
 assert.equal(run.flow.timings.extract.tokens,144);
 assert.equal(Object.values(run.flow.timings).reduce((n,s)=>n+s.tokens,0),run.tokens);
});

test('unanswered historical review waits for relevant chat or changed file evidence before research',async t=>{
 const f=await withFiles(t);
 f.source.staged=true;
 f.source.workspace.search=async()=>({files:[]});
 await f.memory.store.change(f.id,(await f.memory.store.read(f.id)).version,d=>revise(d,[f.claims[0]],'one'));
 f.response=input=>input.questions?{actions:[],findings:[]}:{changes:[],checks:input.checks?.map(id=>({id,result:'unresolved',gap:'history',sources:[],usefulness:'keep',related:''}))};
 await f.configure();await f.enable();
 for(const [message,count] of [['Some news',1],['Unrelated note',1],['Harvest routing benchmark record',2],['Changed file',3]]){
  if(count===3)f.text+='\nBenchmark execution result';
  f.add(message);await f.send();await f.settle();
  const {latest}=await f.memory.dream(f.id);
  assert.equal(latest.status,'completed');
  assert.equal(f.calls.filter(c=>c.purpose==='memory.investigate').length,count,message);
 }
});

test('downstream research reuses the cited excerpt without repeating the entire initial scan',async()=>{
 const {workspaceFor}=await import('./dream-workspace.mjs');
 const inputs=[],prior=[{id:'a',kind:'fact',text:'Release tooling'}];
 const run={calls:0,characters:0,flow:{corroboration:['a'],forgetting:[],saved:{candidates:[],pairs:[],selected:0}}};
 const work={depth:1,search:assert.fail,investigate:async()=>({status:'matched',files:['extra','relevant'].map(path=>({path,start:1,end:2,targets:['a']}))})};
 const verify=async()=>{};
 const open=async({files})=>files.map(({path,targets})=>({targets,key:path,text:path,revision:path}));
 const ws=workspaceFor({run,work,prior,open,verify});
 const generation={generateText:async req=>{
  const input=JSON.parse(req.input);inputs.push(input.currentState.workspace);
  return {text:JSON.stringify({actions:[],findings:[{check:'Q1',summary:'Relevant',refs:[input.currentState.workspace.find(x=>x.text==='relevant').ref]}]})};
 }};
 for(const branch of ['corroboration','consolidation']){
  await ws.research(branch,['a'],{state:{notes:[]},candidates:[]},{generation,signal:new AbortController().signal,run,verify});
 }
 assert.deepEqual(inputs.map(list=>list.map(e=>e.text)),[['extra','relevant'],['relevant']]);
 assert.equal(ws.snapshot().rows.length,2);
});
