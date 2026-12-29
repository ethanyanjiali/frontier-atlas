import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {PlanningService} from './service.mjs';
import {PlanningStore,applyAction,references} from './store.mjs';
const answer=text=>({text:JSON.stringify({kind:'answer',text,tool:'',arguments:''}),model:'fixture-custom'});
const tool=(name,args)=>({text:JSON.stringify({kind:'tool',text:'',tool:name,arguments:JSON.stringify(args)})});
async function fixture(t){const root=await mkdtemp(join(tmpdir(),'atlas-planning-'));t.after(()=>rm(root,{recursive:true,force:true}));return root;}
async function settle(service){await Promise.all([...service.jobs]);}
const add=(s,input)=>s.change(d=>applyAction(d,{action:'create',kind:'task',title:'Task',...input}));
test('dynamic labels renumber on moves and closure; priorities are independent and never cascade',async t=>{
 const store=await new PlanningStore(await fixture(t)).init();
 const p=await add(store,{kind:'priority',title:'Write a book',rank:0});const a=await add(store,{section:'A',parentId:p.id}),b=await add(store,{section:'A'});
 assert.deepEqual(references(await store.read()),{P1:p.id,A1:a.id,A2:b.id});
 await store.change(d=>applyAction(d,{action:'move',id:a.id,section:'C'}));assert.deepEqual(references(await store.read()),{P1:p.id,A1:b.id,C1:a.id});
 await store.change(d=>applyAction(d,{action:'close',id:p.id,status:'completed',note:'Book shipped'}));
 let s=await store.read();assert.equal(s.items.find(i=>i.id===a.id).status,'active');assert.equal(s.items[0].timeline.at(-1).text,'Book shipped');
 await store.change(d=>applyAction(d,{action:'reopen',id:p.id}));assert.equal(references(await store.read()).P1,p.id);
 await store.change(d=>applyAction(d,{action:'close',id:b.id,status:'deleted'}));assert.equal(references(await store.read()).A1,undefined);
 await assert.rejects(store.change(d=>applyAction(d,{action:'move',id:a.id,section:'A'},{actor:'assistant',allowMove:false})),/Only move/);
});
test('separate graphs isolate tasks, priorities, archives, conversation and source access',async t=>{
 const root=await fixture(t),calls=[];const provider={models:async()=>({models:[{id:'custom',efforts:['low']}],defaultModel:'custom'}),generateText:async r=>{calls.push(r);return answer('Saved context stays in this graph.');}};
 const ai=await new PlanningService({directory:join(root,'AI','Planning'),graphId:'AI',conversation:provider,readSource:async r=>({id:r.id,title:'AI topic',text:'AI evidence'})}).init();
 const life=await new PlanningService({directory:join(root,'Life','Planning'),graphId:'Life',conversation:provider,readSource:async()=>{throw Error('Should never read another graph');}}).init();
 const p=await add(ai.store,{kind:'priority',rank:0,title:'AI book'});await add(ai.store,{title:'Study CUDA',parentId:p.id});
 await ai.action({revision:(await ai.state()).revision,action:'close',id:p.id,status:'abandoned'});
 await ai.ask({text:'Review AI priorities',revision:(await ai.state()).revision,model:'custom',effort:'low',pills:[{type:'node',graphId:'AI',id:'cuda'}]});await settle(ai);
 assert.equal((await life.state()).items.length,0);assert.equal((await life.state()).messages.length,0);assert.equal((await life.state()).run,null);
 await assert.rejects(life.source({type:'node',graphId:'AI',id:'cuda'}),e=>e.status===403);
 await assert.rejects(life.ask({text:'Read AI',revision:(await life.state()).revision,pills:[{type:'node',graphId:'AI',id:'cuda'}]}),e=>e.status===403);
 await assert.rejects(life.action({revision:(await life.state()).revision,action:'close',id:p.id,status:'completed'}),e=>e.status===404);
 assert.equal(calls[0].purpose,'planning.turn');assert.equal(calls[0].model,'custom');assert.equal(calls[0].reasoningEffort,'low');assert.equal(JSON.parse(calls[0].input).graphId,'AI');
 const reopened=await new PlanningService({directory:join(root,'AI','Planning'),graphId:'AI',conversation:provider}).init();assert.equal((await reopened.state()).messages.length,2);assert.equal((await reopened.state()).items.find(i=>i.id===p.id).status,'abandoned');
});
test('same-graph writers reject stale revisions, and task labels stay bound during agent work',async t=>{
 const root=await fixture(t);let unblock,entered;const start=new Promise(r=>entered=r),wait=new Promise(r=>unblock=r);let n=0;
 const service=await new PlanningService({directory:root,graphId:'AI',conversation:{generateText:async()=>{n++;if(n===1){entered();await wait;return tool('read',{id:'A1'});}if(n===2)return tool('context',{id:'A1',note:'Bound to the original task'});return answer('Context added.');}}}).init();
 const first=await add(service.store,{title:'Original',section:'A'});await add(service.store,{title:'Second',section:'A'});
 const peer=await new PlanningStore(root).init(),revision=(await service.state()).revision;
 await service.ask({text:'Add context to A1',revision});await start;
 await assert.rejects(peer.change(s=>applyAction(s,{action:'create',kind:'task',title:'Stale'}),revision),e=>e.status===409);
 await peer.change(s=>applyAction(s,{action:'move',id:first.id,section:'B'}));
 unblock();await settle(service);const state=await service.state();assert.equal(state.refs.B1,first.id);assert.equal(state.items.find(i=>i.id===first.id).timeline.at(-1).text,'Bound to the original task');assert.equal(state.items.find(i=>i.id===state.refs.A1).timeline.length,1);
});
test('same graph has one agent; other graphs can work independently, and read-only blocks writes',async t=>{
 const root=await fixture(t);let unblock;const waiting=new Promise(r=>unblock=r),conversation={generateText:async()=>{await waiting;return answer('Done');}};
 const a=await new PlanningService({directory:join(root,'AI'),graphId:'AI',conversation}).init(),b=await new PlanningService({directory:join(root,'AI'),graphId:'AI',conversation}).init(),c=await new PlanningService({directory:join(root,'Life'),graphId:'Life',conversation}).init();
 await a.ask({text:'Plan AI',revision:(await a.state()).revision});await assert.rejects(b.ask({text:'Second run',revision:(await b.state()).revision}),e=>e.status===409);await c.ask({text:'Plan Life',revision:(await c.state()).revision});unblock();await Promise.all([settle(a),settle(c)]);
 const readonly=await new PlanningService({directory:join(root,'ReadOnly'),graphId:'ReadOnly',conversation,canWrite:async()=>false}).init();await assert.rejects(readonly.ask({text:'Write',revision:1}),e=>e.status===423);await assert.rejects(readonly.action({action:'create',kind:'task',title:'No',revision:1}),e=>e.status===423);
});
test('failed provider preserves closure, history and retryable enrichment; deleted items are hidden',async t=>{
 const service=await new PlanningService({directory:await fixture(t),graphId:'AI',conversation:{generateText:async()=>{throw Error('private provider failure');}}}).init();const a=await add(service.store,{});
 await service.action({action:'close',id:a.id,status:'completed',note:'Done; check https://example.com/result',revision:(await service.state()).revision});await settle(service);
 let s=await service.state();assert.equal(s.items[0].status,'completed');assert.equal(s.items[0].enrichment.status,'error');assert.equal(s.run,null);assert.ok(!JSON.stringify(s).includes('private provider failure'));
 await service.action({action:'reopen',id:a.id,revision:s.revision});await service.action({action:'close',id:a.id,status:'deleted',revision:(await service.state()).revision});assert.equal((await service.state()).items.length,0);
});
test('assistant creates and enriches an item using actual source evidence and can review the archive',async t=>{
 let n=0;const requests=[];const service=await new PlanningService({directory:await fixture(t),graphId:'AI',readSource:async()=>({id:'canonical-topic',title:'CUDA',text:'Pinned topic evidence'}),conversation:{generateText:async r=>{requests.push(JSON.parse(r.input));n++;if(n===1)return tool('source',{type:'node',id:'old-topic'});if(n===2)return tool('create',{kind:'task',title:'Learn CUDA',section:'C',summary:'Study the memory model.',sourceKeys:['source0']});if(n===3)return tool('list',{status:'archived'});return answer('Created C1.');}}}).init();
 const prior=await add(service.store,{title:'Previous work'});await service.action({action:'close',id:prior.id,status:'completed',revision:(await service.state()).revision});
 await service.ask({text:'Plan study from this topic',revision:(await service.state()).revision});await settle(service);
 const s=await service.state(),created=s.items.find(i=>i.title==='Learn CUDA');assert.equal(s.refs.C1,created.id);assert.equal(created.timeline[0].sources[0].text,'Pinned topic evidence');assert.equal(created.timeline[0].sources[0].id,'canonical-topic');assert.equal(requests.at(-1).steps.at(-1).result[0].id,prior.id);
});
test('priority intent is staged metadata, then reaches the assistant only on submission',async t=>{
 let input;const service=await new PlanningService({directory:await fixture(t),graphId:'AI',conversation:{generateText:async r=>{input=JSON.parse(r.input);return answer('Ready');}}}).init();assert.equal((await service.state()).items.length,0);
 await service.ask({text:'Write a book',intent:'priority',revision:(await service.state()).revision});await settle(service);assert.equal(input.conversation.at(-1).intent,'priority');assert.equal((await service.state()).messages[0].text,'Write a book');await assert.rejects(service.ask({text:'No',intent:'invalid',revision:(await service.state()).revision}),/Unknown planning intent/);
});
test('priority labels ignore legacy ranks and linked tasks get no rank-based categorization',async t=>{
 const store=await new PlanningStore(await fixture(t)).init(),p1=await add(store,{kind:'priority',title:'First',rank:2}),p2=await add(store,{kind:'priority',title:'Second',rank:0});
 assert.deepEqual(references(await store.read()),{P1:p1.id,P2:p2.id});const task=await add(store,{parentId:p2.id});assert.equal(task.section,'D');assert.equal((await store.read()).items[0].rank,2);
});
test('item pills bind permanent graph-local IDs, persist reference snapshots and reach custom providers',async t=>{
 let request;const service=await new PlanningService({directory:await fixture(t),graphId:'ai',conversation:{generateText:async r=>{request=r;return answer('Recorded');}}}).init();
 const task=await add(service.store,{title:'Read CUDA',section:'C'});await service.ask({text:'What is blocking this?',items:[task.id],revision:(await service.state()).revision});await settle(service);
 const input=JSON.parse(request.input),pill=input.conversation.at(-1).items[0];assert.equal(pill.id,task.id);assert.equal(pill.reference,'C1');assert.equal(input.conversation.at(-1).text,'What is blocking this?');assert.match(request.instructions,/equal-level/);assert.ok(!('rank' in input.currentList[0]));
 await service.store.change(s=>applyAction(s,{action:'move',id:task.id,section:'A'}));assert.equal((await service.state()).messages[0].items[0].reference,'C1');
 await assert.rejects(service.ask({text:'Other graph',items:['missing'],revision:(await service.state()).revision}),/not found/);assert.equal((await service.state()).messages.length,2);await service.close();
});
test('Review later creates a linked Later task and concurrent clicks do not duplicate it',async t=>{const service=await new PlanningService({directory:await fixture(t),graphId:'g',readSource:async ref=>({id:ref.id,title:'Source'})}).init();const [a,b]=await Promise.all([service.reviewLater({artifactId:'artifact'}),service.reviewLater({artifactId:'artifact'})]);assert.equal(a.item.id,b.item.id);const state=await service.state();assert.equal(state.items.length,1);assert.equal(state.items[0].section,'D');assert.equal(state.items[0].timeline[0].sources[0].id,'artifact');service.canWrite=async()=>false;await assert.rejects(service.reviewLater({artifactId:'other'}),/read-only/);});
test('Review later status survives reopening and recognizes linked tasks until closed',async t=>{
 const directory=await fixture(t),options={directory,graphId:'g',readSource:async ref=>({id:ref.id,title:'Source'})};
 let service=await new PlanningService(options).init();assert.deepEqual(await service.reviewStatus('a'),{added:false,itemId:null});
 const task=await service.store.change(s=>applyAction(s,{action:'create',kind:'task',title:'Read source',section:'C',sources:[{type:'artifact',id:'a',graphId:'g'}]}));
 assert.deepEqual(await service.reviewStatus('a'),{added:true,itemId:task.id});assert.equal((await service.reviewLater({artifactId:'a'})).created,false);
 service=await new PlanningService(options).init();assert.equal((await service.reviewStatus('a')).added,true);
 await service.action({action:'close',id:task.id,status:'completed',revision:(await service.state()).revision});assert.equal((await service.reviewStatus('a')).added,false);
 assert.equal((await service.reviewLater({artifactId:'a'})).created,true);assert.equal((await service.reviewStatus('unrelated')).added,false);
});
test('assistant discovers recent artifacts, reads evidence and attaches it when completing a task without pills',async t=>{
 let n=0,task;const searches=[],requests=[];
 const service=await new PlanningService({directory:await fixture(t),graphId:'g',searchSources:async(q,o)=>{searches.push({q,...o});return [{type:'artifact',id:'review',graphId:'g',title:'Self review and team highlights',createdAt:'2026-12-04T00:00:00Z'}];},readSource:async ref=>{assert.equal(ref.id,'review');return {id:'review',title:'Self review and team highlights',text:'Verified draft and team highlights.'};},conversation:{generateText:async r=>{requests.push(r);n++;if(n===1)return tool('read',{id:task.id});if(n===2)return tool('search',{query:'',type:'artifact',sort:'recent'});if(n===3)return tool('source',{type:'artifact',id:'review'});if(n===4)return tool('close',{id:task.id,status:'completed',note:'Read the recently added self review and team highlights.',sourceKeys:['source0']});return answer('Completed with verified artifact context.');}}}).init();
 task=await add(service.store,{title:'Gather self reviews',section:'A'});await service.ask({text:'A1 is complete; check the recently added self review and team highlights artifact',revision:(await service.state()).revision});await settle(service);
 const state=await service.state();assert.deepEqual(searches,[{q:'',type:'artifact',sort:'recent'}]);assert.equal(state.run.status,'complete');assert.equal(state.items[0].status,'completed');assert.equal(state.items[0].timeline.at(-1).sources[0].id,'review');assert.match(state.items[0].timeline.at(-1).sources[0].text,/Verified draft/);assert.match(requests[0].instructions,/use search first/);assert.equal(JSON.parse(requests[2].input).steps.at(-1).result[0].id,'review');await service.close();
});

