import test from 'node:test';import assert from 'node:assert/strict';import {createStateClient} from '../../dist/portable-state.js';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {PresentationStore,validatePreferences} from './state.mjs';

test('project agent choices survive real preference validation and reopening the store',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-agent-preferences-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const file=join(directory,'workspace.json'),store=await new PresentationStore(file,{validate:validatePreferences}).init(),errors=[];
 const fetcher=async(path,options)=>{try{const body=options?.body&&JSON.parse(options.body),state=body?await store.update(body.revision,body.value):await store.read();return {ok:true,json:async()=>({graphId:'test',...state})};}catch(error){return {ok:false,status:400,json:async()=>({error:error.message})};}};
 const client=createStateClient('/state',{fetcher,onError:error=>errors.push(error.message)});await client.load();
 const key='atlas.workspace.project-agent.11111111-2222-4333-8444-555555555555';
 for(const choice of ['claude-code','grok','antigravity','plugin:private-codex','codex']){
  await client.save({[key]:choice,'atlas.workspace.project':'project-one','atlas.workspace.project-agent.project-two':'grok'});
  const reopened=await new PresentationStore(file,{validate:validatePreferences}).init();assert.equal((await reopened.read()).value[key],choice);
  assert.equal((await reopened.read()).value['atlas.workspace.project-agent.project-two'],'grok');
 }
 assert.deepEqual(errors,[]);
 for(const key of ['unrelated.setting','atlas.workspace..agent','atlas.workspace.agent.','atlas.workspace.agent/secret','atlas.workspace.'+'a'.repeat(201)])assert.throws(()=>validatePreferences({[key]:'value'}),/Invalid workspace preferences/);
 assert.doesNotThrow(()=>validatePreferences({['atlas.workspace.'+'a'.repeat(200)]:'value'}));
});
test('queued state saves use latest revision and stop after another-tab conflict',async()=>{
 const sent=[],errors=[];let revision=0;const client=createStateClient('/state',{onError:e=>errors.push(e.message),fetcher:async(path,opts)=>{if(!opts?.body)return {ok:true,json:async()=>({graphId:'a',revision,value:null})};const body=JSON.parse(opts.body);sent.push(body);if(sent.length===3)return {ok:false,status:409,json:async()=>({error:'Conflict'})};assert.equal(body.revision,revision);return {ok:true,json:async()=>({revision:++revision,value:body.value})};}});
 await client.load();client.save({n:1});client.save({n:2});await client.flush();assert.deepEqual(sent.map(s=>s.revision),[0,1]);await client.save({n:3});await client.save({n:4});assert.equal(sent.length,3);assert.deepEqual(errors,['Conflict']);
});
test('read-only state client never writes or fetches private session state',async()=>{const c=createStateClient('/state',{readOnly:true,fetcher:()=>{throw Error('must not fetch');}});assert.equal(await c.load(),null);await c.save({});});
test('explicit public snapshot reads remain read-only',async()=>{let calls=0;const c=createStateClient('/api/presentation/tiles',{readOnly:true,publicRead:true,fetcher:async()=>{calls++;return {ok:true,json:async()=>({graphId:'snapshot',revision:0,value:{cache:'saved'}})};}});assert.deepEqual(await c.load(),{cache:'saved'});await c.save({cache:'changed'});assert.equal(calls,1);});

async function sharedPreferences(t){
 const dir=await mkdtemp(join(tmpdir(),'atlas-shared-preferences-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=await new PresentationStore(join(dir,'state.json'),{validate:validatePreferences}).init();const errors=[];let rejectWrite=false,otherGraph=false,writes=0;
 const fetcher=async(_path,options)=>{try{let state;if(options?.method==='PUT'){writes++;const body=JSON.parse(options.body);if(rejectWrite)return {ok:false,status:409,json:async()=>({error:'Wait for active work.'})};state=await store.update(body.revision,body.value);}else state=await store.read();return {ok:true,json:async()=>({graphId:otherGraph?'other':'fixture',...state})};}catch(e){return {ok:false,status:e.status||500,json:async()=>({error:e.message})};}};
 const a=createStateClient('/workspace',{fetcher,onError:e=>errors.push(e.message)}),b=createStateClient('/workspace',{fetcher,onError:e=>errors.push(e.message)});await a.load();await b.load();
 return {a,b,store,errors,get writes(){return writes;},reject:v=>rejectWrite=v,switchGraph:()=>otherGraph=true};
}
test('graph and embedded preferences save independent keys after their cached revisions diverge',async t=>{
 const {a,b,store,errors}=await sharedPreferences(t);
 await b.saveKeys({'atlas.workspace.project':'project-one'});
 await a.saveKeys({'atlas:recent-nodes:v1':'["node-one"]'});
 await b.saveKeys({'atlas.workspace.project-agent.project-one':'antigravity'});
 await a.saveKeys({'atlas:recent-nodes:v1':'["node-two","node-one"]'});
 assert.deepEqual((await store.read()).value,{'atlas.workspace.project':'project-one','atlas:recent-nodes:v1':'["node-two","node-one"]','atlas.workspace.project-agent.project-one':'antigravity'});assert.deepEqual(errors,[]);
});
test('racing preference saves retry only their explicit keys and preserve queued changes',async t=>{
 const {a,b,store,errors}=await sharedPreferences(t);
 await Promise.all([a.saveKeys({'atlas.workspace.project':'first'}),b.saveKeys({'atlas:graph-view':'mind'}),a.saveKeys({'atlas.workspace.project':'second'})]);
 assert.deepEqual((await store.read()).value,{'atlas.workspace.project':'second','atlas:graph-view':'mind'});assert.deepEqual(errors,[]);
});
test('preference business conflicts stay visible and do not permanently block later navigation',async t=>{
 const f=await sharedPreferences(t);f.reject(true);assert.equal(await f.a.saveKeys({'atlas:graph-read-only':'true'}),false);assert.equal(f.writes,1);assert.deepEqual(f.errors,['Wait for active work.']);
 f.reject(false);assert.equal(await f.a.saveKeys({'atlas:recent-nodes:v1':'["next"]'}),true);assert.deepEqual((await f.store.read()).value,{'atlas:recent-nodes:v1':'["next"]'});
});
test('preference merges refuse a different graph and read-only clients perform no I/O',async t=>{
 const f=await sharedPreferences(t);f.switchGraph();assert.equal(await f.a.saveKeys({'atlas:graph-view':'mind'}),false);assert.equal(f.writes,0);assert.match(f.errors[0],/another graph/);
 const readonly=createStateClient('/workspace',{readOnly:true,fetcher:()=>{throw Error('No I/O');}});await readonly.load();await readonly.saveKeys({'atlas:graph-view':'mind'});
});
