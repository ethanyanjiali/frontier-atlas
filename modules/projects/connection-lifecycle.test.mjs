import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Projects} from './service.mjs';
import {terminalLauncher} from '../agent-sessions/terminal.mjs';
const ref='11111111-2222-4333-8444-555555555555';
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'atlas-lifecycle-'));let service,calls=0,writable=true;
 const contextRoot=join(root,'handoffs');
 async function boot(){
  const terminal=terminalLauncher({contextRoot,readConfig:async()=>({}),platform:'darwin',runner:async()=>{calls++;return {code:0,stdout:'/dev/ttys001'};}});
  service=await new Projects({directory:join(root,'Projects'),graphId:'fixture',knowledge:{catalog:async()=>({nodes:[],artifacts:[]})},sessions:{terminal},canWrite:async()=>writable}).init();return service;
 }
 t.after(async()=>{await service?.close();await rm(root,{recursive:true,force:true});});
 await boot();let p=await service.create({name:'Agent reconnect fixture'});
 // Initial handoff goes through the real file writer, without running an agent.
 p=await service.addSession(p.id,{version:p.version,client:'antigravity',reference:ref});
 const exported=await service.handoff(p.id);
 const opened=await service.sessions.terminal.open({client:'antigravity',binary:'/fixture/agy',directory:root},p.sessions[0],{markdown:exported.markdown,fresh:true});
 await service.store.change(p.id,undefined,d=>{d.sessions[0].contextFile=opened.contextFile;d.sessions[0].launchState='opened';});
 return {boot,get service(){return service;},root,id:p.id,path:opened.contextFile,get calls(){return calls;},setWritable:v=>writable=v};
}
function connection(markdown){return {url:markdown.match(/^Base URL: (.+)$/m)?.[1],token:markdown.match(/^Bearer token: (.+)$/m)?.[1]};}
async function get(c,path='/context'){return fetch(c.url+path,{headers:{Authorization:'Bearer '+c.token}});}

test('Atlas closes safely and restores the same Antigravity handoff before any Show/Open action',async t=>{
 const f=await fixture(t),first=connection(await readFile(f.path,'utf8'));assert.equal((await get(first)).status,200);
 assert.ok(f.path.startsWith(await realpath(join(f.root,'handoffs'))));assert.equal((await stat(f.path)).mode&0o777,0o600);
 const before=await f.service.store.get(f.id);await f.service.close();
 const offline=await readFile(f.path,'utf8');assert.match(offline,/Atlas is offline/);assert.ok(!offline.includes(first.token));
 await assert.rejects(get(first));
 await f.boot();const renewed=connection(await readFile(f.path,'utf8'));
 assert.notEqual(renewed.token,first.token);assert.equal((await get(renewed)).status,200);assert.equal(f.calls,1,'No focusing, new terminals or injected prompts on restart');
 const after=await f.service.store.get(f.id);assert.deepEqual(after,before,'Startup renewal does not invent progress or a new handoff timestamp');
 assert.equal((await get({...renewed,token:first.token})).status,401);
 const reply=await fetch(renewed.url+'/progress',{method:'POST',headers:{Authorization:'Bearer '+renewed.token,'Content-Type':'application/json'},body:JSON.stringify({text:'Final checkpoint after reconnect'})});assert.equal(reply.status,404);
 assert.deepEqual(await f.service.store.get(f.id),before);
 assert.doesNotMatch(await readFile(f.path,'utf8'),/checkpoint|POST|unsynced/i);
 assert.ok(!(await readFile(f.service.store.file,'utf8')).includes(renewed.token));
});

test('deleted legacy temporary handoffs are recreated automatically on graph reopen',async t=>{
 const f=await fixture(t),legacy=await mkdtemp(join(tmpdir(),'atlas-agent-context-')),path=join(legacy,'CONTEXT.md');t.after(()=>rm(legacy,{recursive:true,force:true}));
 await f.service.store.change(f.id,undefined,p=>p.sessions[0].contextFile=path);await f.service.close();await rm(legacy,{recursive:true,force:true});
 await f.boot();assert.equal((await get(connection(await readFile(path,'utf8')))).status,200);assert.equal(f.calls,1);
});
for(const action of ['revoke','disconnect'])test(action+' cannot silently regain access after restarting Atlas',async t=>{
 const f=await fixture(t),live=connection(await readFile(f.path,'utf8'));
 await f.service[action](f.id,{version:(await f.service.store.get(f.id)).version});assert.equal((await get(live)).status,401);
 assert.ok(!(await readFile(f.path,'utf8')).includes(live.token));await f.service.close();await f.boot();
 assert.equal(f.service.bridge.tokens.size,0);assert.doesNotMatch(await readFile(f.path,'utf8'),/^Bearer token:/m);assert.equal(f.calls,1);
});
test('read-only graph reopen never renews external access',async t=>{
 const f=await fixture(t);await f.service.close();f.setWritable(false);await f.boot();assert.equal(f.service.bridge.tokens.size,0);assert.match(await readFile(f.path,'utf8'),/Atlas is offline/);
});