test('Planning queues follow-ups during tools and preserves source pills and references',async t=>{
 let enter,release;const entered=new Promise(r=>enter=r),waiting=new Promise(r=>release=r),requests=[];
 const service=await new PlanningService({directory:await fixture(t),graphId:'g',searchSources:async()=>{enter();await waiting;return [];},readSource:async ref=>({...ref,title:'Evidence',text:'Saved source'}),conversation:{generateText:async r=>{requests.push(JSON.parse(r.input));return requests.length===1?tool('search',{query:'example'}):answer('Updated');}}}).init();
 await service.ask({text:'Initial',revision:(await service.state()).revision});await entered;
 await service.ask({text:'Follow-up',pills:[{type:'artifact',id:'a',graphId:'g'}],revision:(await service.state()).revision});
 assert.equal((await service.state()).messages.at(-1).delivery,'queued');release();await settle(service);
 assert.match(JSON.stringify(requests[1]),/Follow-up/);assert.ok(requests[1].sources.some(s=>s.id==='a'));assert.equal((await service.state()).run.status,'complete');
});

test('queued Planning submissions retain displayed references across background revisions',async t=>{
 let enter,release;const entered=new Promise(r=>enter=r),wait=new Promise(r=>release=r),requests=[];
 const service=await new PlanningService({directory:await fixture(t),graphId:'g',conversation:{generateText:async r=>{requests.push(JSON.parse(r.input));if(requests.length===1){enter();await wait;}return answer('Acknowledged');}}}).init();
 const item=await add(service.store,{section:'A'}),before=await service.state();
 await service.ask({text:'Initial',revision:before.revision});await entered;
 await service.store.change(s=>applyAction(s,{action:'move',id:item.id,section:'B'},{actor:'user'}));
 await service.ask({text:'A1 needs more research',revision:before.revision,referenceBindings:before.refs});release();await settle(service);
 assert.equal(requests[1].submittedReferences.A1,item.id);assert.equal((await service.state()).messages.filter(m=>m.role==='assistant').length,1);
});

test('Planning switches stale model and effort after a provider change without losing history',async t=>{
 const calls=[];
 let active='previous';
 const conversation={
  models:async()=>({defaultModel:active,defaultEffort:'default',models:[{id:active,efforts:['default','high']}]}),
  generateText:async r=>{calls.push(r);return answer('Done');}
 };
 const service=await new PlanningService({directory:await fixture(t),graphId:'AI',conversation}).init();
 await service.ask({revision:(await service.state()).revision,text:'Start',model:'previous',effort:'high'});await settle(service);
 active='opus';
 await service.ask({revision:(await service.state()).revision,text:'Continue'});await settle(service);
 assert.deepEqual(calls.map(r=>[r.model,r.reasoningEffort]),[['previous','high'],['opus','default']]);
 assert.equal((await service.state()).messages.length,4);
 conversation.generateText=async()=>{throw Object.assign(Error('private detail'),{code:'invalid-response'});};
 await service.ask({revision:(await service.state()).revision,text:'Again'});await settle(service);
 const state=await service.state();
 assert.match(state.run.error,/invalid planning response/);
 assert.doesNotMatch(state.run.error,/private detail/);
 assert.equal(state.messages.at(-1).text,'Again');
});
