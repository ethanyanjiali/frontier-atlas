import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {Projects} from './service.mjs';import {projectRoutes} from './routes.mjs';import {Readable} from 'node:stream';
const reference='11111111-2222-4333-8444-555555555555';
async function fixture(t){
 const directory=await mkdtemp(join(tmpdir(),'atlas-project-launch-')),calls={prepare:[],create:[],open:[]};let writable=true;
 const terminal={prepare:async input=>{calls.prepare.push(input);return {client:input.client,directory:'/fixture/work',reference:input.session?.reference};},create:async(...args)=>{calls.create.push(args);return reference;},open:async(...args)=>{calls.open.push(args);return {opened:true};},close:async()=>{}};
 const service=await new Projects({directory,graphId:'fixture',sessions:{terminal},knowledge:{catalog:async()=>({nodes:[],artifacts:[]})},canWrite:async()=>writable}).init();service.bridge.start=async()=>{service.bridge.url='http://127.0.0.1:12345';};
 t.after(async()=>{await service.close();await rm(directory,{recursive:true,force:true});});return {service,terminal,calls,readonly:()=>{writable=false;}};
}
test('launch starts and records one session, then resumes that exact session with fresh context',async t=>{
 const {service,calls}=await fixture(t);let p=await service.create({name:'Resume work',objective:'Write a resume'});
 const route=projectRoutes({ready:Promise.resolve(service)}),req=Readable.from([JSON.stringify({version:p.version,client:'claude-code'})]);req.method='POST';req.url='/api/projects/'+p.id+'/launch';let body;await route(req,{writeHead(){},end(value){body=JSON.parse(value);}},req.url);assert.equal(body.opened,true);
 p=await service.store.get(p.id);assert.equal(p.status,'active');assert.equal(p.sessions.length,1);assert.equal(p.sessions[0].reference,reference);assert.equal(calls.open[0][2].fresh,true);assert.match(calls.open[0][2].markdown,/Write a resume/);assert.equal(p.sessions[0].directory,'/fixture/work');
 await service.launch(p.id,{version:p.version,client:'codex'});p=await service.store.get(p.id);
 assert.equal(calls.create.length,1);assert.equal(calls.open.length,2);assert.equal(calls.open[1][1].reference,reference);assert.equal(calls.open[1][2].fresh,false);assert.equal(calls.open[1][1].client,'claude-code');assert.equal(p.sessions.length,1);
 assert.ok(p.lastSharedAt);assert.equal(service.bridge.tokens.size,1);assert.ok(!(await readFile(service.store.file,'utf8')).includes([...service.bridge.tokens.keys()][0]));
});
test('cancelled, stale and read-only launches make no session or handoff',async t=>{
 const {service,terminal,calls,readonly}=await fixture(t);let p=await service.create({name:'Cancel'});terminal.prepare=async()=>null;
 assert.deepEqual(await service.launch(p.id,{version:p.version}),{cancelled:true});assert.equal((await service.store.get(p.id)).version,p.version);assert.equal(service.bridge.tokens.size,0);
 await assert.rejects(service.launch(p.id,{version:0}),e=>e.status===409);readonly();await assert.rejects(service.launch(p.id,{version:p.version}),e=>e.status===423);assert.equal(calls.create.length,0);assert.equal(calls.open.length,0);
});
test('failed Terminal opening preserves the prepared ID for retry and does not claim a successful handoff',async t=>{
 const {service,terminal,calls}=await fixture(t);let p=await service.create({name:'Retry'});const open=terminal.open;terminal.open=async()=>{throw Error('Terminal unavailable');};
 await assert.rejects(service.launch(p.id,{version:p.version,client:'codex'}),/Terminal unavailable/);p=await service.store.get(p.id);assert.equal(p.status,'planned');assert.equal(p.sessions[0].launchState,'prepared');assert.equal(p.lastSharedAt,undefined);assert.equal(service.bridge.tokens.size,0);
 terminal.open=open;await service.launch(p.id,{version:p.version});p=await service.store.get(p.id);assert.equal(p.status,'active');assert.equal(calls.create.length,1);assert.equal(p.sessions.length,1);
 const originalToken=[...service.bridge.tokens.keys()][0],sharedAt=p.lastSharedAt;terminal.open=async()=>{throw Error('Again');};await assert.rejects(service.launch(p.id,{version:p.version}),/Again/);assert.ok(service.bridge.tokens.has(originalToken));assert.equal(service.bridge.tokens.size,1);assert.equal((await service.store.get(p.id)).lastSharedAt,sharedAt);
});
test('duplicate clicks and concurrent edits cannot create extra sessions or launch stale projects',async t=>{
 const {service,terminal,calls}=await fixture(t);const p=await service.create({name:'Concurrent'});let ready,release;const entered=new Promise(r=>ready=r),gate=new Promise(r=>release=r);terminal.prepare=async()=>{ready();await gate;return {client:'codex',directory:'/fixture/work'};};
 const job=service.launch(p.id,{version:p.version});await entered;await assert.rejects(service.launch(p.id,{version:p.version}),e=>e.status===409);assert.equal(await service.busy(),true);
 await service.update(p.id,{version:p.version,name:'Changed'});release();await assert.rejects(job,e=>e.status===409);assert.equal(calls.create.length,0);assert.equal(calls.open.length,0);assert.equal((await service.store.get(p.id)).sessions.length,0);
});

