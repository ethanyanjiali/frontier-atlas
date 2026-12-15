import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,appendFile,readFile,rm,symlink} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {dueForCheck,ACTIVITY_COOLDOWN,QUIET_INTERVAL} from '../projects/automatic.mjs';
import {claudeContinuation} from './claude-continuation.mjs';import {agentSessions} from './index.mjs';
const old='11111111-2222-4333-8444-555555555555',next='22222222-2222-4333-8444-555555555555',other='33333333-2222-4333-8444-555555555555';
const turns=(id,n=2)=>Array.from({length:n},(_,i)=>({type:i%2?'assistant':'user',uuid:`aaaaaaaa-2222-4333-8444-${String(i).padStart(12,'0')}`,parentUuid:i?`aaaaaaaa-2222-4333-8444-${String(i-1).padStart(12,'0')}`:null,sessionId:id,cwd:'/fixture/project',message:{content:'Fixture work '+i}}));
const encode=rows=>rows.map(r=>JSON.stringify(r)).join('\n')+'\n';
async function fixture(t){const home=await mkdtemp(join(tmpdir(),'atlas-continuation-')),dir=join(home,'.claude/projects/project');await mkdir(dir,{recursive:true});t.after(()=>rm(home,{recursive:true,force:true}));const save=(id,rows)=>writeFile(join(dir,id+'.jsonl'),encode(rows));await save(old,turns(old));return {home,dir,save};}
test('a full exact conversation prefix identifies a unique continuation, never folder recency',async t=>{const {home,save}=await fixture(t);await save(next,turns(next,4));await save(other,turns(other,8).map(r=>({...r,uuid:r.uuid.replace('aaaaaaaa','bbbbbbbb')})));assert.equal(await claudeContinuation({home})(old),next);});
test('partial overlap, changed content, different working folders and sidechains are not continuations',async t=>{const {home,save}=await fixture(t);for(const rows of [turns(next,4).slice(1),turns(next,4).map((r,i)=>i===1?{...r,message:{content:'changed'}}:r),turns(next,4).map(r=>({...r,cwd:'/other'})),turns(next,4).map(r=>({...r,isSidechain:true}))]){await save(next,rows);assert.equal(await claudeContinuation({home})(old),old);}});
test('ambiguous branches stop instead of choosing the latest and symlinks are excluded',async t=>{const {home,dir,save}=await fixture(t);await save(next,turns(next,4));await save(other,turns(other,4).map((r,i)=>i===3?{...r,message:{content:'Different branch'}}:r));await assert.rejects(claudeContinuation({home})(old),/multiple continuations/);await rm(join(dir,other+'.jsonl'));await rm(join(dir,next+'.jsonl'));const outside=join(home,'outside');await writeFile(outside,encode(turns(next,4)));await symlink(outside,join(dir,next+'.jsonl'));assert.equal(await claudeContinuation({home})(old),old);});
test('continuation discovery refreshes after caching an unchanged session',async t=>{const {home,save}=await fixture(t);let now=0;const resolve=claudeContinuation({home,now:()=>now});assert.equal(await resolve(old),old);await save(next,turns(next,4));assert.equal(await resolve(old),old);now=60001;assert.equal(await resolve(old),next);});
test('activity, read-only report and custom Claude clients use the continuation without mutating logs',async t=>{const {home,dir,save}=await fixture(t);const calls=[];const clients=[{id:'plugin:private-claude',label:'Private Claude',protocol:'claude-code',executable:'/fixture/claude',args:['--profile','private']}];const sessions=agentSessions({home,clients,runner:async(binary,args,options)=>{calls.push({binary,args,input:options.input});return {code:0,stdout:JSON.stringify({result:'Published v0.9.2; gateway is still local.'}),stderr:''};}});const session={client:'plugin:private-claude',reference:old};const base=await sessions.activity(session);await save(next,turns(next,4));
 // New adapter simulates startup; no state mutation or model call during discovery.
 const fresh=agentSessions({home,clients,runner:async(binary,args,options)=>{calls.push({binary,args,input:options.input});return {code:0,stdout:JSON.stringify({result:'Published v0.9.2; gateway is still local.'}),stderr:''};}});
 const before=await readFile(join(dir,next+'.jsonl'),'utf8'),activity=await fresh.activity(session);assert.equal(activity.identity,base.identity);assert.ok(activity.bytes>base.bytes);const reply=await fresh.ask(session,'What changed?',{previous:'v0.1 was already recorded',previousAt:'2026-12-09',recentUpdates:[]});assert.equal(reply.sessionId,next);assert.equal(reply.sourceSessionId,old);assert.equal(reply.client,session.client);assert.equal(calls[0].args[calls[0].args.indexOf('--resume')+1],next);assert.deepEqual(calls[0].args.slice(0,2),['--profile','private']);assert.ok(calls[0].args.includes('--no-session-persistence'));assert.match(calls[0].input,/v0.1 was already recorded/);assert.equal(await readFile(join(dir,next+'.jsonl'),'utf8'),before);});

