import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {agentSessions} from '../agent-sessions/index.mjs';
import {Projects} from './service.mjs';import {createLlmClient} from '../llm/index.mjs';
const reference='11111111-2222-4333-8444-555555555555';
async function fixture(t,{ask,generate,supports=()=>true}={}){
 const directory=await mkdtemp(join(tmpdir(),'atlas-progress-test-'));let writable=true;const calls=[];
 const generation=createLlmClient({readConfig:async()=>({provider:'fixture',model:'custom-model'}),providers:{fixture:{requiresKey:false,generateText:async(_config,request)=>{calls.push(request);return generate?generate(request):{text:JSON.stringify(request.purpose==='projects.progress-question'?{question:'What changed since the checkpoint?'}:{summary:'Outline drafted; sources not verified.',delta:'Outline drafted; sources not verified.',hasChanges:true,blockers:'Waiting on review',nextStep:'Verify evidence'}),model:'custom-model',provider:'fixture'};}}}});
 const sessions={supports,ask:async(s,q,checkpoint)=>{calls.push({session:s,question:q,checkpoint});return ask?ask(s,q,checkpoint):{client:s.client,sessionId:s.reference,text:'I drafted an outline. Sources not verified. Waiting on review; next verify evidence.'};}};
 const service=await new Projects({directory,graphId:'fixture',generation,sessions,knowledge:{catalog:async()=>({nodes:[],artifacts:[]})},canWrite:async()=>writable}).init();
 t.after(async()=>{await service.close();await rm(directory,{recursive:true,force:true});});let p=await service.create({name:'Resume',objective:'Build resume from saved sources'});p=await service.addSession(p.id,{version:p.version,client:'codex',reference,label:'My agent'});
 return {service,p,calls,directory,setWritable:value=>writable=value};
}
test('a check uses the connected session and configured provider, preserves uncertainty and status',async t=>{
 const {service,p,calls}=await fixture(t);assert.deepEqual(await service.checks.start(p.id),{accepted:true});await service.checks.close();const saved=await service.store.get(p.id);assert.equal(saved.progressCheck.status,'complete');assert.equal(saved.status,'active');assert.equal(saved.progress.length,1);assert.equal(saved.progress[0].model,'custom-model');assert.equal(saved.progress[0].sessionId,p.currentSessionId);assert.match(saved.progress[0].text,/not verified/);assert.equal(calls[1].session.reference,reference);assert.equal(calls[0].purpose,'projects.progress-question');assert.equal(calls[2].purpose,'projects.progress-summary');assert.match(calls[2].input,/Sources not verified/);assert.ok(saved.progress[0].evidence.reply);
});
test('Antigravity saved history reaches the configured Atlas provider and new connection timeline',async t=>{
 let reads=0;
 const native=agentSessions({home:'/missing-fixture-home',env:{PATH:'/fixture'},readAntigravity:async(_binary,id)=>{assert.equal(id,reference);reads++;return 'Saved Antigravity conversation:\nAssistant: Revised the outline. Review is still pending.';},runner:()=>{throw Error('No native model prompt is allowed.');}});
 const {service,p,calls}=await fixture(t,{supports:client=>native.supports(client),ask:(s,q,c)=>native.ask(s,q,c)});
 await service.progress(p.id,{text:'Original outline recorded.'},p.currentSessionId);
 const current=await service.store.get(p.id),connected=await service.addSession(p.id,{version:current.version,client:'antigravity',reference,label:'New agent'});
 await service.checks.start(p.id);await service.checks.close();const saved=await service.store.get(p.id);
 assert.equal(reads,1);assert.equal(saved.progressCheck.status,'complete');assert.equal(saved.progress[0].sessionId,p.currentSessionId);assert.equal(saved.progress.at(-1).sessionId,connected.currentSessionId);
 assert.equal(saved.currentState.evidence.client,'antigravity');assert.equal(saved.currentState.evidence.sessionId,reference);assert.equal(saved.currentState.provider,'fixture');assert.match(calls.at(-1).input,/Revised the outline/);assert.match(calls.at(-1).input,/Original outline recorded/);
});
test('checking a running Codex session snapshots its history and attributes the report to the original connection',async t=>{
 const source={owner:'interactive-terminal',turns:['Drafted outline; review remains.']},before=JSON.stringify(source);let snapshots=0;
 const native=agentSessions({home:'/missing-fixture-home',runner:async(_binary,args)=>{
  if(args[0]==='login')return {code:0,stdout:'Logged in using ChatGPT',stderr:''};
  if(args[1]==='resume')return {code:1,stdout:'',stderr:'thread-store conflict: already has an active writer'};
  assert.deepEqual(args.slice(0,2),['exec','fork']);assert.ok(args.includes('--ephemeral'));assert.equal(args.at(-2),reference);snapshots++;
  const snapshot=[...source.turns,'Report-only query'];await writeFile(args[args.indexOf('--output-last-message')+1],snapshot[0]);
  return {code:0,stdout:JSON.stringify({type:'thread.started',thread_id:'22222222-2222-4222-8222-222222222222'}),stderr:''};
 }});
 const {service,p,calls}=await fixture(t,{ask:(s,q)=>native.ask(s,q)});
 await service.checks.start(p.id);await service.checks.close();const saved=await service.store.get(p.id);
 assert.equal(saved.progressCheck.status,'complete');assert.equal(snapshots,1);assert.equal(JSON.stringify(source),before);
 assert.equal(saved.currentSessionId,p.currentSessionId);assert.equal(saved.sessions.length,1);assert.equal(saved.progress.at(-1).sessionId,p.currentSessionId);assert.equal(saved.progress.at(-1).evidence.sessionId,reference);assert.match(calls.at(-1).input,/Drafted outline; review remains/);
});
test('simultaneous checks are deduplicated and connection changes are blocked while running',async t=>{
 let release;const gate=new Promise(r=>release=r);const {service,p,calls}=await fixture(t,{ask:async()=>{await gate;return {client:'codex',sessionId:reference,text:'No new work.'};}});
 try{const results=await Promise.allSettled([service.checks.start(p.id),service.checks.start(p.id)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.status,409);await assert.rejects(service.addSession(p.id,{version:(await service.store.get(p.id)).version,client:'claude-code',reference}),e=>e.status===409);assert.equal((await service.store.get(p.id)).progress.length,0);}finally{release();await service.checks.close();}assert.equal(calls.filter(c=>c.session).length,1);
});
test('agent failure records an error and never fabricates a checkpoint',async t=>{const {service,p,calls}=await fixture(t,{ask:async()=>{throw Error('Session is unavailable on this Mac.');}});await service.checks.start(p.id);await service.checks.close();const saved=await service.store.get(p.id);assert.equal(saved.progress.length,0);assert.equal(saved.progressCheck.status,'error');assert.match(saved.progressCheck.error,/unavailable/);assert.equal(calls.length,2);});
test('an in-flight agent report cannot append after the final project entry',async t=>{
 let release;const gate=new Promise(r=>release=r);
 const {service,p}=await fixture(t,{ask:async()=>{await gate;return {client:'codex',sessionId:reference,text:'Late report'};}});
 try{await service.checks.start(p.id);const current=await service.store.get(p.id);await service.closeProject(p.id,{version:current.version,status:'completed',note:'Finished.'});}finally{release();await service.checks.close();}
 const saved=await service.store.get(p.id);assert.equal(saved.status,'completed');assert.equal(saved.progress.length,1);assert.equal(saved.progress[0].kind,'closure');assert.equal(saved.progressCheck.changed,false);
});
test('invalid model output never becomes a progress entry and releases the job for retry',async t=>{const {service,p}=await fixture(t,{generate:async()=>({text:'not JSON'})});for(let i=0;i<2;i++){await service.checks.start(p.id);await service.checks.close();assert.equal(service.checks.busy(),false);}const saved=await service.store.get(p.id);assert.equal(saved.progress.length,0);assert.equal(saved.progressCheck.status,'error');});
test('read-only and unsupported clients do not invoke models or agents',async t=>{const {service,p,calls,setWritable}=await fixture(t,{supports:()=>false});await assert.rejects(service.checks.start(p.id),e=>e.status===422);setWritable(false);await assert.rejects(service.checks.start(p.id),e=>e.status===423);assert.deepEqual(calls,[]);});
test('a graph becoming read-only prevents appending the eventual report',async t=>{let release;const gate=new Promise(r=>release=r);const {service,p,setWritable}=await fixture(t,{ask:async()=>{await gate;return {client:'codex',sessionId:reference,text:'Finished outline'};}});await service.checks.start(p.id);setWritable(false);release();await service.checks.close();const saved=await service.store.get(p.id);assert.equal(saved.progress.length,0);assert.equal(saved.progressCheck.status,'error');});
test('backend restart marks an interrupted check retryable without appending progress',async t=>{const {service,p,directory}=await fixture(t);await service.store.change(p.id,undefined,d=>{d.progressCheck={status:'running',id:'old'};});const reopened=await new Projects({directory,graphId:'fixture',knowledge:{}}).init();t.after(()=>reopened.close());const saved=await reopened.store.get(p.id);assert.equal(saved.progressCheck.status,'error');assert.match(saved.progressCheck.error,/restarted/);assert.equal(saved.progress.length,0);});
for(const nextClient of ['claude-code','antigravity'])test('switching to '+nextClient+' preserves historical attribution but only asks the current session',async t=>{const {service,p,calls}=await fixture(t);await service.progress(p.id,{text:'Prior checkpoint'},p.currentSessionId);const latest=await service.store.get(p.id);const changed=await service.addSession(p.id,{version:latest.version,client:nextClient,reference:'22222222-2222-4333-8444-555555555555',label:'New agent'});await service.checks.start(p.id);await service.checks.close();assert.equal(calls[1].session.id,changed.currentSessionId);assert.match(calls[0].input,/Prior checkpoint/);assert.equal((await service.store.get(p.id)).progress[0].sessionId,p.currentSessionId);await assert.rejects(service.progress(p.id,{text:'Old session'},p.currentSessionId),e=>e.status===403);});
test('the same external session cannot be queried concurrently by two projects',async t=>{
 let release;const gate=new Promise(r=>release=r);const {service,p}=await fixture(t,{ask:async()=>{await gate;return {client:'codex',sessionId:reference,text:'No changes.'};}});let other=await service.create({name:'Other'});other=await service.addSession(other.id,{version:other.version,client:'codex',reference});
 try{await service.checks.start(p.id);await assert.rejects(service.checks.start(other.id),e=>e.status===409);assert.equal((await service.store.get(other.id)).progressCheck,undefined);}finally{release();await service.checks.close();}
});

test('restart preserves a failed attempt until retry replaces it with a successful summary',async t=>{
 let fails=true,asks=0;
 const {service,p,directory}=await fixture(t,{ask:async s=>{asks++;if(fails)throw Error('Previous attempt failed');return {client:s.client,sessionId:s.reference,text:'Drafted outline.'};}});
 await service.checks.start(p.id);await service.checks.close();const failed=await service.store.get(p.id);assert.equal(failed.progressCheck.status,'error');assert.ok(failed.progressCheck.finishedAt);
 await service.close();fails=false;
 const reopened=await new Projects({directory,graphId:'fixture',knowledge:{},generation:service.checks.generation,sessions:service.sessions}).init();t.after(()=>reopened.close());
 assert.deepEqual((await reopened.store.get(p.id)).progressCheck,failed.progressCheck);assert.equal(asks,1);
 await reopened.checks.start(p.id);await reopened.checks.close();const saved=await reopened.store.get(p.id);
 assert.equal(asks,2);assert.equal(saved.progressCheck.status,'complete');assert.notEqual(saved.progressCheck.id,failed.progressCheck.id);assert.equal(saved.progressCheck.error,undefined);assert.ok(saved.currentState.summary);assert.equal(saved.progress.length,1);
});


test('both report stages receive the real Atlas baseline and recent deltas',async t=>{
 const {service,p,calls}=await fixture(t);await service.progress(p.id,{text:'Published v0.1 with 19 tests.'},p.currentSessionId);
 await service.checks.start(p.id);await service.checks.close();const request=calls.find(c=>c.session);assert.equal(request.checkpoint.previous,'Published v0.1 with 19 tests.');assert.equal(request.checkpoint.recentUpdates[0].text,'Published v0.1 with 19 tests.');assert.ok(request.checkpoint.previousAt);const summary=JSON.parse(calls.at(-1).input);assert.deepEqual(summary.recentUpdates,request.checkpoint.recentUpdates);
});
test('unchanged history cannot generate repeated new baselines, but a continued session can',async t=>{
 let n=0,native=reference;const {service,p}=await fixture(t,{ask:async()=>({text:'Actual session report',client:'codex',sessionId:native,sourceSessionId:reference}),generate:async r=>({text:JSON.stringify(r.purpose==='projects.progress-question'?{question:'Changes?'}:{summary:'Current project state',delta:'Reworded baseline '+(++n),hasChanges:true,blockers:'',nextStep:''})})});
 let activity={identity:'same-history',bytes:100,modifiedAt:123};service.sessions.activity=async()=>({...activity});
 await service.checks.start(p.id);await service.checks.close();await service.checks.start(p.id);await service.checks.close();let saved=await service.store.get(p.id);assert.equal(saved.progress.length,1);assert.equal(saved.progressCheck.changed,false);
 native='22222222-2222-4333-8444-555555555555';activity={...activity,bytes:100000,modifiedAt:456};await service.checks.start(p.id);await service.checks.close();saved=await service.store.get(p.id);assert.equal(saved.progress.length,2);assert.equal(saved.currentState.evidence.sessionId,native);assert.equal(saved.currentState.evidence.sourceSessionId,reference);assert.deepEqual(saved.currentState.evidence.activity,activity);
});

test('no-change summaries do not advance the recorded timeline baseline',async t=>{
 let callsToSummary=0;
 const {service,p,calls}=await fixture(t,{generate:async request=>{
  if(request.purpose==='projects.progress-question')return {text:JSON.stringify({question:'What changed since the timeline checkpoint?'})};
  callsToSummary++;
  return {text:JSON.stringify({summary:'An outreach draft is ready; it has not been sent.',delta:callsToSummary===1?'':'Drafted the outreach note; sending remains unconfirmed.',hasChanges:callsToSummary>1,blockers:'',nextStep:''})};
 }});
 await service.progress(p.id,{text:'Research kit completed.'},p.currentSessionId);
 const baseline=(await service.store.get(p.id)).progress[0];
 await service.checks.start(p.id);await service.checks.close();
 let saved=await service.store.get(p.id);assert.equal(saved.progressCheck.changed,false);assert.equal(saved.progress.length,1);assert.match(saved.currentState.summary,/draft/);
 await service.checks.start(p.id);await service.checks.close();
 const secondQuestion=calls.filter(c=>c.purpose==='projects.progress-question')[1],secondReport=JSON.parse(calls.filter(c=>c.purpose==='projects.progress-summary')[1].input);
 assert.equal(JSON.parse(secondQuestion.input).previous,baseline.text);assert.equal(secondReport.previous,baseline.text);assert.equal(secondReport.previousAt,baseline.at);assert.match(secondReport.lastCheck.summary,/not been sent/);
 saved=await service.store.get(p.id);assert.equal(saved.progress.length,2);assert.equal(saved.progressCheck.changed,true);assert.match(saved.progress[1].text,/sending remains unconfirmed/);
 await service.checks.start(p.id);await service.checks.close();
 assert.equal(JSON.parse(calls.filter(c=>c.purpose==='projects.progress-summary')[2].input).previous,saved.progress[1].text);
 assert.equal((await service.store.get(p.id)).progress.length,2,'repeated draft reports must not duplicate the timeline');
});
