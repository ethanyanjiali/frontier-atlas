import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DiscussionStore} from './store.mjs';
import {discussionContext} from './context.mjs';
import {discussionAgent} from './agent.mjs';
import {ArtifactStore} from '../artifacts/store.mjs';
import {artifactChatSupplement} from '../artifacts/chat-supplement.mjs';
import {extractSingle} from '../artifacts/extract.mjs';
import {toolLabel} from '../../dist/discussions/message-view.js';

for(const draft of [false,true])test(`artifact chat saves and reads an exact message as a supplement (${draft?'Inbox draft':'saved artifact'})`,async t=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-discussion-supplement-')),saved=await new ArtifactStore(join(root,'Artifacts')).init(),drafts=await new ArtifactStore(join(root,'Inbox','Drafts')).init(),artifacts=draft?drafts:saved;
 const store=await new DiscussionStore(join(root,'discussions.json')).init();
 t.after(async()=>{await Promise.all([saved.settled(),drafts.settled()]);await rm(root,{recursive:true,force:true});});
 const item=await artifacts.text({title:'DeepSeek and Huawei Challenge CUDA in China',text:'Original capture',autoSummary:false}),thread=await store.open({type:'artifact',id:item.id}),passage="原文：Piñata 🚀\nLiteral &#39; and &amp;\n    unchanged indentation\n";
 await store.update(thread.id,t=>t.messages.push({id:'passage',role:'user',text:passage}));
 const getStore=async id=>drafts.has(id)?drafts:saved;
 const context=discussionContext({store,getNodes:async()=>[],listArtifacts:()=>saved.all(),getArtifact:async id=>(await getStore(id)).get(id),readArtifact:async id=>{const s=await getStore(id);return extractSingle(await s.get(id),s.objectPath(id));},readArtifactFile:async(id,key)=>{const s=await getStore(id),a=await s.get(id),file=a.source.attachments.find(f=>f.key===key);return extractSingle({...file,source:{type:'upload'}},join(s.directory,'objects',key));}});
 let step=0;const action=(tool,args)=>({text:JSON.stringify({kind:'tool',tool,arguments:JSON.stringify(args),text:''})});
 const agent=discussionAgent({store,context,saveNote:assert.fail,supplementArtifact:artifactChatSupplement({getStore}),llm:{generateText:async request=>{
  assert.match(request.instructions,/artifact_supplement/);const input=JSON.parse(request.input);
  if(step++===0)return action('artifact_supplement',{sourceMessageId:'passage',filename:'Supplement.txt'});
  if(step===2){const result=input.toolResults[0].result;assert.equal(result.artifactId,item.id);assert.ok(result.file.key);return action('read',{type:'artifact',id:item.id,fileKey:result.file.key});}
  assert.match(input.toolResults[1].result.text,/Piñata/);return {text:JSON.stringify({kind:'answer',text:'Added the passage to this artifact.',tool:'',arguments:'{}'})};
 }}});
 await agent.send(thread.id,'Add my preceding passage as supplemental text, verbatim.');await agent.settled();await artifacts.settled();
 const result=await store.get(thread.id);assert.equal(result.run.status,'complete');const file=(await artifacts.get(item.id)).source.attachments[0];
 assert.equal(await readFile(join(artifacts.directory,'objects',file.key),'utf8'),passage);assert.equal((await saved.all()).length,draft?0:1);assert.equal((await drafts.all()).length,draft?1:0);
 assert.equal((await context.assemble(result)).owner.files.some(f=>f.key===file.key),true,'Next turn receives the new associated-file inventory');
 await assert.rejects(agent.tool(thread,'artifact_supplement',{sourceMessageId:'passage',text:'Conflicting text'}),/not both/);
 await assert.rejects(agent.tool(thread,'artifact_supplement',{sourceMessageId:'missing'}),/this discussion/);
 const tools=result.messages.filter(m=>m.role==='tool');await assert.rejects(agent.tool(thread,'artifact_supplement',{sourceMessageId:tools[0].id}),/user or assistant/);
 assert.equal(toolLabel(tools[0].text),'Saved supplemental text');
 const otherThread=await store.open({type:'node',id:'other'});await store.update(otherThread.id,t=>t.messages.push({id:'foreign',role:'user',text:'Other conversation text'}));
 await assert.rejects(agent.tool(thread,'artifact_supplement',{sourceMessageId:'foreign'}),/this discussion/);
});

test('supplement failures reach the model and chat history without becoming success labels or standalone notes',async t=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-discussion-supplement-error-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const store=await new DiscussionStore(join(root,'discussions.json')).init(),thread=await store.open({type:'artifact',id:'artifact'});let calls=0;
 const agent=discussionAgent({store,context:{assemble:async()=>({owner:{},sources:[]})},saveNote:assert.fail,supplementArtifact:async()=>{throw Object.assign(Error('This graph is read-only.'),{status:423});},llm:{generateText:async request=>{
  if(calls++===0)return {text:JSON.stringify({kind:'tool',tool:'artifact_supplement',arguments:JSON.stringify({text:'Passage'}),text:''})};
  const input=JSON.parse(request.input);assert.equal(input.toolResults[0].result.error,'This graph is read-only.');return {text:JSON.stringify({kind:'answer',text:'Unlock the graph to save this passage.',tool:'',arguments:'{}'})};
 }}});
 await agent.send(thread.id,'Add this passage to the artifact');await agent.settled();const result=await store.get(thread.id),tool=result.messages.find(m=>m.role==='tool');
 assert.equal(toolLabel(tool.text),'Action could not complete: This graph is read-only.');assert.equal(result.run.status,'complete');
});
