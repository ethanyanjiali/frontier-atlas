import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {request,response} from '../../test/http-fixture.mjs';
import {writingDraftRoutes} from './writing-drafts.mjs';

test('graph-owned writing drafts survive restart, reject stale windows and clear on discard',async t=>{
 const graphRoot=await mkdtemp(join(tmpdir(),'atlas-draft-'));t.after(()=>rm(graphRoot,{recursive:true,force:true}));
 const graphId='one',paths={graphRoot,graphId};
 let route=writingDraftRoutes(paths);
 async function call(key,input){
  const res=response(),path='/api/writing-drafts/'+key;
  await route(request(input?'PUT':'GET',path,JSON.stringify(input)),res,path);
  return res.json();
 }
 const value={base:'',text:'**Idea**',title:'My title',own:false};
 assert.equal((await call('new:store')).value,null);
 const input={graphId,revision:0,value};
 await call('new:store',input);
 route=writingDraftRoutes(paths);
 assert.deepEqual(await call('new:store'),{schema:1,revision:1,graphId,value});
 assert.equal((await call('new:topic')).value,null);
 assert.equal((await call('journal:topic')).value,null);
 await assert.rejects(call('new:store',input),{status:409});
 await assert.rejects(call('new:store',{...input,graphId:'two',revision:1}),{status:409});
 await assert.rejects(call('new:../bad',input),{status:400});
 await assert.rejects(call('new:other',{...input,value:{...value,text:'x'.repeat(1048577)}}),{status:400});
 await call('new:store',{graphId,revision:1,value:null});
 assert.equal((await call('new:store')).value,null);
});

test('first input is durable immediately, typing is coalesced, and clearing cannot race a queued write',async t=>{
 const {openDraft}=await import('../../dist/writing-drafts.js');
 t.mock.timers.enable({apis:['setTimeout','Date'],now:10000});
 const writes=[];
 t.mock.method(globalThis,'fetch',async(path,init)=>{
  assert.equal(path,'/api/writing-drafts/new:store');
  if(!init.body)return {ok:true,json:async()=>({graphId:'one',revision:0,value:null})};
  const {value,revision}=JSON.parse(init.body);
  assert.equal(revision,writes.length);writes.push(value?.text??null);
  return {ok:true,json:async()=>({revision:revision+1})};
 });
 const draft=await openDraft('new:store',()=>{});
 const type=text=>draft.change(()=>({text,title:'',base:'',own:true}));
 type('a');assert.deepEqual(writes,['a']);await draft.flush();
 for(let n=1;n<=8;n++){type('a'+n);t.mock.timers.tick(500);}
 assert.deepEqual(writes,['a','a8']);await draft.flush();
 type('b');t.mock.timers.tick(899);assert.equal(writes.length,2);
 type('bc');t.mock.timers.tick(900);assert.equal(writes.at(-1),'bc');
 await draft.close(true);t.mock.timers.tick(5000);
 assert.deepEqual(writes,['a','a8','bc',null]);
});
