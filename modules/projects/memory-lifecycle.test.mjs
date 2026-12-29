import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,realpath,rm,readFile,stat,appendFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Memory} from '../memory/index.mjs';
import {Projects} from './service.mjs';

async function fixture(t,tracking=false){
 const root=await realpath(await mkdtemp(join(tmpdir(),'atlas-lifecycle-')));
 const f={root,requests:[],reads:[],agent:randomUUID(),messages:[{role:'user',text:'Keep the original drawings.'}]};
 const generation={generateText:async request=>{
  assert.equal(request.purpose,'memory.consolidate');
  const {evidence}=JSON.parse(request.input);
  f.requests.push(evidence);
  if(f.gate){f.started?.resolve();await f.gate.promise;}
  if(f.fail)throw Error('Provider unavailable');
  return {text:JSON.stringify({changes:[{kind:'decision',text:'Keep the drawings',sources:[evidence[0].key],replaces:''}]})};
 }};
 const memory=new Memory({...(tracking?{scheduleDirectory:join(root,'Schedule'),onAC:async()=>true}:{}),directory:join(root,'Memory'),graphId:'fixture',canWrite:async()=>true,generation,provider:async()=>'fixture'});
 const sessions={importers:new Map([['codex',{normalize:v=>v,inspect:async()=>({cwd:root})}]]),
  terminal:{workspaceMemory:true,prepare:async({client,session})=>({client,directory:root,reference:session?.reference}),create:async()=>randomUUID(),open:async()=>({opened:true}),close:async()=>{}},
  list:()=>['codex','antigravity'].map(id=>({id,capabilities:{terminalLaunch:true}})),
  transcript:async s=>{f.reads.push(s.client);return {messages:f.messages};}};
 const service=await new Projects({directory:join(root,'Projects'),graphId:'fixture',sessions,memories:memory,knowledge:{catalog:async()=>({nodes:[],artifacts:[]})}}).init();
 service.bridge.start=async()=>{service.bridge.url='http://127.0.0.1:12345';};
 t.after(async()=>{f.gate?.resolve();await service.close();await rm(root,{recursive:true,force:true});});
 const link=async()=>{
  const view=await service.importSession.perform({action:'preview',reference:f.agent});
  return (await service.importSession.perform({action:'attach',ticket:view.ticket,name:'Drawing project'})).id;
 };
 return Object.assign(f,{service,memory,link});
}

test('import learns from native text without archiving, deduplicates and consolidates again at completion',async t=>{
 const f=await fixture(t),s=f.service,id=await f.link();
 await s.lifecycle.settled(id);
 assert.equal((await s.memory(id,{})).total,0);
 assert.equal((await f.memory.summary(id)).runs[0].mode,'import');
 assert.equal((await s.longTerm(id)).claims[0].text,'Keep the drawings');
 assert.equal(f.requests[0][0].text,f.messages[0].text);
 assert.equal(await f.link(),id);
 await s.lifecycle.settled(id);
 assert.equal(f.requests.length,1);
 f.messages.push({role:'user',text:'Keep both maps.'});
 const p=await s.store.get(id);
 await s.closeProject(id,{status:'completed',note:'Original files delivered',version:p.version});
 await s.lifecycle.settled(id);
 assert.equal((await f.memory.summary(id)).runs[0].mode,'completion');
 assert.deepEqual(f.requests[1].map(r=>r.text),['Original files delivered','Keep both maps.']);
 assert.equal((await s.store.get(id)).status,'completed');
 assert.equal((await s.memory(id,{})).total,0);
 await assert.rejects(stat(join(f.root,'.atlas')),{code:'ENOENT'});
});

test('legacy completion builds historical memory without reopening, workspace changes or an archive',async t=>{
 const f=await fixture(t),s=f.service,id=await f.link();
 await s.lifecycle.settled(id);
 await s.store.change(id,undefined,p=>{p.formatVersion=1;p.status='completed';});
 f.messages.push({role:'user',text:'Preserve the original labels.'});
 const before=await s.store.get(id);
 await s.upgradeMemory(id,{version:before.version});
 await s.lifecycle.settled(id);
 const next=await s.store.get(id);
 assert.equal(next.status,'completed');
 assert.deepEqual(next.sessions,before.sessions);
 assert.equal((await f.memory.summary(id)).runs[0].mode,'enable');
 assert.equal(f.requests.at(-1)[0].text,'Preserve the original labels.');
 await assert.rejects(stat(join(f.root,'.atlas')),{code:'ENOENT'});
});