test('opening a running session focuses it without launching, rotating credentials or changing saved handoff state',async t=>{
 const {service,terminal,calls}=await fixture(t);let p=await service.create({name:'Already working'});await service.launch(p.id,{version:p.version});p=await service.store.get(p.id);
 const before=await readFile(service.store.file),tokens=[...service.bridge.tokens.keys()];let focused=0;
 terminal.focus=async s=>{focused++;assert.equal(s.reference,reference);return true;};
 const result=await service.launch(p.id,{version:p.version});assert.equal(result.focused,true);assert.equal(focused,1);assert.equal(calls.prepare.length,1);assert.equal(calls.open.length,1);assert.equal(calls.create.length,1);
 assert.deepEqual(await readFile(service.store.file),before);assert.deepEqual([...service.bridge.tokens.keys()],tokens);
 terminal.focus=async()=>{throw Error('Could not focus the running agent');};await assert.rejects(service.launch(p.id,{version:p.version}),/Could not focus/);assert.equal(calls.open.length,1);assert.deepEqual([...service.bridge.tokens.keys()],tokens);
 terminal.focus=async()=>false;await service.launch(p.id,{version:p.version});assert.equal(calls.open.length,2);assert.equal(calls.create.length,1);assert.equal(calls.open[1][1].reference,reference);
});

test('after restart or expiry, focusing renews the original context file without starting a second agent',async t=>{
 const {service,terminal,calls,readonly}=await fixture(t);let p=await service.create({name:'Keep working'});await service.launch(p.id,{version:p.version});p=await service.store.get(p.id);
 service.bridge.tokens.clear();let focused=0,renewed=0;
 terminal.focus=async()=>{focused++;return true;};terminal.refreshContext=async(s,markdown)=>{renewed++;assert.equal(s.reference,reference);assert.match(markdown,/Keep working/);assert.ok(markdown.includes([...service.bridge.tokens.keys()][0]));return true;};
 await service.launch(p.id,{version:p.version});assert.equal(calls.open.length,1);assert.equal(renewed,1);assert.equal(service.bridge.tokens.size,1);
 p=await service.store.get(p.id);await service.launch(p.id,{version:p.version});assert.equal(renewed,1,'A live capability is preserved');
 for(const c of service.bridge.tokens.values())c.expires=0;await service.launch(p.id,{version:p.version});assert.equal(renewed,2);assert.equal(calls.open.length,1);
 p=await service.store.get(p.id);service.bridge.tokens.clear();terminal.refreshContext=async()=>{throw Error('Context file unavailable');};await assert.rejects(service.launch(p.id,{version:p.version}),/Context file unavailable/);assert.equal(service.bridge.tokens.size,0);assert.equal(calls.open.length,1);
 const before=focused;readonly();await assert.rejects(service.launch(p.id,{version:p.version}),e=>e.status===423);assert.equal(focused,before);
});

