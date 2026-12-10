import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DiscussionStore} from './store.mjs';
import {discussionContext} from './context.mjs';
import {discussionAgent,instructions} from './agent.mjs';
import {discussionRoutes} from './routes.mjs';
import {request,response} from '../../test/http-fixture.mjs';
import {messageHtml,toolLabel,studyQuoteHtml} from '../../dist/discussions/message-view.js';
const owner={type:'node',id:'infra'};
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-chat-'));try{const store=await new DiscussionStore(join(dir,'discussion.json')).init();await run(store,dir);}finally{await rm(dir,{recursive:true,force:true});}}

test('opening chat is atomic, remembers last used thread across restart, and ignores background updates',()=>fixture(async(store,dir)=>{
  const [first,same]=await Promise.all([store.open(owner),store.open(owner)]);assert.equal(first.id,same.id);
  const second=await store.create(owner,'Another discussion');await store.open(owner,second.id);
  await store.update(first.id,t=>{t.updatedAt='2099-01-01';t.messages.push({id:'reply',role:'assistant',text:'Background result'});});
  assert.equal((await store.open(owner)).id,second.id);
  const reopened=await new DiscussionStore(join(dir,'discussion.json')).init();assert.equal((await reopened.open(owner)).id,second.id);
  await assert.rejects(store.open({type:'node',id:'models'},first.id),e=>e.status===404);
}));

test('agent attaches/removes current context, updates questions, forks and saves notes through tool contracts',()=>fixture(async store=>{
  const context=discussionContext({store,getNodes:async()=>[{id:'infra',title:'Infrastructure',parent:null}],listArtifacts:async()=>[{id:'paper',title:'Paper',sha256:'hash',updatedAt:'now',nodeIds:['infra']}],readArtifact:async()=>({text:'Current paper evidence',basis:'text'})});
  const t=await store.open(owner);await store.update(t.id,t=>{t.messages.push({id:'branch',role:'user',text:'Side question'});});
  let note;const agent=discussionAgent({store,context,llm:{},saveNote:async(t,input)=>{note={owner:t.owner,...input};return {id:'saved-note'};}});
  let result=await agent.tool(t,'context',{action:'add',type:'artifact',id:'paper'});assert.equal(result.source.text,'Current paper evidence');
  await agent.tool(t,'context',{action:'add',type:'artifact',id:'paper'});assert.equal((await store.get(t.id)).contexts.length,1);
  const q=await agent.tool(t,'question',{title:'What limits throughput?'});await agent.tool(t,'question',{id:q.id,title:'What limits training throughput?',status:'closed',resolution:'Memory bandwidth',version:q.version});
  assert.equal((await store.all()).questions[q.id].title,'What limits training throughput?');
  const fork=await agent.tool(t,'thread',{action:'fork',messageId:'branch',title:'Side question'});assert.equal((await store.get(fork.id)).messages[0].text,'Side question');
  await agent.tool(t,'note',{title:'Takeaway',text:'Saved discussion'});assert.equal(note.text,'Saved discussion');
  await agent.tool(t,'context',{action:'remove',type:'artifact',id:'paper'});assert.equal((await store.get(t.id)).contexts.length,0);
  await assert.rejects(agent.tool(t,'context',{action:'add',type:'thread',id:t.id}),/already included/);
}));

test('chat rendering supports readable formatting and never renders active HTML or source scripts',()=>{
  const html=messageHtml('**Memory** and `bandwidth`\n- A tradeoff\n```js\n<script>alert(1)</script>\n```\n<img src=x onerror=alert(1)>');
  assert.match(html,/<strong>Memory<\/strong>/);assert.match(html,/<code>bandwidth<\/code>/);assert.match(html,/&lt;script&gt;/);assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img'));
  assert.equal(toolLabel(JSON.stringify({tool:'context',result:{}})),'Updated conversation sources');
});