test('background handoff holds launch on failed memory and lets the user explicitly continue',async t=>{
 const f=await fixture(t),s=f.service,id=await f.link();
 await s.lifecycle.settled(id);
 const before=await s.store.get(id);
 f.messages.push({role:'user',text:'Unfinished work'});
 f.fail=true;f.gate=Promise.withResolvers();f.started=Promise.withResolvers();
 let opened=0;
 s.sessions.terminal.open=async()=>{opened++;return {opened:true};};
 const input={switchAgent:true,background:true,client:'antigravity',version:before.version};
 assert.ok((await s.launch(id,input)).background);
 await f.started.promise;
 assert.equal(s.handoffStatus()[id].phase,'memory');
 assert.ok(s.handoffStatus()[id].total>=1);
 assert.equal(opened,0);
 const history=await s.memory(id,{});
 assert.equal(history.total,2);
 assert.equal(history.latest,null);
 assert.equal((await s.store.get(id)).currentSessionId,before.currentSessionId);
 await assert.rejects(s.launch(id,{...input,version:(await s.store.get(id)).version}),/already opening|current project/);
 f.gate.resolve();await s.launches.get(id);await new Promise(resolve=>setImmediate(resolve));
 const held=s.handoffStatus()[id];
 assert.equal(held.phase,'confirm');assert.equal(held.coverage,'memory');assert.equal(opened,0);
 assert.ok(f.reads.every(client=>client==='codex'));
 const summary=await f.memory.summary(id);
 assert.equal(summary.runs[0].mode,'switch');
 assert.equal(summary.runs[0].status,'failed');
 assert.equal(summary.entries.length,1);
 const result=await s.launch(id,{...input,background:false,allowStale:true,version:held.version});
 assert.equal((await s.store.get(id)).currentSessionId,result.sessionId);
 assert.equal(opened,1);
});

test('switch publishes outgoing memory and writes focus before creating or opening the next session',async t=>{
 const f=await fixture(t),s=f.service,id=await f.link();
 await s.lifecycle.settled(id);
 f.messages.push({role:'user',text:'Preserve the map.'});
 f.gate=Promise.withResolvers();f.started=Promise.withResolvers();
 let created=false,opened=false;
 s.sessions.terminal.create=async()=>{created=true;return randomUUID();};
 s.sessions.terminal.open=async()=>{
  assert.equal((await f.memory.summary(id)).runs[0].status,'completed');
  assert.match(await readFile(join(f.root,'.atlas',id,'FOCUS.md'),'utf8'),/Keep the drawings/);
  opened=true;return {opened:true};
 };
 const version=(await s.store.get(id)).version;
 const task=s.launch(id,{switchAgent:true,client:'antigravity',version});
 await f.started.promise;assert.equal(created,false);assert.equal(opened,false);
 f.gate.resolve();await task;assert.ok(opened);assert.ok(f.reads.every(v=>v==='codex'));
});

test('switch syncs only the managed part of working notes and preserves handwritten text after revocation',async t=>{
 const f=await fixture(t),s=f.service,id=await f.link();
 await s.lifecycle.settled(id);
 await s.launch(id,{switchAgent:true,client:'antigravity',version:(await s.store.get(id)).version});
 await s.lifecycle.settled(id);
 const path=join(f.root,'.atlas',id,'DECISIONS.md');
 assert.match(await readFile(path,'utf8'),/Keep the drawings/);
 await appendFile(path,'Authored note\n');
 const state=await s.longTerm(id);
 await s.longTerm(id,{action:'revoke',version:state.version,id:state.claims[0].id});
 const notes=await readFile(path,'utf8');
 assert.match(notes,/Authored note/);assert.doesNotMatch(notes,/Keep the drawings/);
});

test('the first launch supplies previously imported decisions before opening the agent',async t=>{
 const f=await fixture(t),s=f.service,id=await f.link();
 await s.lifecycle.settled(id);
 const path=join(f.root,'.atlas',id,'DECISIONS.md');
 await assert.rejects(stat(path),{code:'ENOENT'});
 let contents;
 s.sessions.terminal.open=async()=>{contents=await readFile(path,'utf8');return {opened:true};};
 await s.launch(id,{version:(await s.store.get(id)).version});
 assert.match(contents,/Keep the drawings/);
 assert.equal(f.requests.length,1);
});

