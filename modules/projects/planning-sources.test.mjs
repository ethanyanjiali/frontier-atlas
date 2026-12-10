import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Projects} from './service.mjs';

async function fixture(t,graphId='g'){
 const directory=await mkdtemp(join(tmpdir(),'project-planning-'));const service=await new Projects({directory,graphId,knowledge:{catalog:async()=>({nodes:[],artifacts:[{id:'output',title:'Architecture report'}]})},sessions:{ask:()=>{throw Error('Must not query agent');}}}).init();
 t.after(async()=>{await service.close();await rm(directory,{recursive:true,force:true});});return service;
}
test('Planning project evidence is current, graph-scoped, read-only and excludes connection internals',async t=>{
 const s=await fixture(t),p=await s.create({name:'Codeviz',objective:'Map SGLang and vLLM architecture'});
 assert.equal((await s.planning.search('CODEVIZ'))[0].status,'planned');
 const connected=await s.addSession(p.id,{version:p.version,client:'codex',label:'Codex',reference:'private-native-session',directory:'/private/folder',contextFile:'/private/CONTEXT.md'});
 await s.progress(p.id,{text:'Mapped the SGLang scheduler.'},connected.currentSessionId);
 await s.store.change(p.id,undefined,d=>{d.currentState={summary:'SGLang mapped',blockers:'vLLM pending',nextStep:'Map vLLM',checkedAt:'2026-12-08T00:00:00Z',sessionId:d.currentSessionId,evidence:'raw-agent-output'};d.progressCheck={status:'error',startedAt:'2026-12-08T01:00:00Z',finishedAt:'2026-12-08T01:01:00Z',error:'private-failure-detail'};d.sharedContext={'artifact:secret':'private-hash'};});
 const source=await s.planning.read({graphId:'g',id:p.id}),data=JSON.parse(source.text);
 assert.equal(source.status,'active');assert.equal(source.provenance,'saved-project');assert.equal(data.currentState.summary,'SGLang mapped');assert.equal(data.currentState.fromCurrentSession,true);assert.equal(data.progressCheck.status,'error');assert.equal(data.timeline.entries[0].text,'Mapped the SGLang scheduler.');
 assert.equal((await s.planning.search('vllm architecture'))[0].id,p.id);
 const replacement=await s.addSession(p.id,{version:(await s.store.get(p.id)).version,client:'claude-code',label:'Claude Code',reference:'private-second-session'});assert.equal(JSON.parse((await s.planning.read({graphId:'g',id:p.id})).text).currentState.fromCurrentSession,false);
 assert.doesNotMatch(JSON.stringify(source),/private-|raw-agent-output|CONTEXT\.md/);const before=await readFile(s.store.file,'utf8');await s.planning.read({graphId:'g',id:p.id});await s.planning.search('Codeviz');assert.equal(await readFile(s.store.file,'utf8'),before);
 await s.progress(p.id,{text:'vLLM engine mapped.'},replacement.currentSessionId);
 assert.equal(JSON.parse((await s.planning.read({graphId:'g',id:p.id})).text).timeline.entries[0].text,'vLLM engine mapped.');
 const other=await fixture(t,'other');assert.deepEqual(await other.planning.search('Codeviz'),[]);
 await assert.rejects(other.planning.read({graphId:'g',id:p.id}),e=>e.status===403);await assert.rejects(other.planning.read({graphId:'other',id:p.id}),e=>e.status===404);
 await assert.rejects(s.planning.read({graphId:'g',id:p.id,offset:-1}),e=>e.status===400);await assert.rejects(s.planning.read({graphId:'g',id:p.id,limit:100}),e=>e.status===400);
});
test('bounded newest-first timeline pages preserve closure outputs and no-summary state',async t=>{
 const s=await fixture(t);let p=await s.create({name:'Codeviz',objective:'Architecture explorer'});
 assert.equal(JSON.parse((await s.planning.read({graphId:'g',id:p.id})).text).currentState,null);
 for(let n=0;n<8;n++)p=await s.progress(p.id,{text:'Update '+n});
 p=await s.closeProject(p.id,{version:p.version,status:'completed',note:'Shipped',artifactIds:['output']});
 let offset=0;const texts=[];do{const source=await s.planning.read({graphId:'g',id:p.id,offset,limit:3}),data=JSON.parse(source.text);assert.equal(source.status,'completed');texts.push(...data.timeline.entries.map(e=>e.text));if(!offset)assert.deepEqual(data.timeline.entries[0].artifacts,[{id:'output',title:'Architecture report'}]);offset=data.timeline.nextOffset;}while(offset!==null);
 assert.deepEqual(texts,['Shipped','Update 7','Update 6','Update 5','Update 4','Update 3','Update 2','Update 1','Update 0']);
 await s.store.change(p.id,undefined,d=>{d.progress=Array.from({length:8},(_,i)=>({id:String(i),at:new Date().toISOString(),text:'x'.repeat(12000),actor:'user'}));});
 const page=JSON.parse((await s.planning.read({graphId:'g',id:p.id,limit:20})).text);assert.equal(page.timeline.entries.length,1);assert.equal(page.timeline.nextOffset,1);
});

test('project picker finds the full saved name and an abbreviated name without alias data',async t=>{
 const s=await fixture(t),target=await s.create({name:'Software codebase visualizer',objective:'Explain system design'});
 const exact=await s.create({name:'Codeviz',objective:'A separate matching project'});
 await s.create({name:'Résumé planning',objective:'Job search'});
 assert.deepEqual((await s.planning.search('Software codebase visualizer')).map(p=>p.id),[target.id]);
 const results=await s.planning.search('codeviz');assert.deepEqual(results.map(p=>p.id),[exact.id,target.id]);assert.equal(results[1].match,'short-name');
 assert.deepEqual(await s.planning.search('completely unrelated'),[]);assert.deepEqual(await s.planning.search('cvz'),[]);
 assert.equal((await s.planning.search('resume planning'))[0].title,'Résumé planning');
});