test('conversation agent can discover a source, attach it, track a question and answer in one run',()=>fixture(async store=>{
  const context=discussionContext({store,getNodes:async()=>[{id:'infra',title:'Infrastructure',parent:null}],listArtifacts:async()=>[{id:'paper',title:'Bandwidth paper',sha256:'hash',updatedAt:'now',nodeIds:[]}],readArtifact:async()=>({text:'Evidence about memory bandwidth.',basis:'text'})});
  const thread=await store.open(owner);let calls=0;
  const llm={generateText:async request=>{
    const input=JSON.parse(request.input),step=calls++;
    if(step===0)return {text:JSON.stringify({kind:'tool',tool:'search',arguments:JSON.stringify({query:'Bandwidth'}),text:''})};
    if(step===1){assert.equal(input.toolResults[0].result[0].id,'paper');return {text:JSON.stringify({kind:'tool',tool:'context',arguments:JSON.stringify({action:'add',type:'artifact',id:'paper'}),text:''})};}
    if(step===2){assert.match(input.toolResults[1].result.source.text,/memory bandwidth/);assert.equal(input.attachments[0].ref.id,'paper');return {text:JSON.stringify({kind:'tool',tool:'question',arguments:JSON.stringify({title:'What limits throughput?'}),text:''})};}
    return {text:JSON.stringify({kind:'answer',text:'Included the paper and tracked the open question.',tool:'',arguments:'{}'})};
  }};
  const agent=discussionAgent({store,context,llm,saveNote:async()=>{}});
  await agent.send(thread.id,'Bring in the bandwidth paper and track the throughput question.');await agent.settled();
  const saved=await store.get(thread.id);assert.equal(saved.run.status,'complete');assert.equal(saved.contexts[0].ref.id,'paper');assert.equal(saved.messages.filter(m=>m.role==='tool').length,3);assert.equal(Object.keys((await store.all()).questions).length,1);
}));

test('chat model selection persists per thread and all agent steps use the chosen model',()=>fixture(async(store,dir)=>{
  const t=await store.open(owner),catalog={provider:'fixture',defaultModel:'default',models:[{id:'default',label:'Default'},{id:'chosen',label:'Chosen'}]};
  const llm={models:async()=>catalog,generateText:async req=>{assert.equal(req.model,'chosen');assert.match(req.instructions,/general knowledge/);return {text:JSON.stringify({kind:'answer',text:'A general technical explanation.',tool:'',arguments:'{}'}),model:req.model,provider:'fixture'};}};
  const context={assemble:async()=>({owner:{text:''},sources:[],relatedDiscussions:[],linkedArtifacts:[]})},agent=discussionAgent({store,context,llm,saveNote:async()=>{}}),handler=discussionRoutes({ready:Promise.resolve(store),context,agent});
  await handler(request('PATCH','/',JSON.stringify({model:'chosen'})),response(),'/api/discussions/'+t.id);
  await assert.rejects(handler(request('PATCH','/',JSON.stringify({model:'unknown'})),response(),'/api/discussions/'+t.id),e=>e.status===400);
  await agent.send(t.id,'What is CUTLASS?');await agent.settled();
  const saved=await store.get(t.id);assert.equal(saved.run.model,'chosen');assert.equal(saved.messages.at(-1).model,'chosen');
  assert.equal((await new DiscussionStore(join(dir,'discussion.json')).init().then(s=>s.get(t.id))).model,'chosen');
  assert.equal((await store.create(owner,'Fork',{threadId:t.id,messageId:saved.messages.at(-1).id})).model,'chosen');
  assert.match(instructions,/empty discussion/);assert.match(instructions,/Never pretend general knowledge came from a local source/);
}));

test('effort is validated, persisted, pinned for generation and inherited by forks',()=>fixture(async(store,dir)=>{
  const t=await store.open(owner),catalog={provider:'fixture',defaultModel:'chosen',defaultEffort:'low',models:[{id:'chosen',label:'Chosen',efforts:['low','high']}]};
  const context={assemble:async()=>({owner:{text:''},sources:[],relatedDiscussions:[],linkedArtifacts:[]})};
  const llm={models:async()=>catalog,generateText:async req=>{assert.equal(req.reasoningEffort,'high');return {text:JSON.stringify({kind:'answer',text:'A considered answer.',tool:'',arguments:'{}'}),model:'chosen',reasoningEffort:req.reasoningEffort};}};
  const agent=discussionAgent({store,context,llm,saveNote:async()=>{}}),handler=discussionRoutes({ready:Promise.resolve(store),context,agent});
  await handler(request('PATCH','/',JSON.stringify({effort:'high'})),response(),'/api/discussions/'+t.id);
  await assert.rejects(handler(request('PATCH','/',JSON.stringify({effort:'ultra'})),response(),'/api/discussions/'+t.id),e=>e.status===400);
  await agent.send(t.id,'Think about this');await agent.settled();const saved=await store.get(t.id);assert.equal(saved.run.effort,'high');assert.equal(saved.messages.at(-1).effort,'high');
  assert.equal((await store.create(owner,'Fork',{threadId:t.id,messageId:saved.messages.at(-1).id})).effort,'high');
  assert.equal((await new DiscussionStore(join(dir,'discussion.json')).init().then(s=>s.get(t.id))).effort,'high');
}));