test('missing native messages leave a visible empty state and no charge. A later import can recover',async t=>{
 const f=await fixture(t),s=f.service;
 f.messages=[];
 const id=await f.link();
 await s.lifecycle.settled(id);
 const state=await s.longTerm(id);
 assert.equal(state.lifecycle.status,'empty');
 assert.match(state.lifecycle.coverage,/unavailable/);
 assert.equal(f.requests.length,0);
 f.messages=[{role:'user',text:'Keep both drawings.'}];
 assert.equal(await f.link(),id);
 await s.lifecycle.settled(id);
 assert.equal((await s.longTerm(id)).claims.length,1);
 assert.equal(f.requests.length,1);
});

test('disconnect during import prevents a late provider result from changing memory',async t=>{
 const f=await fixture(t),s=f.service;
 f.started=Promise.withResolvers();f.gate=Promise.withResolvers();
 const id=await f.link();
 await f.started.promise;
 const running=await s.longTerm(id);
 assert.equal(running.preparing,'import');
 assert.equal(running.job.mode,'import');
 assert.equal(running.job.provider,'fixture');
 assert.equal(running.job.done,0);
 assert.equal(running.job.total,1);
 await s.disconnect(id,{version:(await s.store.get(id)).version});
 f.gate.resolve();
 await s.lifecycle.settled(id);
 const state=await s.longTerm(id);
 assert.equal(state.lifecycle.status,'failed');
 assert.equal(state.claims.length,0);
 assert.ok((await s.store.get(id)).contextRevoked);
});

test('a completed writing project can rebuild from Antigravity without Git or repository documents',async t=>{
 const f=await fixture(t),s=f.service;
 const p=await s.create({name:'Essay',objective:'Write for new managers.'});
 await s.addSession(p.id,{version:p.version,client:'antigravity',reference:f.agent,directory:f.root});
 await s.store.change(p.id,undefined,d=>{d.status='completed';});
 const options={rebuild:true,native:true,repository:true,git:true};
 const {sourceOptions}=await s.memory(p.id,{recent:'1'},true);
 assert.deepEqual(sourceOptions,{docs:[],git:false});
 const version=(await s.longTerm(p.id)).version;
 const preview=await s.longTerm(p.id,{...options,version,action:'preview'});
 assert.equal(preview.calls,1);
 assert.match(preview.coverage,/Git history unavailable/);
 assert.match(preview.coverage,/README.md unavailable/);
 assert.match(preview.coverage,/AGENTS.md unavailable/);
 assert.equal(f.requests.length,0);
 await s.longTerm(p.id,{...options,version,action:'run',key:preview.key});
 await f.memory.settled(p.id);
 assert.deepEqual(f.requests[0].map(m=>m.text),[p.objective,f.messages[0].text]);
 assert.ok(f.reads.every(client=>client==='antigravity'));
 assert.equal((await s.longTerm(p.id)).claims.length,1);
 assert.equal((await s.store.get(p.id)).status,'completed');
});

test('a new document after preview requires a fresh estimate and linked files are never read',async t=>{
 const f=await fixture(t),s=f.service;
 const p=await s.create({name:'Research',objective:'Draft an outline.'});
 await s.addSession(p.id,{version:p.version,client:'codex',reference:f.agent,directory:f.root});
 const {symlink,writeFile}=await import('node:fs/promises');
 await symlink(join(f.root,'Projects','projects.json'),join(f.root,'AGENTS.md'));
 const options={version:(await s.longTerm(p.id)).version,rebuild:true,repository:true};
 const preview=await s.longTerm(p.id,{...options,action:'preview'});
 assert.match(preview.coverage,/AGENTS.md unavailable/);
 await writeFile(join(f.root,'README.md'),'Working outline');
 assert.deepEqual((await s.memory(p.id,{recent:'1'},true)).sourceOptions,{docs:['README.md'],git:false});
 await assert.rejects(s.longTerm(p.id,{...options,action:'run',key:preview.key}),/changed/);
 assert.equal(f.requests.length,0);
});