test('native parent rewrites do not hide an otherwise exact continuation',async t=>{const {home,save}=await fixture(t);await save(next,turns(next,4).map(r=>({...r,parentUuid:null})));assert.equal(await claudeContinuation({home})(old),next);});

test('continued conversation growth triggers the existing automatic policy without a manual refresh',async t=>{
 const {home,save}=await fixture(t),session={id:'connection',client:'claude-code',reference:old,createdAt:'2026-12-01T00:00:00Z'};
 const initial=agentSessions({home});const base=await initial.activity(session);const rows=turns(next,4);rows.at(-1).message.content='New implementation work. '.repeat(2000);await save(next,rows);
 const continued=agentSessions({home}),activity=await continued.activity(session),now=activity.modifiedAt+QUIET_INTERVAL;
 const project={status:'active',currentSessionId:session.id,sessions:[session],progress:[],currentState:{sessionId:session.id,checkedAt:new Date(now-ACTIVITY_COOLDOWN).toISOString()},activityBaseline:{...base,sessionId:session.id}};
 assert.equal(dueForCheck(project,now,activity),true);project.currentState={...project.currentState,checkedAt:new Date(now-1000).toISOString(),evidence:{sessionId:old}};assert.equal(dueForCheck(project,now,activity),true,'Recover an outdated native checkpoint without waiting another hour');project.currentState.evidence.sessionId=next;assert.equal(dueForCheck(project,now,activity),false,'The recovery exception ends after the first current-session report');assert.equal(dueForCheck(project,now,{...base,modifiedAt:activity.modifiedAt}),false);
});

test('multiple native restarts follow a proven linear continuation chain',async t=>{const {home,save}=await fixture(t);await save(next,turns(next,4));await save(other,turns(other,6));assert.equal(await claudeContinuation({home})(old),other);});

test('manual session pins bypass continuation selection across status, activity and reports',async t=>{
 const {home,save}=await fixture(t),calls=[];
 const sessions=agentSessions({home,env:{},runner:async(binary,args)=>{
  calls.push(args);return {code:0,stdout:JSON.stringify({result:'Fixture'})};
 }});
 const pinned={client:'claude-code',reference:next,pinned:true};
 assert.equal(await sessions.activity(pinned),null);
 await save(next,turns(next,4));await save(other,turns(other,6));
 assert.equal((await sessions.resolve({...pinned,pinned:false})).reference,other);
 assert.equal((await sessions.resolve(pinned)).reference,next);
 assert.equal(await sessions.key(pinned),'claude-code:'+next);
 assert.equal((await sessions.activity(pinned,{refresh:true})).bytes,Buffer.byteLength(encode(turns(next,4))));
 assert.equal(calls.length,0);
 assert.equal((await sessions.ask(pinned,'Status?')).sessionId,next);
 assert.equal(calls[0][calls[0].indexOf('--resume')+1],next);
});
