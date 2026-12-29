import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DiscussionStore} from './store.mjs';
import {discussionContext} from './context.mjs';
import {discussionAgent} from './agent.mjs';
import {discussionRoutes} from './routes.mjs';
import {GraphStore} from '../../store.mjs';
import {ArtifactStore} from '../artifacts/store.mjs';
import {request,response} from '../../test/http-fixture.mjs';

async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-discuss-'));try{
  const store=await new DiscussionStore(join(dir,'discussions.json')).init(),graph=await new GraphStore(join(dir,'graph.json')).init(),artifacts=await new ArtifactStore(join(dir,'artifacts')).init();
  const context=discussionContext({store,getNodes:async()=>(await graph.read()).nodes,listArtifacts:()=>artifacts.all(),readArtifact:async id=>({text:await readFile(artifacts.objectPath(id),'utf8'),basis:'text'})});
  await run({dir,store,graph,artifacts,context});
}finally{await rm(dir,{recursive:true,force:true});}}
const owner={type:'node',id:'infra'};

test('threads, drafts, entity questions and immutable forks persist independently of graph moves/archive/undo',()=>fixture(async({dir,store,graph})=>{
  const t=await store.create(owner,'Inference questions');
  await store.update(t.id,t=>{t.messages.push({id:'m1',role:'user',text:'Original question'},{id:'m2',role:'assistant',text:'Original answer'});t.draft='My draft';});
  const fork=await store.create(owner,'Side question',{threadId:t.id,messageId:'m1'});
  await store.update(t.id,t=>{t.messages[0].text='Changed later';});
  assert.equal((await store.get(fork.id)).messages[0].text,'Original question');assert.equal(fork.messages.length,1);
  const q=await store.question(owner,{title:'Bandwidth limit?'});await store.question(owner,{id:q.id,status:'closed',resolution:'Evidence',version:q.version});
  await assert.rejects(store.question({type:'node',id:'models'},{id:q.id,status:'open'}),/different entity/);
  const before=await readFile(join(dir,'discussions.json'),'utf8');await graph.move('infra',{parent:'product'});await graph.archive('infra');await graph.undo();
  assert.equal(await readFile(join(dir,'discussions.json'),'utf8'),before);
  const restored=await new DiscussionStore(join(dir,'discussions.json')).init();assert.equal((await restored.get(t.id)).draft,'My draft');assert.equal((await restored.all()).questions[q.id].status,'closed');
}));

test('all attachments including legacy snapshots resolve latest; historical run evidence remains stable',()=>fixture(async({store,graph,artifacts,context})=>{
  const a=await artifacts.text({title:'Paper',text:'Original source',nodeIds:['infra']}),t=await store.create(owner,'Main'),child=await store.create({type:'node',id:'coding'},'Child discussion');
  await context.attach(t.id,{type:'artifact',id:a.id});
  await store.update(t.id,t=>{t.contexts[0].mode='snapshot';t.contexts[0].source={title:'Obsolete cached source',text:'Old bytes'};});
  await graph.move('coding',{parent:'infra'});let evidence=await context.assemble(await store.get(t.id));assert.ok(evidence.relatedDiscussions.some(x=>x.id===child.id));
  await store.update(t.id,t=>{t.run={status:'complete',context:structuredClone(evidence)};});
  await graph.move('coding',{parent:'product'});await artifacts.update(a.id,{title:'Renamed source'});
  evidence=await context.assemble(await store.get(t.id));assert.ok(!evidence.relatedDiscussions.some(x=>x.id===child.id));assert.equal(evidence.sources[0].title,'Renamed source');assert.equal((await store.get(t.id)).run.context.sources[0].title,'Paper');
  await rm(artifacts.objectPath(a.id));evidence=await context.assemble(await store.get(t.id));assert.equal(evidence.sources[0].missing,true);assert.equal((await store.get(t.id)).run.context.sources[0].text,'Original source');
}));

