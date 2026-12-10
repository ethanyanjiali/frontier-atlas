import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {UnderstandingStore} from './store.mjs';import {understandingTools} from './discussion-tools.mjs';
const nodes=[{id:'topic',uuid:'uuid-topic',title:'CUDA',parent:null},{id:'child',uuid:'uuid-child',title:'CUTLASS',parent:'topic'}];
const thread=id=>({id,title:'Discussion '+id,owner:{type:'node',id:'topic'},messages:[{role:'user',text:'Build understanding'}],run:{model:'selected-model',provider:'test',effort:'high'}});
async function fixture(fn){const dir=await mkdtemp(join(tmpdir(),'atlas-discussion-understanding-'));try{const store=await new UnderstandingStore(join(dir,'understanding.json')).init();await fn(store,understandingTools({store,getNodes:async()=>nodes}),dir);}finally{await rm(dir,{recursive:true,force:true});}}
test('threads share one pending proposal and approved history; old review and old base cannot win',()=>fixture(async(store,tool,dir)=>{
 const a=thread('thread-a'),b=thread('thread-b');const empty=await tool(a,{action:'read'});assert.equal(empty.baseRevisionId,null);
 const first=await tool(a,{action:'propose',baseRevisionId:null,markdown:'# First',summary:'First'});
 const second=await tool(b,{action:'propose',baseRevisionId:null,markdown:'# Replacement',summary:'Replacement'});
 assert.notEqual(first.proposalId,second.proposalId);let d=await store.get('topic');assert.equal(d.revisions.length,0);assert.equal(d.proposal.originThreadId,b.id);assert.equal(d.proposal.model,'selected-model');assert.equal(d.proposal.effort,'high');
 await assert.rejects(store.approve('topic',first.proposalId),e=>e.status===409);await store.approve('topic',second.proposalId);
 const approved=(await store.get('topic')).revisions[0];await assert.rejects(tool(a,{action:'propose',baseRevisionId:null,markdown:'# stale',summary:'Stale'}),e=>e.status===409);
 await tool(a,{action:'propose',baseRevisionId:approved.id,markdown:'# Next',summary:'Next'});d=await store.get('topic');assert.equal(d.revisions.length,1);assert.equal(d.proposal.originThreadId,a.id);assert.equal(d.revisions[0].markdown,'# Replacement');
 const reopened=await new UnderstandingStore(join(dir,'understanding.json')).init();assert.deepEqual(await reopened.get('topic'),d);
 await assert.rejects(tool(a,{action:'approve'}),/Approval requires/);
}));
test('artifact discussions must explicitly choose a topic and unknown bases are rejected',()=>fixture(async(store,tool)=>{
 const t={...thread('artifact-thread'),owner:{type:'artifact',id:'artifact'}};await assert.rejects(tool(t,{action:'read'}),/Choose a topic/);
 assert.equal((await tool(t,{action:'read',nodeId:'uuid-child'})).title,'CUTLASS');
 await assert.rejects(tool(t,{action:'propose',nodeId:'child',markdown:'Missing base',summary:'Summary'}),e=>e.status===409);
 await tool(t,{action:'propose',nodeId:'child',baseRevisionId:null,markdown:'```atlas-html\n<section>Visual</section>\n```',summary:'Visual overview'});
 assert.equal((await store.get('child')).proposal.evidence[0].url,'/artifact/artifact/chat/artifact-thread');
}));

test('existing visual can be proposed by message ID without copying surrounding prose or changing official history',()=>fixture(async(store,tool)=>{
 const t=thread('visual-thread'),visual='```atlas-html\n<style>.card{color:red}</style>\n<section title="GPU">Exact timeline</section>\n```';t.messages.push({id:'visual-message',role:'assistant',text:'Surrounding explanation\n\n'+visual+'\n\nOther notes'});
 const base=await tool(t,{action:'read'});await tool(t,{action:'propose',baseRevisionId:base.baseRevisionId,sourceMessageId:'visual-message',summary:'Add the existing timeline.'});const d=await store.get('topic');assert.equal(d.proposal.markdown,visual);assert.equal(d.revisions.length,0);
 await assert.rejects(tool(t,{action:'propose',baseRevisionId:null,sourceMessageId:'foreign',summary:'Invalid'}),/this discussion/);
 await assert.rejects(tool(t,{action:'propose',baseRevisionId:null,sourceMessageId:'visual-message',visualIndex:3,summary:'Invalid'}),/no matching/);
 await assert.rejects(tool(t,{action:'propose',baseRevisionId:null,sourceMessageId:'visual-message',markdown:'Other',summary:'Invalid'}),/not both/);
}));
