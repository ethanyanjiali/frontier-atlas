import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {DiscussionStore} from './store.mjs';import {discussionAgent} from './agent.mjs';import {codebaseAgent} from '../graph/codebase-agent.mjs';
import {codebasePreferenceKey,codebaseQueryKey} from '../../dist/graph-codebase-link.js';import {toolLabel} from '../../dist/discussions/message-view.js';

for(const fails of [false,true])test('provider-neutral Codeviz tool records pending activity and '+(fails?'failure':'answer')+' in one message',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-discussion-codeviz-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=await new DiscussionStore(join(dir,'discussions.json')).init(),owner={type:'node',id:'topic'},thread=await store.open(owner),node={id:'topic',uuid:'uuid',title:'Linked repository'};
 let ready,release;const started=new Promise(r=>ready=r),gate=new Promise(r=>release=r);
 const codebases=codebaseAgent({readGraph:async()=>({nodes:[node]}),readPreferences:async()=>({[codebasePreferenceKey(node.uuid)]:'/repo',[codebaseQueryKey(node.uuid)]:'/repo'}),client:{query:async(target,{question,onActivity})=>{
  assert.equal(target.source,'/repo');assert.equal(question,'How does batching work?');await onActivity({status:'running'});ready();await gate;if(fails)throw Object.assign(Error('Connect Codeviz first.'),{status:503});return {text:'src/batch.py:42 groups requests.',revision:'abc123'};
 }}});
 let calls=0;const agent=discussionAgent({store,context:{assemble:async()=>({owner:{},sources:[]})},codebases,llm:{models:async()=>({provider:'custom',models:[{id:'private-model'}],defaultModel:'private-model'}),generateText:async request=>{
  assert.equal(request.model,'private-model');const input=JSON.parse(request.input);assert.equal(input.context.codebases[0].enabled,true);assert.match(request.instructions,/Only enabled links/);
  if(calls++===0)return {text:JSON.stringify({kind:'tool',tool:'codebase',arguments:JSON.stringify({action:'ask',question:'How does batching work?'}),text:''})};
  assert.equal(input.toolResults.length,1);assert.equal(input.toolResults[0].result[fails?'error':'text'],fails?'Connect Codeviz first.':'src/batch.py:42 groups requests.');
  return {text:JSON.stringify({kind:'answer',text:fails?'Codeviz needs to be connected.':'The repository batches requests.',tool:'',arguments:'{}'}),provider:'custom',model:'private-model'};
 }}});
 await agent.send(thread.id,'Ask Codeviz about batching');await started;assert.equal(toolLabel((await store.get(thread.id)).messages.find(m=>m.role==='tool').text),'Asking Codeviz…');release();await agent.settled();
 const saved=await store.get(thread.id),tools=saved.messages.filter(m=>m.role==='tool');assert.equal(saved.run.status,'complete');assert.equal(tools.length,1);assert.match(toolLabel(tools[0].text),fails?/Action could not complete: Connect Codeviz first/:/Codeviz answered · abc123/);assert.equal(saved.messages.at(-1).provider,'custom');
});

test('pending Codeviz work releases the conversation and displays no false answer status',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-codeviz-pending-'));t.after(()=>rm(dir,{recursive:true,force:true}));const store=await new DiscussionStore(join(dir,'threads.json')).init(),thread=await store.open({type:'node',id:'topic'});let calls=0;const agent=discussionAgent({store,context:{assemble:async()=>({owner:{},sources:[]})},codebases:{catalog:async()=>[],tool:async()=>({status:'pending',jobId:'job123',text:'Still working'})},llm:{models:async()=>({models:[{id:'fixture'}],defaultModel:'fixture'}),generateText:async()=>({text:JSON.stringify(calls++===0?{kind:'tool',tool:'codebase',arguments:JSON.stringify({action:'ask',question:'Slow'})}:{kind:'answer',text:'Codeviz is still working; I can check the same request on your next message.'})})}});await agent.send(thread.id,'Ask Codeviz');await agent.settled();const saved=await store.get(thread.id);assert.equal(saved.run.status,'complete');assert.equal(agent.isBusy(),false);assert.match(toolLabel(saved.messages.find(m=>m.role==='tool').text),/still working/);assert.doesNotMatch(toolLabel(saved.messages.find(m=>m.role==='tool').text),/answered/);
});
