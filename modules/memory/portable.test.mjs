// No Atlas backend, project data, agent session, app or timer required.
import {Memory} from './index.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';

test('an independent source can consolidate, revoke, restart, rebuild and reinstate without a Projects host',async t=>{
 const root=await mkdtemp(join(tmpdir(),'memory-scope-')),id=randomUUID();
 let now=1000000,bytes=20;
 const config={directory:join(root,'store'),scheduleDirectory:join(root,'settings'),graphId:'local',provider:async()=>'fixture',
  canWrite:async()=>true,now:()=>now,onAC:async()=>true,
  generation:{async generateText({input}){
   const {evidence:[{key}]}=JSON.parse(input);
   return {model:'fixture-mini',usage:{input_tokens:40,output_tokens:10},text:JSON.stringify({changes:[{kind:'preference',text:'Use consistent labels',sources:[key],replaces:''}]})};
  }}};
 let memory=new Memory(config);
 t.after(async()=>{await memory.close();await rm(root,{recursive:true,force:true});});
 const source={id,available:true,identity:{stream:'notes'},busy:()=>false,validate:async()=>{},
  boundary:async()=>({identity:'notes',bytes}),activity:async()=>({identity:'notes',bytes,modifiedAt:0}),
  evidence:async()=>({rows:[{id:'delta-'+bytes,role:'assistant',text:'consistent labels'}],stamp:'notes',coverage:'Current notes'})};
 const tick=async()=>{bytes+=20;now+=70*60000;await memory.scheduler.tick(async owner=>{assert.equal(owner,id);return source;});};
 await memory.scheduler.configure(source,{enabled:true,provider:'fixture',quiet:5,limit:5,scheduleVersion:null});
 await tick();
 const initial=await memory.summary(id);
 assert.equal(initial.runs[0].tokens,50);
 assert.equal(initial.runs[0].mode,'dream');
 assert.match(initial.entries[0].reason,/assistant/);
 assert.equal((await memory.recall(id)).claims.length,1);
 const key=initial.entries[0].id;
 const view=await memory.view(id);
 assert.deepEqual(view.reviewReasons,{[key]:initial.entries[0].reason});
 assert.ok(!('reason' in view.claims[0]));
 await memory.operate(id,{action:'revoke',version:initial.version,id:key});
 await memory.close();
 memory=new Memory(config);
 await tick();
 const next=await memory.summary(id);
 assert.equal(next.runs.length,2);
 assert.equal(next.runs[1].items[0].status,'Revoked');
 assert.deepEqual((await memory.recall(id)).claims,[]);
 assert.deepEqual((await memory.view(id)).reviewReasons,{});
 await memory.operate(id,{action:'reinstate',version:next.version,id:key});
 assert.deepEqual((await memory.view(id)).reviewReasons,view.reviewReasons);
 assert.equal((await memory.recall(id)).claims[0].text,'Use consistent labels');
});

test('a separate host can inject any batch encoder by identity, without a provider registry',async t=>{
 const root=await mkdtemp(join(tmpdir(),'portable-retrieval-')),id=randomUUID();
 const requests=[];
 class Encoder {
  id='other-host.multilingual-v1';
  async encode(texts,signal){
   assert.equal(this.id,'other-host.multilingual-v1');
   assert.equal(signal.aborted,false);
   requests.push(texts);
   return texts.map(()=>new Float32Array([1,2,3]));
  }
 }
 const memory=new Memory({directory:root,graphId:'space',canWrite:async()=>true,provider:async()=>'review',
  embedding:new Encoder(),generation:{generateText:async({input})=>{
   assert.equal(JSON.parse(input).known[0].text,'Use small batches');
   return {text:'{"changes":[]}'};
  }}});
 t.after(async()=>{await memory.close();await rm(root,{recursive:true,force:true});});
 const view=await memory.operate(id,{action:'save',version:null,kind:'procedure',text:'Use small batches'});
 const source=async()=>({rows:[{id:'note',role:'user',text:'Limit processing to five at once'}]});
 const {key}=await memory.operate(id,{action:'preview',version:view.version},source);
 await memory.operate(id,{action:'run',version:view.version,key},source);
 await memory.settled(id);
 assert.equal((await memory.summary(id)).runs[0].status,'completed');
 assert.deepEqual(requests,[['Limit processing to five at once','Use small batches']]);
});