test('import and setup validate a per-build model before changing the project',async t=>{
 const {service:s,memory,agent,messages}=await fixture(t);
 const seen=[];
 memory.generation.models=async()=>({provider:'fixture',defaultModel:'a',models:[{id:'a'},{id:'b',label:'B',secret:'private'}]});
 const extraction={auto:32000};
 assert.deepEqual(await s.memoryModels(),{provider:'fixture',defaultModel:'a',extraction,models:[{id:'a',label:'a',extraction},{id:'b',label:'B',extraction}]});
 const generate=memory.generation.generateText;
 memory.generation.generateText=r=>{seen.push(r.model);return generate(r);};
 const {ticket}=await s.importSession.perform({action:'preview',reference:agent});
 const attach={action:'attach',ticket,provider:'fixture'};
 await assert.rejects(s.importSession.perform({...attach,model:'missing'}),/unavailable/);
 assert.equal((await s.list()).projects.length,0);
 const {id}=await s.importSession.perform({...attach,model:'b'});
 await s.lifecycle.settled(id);
 assert.deepEqual(seen,['b']);
 await s.store.change(id,undefined,p=>{p.formatVersion=1;p.status='completed';});
 messages.push({role:'user',text:'Keep the original labels.'});
 const {version}=await s.store.get(id);
 await assert.rejects(s.upgradeMemory(id,{version,provider:'other',model:'b'}),/changed/);
 assert.equal((await s.store.get(id)).formatVersion,1);
 await s.upgradeMemory(id,{version,provider:'fixture',model:'b'});
 await s.lifecycle.settled(id);
 assert.deepEqual(seen,['b','b']);
 assert.equal((await s.store.get(id)).status,'completed');
});

test('Codex GUI import and existing projects can use notes without a terminal, chat copy or live bridge',async t=>{
 const f=await fixture(t),s=f.service;
 const path=join(f.root,'AGENTS.md');
 await appendFile(path,'# My instructions\nStay local.\n');
 s.sessions.terminal.open=assert.fail;
 const preview=await s.importSession.perform({action:'preview',reference:f.agent});
 assert.equal(preview.canConnectNotes,true);
 const {id,noteError}=await s.importSession.perform({action:'attach',ticket:preview.ticket,name:'Maps',connectNotes:true});
 assert.equal(noteError,undefined);
 await s.lifecycle.settled(id);
 const p=await s.store.get(id),current=p.sessions[0];
 assert.ok(current.agentInstructions&&current.memoryFolder);
 assert.equal(current.reference,f.agent);
 assert.equal(current.contextFile,undefined);
 const file=await readFile(path,'utf8');
 assert.ok(file.startsWith('# My instructions\nStay local.\n'));
 assert.ok(file.includes('.atlas/'+id+'/FOCUS.md'));
 assert.doesNotMatch(file,/Keep the drawings|Bearer/);
 const saved=await s.memory(id,{},true);
 assert.equal(saved.total,0);
 assert.match(saved.notes.FOCUS,/\[Design intent\].*Keep the drawings/);
 assert.ok(saved.notes.FOCUS.includes('/memory?task=TOPIC'));
 assert.doesNotMatch(saved.notes.FOCUS,/Bearer|PROJECT_TOKEN/);
 const docs=await s.evidence(id,{repository:true});
 assert.doesNotMatch(JSON.stringify(docs.rows),/atlas-project|FOCUS.md|Keep the drawings/);
 await s.setupNotes(id,{version:p.version});
 assert.equal(await readFile(path,'utf8'),file);
 await assert.rejects(s.setupNotes(id,{version:p.version}),/changed/);
 assert.equal(f.requests.length,1);
 const state=await s.longTerm(id);
 await s.longTerm(id,{action:'revoke',version:state.version,id:state.claims[0].id});
 assert.doesNotMatch((await s.memory(id,{},true)).notes.FOCUS,/Keep the drawings/);
});

