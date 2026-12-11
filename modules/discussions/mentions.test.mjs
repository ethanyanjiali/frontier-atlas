import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {mentionRefs,resolveMentions} from './mentions.mjs';import {mentionMatch} from '../../dist/discussions/mentions.js';
import {DiscussionStore} from './store.mjs';import {discussionAgent} from './agent.mjs';import {followUpPort} from '../../lib/conversation-queue.mjs';
test('mention discovery resolves exact identities and does not trust submitted labels',async()=>{
 const context={catalog:async()=>({nodes:[{id:'n',title:'Topic',active:true},{id:'gone',active:false}],artifacts:[],threads:[]})};
 const codebases={tool:async()=>({repositories:[{codebaseId:'local/one',name:'Same name'},{codebaseId:'remote/two',name:'Same name'}]})};
 const refs=await resolveMentions([{type:'node',id:'n',title:'Forged'},{type:'codebase',id:'remote/two',title:'Forged'}],context,codebases);
 assert.deepEqual(refs,[{type:'node',id:'n',title:'Topic'},{type:'codebase',id:'remote/two',title:'Same name'}]);
 await assert.rejects(resolveMentions([{type:'node',id:'gone',title:'Gone'}],context,codebases),/unavailable/);
 await assert.rejects(resolveMentions([{type:'codebase',id:'unknown',title:'Same name'}],context,codebases),/unavailable/);
 assert.throws(()=>mentionRefs(Array(13).fill(refs[0])),/12/);assert.throws(()=>mentionRefs([refs[0],refs[0]]),/Duplicate/);
 assert.equal(mentionMatch('email@example.test',18),null);assert.deepEqual(mentionMatch('Read @Topic',11),{start:5,end:11,query:'Topic'});
});
test('mentions survive provider input, native follow-up delivery and persistence without invoking Codeviz automatically',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-mentions-'));t.after(()=>rm(dir,{recursive:true,force:true}));const store=await new DiscussionStore(join(dir,'threads.json')).init(),thread=await store.open({type:'node',id:'n'});
 let ready,release,requests=[];const started=new Promise(r=>ready=r),gate=new Promise(r=>release=r);
 const agent=discussionAgent({store,context:{assemble:async()=>({owner:{},sources:[]})},codebases:{catalog:async()=>[],tool:async(_,args)=>{assert.equal(args.action,'repositories');return {repositories:[{codebaseId:'remote/two',name:'Repository'}]};}},llm:{generateText:async r=>{requests.push(JSON.parse(r.input));if(requests.length===1){ready();await gate;}return {text:JSON.stringify({kind:'answer',text:'Answer',tool:'',arguments:''})};}}});
 const mention={type:'codebase',id:'remote/two',title:'Wrong'};await agent.send(thread.id,'First',[],[mention]);await started;await agent.send(thread.id,'Follow-up',[],[mention]);
 const port=followUpPort(()=>store.get(thread.id),fn=>store.update(thread.id,fn));assert.equal((await port.getFollowUps())[0].mentions[0].title,'Repository');release();await agent.settled();
 assert.equal(requests.at(-1).messages.filter(m=>m.role==='user').at(-1).mentions[0].id,'remote/two');
 const reopened=await new DiscussionStore(join(dir,'threads.json')).init();assert.equal((await reopened.get(thread.id)).messages[0].mentions[0].title,'Repository');
});