test('agent uses allowlisted tools, records evidence/results, creates questions and final answer without changing graph',()=>fixture(async({dir,store,graph,context})=>{
  const t=await store.create(owner,'Tools'),before=await readFile(join(dir,'graph.json'),'utf8');let calls=0;
  const llm={generateText:async()=>({text:JSON.stringify(++calls===1?{kind:'tool',tool:'question',arguments:JSON.stringify({title:'What limits throughput?'}),text:''}:{kind:'answer',text:'Saved the question.',tool:'',arguments:'{}'}),provider:'fixture',model:'fixture'})};
  const agent=discussionAgent({store,context,llm,saveNote:async()=>({id:'note'})});await agent.send(t.id,'Keep this as an open question');await agent.settled();
  const saved=await store.get(t.id);assert.equal(saved.run.status,'complete');assert.ok(saved.run.context.owner);assert.equal(saved.messages[1].role,'tool');assert.equal(Object.keys((await store.all()).questions).length,1);
  assert.equal(await readFile(join(dir,'graph.json'),'utf8'),before);
  await assert.rejects(agent.tool(t,'shell',{command:'anything'}),/Unknown/);
  const evidence=structuredClone(saved.run.context);await agent.send(t.id,'Continue');await agent.settled();
  const next=await store.get(t.id);assert.deepEqual(next.runs[0].context,evidence);assert.notEqual(next.run.id,next.runs[0].id);assert.equal(next.messages[0].runId,next.runs[0].id);
}));

test('parallel sends queue; provider failure and server restart preserve messages and completed edits',()=>fixture(async({dir,store,context})=>{
  const t=await store.create(owner);let release,started;const waiting=new Promise(r=>release=r),generating=new Promise(r=>started=r);
  const agent=discussionAgent({store,context,llm:{generateText:async()=>{started();await waiting;throw Error('private provider error');}},saveNote:async()=>{}});
  await agent.send(t.id,'Preserve this');await generating;await agent.send(t.id,'Follow-up');assert.equal((await store.get(t.id)).messages.at(-1).delivery,'queued');release();await agent.settled();
  assert.equal((await store.get(t.id)).messages[0].text,'Preserve this');assert.equal((await store.get(t.id)).run.status,'error');
  await store.update(t.id,t=>{t.run.status='running';});const reopened=await new DiscussionStore(join(dir,'discussions.json')).init();assert.equal((await reopened.get(t.id)).run.status,'interrupted');
}));

test('discussion routes isolate failed startup and validate drafts without touching unrelated routes',()=>fixture(async({store,context})=>{
  const handler=discussionRoutes({ready:Promise.resolve(store),context,agent:{}});
  assert.equal(await handler({}, {},'/api/graph'),false);
  const t=await store.create(owner),res=response();await handler(request('PATCH','/',JSON.stringify({draft:'Saved',draftVersion:0})),res,'/api/discussions/'+t.id);assert.equal((await store.get(t.id)).draft,'Saved');
  await assert.rejects(handler(request('PATCH','/',JSON.stringify({draft:'Stale',draftVersion:0})),response(),'/api/discussions/'+t.id),e=>e.status===409);
}));

 test('each question opens a stable thread, forks retain the question, and other entities cannot claim it',()=>fixture(async({store,context})=>{
  const q=await store.question(owner,{title:'How does batching affect latency?'});
  const [a,b]=await Promise.all([store.questionThread(owner,q.id),store.questionThread(owner,q.id)]);
  assert.equal(a.id,b.id);assert.equal(a.questionId,q.id);
  const thread=await store.get(a.id);assert.equal(thread.title,q.title);
  await store.update(a.id,t=>{t.messages.push({id:'branch-point',role:'user',text:'Explore this question'});});
  const fork=await store.create(owner,'Side question',{threadId:a.id,messageId:'branch-point'});
  assert.equal(fork.questionId,q.id);assert.equal((await context.assemble(fork)).currentQuestion.id,q.id);
  await assert.rejects(store.questionThread({type:'node',id:'models'},q.id),e=>e.status===404);
  await store.question(owner,{id:q.id,status:'closed',resolution:'Answered',version:q.version});
  assert.equal((await context.assemble(await store.get(a.id))).currentQuestion.status,'closed');
}));

