import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {PlanningStore,applyAction} from './store.mjs';
import {PlanningService} from './service.mjs';
import {reviewPriorityLinks} from './priority-links.mjs';
async function fixture(t){const root=await mkdtemp(join(tmpdir(),'atlas-priority-links-'));t.after(()=>rm(root,{recursive:true,force:true}));return root;}
const add=(store,input)=>store.change(s=>applyAction(s,{action:'create',kind:'task',title:'Task',...input}));
const match=ids=>({text:JSON.stringify({taskIds:ids})});
test('creating a priority reviews all active tasks through the configured provider and preserves existing links',async t=>{
 let requests=[],ids=[];
 const service=await new PlanningService({directory:await fixture(t),graphId:'ai',conversation:{generateText:async r=>{requests.push(r);return match(ids);}}}).init();
 const other=await add(service.store,{kind:'priority',title:'Another priority'}),linked=await add(service.store,{parentId:other.id}),matching=await add(service.store,{title:'Practice interviews',section:'C'}),unrelated=await add(service.store,{title:'Buy milk'}),closed=await add(service.store,{title:'Old task'});
 await service.store.change(s=>applyAction(s,{action:'close',id:closed.id,status:'completed'}));
 ids=[matching.id,linked.id];
 await service.action({action:'create',kind:'priority',title:'Find a new role',revision:(await service.state()).revision});
 const state=await service.state(),priority=state.items.at(-1);
 assert.equal(requests.length,1);assert.equal(requests[0].purpose,'planning.priorityLinks');
 assert.deepEqual(JSON.parse(requests[0].input).tasks.map(i=>i.id),[linked.id,matching.id,unrelated.id]);
 assert.equal(state.items.find(i=>i.id===matching.id).parentId,priority.id);assert.equal(state.items.find(i=>i.id===matching.id).section,'C');
 assert.equal(state.items.find(i=>i.id===linked.id).parentId,other.id);assert.equal(state.items.find(i=>i.id===unrelated.id).parentId,null);
 assert.equal(priority.linkReview.linked,1);await service.close();
});
test('manual changes and deletion during matching cannot be overwritten or resurrected',async t=>{
 const store=await new PlanningStore(await fixture(t)).init(),task=await add(store,{}),priority=await add(store,{kind:'priority'});
 let enter,release;const entered=new Promise(r=>enter=r),waiting=new Promise(r=>release=r);
 const job=reviewPriorityLinks({store,priorityId:priority.id,conversation:{generateText:async()=>{enter();await waiting;return match([task.id]);}}});await entered;
 await store.change(s=>applyAction(s,{action:'update',id:task.id,title:'User changed this'}));release();await job;
 assert.equal((await store.read()).items[0].parentId,null);
 await reviewPriorityLinks({store,priorityId:priority.id,conversation:{generateText:async()=>{await store.change(s=>applyAction(s,{action:'close',id:priority.id,status:'deleted'}));return match([task.id]);}}});
 const state=await store.read();assert.equal(state.items[1].status,'deleted');assert.equal(state.items[0].parentId,null);
});
test('provider failures and fabricated IDs leave priority saved and tasks untouched',async t=>{
 for(const generateText of [async()=>{throw Error('provider private error');},async()=>match(['not-in-this-graph'])]){
  const store=await new PlanningStore(await fixture(t)).init(),task=await add(store,{}),priority=await add(store,{kind:'priority'});
  const result=await reviewPriorityLinks({store,priorityId:priority.id,conversation:{generateText}}),state=await store.read();
  assert.equal(result.status,'error');assert.deepEqual(state.items[0],task);assert.equal(state.items[1].status,'active');assert.equal(state.items[1].linkReview.status,'error');assert.ok(!JSON.stringify(state).includes('private error'));
 }
});
test('becoming read-only during review prevents success and error writes',async t=>{
 const store=await new PlanningStore(await fixture(t)).init(),task=await add(store,{}),priority=await add(store,{kind:'priority'}),before=await store.read();let writable=true;
 await reviewPriorityLinks({store,priorityId:priority.id,canWrite:async()=>writable,conversation:{generateText:async()=>{writable=false;return match([task.id]);}}});
 assert.deepEqual(await store.read(),before);
});
test('deleting priority clears active badges atomically while preserving task state and historical relationships',async t=>{
 const store=await new PlanningStore(await fixture(t)).init(),priority=await add(store,{kind:'priority',title:'Career'}),task=await add(store,{parentId:priority.id,section:'B'}),archived=await add(store,{parentId:priority.id});
 await store.change(s=>applyAction(s,{action:'close',id:archived.id,status:'completed'}));
 await store.change(s=>applyAction(s,{action:'close',id:priority.id,status:'abandoned'}));
 assert.equal((await store.read()).items[1].parentId,priority.id);
 await store.change(s=>applyAction(s,{action:'reopen',id:priority.id}));await store.change(s=>applyAction(s,{action:'close',id:priority.id,status:'deleted'}));
 const state=await store.read(),active=state.items.find(i=>i.id===task.id);assert.equal(active.parentId,null);assert.equal(active.status,'active');assert.equal(active.section,'B');assert.equal(active.version,task.version+1);assert.equal(active.timeline.at(-1).changes.previousParentId,priority.id);assert.equal(state.items.find(i=>i.id===archived.id).parentId,priority.id);
});
test('assistant-created priorities reconcile before returning the tool result with selected model and effort',async t=>{
 let taskID,turn=0,reviewRequest,lastTurn;
 const service=await new PlanningService({directory:await fixture(t),graphId:'ai',conversation:{generateText:async r=>{
  if(r.purpose==='planning.priorityLinks'){reviewRequest=r;return match([taskID]);}
  turn++;if(turn===1)return {text:JSON.stringify({kind:'tool',text:'',tool:'create',arguments:JSON.stringify({kind:'priority',title:'Career development'})})};
  lastTurn=JSON.parse(r.input);return {text:JSON.stringify({kind:'answer',text:'Created P1 and linked C1.',tool:'',arguments:''})};
 }}}).init();taskID=(await add(service.store,{title:'Prepare interview notes',section:'C'})).id;
 await service.ask({text:'Create a career priority',model:'custom-internal',effort:'high',revision:(await service.state()).revision});await Promise.all([...service.jobs]);
 assert.equal(reviewRequest.model,'custom-internal');assert.equal(reviewRequest.reasoningEffort,'high');assert.equal(lastTurn.steps[0].result.linkReview.linked,1);
 assert.equal((await service.state()).items[0].parentId,(await service.state()).refs.P1);await service.close();
});
