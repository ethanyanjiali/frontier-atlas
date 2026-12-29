import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm,realpath,stat,mkdir,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Projects} from './service.mjs';
import {projectFormat} from './state.mjs';

async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'atlas-formats-')));
 const file=join(root,'projects.json'),id=randomUUID(),currentSessionId=randomUUID();
 const session={id:currentSessionId,client:'codex',directory:root,label:'Initial',reference:randomUUID(),createdAt:new Date().toISOString(),launchState:'opened'};
 const legacy={id,name:'Original',objective:'Build',status:'active',version:52,scope:[],excluded:[],progress:[],sharedContext:null,sessions:[session],currentSessionId,createdAt:session.createdAt,updatedAt:session.createdAt};
 const raw=JSON.stringify({schema:1,projects:[legacy]});
 await writeFile(file,raw);
 const calls=[];
 const sessions={transcript:assert.fail,terminal:{workspaceMemory:true,prepare:async({client,session})=>({client,reference:session.reference,directory:root}),open:async(a,b,c)=>{calls.push(c);return {opened:true};},close:async()=>{}}};
 const options={directory:root,sessions,graphId:'test',knowledge:{catalog:async()=>({nodes:[],artifacts:[]})}};
 const service=await new Projects(options).init();
 service.bridge.start=async()=>{service.bridge.url='http://127.0.0.1:12345';};
 t.after(async()=>{await service.close();await rm(root,{recursive:true,force:true});});
 return {root,file,raw,id,service,legacy,options,calls};
}
test('edit revisions do not imply memory support. Reading or opening v1 leaves the workspace alone',async t=>{
 const {service,file,raw,id,root,calls}=await fixture(t);
 assert.equal((await service.store.get(id)).formatVersion,1);
 assert.doesNotMatch((await service.preview(id)).markdown,/DECISIONS.md|\/conversation\?/);
 assert.equal(await readFile(file,'utf8'),raw);
 await assert.rejects(service.launch(id,{version:52,switchAgent:true,client:'antigravity'}),/Enable project memory/);
 await service.launch(id,{version:52,client:'codex'});
 assert.equal(calls[0].memory,false);
 assert.doesNotMatch(calls[0].markdown,/HANDOFF.md/);
 await assert.rejects(stat(join(root,'.atlas')),{code:'ENOENT'});
 const added=await service.create({name:'New'});
 assert.equal(added.formatVersion,2);assert.equal(added.version,1);
 assert.match((await service.preview(added.id)).markdown,/DECISIONS.md/);
 assert.equal((await service.store.get(id)).formatVersion,1);
});
test('explicit upgrade is stale-safe, preserves existing notes, session and timeline, and survives reopen',async t=>{
 const {service,id,root,legacy,options}=await fixture(t);
 await assert.rejects(service.upgradeMemory(id,{version:51}),e=>e.status===409);
 await assert.rejects(stat(join(root,'.atlas')),{code:'ENOENT'});
 const folder=join(root,'.atlas',id);await mkdir(folder,{recursive:true});
 await writeFile(join(folder,'DECISIONS.md'),'Original note');
 await service.upgradeMemory(id,{version:52});
 const next=await new Projects(options).init();
 try{
  const p=await next.store.get(id);
  assert.equal(p.formatVersion,2);assert.equal(p.version,53);
  assert.equal(p.currentSessionId,legacy.currentSessionId);assert.equal(p.sessions[0].reference,legacy.sessions[0].reference);
  assert.deepEqual(p.progress,legacy.progress);assert.deepEqual(p.scope,legacy.scope);
  assert.match((await next.preview(id)).markdown,/HANDOFF.md/);
  const memory=await next.memory(id,{},true);
  assert.equal(memory.notes.DECISIONS,'Original note');assert.equal(memory.total,0);
  await assert.rejects(next.upgradeMemory(id,{version:53}),e=>e.status===409);
 }finally{await next.close();}
});
test('read-only or failed upgrades do not advance the format',async t=>{
 const {id,service,root}=await fixture(t);
 service.canWrite=async()=>false;
 await assert.rejects(service.upgradeMemory(id,{version:52}),e=>e.status===423);
 service.canWrite=async()=>true;
 await symlink(root,join(root,'.atlas'));
 await assert.rejects(service.upgradeMemory(id,{version:52}),/symbolic links/);
 assert.equal((await service.store.get(id)).formatVersion,1);
});
test('existing unnumbered memory projects retain support and explicit formats take precedence',()=>{
 assert.equal(projectFormat({sessions:[{memoryFolder:true}]}),2);
 assert.equal(projectFormat({memory:{key:randomUUID()}}),2);
 assert.equal(projectFormat({formatVersion:3,memory:{key:randomUUID()}}),3);
});

test('completed project enables Atlas memory without opening an agent or touching an old checkout',async t=>{
 const {service,id,root,calls}=await fixture(t);
 await service.store.change(id,52,p=>{
  p.status='completed';
  p.sessions[0].directory=join(root,'removed-checkout');
  p.progress.push({kind:'closure',id:randomUUID(),outcome:'completed',text:'Delivered the guide.',at:new Date().toISOString(),
   actor:'user',contextRevision:'',sessionId:null,artifacts:[{id:'guide',title:'Guide'}],
   analysis:{at:new Date().toISOString(),model:'fixture',outputCount:1,outcome:'Delivered',decisions:'Publish PDF',followUp:'Review'}});
 });
 const before=await service.store.get(id);
 await service.upgradeMemory(id,{version:before.version});
 const saved=await service.store.get(id);
 assert.equal(saved.status,'completed');
 assert.equal(saved.formatVersion,2);
 assert.deepEqual(saved.progress,before.progress);
 assert.deepEqual(saved.sessions,before.sessions);
 assert.deepEqual(calls,[]);
 assert.ok((await service.evidence(id,{})).rows.some(r=>r.text==='Delivered the guide.'));
 assert.ok((await service.memoryScopes()).some(p=>p.id===id));
 await assert.rejects(stat(join(root,'removed-checkout')),{code:'ENOENT'});
});