test('topic discussions automatically receive latest journal entries without manual attachment',()=>fixture(async({store,artifacts,context})=>{const journal=await artifacts.createNote({title:'Working observations',markdown:'Personal journal evidence',nodeIds:['infra']});const thread=await store.create(owner,'Journal discussion');let evidence=await context.assemble(thread);assert.equal(evidence.journals[0].id,journal.item.id);assert.ok(evidence.sources.some(s=>s.basis==='journal'&&s.text==='Personal journal evidence'));await artifacts.writeNote(journal.item.id,{title:'Updated journal',markdown:'Latest evidence',baseVersion:journal.version,baseUpdatedAt:journal.item.updatedAt});evidence=await context.assemble(thread);assert.ok(evidence.sources.some(s=>s.text==='Latest evidence'));assert.equal((await store.get(thread.id)).contexts.length,0);}));

 test('uploaded images persist and reach provider for both node and artifact discussions without base64 prompt text',()=>fixture(async({dir,store,context,artifacts})=>{
 const {default:sharp}=await import('sharp');const image='data:image/png;base64,'+(await sharp({create:{width:2,height:2,channels:3,background:'red'}}).png().toBuffer()).toString('base64');
 const artifact=await artifacts.text({title:'Image discussion',text:'Source',nodeIds:['infra']});
 for(const target of [owner,{type:'artifact',id:artifact.id}]){let input;const t=await store.create(target,'Image');const agent=discussionAgent({store,context,llm:{generateText:async r=>{input=r;return {text:JSON.stringify({kind:'answer',text:'Visible image'}),model:'test'};}},saveNote:async()=>{}});
 await agent.send(t.id,'',[image]);await agent.settled();assert.match(input.images[0],/^data:image\/webp;base64,/);assert.ok(!input.input.includes('base64'));const reopened=await new DiscussionStore(join(dir,'discussions.json')).init();assert.equal((await reopened.get(t.id)).messages[0].images[0],input.images[0]);
 const fork=await store.create(target,'Fork',{threadId:t.id,messageId:(await store.get(t.id)).messages[0].id});assert.equal(fork.messages[0].images[0],input.images[0]);await assert.rejects(agent.send(t.id,'bad',['data:image/svg+xml;base64,AAAA']),/PNG/);assert.equal((await store.get(t.id)).messages.length,2);}
 }));

test('malformed tool arguments retry safely and an existing long visual reaches an unapproved Understanding proposal',()=>fixture(async({dir,store,context,graph})=>{
 const {UnderstandingStore}=await import('../understanding/store.mjs'),{understandingTools}=await import('../understanding/discussion-tools.mjs');const understanding=await new UnderstandingStore(join(dir,'understanding.json')).init();
 const t=await store.create(owner,'GPU timeline'),visual='```atlas-html\n<section title="GPU">'+('Exact card content '.repeat(600))+'</section>\n```';await store.update(t.id,t=>t.messages.push({id:'existing-visual',role:'assistant',text:'Do not copy this intro\n'+visual+'\nDo not copy this footer'}));
 let step=0;const llm={generateText:async request=>{step++;if(step===1)return {text:JSON.stringify({kind:'tool',tool:'understanding',arguments:JSON.stringify({action:'read'})})};if(step===2)return {text:JSON.stringify({kind:'tool',tool:'understanding',arguments:'{"markdown":"broken "quote"}'})};if(step===3){assert.match(request.input,/Invalid tool arguments/);return {text:JSON.stringify({kind:'tool',tool:'understanding',arguments:JSON.stringify({action:'propose',baseRevisionId:null,sourceMessageId:'existing-visual',summary:'Copy timeline only.'})})};}return {text:JSON.stringify({kind:'answer',text:'Ready for review.'})};}};
 const agent=discussionAgent({store,context,llm,understanding:understandingTools({store:understanding,getNodes:async()=>(await graph.read()).nodes})});await agent.send(t.id,'Add only that timeline to Understanding.');await agent.settled();const d=await understanding.get(owner.id);assert.equal(d.proposal.markdown,visual);assert.equal(d.revisions.length,0);assert.equal((await store.get(t.id)).run.status,'complete');
}));