test('agent-status reports only the selected session and has no launch, credential or persistence side effects',async t=>{
 const {service,terminal,calls,readonly}=await fixture(t);let p=await service.create({name:'Status'});
 assert.deepEqual(await service.agentStatus(p.id),{sessionId:null,running:null});
 p=await service.addSession(p.id,{version:p.version,client:'codex',reference});const before=await readFile(service.store.file);let checks=0;
 terminal.isRunning=async s=>{checks++;assert.equal(s.reference,reference);assert.equal(s.id,p.currentSessionId);return true;};
 const route=projectRoutes({ready:Promise.resolve(service)});let body;const url='/api/projects/'+p.id+'/agent-status';
 assert.equal(await route({method:'GET',url},{writeHead(){},end(value){body=JSON.parse(value);}},url),true);
 assert.deepEqual(body,{sessionId:p.currentSessionId,running:true});assert.equal(checks,1);
 terminal.isRunning=async()=>false;assert.equal((await service.agentStatus(p.id)).running,false);
 terminal.isRunning=async()=>{throw Error('Process lookup unavailable');};assert.equal((await service.agentStatus(p.id)).running,null);
 readonly();terminal.isRunning=async()=>assert.fail('Readonly views do not inspect native processes');assert.equal((await service.agentStatus(p.id)).running,null);
 assert.deepEqual(await readFile(service.store.file),before);assert.equal(service.bridge.tokens.size,0);assert.deepEqual(calls,{prepare:[],create:[],open:[]});
});

test('disconnect revokes access, preserves history/context and lets a different agent start a new session',async t=>{
 const {service,calls,readonly}=await fixture(t);let p=await service.create({name:'Switch agents'});
 p=await service.update(p.id,{version:p.version,scope:[{type:'node',id:'career',descendants:true}]});
 await service.launch(p.id,{version:p.version,client:'codex'});p=await service.store.get(p.id);const prior=p.currentSessionId;
 await service.progress(p.id,{text:'Finished the outline'},prior);p=await service.store.get(p.id);const scope=p.scope;
 await service.revoke(p.id);assert.equal((await service.store.get(p.id)).currentSessionId,prior,'The legacy revoke API only revokes access');
 await service.handoff(p.id);p=await service.store.get(p.id);assert.equal(service.bridge.tokens.size,1);
 await assert.rejects(service.disconnect(p.id,{version:p.version-1}),e=>e.status===409);assert.equal(service.bridge.tokens.size,1);
 service.launches.set(p.id,Promise.resolve());await assert.rejects(service.disconnect(p.id,{version:p.version}),e=>e.status===409);service.launches.clear();
 p=await service.disconnect(p.id,{version:p.version});assert.equal(p.currentSessionId,undefined);assert.equal(service.bridge.tokens.size,0);assert.deepEqual(p.scope,scope);assert.equal(p.progress[0].sessionId,prior);assert.equal(p.sessions.length,1);
 await service.launch(p.id,{version:p.version,client:'claude-code'});p=await service.store.get(p.id);
 assert.notEqual(p.currentSessionId,prior);assert.equal(p.sessions.at(-1).client,'claude-code');assert.equal(calls.open.at(-1)[2].fresh,true);assert.equal(p.progress[0].text,'Finished the outline');
 readonly();await assert.rejects(service.disconnect(p.id,{version:p.version}),e=>e.status===423);
});