test('deleted threads preserve content, restore, and are not resumed or discovered automatically',()=>fixture(async(store,dir)=>{
  const first=await store.open(owner);await store.update(first.id,t=>{t.messages.push({id:'message',role:'user',text:'Keep this'});});await store.archive(first.id);
  const next=await store.open(owner);assert.notEqual(next.id,first.id);assert.equal((await store.get(first.id)).messages[0].text,'Keep this');
  await assert.rejects(store.open(owner,first.id),e=>e.status===404);
  const reopened=await new DiscussionStore(join(dir,'discussion.json')).init();assert.ok((await reopened.get(first.id)).archivedAt);await reopened.restore(first.id);assert.equal((await reopened.open(owner,first.id)).id,first.id);
  await reopened.update(first.id,t=>{t.run={status:'running'};});await assert.rejects(reopened.archive(first.id),e=>e.status===409);
}));

test('links become safe clickable badges and Mermaid blocks become bounded diagram placeholders',()=>{
  const html=messageHtml('[Paper](https://example.com/paper) [Node](atlas://node/infra) [unsafe](javascript:alert)\nhttps://example.org\n```mermaid\nflowchart LR\n A --> B\n```');
  assert.match(html,/href="https:\/\/example.com\/paper"/);assert.match(html,/rel="noopener noreferrer"/);assert.match(html,/data-reference-type="node"/);assert.match(html,/data-diagram="flowchart LR/);assert.ok(!html.includes('href="javascript:'));
  assert.ok(!messageHtml('```mermaid\n'+('A'.repeat(21000))+'\n```').includes('data-diagram='));
  assert.ok(!messageHtml('[bad](https://user:pass@example.com)').includes('href='));
});

test('Markdown renders nested lists, tables, emphasis, quotes and highlighted copyable code',()=>{
  const html=messageHtml('# Heading\n\n*emphasis* and **bold** and ~~removed~~\n\n1. First\n   - Nested\n\n> Quoted\n\n| Name | Value |\n| --- | --- |\n| A | 2 |\n\n```python\ndef hello():\n    return "hi"\n```');
  for(const tag of ['<h1>','<em>','<strong>','<del>','<ol>','<ul>','<blockquote>','<table>'])assert.ok(html.includes(tag),tag);
  assert.match(html,/data-copy-code/);assert.match(html,/python/);assert.match(html,/hljs-keyword/);
  assert.ok(!messageHtml('<script>alert(1)</script>\n\n[Bad](javascript:alert(1))').includes('<script>'));
  assert.match(messageHtml('```unknown-language\n<a>&text\n```'),/&lt;a&gt;&amp;text/);
});

test('node and artifact discussions persist real web activity, update progress, and retain linked answers',()=>fixture(async store=>{
 for(const entity of [{type:'node',id:'infra'},{type:'artifact',id:'paper'}]){
  const thread=await store.open(entity),context={assemble:async()=>({owner:{text:''},sources:[]})};
  const llm={generateText:async request=>{
   assert.match(request.instructions,/selected provider declares live web search/);assert.doesNotMatch(request.instructions,/web browsing is not available/);
   await request.onActivity({id:'search1',tool:'web_search',status:'running',query:'recent public news'});
   await request.onActivity({id:'search1',tool:'web_search',status:'complete',query:'recent public news',sources:[{title:'Official news',url:'https://example.com/news'}]});
   assert.equal((await store.get(thread.id)).messages.filter(m=>m.role==='tool').length,1);
   return {text:JSON.stringify({kind:'answer',text:'See [Official news](https://example.com/news).',tool:'',arguments:'{}'}),model:'fixture'};
  }};
  const agent=discussionAgent({store,context,llm,saveNote:async()=>{}});await agent.send(thread.id,'Find recent public news');await agent.settled();const saved=await store.get(thread.id);assert.equal(saved.run.status,'complete');assert.equal(JSON.parse(saved.messages.find(m=>m.role==='tool').text).result.status,'complete');assert.match(saved.messages.at(-1).text,/https:\/\/example.com\/news/);
 }
}));

test('first completed exchange titles once and concurrent manual rename wins',()=>fixture(async store=>{
 const t=await store.open(owner);let release,started;const entered=new Promise(r=>started=r);let calls=0;
 const context={assemble:async()=>({owner:{},sources:[],relatedDiscussions:[],linkedArtifacts:[]})};
 const agent=discussionAgent({store,context,llm:{generateText:async()=>({text:JSON.stringify({kind:'answer',text:'An answer'})})},generateTitle:async()=>{calls++;started();await new Promise(r=>release=r);return {title:'Generated',model:'small'};}});
 await agent.send(t.id,'Question');await entered;assert.equal((await store.get(t.id)).run.status,'complete');
 await store.update(t.id,t=>{t.title='My title';t.titleManual=true;});release();await agent.settled();assert.equal((await store.get(t.id)).title,'My title');
 await agent.send(t.id,'Follow up');await agent.settled();assert.equal(calls,1);
}));
test('title service failure preserves a completed answer',()=>fixture(async store=>{
 const t=await store.open({type:'artifact',id:'paper'});
 const agent=discussionAgent({store,context:{assemble:async()=>({owner:{},sources:[]})},llm:{generateText:async()=>({text:JSON.stringify({kind:'answer',text:'Useful answer'})})},generateTitle:async()=>{throw Error('offline');}});
 await agent.send(t.id,'Question');await agent.settled();const saved=await store.get(t.id);assert.equal(saved.run.status,'complete');assert.equal(saved.messages.at(-1).text,'Useful answer');assert.equal(saved.titleGeneration.status,'failed');
}));

test('artifact update tool delegates the owning entity through its injected interface',()=>fixture(async store=>{
 const owner={type:'artifact',id:'source'},thread=await store.open(owner);let received;
 const agent=discussionAgent({store,context:{},llm:{},editArtifact:async(ref,patch)=>{received={ref,patch};return {title:'Updated'};}});
 assert.equal((await agent.tool(thread,'artifact_update',{title:'Updated'})).title,'Updated');assert.deepEqual(received,{ref:owner,patch:{title:'Updated'}});
}));

test('a global provider change does not forward the old vendor model or effort',()=>fixture(async store=>{
 const t=await store.open(owner);await store.update(t.id,x=>{x.model='old-vendor-model';x.effort='high';});
 const context={assemble:async()=>({owner:{},sources:[]}),read:async()=>({})};
 const agent=discussionAgent({store,context,llm:{models:async()=>({provider:'new-provider',defaultModel:'new-default',defaultEffort:'default',models:[{id:'new-default',efforts:['default']}]}),generateText:async request=>{assert.equal(request.model,'new-default');assert.equal(request.reasoningEffort,'default');return {text:JSON.stringify({kind:'answer',text:'New provider response',tool:'',arguments:'{}'}),model:'new-default',provider:'new-provider'};}},saveNote:async()=>({})});
 await agent.send(t.id,'Continue');await agent.settled();const saved=await store.get(t.id);assert.equal(saved.run.status,'complete');assert.equal(saved.messages.at(-1).provider,'new-provider');assert.equal(saved.model,'old-vendor-model');
}));

test('HTML visuals are explicitly opted in, isolated, and bounded; regular HTML stays code',()=>{
 const result=messageHtml('```atlas-html\n<style>p{color:red}</style><h2>Architecture</h2><svg viewBox="0 0 20 20"></svg></iframe><script>parent.bad=true</script>\n```');
 assert.match(result,/class="chat-html-figure"/);assert.match(result,/sandbox=""/);assert.match(result,/script-src &#39;none&#39;/);assert.match(result,/connect-src &#39;none&#39;/);assert.match(result,/&lt;h2&gt;Architecture/);assert.doesNotMatch(result,/<script>|allow-scripts|allow-same-origin/);assert.equal((result.match(/<iframe /g)||[]).length,1);
 assert.doesNotMatch(messageHtml('```html\n<h2>Code example</h2>\n```'),/<iframe/);
 assert.doesNotMatch(messageHtml('```atlas-html\n'+('x'.repeat(40001))+'\n```'),/<iframe/);
});

test('discussion revision tool receives current pinned model and run, with no approval capability',()=>fixture(async(store)=>{
 let received;const t=await store.create(owner,'Revise');await store.update(t.id,current=>{current.run={id:'run',model:'chosen',effort:'high',provider:'test'};});
 const agent=discussionAgent({store,context:{},llm:{},understanding:async(current,args)=>{received={current,args};return {nodeId:'infra',proposalId:'proposal',requiresApproval:true};}});
 const result=await agent.tool(t,'understanding',{action:'propose',markdown:'Document',baseRevisionId:null});assert.equal(result.requiresApproval,true);assert.equal(received.current.run.model,'chosen');assert.equal(received.current.run.effort,'high');assert.match(instructions,/Only the user can approve/);
}));

test('canonical Study threads display the exact highlighted quote safely',()=>{const quote='LAB benchmark <script> & original\nsecond line';const html=studyQuoteHtml({study:{quote}});assert.match(html,/Highlighted passage/);assert.ok(html.includes('LAB benchmark &lt;script&gt; &amp; original\nsecond line'));assert.equal(studyQuoteHtml({}), '');assert.equal(studyQuoteHtml({study:{quote:''}}),'');});