test('artifact context lists all associated filenames and reads selected files only on demand',()=>fixture(async({store,artifacts})=>{
 const item=await artifacts.text({text:'Original source',title:'Source'});
 await artifacts.commit(items=>{items[item.id].source.attachments=[{key:'attachment-id',filename:'Interview transcript.txt',mimeType:'text/plain',size:100},{key:'image-id',filename:'Figure.png',mimeType:'image/png',reviewEvidence:true}];});
 const reads=[];const context=discussionContext({store,getNodes:async()=>[],listArtifacts:()=>artifacts.all(),readArtifact:async()=>({text:'Original source'}),readArtifactFile:async(id,key)=>{reads.push({id,key});return {text:'Requested transcript'};}});
 const initial=await context.read({type:'artifact',id:item.id});assert.equal(initial.files.length,3);assert.equal(initial.files[1].filename,'Interview transcript.txt');assert.equal(initial.text,'Original source');assert.equal(reads.length,0);
 assert.equal((await context.read({type:'artifact',id:item.id,fileKey:'attachment-id'})).text,'Requested transcript');assert.deepEqual(reads,[{id:item.id,key:'attachment-id'}]);
}));

test('queued follow-ups arrive after a running tool and before the next answer, in order',()=>fixture(async({store,context})=>{
 const t=await store.create(owner);let release,entered;const toolStarted=new Promise(r=>entered=r),waiting=new Promise(r=>release=r),requests=[];
 const agent=discussionAgent({store,context:{...context,read:async()=>{entered();await waiting;return {text:'Tool evidence'};}},llm:{generateText:async r=>{requests.push(JSON.parse(r.input));return {text:JSON.stringify(requests.length===1?{kind:'tool',tool:'read',arguments:'{"type":"node","id":"infra"}'}:{kind:'answer',text:'Both follow-ups included'})};}}});
 await agent.send(t.id,'Initial');await toolStarted;
 await agent.send(t.id,'First correction');await agent.send(t.id,'Second correction');
 assert.equal(requests.length,1);release();await agent.settled();
 assert.deepEqual(requests[1].messages.filter(m=>m.role==='user').map(m=>m.text),['Initial','First correction','Second correction']);
 const done=await store.get(t.id);assert.equal(done.messages.filter(m=>m.role==='assistant').length,1);assert.ok(done.messages.filter(m=>m.role==='user').every(m=>m.delivery==='delivered'));
}));

test('follow-up arriving during final generation suppresses stale answer and continues',()=>fixture(async({store,context})=>{
 const t=await store.create(owner);let release,entered;const started=new Promise(r=>entered=r),waiting=new Promise(r=>release=r);let calls=0;
 const agent=discussionAgent({store,context,llm:{generateText:async r=>{if(++calls===1){entered();await waiting;return {text:'{"kind":"answer","text":"Stale"}'};}assert.match(r.input,/Correction/);return {text:'{"kind":"answer","text":"Current"}'};}}});
 await agent.send(t.id,'Initial');await started;await agent.send(t.id,'Correction');release();await agent.settled();
 assert.deepEqual((await store.get(t.id)).messages.filter(m=>m.role==='assistant').map(m=>m.text),['Current']);
}));

test('long saved transcript can be reconstructed with continuation and selected files receive PDF page options',()=>fixture(async({store,artifacts,context})=>{
 const text=Array.from({length:13208},(_,i)=>`word${i}`).join(' '),a=await artifacts.text({title:'Long transcript',text,nodeIds:[]});
 let ref={type:'artifact',id:a.id},combined='',count=0;
 do{const part=await context.read(ref);combined+=part.text;count++;assert.equal(part.totalCharacters,text.length);if(part.continuation){assert.equal(part.partial,true);assert.match(part.notice,/character limit/);}ref=part.continuation;}while(ref);
 assert.equal(combined,text);assert.ok(count>2);
 await assert.rejects(context.read({type:'artifact',id:a.id,offset:-1}),/offset/);
 await assert.rejects(context.read({type:'artifact',id:a.id,limit:48001}),/limit/);
 const calls=[],paged=discussionContext({store,getNodes:async()=>[],listArtifacts:()=>artifacts.all(),readArtifactFile:async(id,key,opts)=>{calls.push(opts);return {text:'PDF page',pageStart:opts.pageStart||1,nextPage:201,partial:true};}});
 const part=await paged.read({type:'artifact',id:a.id,fileKey:'reading-pdf',pageStart:1});assert.equal(part.continuation.pageStart,201);assert.equal(part.continuation.fileKey,'reading-pdf');await paged.read(part.continuation);assert.equal(calls[1].pageStart,201);
}));