test('existing GUI import uses only the attached folder, preserves notes and refuses conflicting instructions',async t=>{
 const f=await fixture(t),s=f.service,id=await f.link();
 await s.lifecycle.settled(id);
 const p=await s.store.get(id);
 const path=join(f.root,'AGENTS.md');
 await appendFile(path,'<!-- atlas-project someone-else -->');
 await assert.rejects(s.setupNotes(id,{version:p.version}),/existing Atlas link/);
 assert.equal((await s.store.get(id)).version,p.version);
 await rm(path);
 const {symlink}=await import('node:fs/promises');
 await symlink(join(f.root,'Projects','projects.json'),path);
 await assert.rejects(s.setupNotes(id,{version:p.version}),/Unsafe/);
 await rm(path);
 await s.setupNotes(id,{version:p.version,directory:'/ignored'});
 assert.match((await s.memory(id,{},true)).notes.DECISIONS,/Keep the drawings/);
 assert.equal(f.requests.length,1);
 const next=await s.store.change(id,undefined,p=>{p.contextRevoked=true;return p;});
 await assert.rejects(s.setupNotes(id,{version:next.version}),/active Codex/);
});


test('Antigravity imports, connects working notes and serves exact Dream ranges without a launch',async t=>{
 const {agentSessions}=await import('../agent-sessions/index.mjs');
 const {dreamSource}=await import('./dream-source.mjs');
 const f=await fixture(t,true),s=f.service,client='antigravity',reference=f.agent;
 const adapters=agentSessions({listAntigravitySessions:async()=>[{id:reference,title:'Maps',cwd:f.root,updated:'2026-12-01'}],
  readAntigravity:async(_exe,id,options)=>{
   assert.equal(id,reference);assert.equal(options.transcript,true);
   return {messages:structuredClone(f.messages),partial:false};
  }});
 s.sessions={...adapters,terminal:s.sessions.terminal};
 const view=await s.importSession.perform({client,action:'preview',reference});
 assert.equal(view.canConnectNotes,true);
 const {id,noteError}=await s.importSession.perform({client,action:'attach',ticket:view.ticket,connectNotes:true});
 assert.equal(noteError,undefined);
 await s.lifecycle.settled(id);
 assert.equal((await s.longTerm(id)).claims[0].text,'Keep the drawings');
 assert.match(await readFile(join(f.root,'AGENTS.md'),'utf8'),/FOCUS.md/);
 const p=await s.store.get(id),initial=dreamSource(s,p);
 assert.equal(initial.available,true);assert.equal(initial.consult,undefined);
 f.memory.generation.models=async()=>({provider:'fixture',models:[{id:'a'}],defaultModel:'a'});
 const scheduler=f.memory.scheduler;
 await scheduler.configure(initial,{enabled:true,flow:true,mode:'manual',threshold:'balanced',provider:'fixture',model:'a',
  limits:{},notes:false,scheduleVersion:(await scheduler.local.read(id)).version});
 const from=await initial.boundary();
 f.messages.push({role:'user',text:'Keep both maps.'});
 const next=dreamSource(s,p),to=await next.boundary(),range={...next.identity,from,to};
 assert.equal((await next.activity()).bytes,to.bytes);
 const delta=await next.evidence({range});
 assert.deepEqual(delta.rows.map(r=>r.text),['Keep both maps.']);
 assert.match(delta.coverage,/Antigravity/);
 assert.equal((await s.evidence(id,{range})).rows[0].text,'Keep both maps.');
 await assert.rejects(s.evidence(id,{range:{...range,client:'codex'}}),/Agent changed/);
 assert.equal(dreamSource(s,{...p,contextRevoked:true}).available,false);
 f.memory.generation.generateText=async request=>{
  const input=JSON.parse(request.input);
  if(input.questions)return {text:JSON.stringify({actions:[]})};
  if(input.candidates)return {text:JSON.stringify({changes:[],links:[],checks:input.checks?.map(id=>({id,result:'unresolved',sources:[],usefulness:'keep'}))})};
  return {text:JSON.stringify({changes:[{kind:'decision',text:'Keep both maps.',sources:['S1']}]})};
 };
 const settings=await scheduler.flow.details(next);
 assert.equal(settings.inputs.messages,1);
 await scheduler.flow.dispatch(next,{key:settings.key});
 await scheduler.flow.pending.get(id);
 const run=(await f.memory.dream(id)).latest;
 assert.equal(run.status,'completed');
 assert.equal(run.flow.messages,1);
 assert.deepEqual((await scheduler.local.read(id)).schedule.from,to);
 assert.ok((await s.longTerm(id)).claims.some(c=>c.text==='Keep both maps.'));
});