test('switching Claude IDs preserves history and scope, retires the old handoff and resumes the pinned UUID',async t=>{
 const {service,terminal,calls,readonly}=await fixture(t);
 const target='abcdef01-2222-4333-8444-555555555555';
 let p=await service.create({name:'Switch Claude sessions'});
 p=await service.update(p.id,{version:p.version,scope:[{type:'node',id:'topic',descendants:true}]});
 await service.launch(p.id,{version:p.version,client:'claude-code'});
 p=await service.store.get(p.id);
 await service.progress(p.id,{text:'First checkpoint'},p.currentSessionId);
 p=await service.store.change(p.id,undefined,d=>{
  d.sessions[0].contextFile='/fixture/old/CONTEXT.md';
  d.progressCheck={status:'error',sessionId:d.currentSessionId};
  d.activityBaseline={identity:'old-log',bytes:100,modifiedAt:1000,sessionId:d.currentSessionId};
  return d;
 });
 let notice;
 terminal.refreshContext=async(s,text)=>{notice={s,text};};
 service.sessions.activity=async(s,opts)=>{
  assert.equal(s.pinned,true);assert.equal(opts.refresh,true);
  return s.reference===target?{bytes:100}:null;
 };
 const change=(reference,version=p.version)=>service.changeSession(p.id,{reference,version});
 await assert.rejects(change('not-a-uuid'),e=>e.status===400);
 await assert.rejects(change('aaaaaaaa-0000-0000-0000-000000000000'),e=>e.status===422);
 await assert.rejects(change(target,p.version-1),e=>e.status===409);
 service.launches.set(p.id,Promise.resolve());
 await assert.rejects(change(target),e=>e.status===409);
 service.launches.clear();
 assert.deepEqual(await service.store.get(p.id),p);assert.equal(service.bridge.tokens.size,1);assert.equal(notice,undefined);
 const updated=await change(' '+target.toUpperCase()+' ');
 assert.equal(service.bridge.tokens.size,0);assert.equal(notice.s.contextFile,p.sessions[0].contextFile);assert.doesNotMatch(notice.text,/Bearer token/);
 assert.deepEqual(updated.sessions[0],p.sessions[0]);assert.deepEqual(updated.progress,p.progress);assert.deepEqual(updated.scope,p.scope);
 assert.equal(updated.sessions[1].id,updated.currentSessionId);assert.equal(updated.sessions[1].reference,target);
 assert.equal(updated.sessions[1].directory,p.sessions[0].directory);assert.equal(updated.sessions[1].contextFile,undefined);
 assert.equal(updated.lastSharedAt,undefined);assert.equal(updated.sharedContext,null);
 assert.equal(updated.progressCheck,undefined);assert.equal(updated.activityBaseline,undefined);
 await assert.rejects(service.progress(p.id,{text:'late reply'},p.currentSessionId),e=>e.status===403);
 assert.equal(calls.open.length,1);
 await service.store.init();
 assert.deepEqual(await service.store.get(p.id),updated);
 await service.launch(p.id,{version:updated.version});
 assert.equal(calls.create.length,1);assert.equal(calls.open.at(-1)[1].reference,target);
 assert.equal(calls.open.at(-1)[1].pinned,true);assert.equal(calls.open.at(-1)[2].fresh,false);
 readonly();await assert.rejects(change(target),e=>e.status===423);
});

test('a concurrent project edit during local session verification keeps the original connection',async t=>{
 const {service}=await fixture(t);
 let p=await service.create({name:'Concurrency'});
 await service.launch(p.id,{version:p.version,client:'claude-code'});p=await service.store.get(p.id);
 service.sessions.activity=async()=>{await service.update(p.id,{version:p.version,name:'Renamed'});return {bytes:128};};
 await assert.rejects(service.changeSession(p.id,{version:p.version,reference:'abcdef01-2222-4333-8444-555555555555'}),e=>e.status===409);
 assert.equal((await service.store.get(p.id)).currentSessionId,p.currentSessionId);
 assert.equal(service.bridge.tokens.size,1);
});

test('startup shares one catalog across saved sessions and scope counts work while restoration waits',async t=>{
 const {service,terminal}=await fixture(t);
 let catalogs=0,finish,started;
 const pending=new Promise(resolve=>{finish=resolve;}),reading=new Promise(resolve=>{started=resolve;});
 service.knowledge.catalog=()=>{catalogs++;started();return pending;};
 service.knowledge.scopeCatalog=async artifacts=>({nodes:[],artifacts});
 const projects=['one','two'].map(id=>({id,name:id,status:'active',formatVersion:2,objective:'',scope:[{type:'artifact',id}],excluded:[],progress:[],sessions:[{id,reference,contextFile:'fixture',client:'claude-code'}],currentSessionId:id}));
 const all=service.store.all;
 service.store.all=async()=>projects;
 const refreshed=[];
 terminal.refreshContext=async s=>{refreshed.push([s.id,s.pinned]);return true;};
 const restoration=service.restoreConnections();await reading;
 const items=projects.map(({id})=>({id,nodeIds:[],title:id}));
 assert.deepEqual(await service.scopedArtifactIds(items),new Set(['one','two']));
 finish({nodes:[],artifacts:items});await restoration;
 service.store.all=all;
 assert.equal(catalogs,1);assert.deepEqual(refreshed,[['one',true],['two',true]]);
});
