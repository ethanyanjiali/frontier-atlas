import test from 'node:test';
import assert from 'node:assert/strict';
import {Jobs} from './jobs.mjs';
import {researchEvidence} from './research.mjs';
const base=()=>({tile:{title:'Fixture',model:'custom-model',effort:'high'},plan:{mode:'research',instructions:'Read A, B, C',urls:[]},instruction:'All required metrics',pool:new Jobs(3)});
test('research overlaps across panels with a shared bound, reuses task plans and uses economy retrieval with selected planning model',async()=>{
 const pool=new Jobs(3),pending=[],requests=[];let active=0,peak=0,plans=0;
 const generation={generateText:async r=>{plans++;assert.equal(r.model,'custom-model');return {text:JSON.stringify({tasks:['A metrics','B metrics','C metrics']})};}};
 const conversation={generateText:r=>{requests.push(r);active++;peak=Math.max(peak,active);return new Promise(resolve=>pending.push(()=>{active--;resolve({text:'Verified evidence https://example.com with timestamp'});}));}};
 const options={...base(),pool,generation,conversation};let completed=0;
 const jobs=[researchEvidence(options),researchEvidence(options)].map(p=>p.then(v=>{completed++;return v;}));
 for(let i=0;i<100&&completed<2;i++){await new Promise(r=>setTimeout(r,1));if(pending.length){assert.ok(active<=3);pending.shift()();}}
 const results=await Promise.all(jobs);assert.equal(peak,3);assert.equal(requests.length,6);assert.equal(plans,2);
 assert.ok(requests.every(r=>r.modelClass==='economy'&&r.model===undefined&&r.reasoningEffort===undefined&&r.purpose==='dashboard.research'));
 assert.match(results[0].source.text,/Task 1: A metrics[\s\S]*Task 2: B metrics/);
 const cached={...options,cache:results[0].cache,conversation:{generateText:async()=>({text:'New evidence'})}};
 await researchEvidence(cached);assert.equal(plans,2);
 await researchEvidence({...cached,instruction:'Changed metrics'});assert.equal(plans,3);
});
test('worker failures do not release other active slots or produce a partial success',async()=>{
 let release;const options={...base(),generation:{generateText:async()=>({text:'{"tasks":["A","B"]}'})},conversation:{generateText:async r=>{if(JSON.parse(r.input).task==='A')throw Error('offline');return new Promise(r=>release=()=>r({text:'B evidence'}));}}};
 const result=researchEvidence(options);let settled=false;result.catch(()=>{settled=true;});
 while(!release)await new Promise(r=>setTimeout(r,1));await new Promise(r=>setTimeout(r,1));assert.equal(settled,false);assert.equal(options.pool.active,1);
 release();await assert.rejects(result,/1 of 2 research tasks failed/);await options.pool.settled();assert.equal(options.pool.active,0);
});
test('invalid decomposition never starts workers',async()=>{
 let workers=0;await assert.rejects(researchEvidence({...base(),generation:{generateText:async()=>({text:'{"tasks":["a","b","c","d"]}'})},conversation:{generateText:async()=>{workers++;}}}),/Could not plan/);assert.equal(workers,0);
});

test('economy retrieval resolves through the configured custom provider without changing planning selection',async()=>{
 const {createLlmClient}=await import('../llm/index.mjs');const seen=[];const providers={private:{requiresKey:false,defaultEffort:'low',models:async()=>[{id:'design',efforts:['low','high']},{id:'economy',efforts:['low']}],generateText:async(config,r)=>{seen.push({model:config.model,request:r});return {text:r.purpose==='dashboard.research-plan'?'{"tasks":["Retrieve evidence"]}':'Verified source evidence'};}}};const readConfig=async()=>({provider:'private',model:'design',economyModel:'economy'});
 await researchEvidence({...base(),tile:{title:'Fixture',model:'design',effort:'high'},generation:createLlmClient({readConfig,providers}),conversation:createLlmClient({readConfig,providers,role:'conversation'})});assert.equal(seen[0].model,'design');assert.equal(seen[0].request.reasoningEffort,'high');assert.equal(seen[1].model,'economy');assert.equal(seen[1].request.reasoningEffort,'low');
});