test('import validates batch size before linking and persists its project override through Budget',async t=>{
 const f=await fixture(t,true),s=f.service;
 f.messages=Array.from({length:6},(_,i)=>({role:'user',text:i+' '+ '島'.repeat(500)}));
 const preview=()=>s.importSession.perform({action:'preview',reference:f.agent});
 const {ticket}=await preview();
 const attach=extractionTokens=>s.importSession.perform({action:'attach',ticket,extractionTokens});
 for(const size of [0,-1,1.8,1023,'2000'])await assert.rejects(attach(size),/1,024/);
 assert.equal((await s.list()).projects.length,0);
 const {id}=await attach(1800);
 await s.lifecycle.settled(id);
 assert.deepEqual(f.requests.map(p=>p.length),[2,2,2]);
 assert.deepEqual(f.requests.flat().map(row=>row.text),f.messages.map(row=>row.text));
 assert.equal((await preview()).extractionTokens,1800);
 assert.equal((await s.longTerm(id)).extractionTokens,1800);
 const local=await f.memory.scheduler.local.read(id);
 assert.equal(local.schedule,undefined);
 const saved=await s.longTerm(id,{action:'dream-batch',scheduleVersion:local.version,extractionTokens:4096});
 assert.equal(saved.extractionTokens,4096);
 assert.equal((await s.longTerm(id)).extractionTokens,4096);
 assert.equal((await f.memory.scheduler.local.read(id)).schedule,undefined);
 await assert.rejects(s.longTerm(id,{action:'dream-batch',scheduleVersion:local.version,extractionTokens:null}),/changed/);
});

test('initial import resumes Claude batch 11 on Antigravity and saves both providers in one revision',async t=>{
 const f=await fixture(t,true),s=f.service,m=f.memory;
 let provider='claude-code';
 m.provider=async()=>provider;
 m.generation.models=async()=>({provider,models:[{id:'opus'},{id:'gemini'}],defaultModel:provider==='claude-code'?'opus':'gemini'});
 f.messages=Array.from({length:20},(_,i)=>({role:'user',text:'Rule '+(i+1)+' '+ '文'.repeat(530)}));
 const requests=[];
 m.generation.generateText=async({input,expectedProvider,model})=>{
  const {evidence}=JSON.parse(input);
  assert.equal(expectedProvider,provider);
  assert.equal(evidence.length,1);
  if(requests.length===10&&provider==='claude-code')throw Object.assign(Error(),{code:'subscription-limit'});
  requests.push(evidence[0].text);
  return {provider,model,text:JSON.stringify({changes:[{kind:'decision',text:evidence[0].text.slice(0,10),sources:[evidence[0].key]}]})};
 };
 const {ticket}=await s.importSession.perform({action:'preview',reference:f.agent});
 const {id}=await s.importSession.perform({action:'attach',ticket,provider,model:'opus',extractionTokens:1200});
 await s.lifecycle.settled(id);
 const paused=await s.longTerm(id);
 assert.equal(paused.staged,10);
 assert.equal(paused.history.length,0);
 provider='antigravity';
 f.messages.push({role:'user',text:'Arrived later'});
 const fields={...paused.retry,provider,model:'gemini',resume:true,version:paused.version};
 const preview=await s.longTerm(id,{...fields,action:'preview'});
 assert.equal(preview.done,10);
 assert.equal(preview.calls,10);
 assert.deepEqual(preview.handoff,{provider:'claude-code',model:'opus'});
 assert.equal(requests.length,10);
 const run={...fields,action:'run',key:preview.key};
 await assert.rejects(s.longTerm(id,{...run,resume:false}),/changed/);
 const saved=f.messages[1].text;
 f.messages[1].text='Edited';
 await assert.rejects(s.longTerm(id,run),/sources/);
 f.messages[1].text=saved;
 assert.equal((await s.longTerm(id)).staged,10);
 await s.longTerm(id,run);
 await m.settled(id);
 const result=await s.longTerm(id);
 assert.equal(result.error,undefined);
 assert.equal(result.history.length,1);
 assert.deepEqual(requests,f.messages.slice(0,20).map(r=>r.text));
 assert.equal(result.claims.length,20);
 for(const [i,c] of result.claims.entries()){
  assert.equal(c.provider,i<10?'claude-code':'antigravity');
  assert.equal(c.model,i<10?'opus':'gemini');
  assert.equal(c.evidence[0].key,'message-'+(i+1)+'@0');
 }
 const later=await s.longTerm(id,{version:result.version,action:'preview',native:true});
 assert.equal(later.changed,1);
});