test('long questions reach the provider intact and survive reopening; oversized sends reject',()=>fixture(async({dir,store,context})=>{
 const t=await store.create(owner,'Long question');let input;
 const agent=discussionAgent({store,context,llm:{generateText:async request=>{input=JSON.parse(request.input);return {text:JSON.stringify({kind:'answer',text:'Received',tool:'',arguments:''})};}}});
 const question='x'.repeat(99996)+'TAIL';await agent.send(t.id,question);await agent.settled();
 assert.equal(input.messages.at(-1).text,question);
 const reopened=await new DiscussionStore(join(dir,'discussions.json')).init();assert.equal((await reopened.get(t.id)).messages[0].text,question);
 await assert.rejects(agent.send(t.id,question+'x'),/100000/);
}));

test('node discussion reads six saved image pages in batches and forwards later images to the provider',()=>fixture(async({store,artifacts})=>{
 const item=await artifacts.text({title:'Image guide',text:'Short caption',nodeIds:['infra']});
 const attachments=Array.from({length:6},(_,i)=>({key:'page'+i,filename:'page'+i+'.png',mimeType:'image/png'}));
 const image=i=>'data:image/png;base64,'+Buffer.from('fixture page '+i).toString('base64');
 const reads=[];const context=discussionContext({store,getNodes:async()=>[{id:'infra',title:'Inference',parent:null}],listArtifacts:async()=>[{...item,source:{attachments}}],readArtifact:async()=>({text:'Short caption'}),readArtifactFile:async(id,key)=>{assert.equal(id,item.id);reads.push(key);return {text:'',images:[image(Number(key.slice(4)))],basis:'image'};}});
 let step=0;
 const llm={generateText:async request=>{
  const tool=args=>({text:JSON.stringify({kind:'tool',tool:'read',arguments:JSON.stringify(args),text:''})});
  step++;if(step===1)return tool({type:'artifact',id:item.id});
  if(step===2)return tool({type:'artifact',id:item.id,fileKeys:attachments.slice(0,4).map(f=>f.key)});
  if(step===3){assert.deepEqual(request.images,[0,1,2,3].map(image));return tool({type:'artifact',id:item.id,fileKeys:attachments.slice(4).map(f=>f.key)});}
  assert.deepEqual(request.images,[0,1,2,3,4,5].map(image));assert.ok(!request.input.includes('base64'));return {text:JSON.stringify({kind:'answer',text:'Read all six saved pages.',tool:'',arguments:'{}'})};
 }};
 const agent=discussionAgent({store,context,llm}),thread=await store.create(owner,'Read image guide');await agent.send(thread.id,'Read all the image pages in the guide.');await agent.settled();
 assert.equal((await store.get(thread.id)).run.status,'complete');assert.deepEqual(reads,attachments.map(f=>f.key));assert.equal(step,4);
 await assert.rejects(context.read({type:'artifact',id:item.id,fileKeys:['foreign-file']}),/inventory/);
 await assert.rejects(context.read({type:'artifact',id:item.id,fileKeys:['page0','page0']}),/distinct/);
}));

test('refresh waits for queued discussion changes and sees active replies',()=>fixture(async({store})=>{
 const thread=await store.create(owner);
 const start=store.update(thread.id,t=>{t.run={status:'running'};});
 assert.equal(await store.hasActiveRun(),true);
 await start;
 const end=store.update(thread.id,t=>{t.run.status='complete';});
 await store.settled();
 assert.equal(await store.hasActiveRun(),false);
 await end;
}));
