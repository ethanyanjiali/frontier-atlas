import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,realpath,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Projects} from './service.mjs';

async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'import-')));
 const reference=randomUUID(),f={messages:[{role:'user',text:'Keep catalog, api_key=do-not-copy'}],bytes:1};
 const sessions={terminal:{close:async()=>{},prepare:async input=>{f.picked=input;return {directory:root};},open:assert.fail,create:assert.fail},importers:new Map([['codex',{normalize:v=>v?.toLowerCase(),search:async()=>[],inspect:async id=>{
  assert.equal(id,reference);return {cwd:f.cwd??tmpdir(),bytes:f.bytes,identity:'source'};
 }}]]),transcript:async()=>({messages:f.messages,partial:f.partial})};
 const s=await new Projects({directory:join(root,'Projects'),graphId:'test',sessions}).init();
 t.after(async()=>{await s.close();await rm(root,{recursive:true,force:true});});
 const preview=(fields={})=>s.importSession.perform({action:'preview',reference,archive:true,...fields});
 const attach=(v,confirm=true)=>s.importSession.perform({action:'attach',ticket:v.ticket,name:'Imported',confirm});
 return Object.assign(f,{root,reference,s,preview,attach});
}
test('host folder and exact session are linked once, without a launch or workspace writes',async t=>{
 const f=await fixture(t);
 const first=await f.preview();assert.equal(first.mismatch,true);
 await assert.rejects(f.attach(first,false),/Confirm/);
 const {id}=await f.attach(await f.preview());
 const p=await f.s.store.get(id);
 assert.equal(p.autoProgress,false);assert.equal(p.sessions[0].reference,f.reference);assert.equal(p.sessions[0].directory,f.root);
 assert.equal(p.currentSessionId,p.sessions[0].id);
 const history=await f.s.memory(id,{});
 assert.equal(history.total,1);assert.doesNotMatch(history.messages[0].text,/do-not-copy/);
 const repeated=await f.preview();assert.equal(repeated.count,0);assert.equal(repeated.duplicate,true);
 assert.equal((await f.attach(repeated)).id,id);
 f.messages.push({role:'assistant',text:'New detail'});
 assert.equal((await f.attach(await f.preview())).count,1);
 assert.equal((await f.s.memory(id,{})).total,2);
 assert.equal((await f.s.list()).projects.length,1);
 await assert.rejects(access(join(f.root,'.atlas')),{code:'ENOENT'});
});
test('attach link only to existing project and stale preview cannot change history',async t=>{
 const f=await fixture(t);
 const p=await f.s.create({name:'Existing'});
 const preview=await f.preview({id:p.id});
 f.bytes++;await assert.rejects(f.attach(preview),/changed/);
 await f.attach(await f.preview({id:p.id,archive:false}));
 assert.equal((await f.s.memory(p.id,{})).total,0);
 assert.equal((await f.s.store.get(p.id)).name,'Existing');
 const other=await f.s.create({name:'Other'});
 await assert.rejects(f.preview({id:other.id}),/already/);
});

test('only registered project importers can search or attach, even for agents with terminal support',async t=>{
 const f=await fixture(t),api=input=>f.s.importSession.perform(input);
 const {adapters}=await f.s.list();
 assert.deepEqual(adapters.filter(a=>a.capabilities.projectImport).map(a=>a.id),['codex']);
 for(const client of ['claude-code','grok','antigravity','plugin:private','unknown','']){
  await assert.rejects(api({action:'search',client}),/unavailable/);
  await assert.rejects(f.preview({client}),/unavailable/);
 }
 const v=await f.preview();
 await assert.rejects(api({action:'attach',client:'grok',ticket:v.ticket,confirm:true}),/unavailable/);
 assert.equal((await f.s.store.all()).length,0);
});
test('additional importers use their own ID rules, tickets and duplicate detection',async t=>{
 const f=await fixture(t),api=input=>f.s.importSession.perform(input);
 const client='grok';
 f.s.sessions.importers.set(client,{normalize:v=>v,inspect:async()=>({cwd:f.root,identity:'fixture'}),search:async q=>[{id:q}]});
 assert.deepEqual((await api({client,action:'search',q:'Local-ID'})).sessions,[{id:'Local-ID'}]);
 const v=await f.preview({client,archive:false});
 await assert.rejects(f.attach(v),/changed/);
 const {id}=await api({action:'attach',client,ticket:v.ticket});
 assert.equal((await f.s.store.get(id)).sessions[0].client,client);
 assert.equal((await f.preview({client})).duplicate,true);
 assert.equal((await f.preview()).duplicate,false);
});

test('folder suggestions come from an inspected session, never bypass or override the picker',async t=>{
 const f=await fixture(t),request=input=>f.s.importSession.perform(input);
 const args={reference:f.reference,directory:'/injected',suggestedDirectory:'/injected'};
 assert.equal((await request({action:'suggest',...args})).suggestedFolder,tmpdir());
 assert.equal((await request({action:'search',q:f.reference})).suggestedFolder,tmpdir());
 assert.equal(f.picked,undefined);
 const v=await f.preview({...args,archive:false});
 assert.equal(f.picked.suggestedDirectory,tmpdir());
 assert.equal(f.picked.directory,undefined);
 assert.equal(v.directory,f.root);
 assert.equal(v.mismatch,true);
 await assert.rejects(f.attach(v,false),/Confirm/);
 for(const cwd of ['relative',join(f.root,'no-such-folder'),'']){
  f.cwd=cwd;
  assert.equal((await request({action:'suggest',...args})).suggestedFolder,'');
  await f.preview({archive:false});
  assert.equal(f.picked.suggestedDirectory,'');
 }
 assert.equal((await f.s.store.all()).length,0);
});

test('failed chat copy leaves the active session in place and allows explicit link-only retry',async t=>{
 const f=await fixture(t);
 let p=await f.s.create({name:'Keep history'});
 const old=randomUUID();
 p=await f.s.addSession(p.id,{version:p.version,client:'codex',reference:old});
 const preview=await f.preview({id:p.id,relink:true,archive:false});
 const attach={action:'attach',ticket:preview.ticket,confirm:true,copyPrevious:true};
 f.s.sessions.transcript=async()=>{throw Error('Unavailable');};
 await assert.rejects(f.s.importSession.perform(attach),/still linked/);
 assert.equal((await f.s.store.get(p.id)).currentSessionId,p.currentSessionId);
 await f.s.importSession.perform({...attach,copyPrevious:false});
 const updated=await f.s.store.get(p.id);
 assert.deepEqual(updated.sessions.map(s=>s.reference),[old,f.reference]);
 assert.equal(updated.currentSessionId,updated.sessions[1].id);
});
