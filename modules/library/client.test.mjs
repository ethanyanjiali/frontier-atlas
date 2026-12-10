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
