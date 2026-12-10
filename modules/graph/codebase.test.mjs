import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {codebaseSource,codebaseTarget,codebaseShortcut,codebaseUrl,codebasePreferenceKey} from '../../dist/graph-codebase-link.js';
import {openCodebase,codebaseRoutes} from './codebase.mjs';
import {GraphStore} from '../../store.mjs';import {PresentationStore,validatePreferences} from '../library/state.mjs';
import {request,response} from '../../test/http-fixture.mjs';

test('Codeviz links preserve exact paths, Unicode and reserved characters as one source parameter',()=>{
 const path="/Users/test/Projects/分析 ' $(touch nope) & #?%/repo";
 const url=codebaseUrl(path);assert.equal(new URL(url).searchParams.get('source'),path);assert.equal(codebaseSource(url),path);
 assert.equal([...new URL(url).searchParams].length,1);
 assert.equal(codebaseSource('codeviz://open?source=%2FUsers%2Ftest%2Frepos%2Fsglang'),'/Users/test/repos/sglang');
 for(const invalid of ['',null,{},'relative/repo','~/repo','file:///repo','https://example.com/repo','open "codeviz://open?source=%2Frepo"','//server/repo','/repo\0more','codeviz://other?source=%2Frepo','codeviz://open/run?source=%2Frepo','codeviz://user@open?source=%2Frepo','codeviz://open?source=%2Frepo&source=%2Fother','codeviz://open?source=%2Frepo&command=rm','codeviz://open?source=relative','codeviz://open?source=%2Frepo%0Aevil','/'+ 'x'.repeat(4096)])assert.throws(()=>codebaseSource(invalid));
});
test('Codeviz-generated remote and diagram links retain their complete destination',()=>{
 const source='/home/test/repos/分析 + & %2F',input='codeviz://open?source='+encodeURIComponent(source)+'&backend=dev-box&path=scheduler%2Fpolicy&sel=intake';
 const expected={source,path:'scheduler/policy',sel:'intake',backend:'dev-box'};
 assert.deepEqual(codebaseTarget(input),expected);
 assert.deepEqual(Object.fromEntries(new URL(codebaseUrl(input)).searchParams),expected);
 const saved=codebaseShortcut(input);assert.deepEqual(codebaseTarget(saved),expected);assert.equal(codebaseShortcut(saved),saved);
 const pasted='codeviz: //open?source=%2Fdata%2Fusers%2Ftest%2Fsource%2Fcode%2Fsglang%2Fsrc&backend=devvm26553.example.test';
 assert.deepEqual(codebaseTarget(codebaseShortcut(pasted)),{source:'/data/users/test/source/code/sglang/src',backend:'devvm26553.example.test'});
 assert.ok(codebaseShortcut(pasted).startsWith('codeviz://open?'));
 assert.equal(codebaseShortcut('codeviz://open?source=%2Flocal%2Frepo'),'/local/repo','Legacy local preferences remain paths');
 for(const prefix of ['codeviz:open','codeviz:///open','codeviz://open/'])assert.equal(codebaseTarget(prefix+'?source=%2Frepo&select=part').sel,'part');
 for(const source of ['https://github.com/sgl-project/sglang.git','ssh://git@example.org/team/repo.git','git@example.org:team/repo.git','~/repos/sglang']){
  const link='codeviz://open?source='+encodeURIComponent(source);assert.equal(codebaseSource(codebaseShortcut(link)),source);
 }
 for(const suffix of ['&backend=a&backend=b','&sel=a&select=b','&path=%00','&backend=%0Aevil','&path='+ 'x'.repeat(1025)])assert.throws(()=>codebaseTarget('codeviz://open?source=%2Frepo'+suffix));
 for(const source of ['javascript:alert(1)','file:///repo','//server/repo','relative/repo'])assert.throws(()=>codebaseTarget('codeviz://open?source='+encodeURIComponent(source)));
 assert.throws(()=>codebaseShortcut('codeviz://open?source=/'+'界'.repeat(1000)+'&backend=devbox'),/8,192/,'Normalized links must remain readable after persistence');
});
test('remote Codeviz sources bypass local inspection while local deep links retain folder validation',async()=>{
 const calls=[];const run=async(binary,args,options)=>{assert.equal(binary,'/usr/bin/open');assert.equal(options.shell,undefined);calls.push(args);};
 for(const target of [{source:'/remote/repo',backend:'dev box & analysis',path:'scheduler/policy',sel:'intake'},{source:'https://github.com/sgl-project/sglang.git',sel:'scheduler'},{source:'git@example.org:team/repo.git'}]){
  const link='codeviz://open?'+new URLSearchParams(target);
  await openCodebase(link,{platform:'darwin',inspect:()=>assert.fail('Remote sources must not be checked on this Mac'),run});
  assert.equal(calls.at(-1).length,1);assert.deepEqual(Object.fromEntries(new URL(calls.at(-1)[0]).searchParams),target);
 }
 for(const source of ['/local/repo','~/repo']){
  const link='codeviz://open?'+new URLSearchParams({source,backend:'local',path:'scheduler',sel:'intake'});
  await openCodebase(link,{platform:'darwin',home:'/fixture-home',inspect:async path=>{assert.equal(path,source.startsWith('~')?'/fixture-home/repo':source);return {isDirectory:()=>true};},run});
  assert.equal(new URL(calls.at(-1)[0]).searchParams.get('sel'),'intake');
  await assert.rejects(openCodebase(link,{platform:'darwin',inspect:async()=>{throw Error('missing')},run}),/folder is unavailable/);
 }
 assert.equal(calls.length,5);
});
test('Mac launch uses a fixed executable and one literal URL; missing folders and app failures are useful errors',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-codeviz-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 let calls=0;const run=async(binary,args,options)=>{calls++;assert.equal(binary,'/usr/bin/open');assert.deepEqual(args,[codebaseUrl(directory)]);assert.equal(options.shell,undefined);assert.equal(options.timeout,10000);};
 await openCodebase(directory,{platform:'darwin',run});assert.equal(calls,1);
 await assert.rejects(openCodebase(directory,{platform:'linux',run}),e=>e.status===422);
 await assert.rejects(openCodebase(directory+'/missing',{platform:'darwin',run}),/folder is unavailable/);
 await writeFile(join(directory,'file'),'fixture');await assert.rejects(openCodebase(join(directory,'file'),{platform:'darwin',run}),/folder is unavailable/);assert.equal(calls,1);
 await assert.rejects(openCodebase(directory,{platform:'darwin',run:async()=>{throw Error('sensitive native stderr');}}),e=>e.status===502&&!e.message.includes('sensitive')&&e.message.includes('Codeviz is installed'));
});
test('topic shortcuts persist independently, follow stable identity, and never launch a request-supplied path',async t=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-codebase-state-'));t.after(()=>rm(root,{recursive:true,force:true}));
 let graph=await new GraphStore(join(root,'graph.json')).init(),workspace=await new PresentationStore(join(root,'workspace.json'),{validate:validatePreferences}).init();
 const a=(await graph.add({title:'SGLang',parent:'technology'})).node,b=(await graph.add({title:'Another repo',parent:'technology'})).node;
 const remote=codebaseShortcut('codeviz://open?source=%2Fremote%2Fsglang&backend=devbox&path=scheduler&sel=intake');
 await workspace.update(0,{[codebasePreferenceKey(a.uuid)]:remote,[codebasePreferenceKey(b.uuid)]:'/fixture/other'});
 graph=await new GraphStore(graph.file).init();workspace=await new PresentationStore(workspace.file,{validate:validatePreferences}).init();
 const calls=[],route=codebaseRoutes({readGraph:()=>graph.read(),readPreferences:async()=>(await workspace.read()).value,launch:async path=>calls.push(path)});
 const open=async(id,body)=>{const path='/api/nodes/'+id+'/codebase/open',res=response();assert.equal(await route(request('POST',path,JSON.stringify(body||{})),res,path),true);assert.equal(res.status,200);};
 const before=await readFile(graph.file,'utf8');await open(a.uuid,{source:'/evil',command:'rm -rf'});assert.deepEqual(calls,[remote]);assert.equal(await readFile(graph.file,'utf8'),before);
 await graph.rename(a.id,{title:'Renamed'});await graph.move(a.id,{parent:b.id});await open(a.id);assert.equal(calls.at(-1),remote);
 await graph.archive(b.id);await assert.rejects(open(a.uuid),/Restore this topic/);await graph.restore(b.id);await open(b.uuid);assert.equal(calls.at(-1),'/fixture/other');
 const state=await workspace.read();await workspace.update(state.revision,{...state.value,[codebasePreferenceKey(a.uuid)]:''});await assert.rejects(open(a.uuid),/Choose a codebase/);
 await assert.rejects(open('missing'),e=>e.status===404);
 for(const method of ['GET','PUT','DELETE'])assert.equal(await route(request(method),response(),'/api/nodes/'+b.uuid+'/codebase/open'),false);
 const isolated=codebaseRoutes({readGraph:()=>graph.read(),readPreferences:async()=>({}),launch:()=>assert.fail('must not launch')});
 await assert.rejects(isolated(request('POST'),response(),'/api/nodes/'+b.uuid+'/codebase/open'),/Choose a codebase/);
});
