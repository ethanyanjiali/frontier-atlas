import {DiscussionStore} from '../discussions/store.mjs';
import sharp from 'sharp';
import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm,readFile,writeFile,readdir} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {StudyService,sourceBlocks,validateSections} from './service.mjs';
const id='a'.repeat(8)+'-aaaa-aaaa-aaaa-'+ 'a'.repeat(12);
async function fixture(fn){const dir=await mkdtemp(join(tmpdir(),'atlas-study-'));try{const source={title:'Dense transcript',text:'Speaker A: A source passage.\n\nSpeaker B: A second passage.\n'.repeat(1000),nodeIds:['n'],partial:false,sha256:'source'},exports=[];const threadStore=await new DiscussionStore(join(dir,'discussions.json')).init();const options={threadStore,file:join(dir,'studies.json'),readSource:async()=>source,structureModel:{generateText:async r=>({text:JSON.stringify({sections:[{title:'Discussion',start:0,end:JSON.parse(r.input).blocks.length-1}]})})},conversation:{generateText:async r=>{await r.onActivity({sources:[{url:'https://example.test/release',title:'Evidence'},{url:'javascript:bad'}]});return {text:JSON.stringify({text:'An explanation with evidence.',html:'<div>Diagram</div>',title:'Context',height:400}),model:'fixture'};}},saveArtifact:async input=>{exports.push(input);return {id:'export',...input};}};const s=await new StudyService(options).init();await fn(s,options,source,exports);await s.settled();}finally{await rm(dir,{recursive:true,force:true});}}
test('source blocks preserve every character and structure validation rejects omission/reordering',()=>{const source='First\n\n'+ 'long word '.repeat(3000)+'\n終わり';const blocks=sourceBlocks(source);assert.equal(blocks.map(b=>b.text).join(''),source);assert.equal(blocks.at(-1).end,source.length);for(const b of blocks)assert.equal(source.slice(b.start,b.end),b.text);assert.throws(()=>validateSections([{title:'Partial',start:1,end:blocks.length-1}],blocks));assert.throws(()=>validateSections([{title:'Partial',start:0,end:0}],blocks));});
test('organization retains immutable complete source, batches long input, and survives reopening',()=>fixture(async(s,options,source)=>{await s.open(id);const before=await s.get(id);await s.organize(id);await s.settled();const organized=await s.get(id);assert.equal(organized.structure.status,'ready');assert.ok(organized.sections.length>1);assert.deepEqual(organized.source,before.source);validateSections(organized.sections,organized.blocks);source.text='Updated source';assert.deepEqual((await s.open(id)).source,before.source);const reopened=await new StudyService(options).init();assert.deepEqual((await reopened.get(id)).sections,organized.sections);}));
test('invalid generated coverage preserves the original with safe fallback headings',()=>fixture(async(s,options)=>{s.structureModel={generateText:async()=>({text:'{"sections":[{"title":"Missing","start":1,"end":2}]}'})};await s.open(id);await s.organize(id);await s.settled();const result=await s.get(id);assert.equal(result.structure.status,'ready');assert.match(result.sections[0].title,/Source section/);validateSections(result.sections,result.blocks);}));
test('anchored notes and conversations persist independently; insertion and export are explicit',()=>fixture(async(s,options,source,exports)=>{await s.open(id);await s.annotate(id,{start:0,end:9});const a=(await s.get(id)).annotations[0];assert.equal(a.quote,source.text.slice(0,9));await s.insert(id,a.id,{note:'My observation'});await s.ask(id,a.id,{text:'What does this mean?'});await s.settled();let result=await s.get(id),thread=result.annotations[0];assert.equal(thread.messages.length,2);assert.equal(thread.insertions.length,1);assert.deepEqual(thread.messages[1].sources,[{url:'https://example.test/release',title:'Evidence'}]);await s.insert(id,a.id,{messageId:thread.messages[1].id});assert.equal((await s.get(id)).annotations[0].insertions.length,2);await s.export(id);assert.match(exports[0].text,/My observation/);assert.match(exports[0].text,/Source snapshot:/);assert.deepEqual(exports[0].nodeIds,['n']);assert.equal((await s.get(id)).source.text,source.text);const reopened=await new StudyService(options).init();assert.equal((await reopened.get(id)).annotations[0].insertions.length,2);await assert.rejects(s.annotate(id,{start:-1,end:4}),/Select/);}));
test('direct visual request inserts without a prior conversation and concurrent notes are retained',()=>fixture(async(s)=>{await s.open(id);await s.annotate(id,{start:10,end:10});const a=(await s.get(id)).annotations[0];await s.ask(id,a.id,{text:'Insert a diagram here',insert:true});await s.insert(id,a.id,{note:'Independent note'});await s.settled();const items=(await s.get(id)).annotations[0].insertions;assert.equal(items.length,2);assert.ok(items.some(v=>v.figure?.html.includes('Diagram')));}));
test('empty extraction is rejected instead of creating a misleading reading document',()=>fixture(async(s)=>{s.readSource=async()=>({title:'Audio only',text:''});await assert.rejects(s.open(id),/No readable source/);assert.equal(await s.get(id),null);}));
test('image-only questions persist normalized images and pass pixels separately to provider',()=>fixture(async(s,options)=>{await s.open(id);await s.annotate(id,{start:0,end:9});const a=(await s.get(id)).annotations[0];const image='data:image/png;base64,'+(await sharp({create:{width:2,height:2,channels:3,background:'#467845'}}).png().toBuffer()).toString('base64');let request;const original=s.conversation;s.conversation={generateText:async r=>{request=r;return original.generateText(r);}};await s.ask(id,a.id,{text:'',images:[image]});await s.settled();assert.match(request.images[0],/^data:image\/webp;base64,/);assert.ok(!request.input.includes('base64'));assert.equal(JSON.parse(request.input).conversation[0].imageCount,1);const reopened=await new StudyService(options).init();assert.equal((await reopened.get(id)).annotations[0].messages[0].images[0],request.images[0]);await assert.rejects(s.ask(id,a.id,{text:'bad',images:['data:image/svg+xml;base64,AAAA']}),/PNG/);await assert.rejects(s.ask(id,a.id,{text:'bad',images:Array(5).fill(image)}),/four/);assert.equal((await s.get(id)).annotations[0].messages.length,2);}));

test('organization hides only classified boilerplate, keeps nested summaries and original anchors across reopening',()=>fixture(async(s,options)=>{
 s.readSource=async()=>({title:'Interview',text:'Saved article • embedded frames omitted.\n\nShare\n\nSpeaker: Substantive discussion.\n'});await s.open(id);await s.annotate(id,{start:64,end:70});const before=await s.get(id);
 s.structureModel={generateText:async()=>({text:JSON.stringify({sections:[{title:'Capture controls',summary:'',group:'',groupSummary:'',omitted:true,start:0,end:1},{title:'Financing',summary:'The speaker discusses financing.',group:'Market risks',groupSummary:'Risks discussed in the interview.',omitted:false,start:2,end:2}]})})};await s.organize(id);await s.settled();const result=await s.get(id);assert.equal(result.structure.status,'ready');assert.equal(result.sections[0].omitted,true);assert.equal(result.sections[1].group,'Market risks');assert.equal(result.blocks.map(b=>b.text).join(''),before.source.text);assert.deepEqual(result.annotations,before.annotations);const reopened=await new StudyService(options).init();assert.deepEqual((await reopened.get(id)).sections,result.sections);
}));

test('organization retries incomplete model coverage with explicit indexed blocks and validation feedback',()=>fixture(async(s)=>{
 let calls=0;s.structureModel={generateText:async request=>{const input=JSON.parse(request.input);assert.equal(input.blocks[0].index,0);assert.equal(typeof input.blocks[0].text,'string');calls++;if(calls===1)return {text:JSON.stringify({sections:[{title:'Incomplete',start:0,end:0}]})};if(calls===2)assert.match(input.validationFeedback,/coverage/);return {text:JSON.stringify({sections:[{title:'Full topic',summary:'The source topics.',group:'',groupSummary:'',omitted:false,start:0,end:input.lastBlock}]})};}};
 await s.open(id);await s.organize(id);await s.settled();assert.ok(calls>=2);assert.equal((await s.get(id)).structure.status,'ready');assert.equal((await s.get(id)).structure.version,3);
}));

test('valid detailed coverage survives a failed broad category pass',()=>fixture(async(s)=>{
 s.readSource=async()=>({title:'Article',text:Array.from({length:8},(_,i)=>'Paragraph '+i+' with substantive text.').join('\n\n')});
 s.structureModel={generateText:async request=>{const input=JSON.parse(request.input);return {text:JSON.stringify(input.blocks?{sections:input.blocks.map((b,i)=>({title:'Topic '+i,start:i,end:i}))}:{groups:[{title:'Bad coverage',start:2,end:99}]})};}};
 await s.open(id);await s.organize(id);await s.settled();const result=await s.get(id);assert.equal(result.structure.status,'ready');assert.match(result.structure.error,/Broad topic grouping/);assert.equal(result.sections.length,8);validateSections(result.sections,result.blocks);
}));
test('one-based or exclusive-end ranges normalize only with exact complete coverage',async()=>{
 const {coveredSections}=await import('./service.mjs');const blocks=['a','b','c'];
 assert.deepEqual(coveredSections([{title:'All',start:1,end:3}],blocks),[{title:'All',start:0,end:2}]);
 assert.deepEqual(coveredSections([{title:'All',start:0,end:3}],blocks),[{title:'All',start:0,end:2}]);
 assert.throws(()=>coveredSections([{title:'Gap',start:2,end:2}],blocks),/coverage/);
});

test('start-only section boundaries cover every source block without model end arithmetic',async()=>{
 const {sectionBoundaries}=await import('./service.mjs');const blocks=['page one','page two','page three'];
 const sections=sectionBoundaries([{title:'Overview',start:0},{title:'Design',start:2}],blocks);
 assert.deepEqual(sections.map(s=>[s.start,s.end]),[[0,1],[2,2]]);validateSections(sections,blocks);
 for(const starts of [[1],[0,0],[0,3],[0,2,1]])assert.throws(()=>sectionBoundaries(starts.map(start=>({title:'Bad',start})),blocks));
});
test('organizer accepts boundary-only replies across batches and preserves complete PDF-like pages',()=>fixture(async(s)=>{
 s.structureModel={generateText:async request=>{const input=JSON.parse(request.input);return {text:JSON.stringify(input.blocks?{sections:[{title:'Design detail',start:0}]}:{groups:[{title:'Design',start:0,end:input.sections.length-1}]})};}};
 await s.open(id);await s.organize(id);await s.settled();const result=await s.get(id);assert.equal(result.structure.status,'ready');validateSections(result.sections,result.blocks);assert.equal(result.blocks.map(b=>b.text).join(''),result.source.text);
}));

test('repeated invalid model ranges fall back to Atlas-owned sections with no source loss',()=>fixture(async(s)=>{
 s.readSource=async()=>({title:'PDF document',text:Array.from({length:8},(_,i)=>'Page '+i+' '+('Source evidence. '.repeat(80))).join('\n\n')});
 let labels=0;s.structureModel={generateText:async request=>{
  const input=JSON.parse(request.input);
  if(input.fixedSections){labels++;return {text:JSON.stringify(Object.fromEntries(Object.keys(input.fixedSections).map(key=>[key,{title:'System design',summary:'Design evidence.'}])))};}
  if(input.sections)return {text:JSON.stringify({groups:[{title:'Systems',start:0,end:input.sections.length-1}]})};
  return {text:JSON.stringify({sections:[{title:'Invalid',start:999}]})};
 }};
 await s.open(id);const before=await s.get(id);await s.annotate(id,{start:0,end:6});await s.organize(id);await s.settled();
 const result=await s.get(id);assert.equal(result.structure.status,'ready');assert.ok(labels>0);validateSections(result.sections,result.blocks);assert.equal(result.source.text,before.source.text);assert.equal(result.blocks.map(b=>b.text).join(''),before.source.text);assert.equal(result.annotations[0].quote,before.source.text.slice(0,6));assert.ok(result.sections.every(s=>!s.omitted));assert.match(result.structure.error,/paragraph boundaries/);
}));

test('technical PDF headings are not speaker turns and section targets cannot exceed supplied blocks',()=>fixture(async(s)=>{
 const text='Liquid Cooling Content: Coldplates\n\n'+('Design evidence. '.repeat(1500))+'\n\nRubin Oberon Rack: Integration\n\nFinal page.';
 const blocks=sourceBlocks(text,{basis:'document'});assert.equal(blocks[0].text,'Liquid Cooling Content: Coldplates\n\n');assert.equal(blocks.at(-2).text,'Rubin Oberon Rack: Integration\n\n');assert.ok(blocks.every(b=>b.text.length<=12000));assert.equal(blocks.map(b=>b.text).join(''),text);
 s.readSource=async()=>({title:'Engineering PDF',basis:'document',text});
 s.structureModel={generateText:async r=>{const input=JSON.parse(r.input);assert.ok(input.targetSections<=input.blocks.length);assert.equal(input.documentBlockOffset,undefined);return {text:JSON.stringify({sections:[{title:'Design',start:0}]})};}};
 await s.open(id);await s.organize(id);await s.settled();assert.equal((await s.get(id)).structure.status,'ready');assert.deepEqual((await s.get(id)).blocks,blocks);
 assert.equal(sourceBlocks('Speaker 1: Hello\n\nStill speaking.\n\nSpeaker 2: Reply',{basis:'document'}).length,2);
}));

test('invalid economy boundaries retry with configured default model without changing global settings',()=>fixture(async(s)=>{
 s.readSource=async()=>({title:'Article',basis:'article',text:'Technical Design: First paragraph.\n\nSecond paragraph.'});let requests=[];
 s.structureModel={models:async()=>({defaultModel:'strong-default',models:[{id:'strong-default',efforts:['low','medium']}]}),generateText:async request=>{requests.push(request);return {text:JSON.stringify({sections:requests.length===1?[{title:'Bad',start:0},{title:'Duplicate',start:0}]:[{title:'Design',start:0}]})};}};
 await s.open(id);await s.organize(id);await s.settled();assert.equal((await s.get(id)).structure.status,'ready');assert.equal(requests[0].model,undefined);assert.equal(requests[1].model,'strong-default');assert.equal(requests[1].reasoningEffort,'medium');assert.equal((await s.get(id)).blocks.length,2);
}));

test('whole-document grouping uses the main model and medium effort when supported',()=>fixture(async(s)=>{
 let request;s.structureModel={models:async()=>({defaultModel:'main-model',economyModel:'small-model',models:[{id:'main-model',efforts:['low','medium']}]}),generateText:async r=>{request=r;return {text:JSON.stringify({groups:[{title:'Systems',summary:'System design.',start:0,end:3}]})};}};
 const sections=Array.from({length:4},(_,i)=>({title:'Detail '+i,start:i,end:i}));
 const grouped=await s.groupSections('Document',sections);assert.equal(request.model,'main-model');assert.equal(request.modelClass,undefined);assert.equal(request.reasoningEffort,'medium');assert.equal(grouped.length,4);assert.equal(grouped[0].group,'Systems');
 s.structureModel.models=async()=>({defaultModel:'custom-main',models:[{id:'custom-main',efforts:['none']}]});await s.groupSections('Document',sections);assert.equal(request.model,'custom-main');assert.equal(request.reasoningEffort,undefined);
}));

test('existing text snapshots gain page previews only when extracted text matches, preserving annotations',()=>fixture(async(s)=>{
 const source={title:'PDF',basis:'document',text:'Source: Figure caption.'};s.readSource=async()=>source;await s.open(id);await s.annotate(id,{start:0,end:6});const before=await s.get(id);
 source.pdfPages=[{page:1,start:0,end:source.text.length,url:'/page/1'}];const updated=await s.open(id);assert.deepEqual(updated.source.pdfPages,source.pdfPages);assert.deepEqual(updated.annotations,before.annotations);assert.equal(updated.source.text,before.source.text);
 s.readSource=async()=>{throw Error('Should not re-extract after enrichment');};await s.open(id);
}));

test('PDF page continuations cannot become detached reading sections',()=>{
 const source='With a rack-level approach,\n\nextreme co-design integrates the system and one of\n\nthe best networking switches.\n\nPlatform Overview: A new topic.';
 const blocks=sourceBlocks(source,{basis:'document'});assert.equal(blocks.length,2);assert.match(blocks[0].text,/extreme co-design/);assert.match(blocks[0].text,/the best networking/);assert.equal(blocks.map(b=>b.text).join(''),source);assert.equal(blocks[1].start,blocks[0].end);
});
test('Study reads and writes the canonical artifact thread without a duplicate message store',()=>fixture(async(s,options)=>{await s.open(id);await s.annotate(id,{start:0,end:9});const a=(await s.get(id)).annotations[0];await s.ask(id,a.id,{text:'What does this mean?'});await s.settled();const thread=await options.threadStore.get(a.id);assert.deepEqual(thread.owner,{type:'artifact',id});assert.equal(thread.messages.length,2);const disk=JSON.parse(await readFile(options.file,'utf8')).studies[id].annotations[0];assert.equal(disk.threadId,thread.id);assert.equal(disk.messages,undefined);assert.equal(disk.run,undefined);await options.threadStore.update(thread.id,t=>{t.messages.push({id:'reply',role:'assistant',text:'Reply from artifact discussion',createdAt:new Date().toISOString()});t.title='Renamed conversation';});const view=await s.get(id);assert.equal(view.annotations[0].messages.at(-1).text,'Reply from artifact discussion');assert.equal(view.annotations[0].title,'Renamed conversation');await options.threadStore.archive(thread.id);assert.equal((await s.get(id)).annotations.length,0);await options.threadStore.restore(thread.id);assert.equal((await s.get(id)).annotations.length,1);const reopened=await new StudyService(options).init();assert.deepEqual((await reopened.get(id)).annotations,(await s.get(id)).annotations);}));
test('ordinary artifact conversations appear in Study and use their existing canonical thread',()=>fixture(async(s,options)=>{await s.open(id);const t=await options.threadStore.create({type:'artifact',id},'Artifact conversation');await options.threadStore.update(t.id,t=>t.messages.push({id:'question',role:'user',text:'Original question',createdAt:new Date().toISOString()}));assert.equal((await s.get(id)).annotations[0].threadId,t.id);await s.ask(id,t.id,{text:'Continue from Study'});await s.settled();assert.equal((await options.threadStore.get(t.id)).messages.length,3);assert.equal(Object.keys((await options.threadStore.all()).threads).length,1);}));

test('legacy Study migration backs up messages and replay never overwrites canonical replies',()=>fixture(async(s,options)=>{await s.open(id);await s.annotate(id,{start:0,end:9});const legacy=JSON.parse(await readFile(options.file,'utf8'));const a=legacy.studies[id].annotations[0];a.messages=[{id:'old-question',role:'user',text:'Legacy question',createdAt:new Date().toISOString()}];await writeFile(options.file,JSON.stringify(legacy));await new StudyService(options).init();const thread=await options.threadStore.get(a.id);assert.equal(thread.messages[0].text,'Legacy question');const files=await readdir(options.file.slice(0,options.file.lastIndexOf('/')));assert.ok(files.some(f=>f.includes('pre-shared-conversations')));await options.threadStore.update(a.id,t=>t.messages.push({id:'new-reply',role:'assistant',text:'Canonical reply',createdAt:new Date().toISOString()}));await writeFile(options.file,JSON.stringify(legacy));const replay=await new StudyService(options).init();assert.equal((await replay.get(id)).annotations[0].messages.length,2);assert.equal(Object.keys((await options.threadStore.all()).threads).length,1);}));
test('Study queues on the canonical artifact discussion without starting a second run',()=>fixture(async(s,options)=>{await s.open(id);const t=await options.threadStore.create({type:'artifact',id},'Busy');await options.threadStore.update(t.id,t=>{t.run={status:'running'};});await s.ask(id,t.id,{text:'Concurrent question'});const current=await options.threadStore.get(t.id);assert.equal(current.messages.length,1);assert.equal(current.messages[0].delivery,'queued');assert.equal(current.run.status,'running');}));

test('saved legacy Study navigation resolves to the same canonical thread and rejects wrong owners',()=>fixture(async(s,options)=>{await s.open(id);await s.annotate(id,{start:0,end:9});const a=(await s.get(id)).annotations[0];await s.ask(id,a.id,{text:'Question'});await s.settled();const opened=await options.threadStore.open({type:'artifact',id},'study:'+id+':'+a.id);assert.equal(opened.id,a.id);assert.equal(Object.keys((await options.threadStore.all()).threads).length,1);await assert.rejects(options.threadStore.open({type:'node',id},'study:'+id+':'+a.id));await assert.rejects(options.threadStore.open({type:'node',id},a.id),/different entity/);}));

test('excerpts contain only explicit highlights; questions and personal notes never become excerpts',()=>fixture(async(s,options,source)=>{
 let calls=0;const conversation=s.conversation;s.conversation={generateText:r=>{calls++;return conversation.generateText(r);}};
 await s.open(id);
 await s.annotate(id,{start:0,end:9,note:'Personal note'});
 assert.equal(calls,0);
 await s.annotate(id,{start:10,end:20});
 const question=(await s.get(id)).annotations.at(-1);
 await s.ask(id,question.id,{text:'Explain'});await s.settled();
 assert.equal(calls,1);assert.deepEqual(await s.excerpts(),[]);
 await s.annotate(id,{start:0,end:9,highlighted:true});
 assert.equal(calls,1);
 const excerpts=await s.excerpts();assert.equal(excerpts.length,1);assert.equal(excerpts[0].quote,source.text.slice(0,9));assert.equal(excerpts[0].artifactId,id);
 const reopened=await new StudyService(options).init();assert.deepEqual(await reopened.excerpts(),excerpts);
 await assert.rejects(()=>s.annotate(id,{start:0,end:0,highlighted:true}),/Select text/);
 assert.equal((await s.get(id)).annotations[0].insertions[0].text,'Personal note');
}));


test('removing an excerpt preserves source, notes and ongoing discussion, including after restart',()=>fixture(async(s,options)=>{
 await s.open(id);await s.annotate(id,{start:0,end:9,highlighted:true,note:'Keep my note'});await s.annotate(id,{start:15,end:23,highlighted:true});
 const a=(await s.get(id)).annotations[0];let release;const gate=new Promise(r=>release=r),conversation=s.conversation;s.conversation={generateText:async r=>{await gate;return conversation.generateText(r);}};
 await s.ask(id,a.id,{text:'Keep this discussion'});await s.unhighlight(id,a.id);release();await s.settled();
 const after=await s.get(id),annotation=after.annotations.find(x=>x.id===a.id);assert.equal(annotation.highlighted,false);assert.equal(annotation.quote,a.quote);assert.deepEqual(annotation.insertions,a.insertions);assert.equal(annotation.messages.length,2);assert.equal((await s.excerpts()).length,1);
 await s.unhighlight(id,a.id);await assert.rejects(s.unhighlight(id,'foreign'),/Annotation not found/);assert.equal((await s.get(id)).source.text,after.source.text);
 const reopened=await new StudyService(options).init();assert.equal((await reopened.excerpts()).length,1);assert.deepEqual((await reopened.get(id)).annotations,after.annotations);
}));

test('Study includes queued follow-ups in the current conversation before saving its answer',()=>fixture(async(s,options)=>{
 await s.open(id);await s.annotate(id,{start:0,end:9});const a=(await s.get(id)).annotations[0];let enter,release;const entered=new Promise(r=>enter=r),waiting=new Promise(r=>release=r),requests=[];
 s.conversation={generateText:async r=>{requests.push(JSON.parse(r.input));if(requests.length===1){enter();await waiting;}return {text:JSON.stringify({text:requests.length===1?'Stale':'Updated',html:'',title:'',height:240})};}};
 await s.ask(id,a.id,{text:'Initial'});await entered;await s.ask(id,a.id,{text:'More detail'});release();await s.settled();
 assert.deepEqual(requests[1].conversation.filter(m=>m.role==='user').map(m=>m.text),['Initial','More detail']);
 assert.deepEqual((await options.threadStore.get(a.id)).messages.filter(m=>m.role==='assistant').map(m=>m.text),['Updated']);
}));

const studyCatalog=()=>({defaultModel:'base',defaultEffort:'low',models:[
 {id:'base',efforts:['low','medium']},{id:'deep',efforts:['high','xhigh']}
]});
test('Study sends per-thread choices, restores them on reopen and shares changes with artifact discussions',()=>fixture(async(s,options)=>{
 const requests=[],generate=s.conversation.generateText;
 s.conversation.models=studyCatalog;
 s.conversation.generateText=async request=>{requests.push([request.model,request.reasoningEffort]);return generate(request);};
 await s.open(id);await s.annotate(id,{start:0,end:9});
 const a=(await s.get(id)).annotations[0];
 await s.ask(id,a.id,{text:'Explain',model:'deep',effort:'xhigh'});await s.settled();
 const reopened=await new StudyService(options).init();
 const saved=(await reopened.get(id)).annotations[0];
 assert.equal(saved.model,'deep');assert.equal(saved.effort,'xhigh');
 assert.equal(saved.messages.at(-1).effort,'xhigh');
 await reopened.ask(id,a.id,{text:'Again'});await reopened.settled();
 await reopened.ask(id,a.id,{text:'Diagram',insert:true,model:'base'});await reopened.settled();
 const changed=await options.threadStore.get(a.id);
 assert.equal(changed.model,'base');assert.equal(changed.effort,'low');
 assert.equal((await reopened.get(id)).annotations[0].insertions.length,1);
 const other=await options.threadStore.create({type:'artifact',id},'Another discussion');
 await options.threadStore.update(other.id,t=>{t.model='base';t.effort='medium';t.messages.push({id:'first',role:'user',text:'Question'});});
 const shared=(await reopened.get(id)).annotations.find(v=>v.threadId===other.id);
 assert.equal(shared.model,'base');assert.equal(shared.effort,'medium');
 await reopened.ask(id,other.id,{text:'Follow up'});await reopened.settled();
 assert.deepEqual(requests,[['deep','xhigh'],['deep','xhigh'],['base','low'],['base','medium']]);
}));
test('Study validates model and effort and keeps queued messages on the active run',()=>fixture(async(s,options)=>{
 const requests=[];let release,enter;
 const started=new Promise(resolve=>enter=resolve),waiting=new Promise(resolve=>release=resolve);
 s.conversation={models:studyCatalog,generateText:async r=>{
  requests.push([r.model,r.reasoningEffort]);enter();await waiting;
  return {text:JSON.stringify({text:'Explanation',html:''})};
 }};
 await s.open(id);await s.annotate(id,{start:0,end:9});
 const a=(await s.get(id)).annotations[0];
 await assert.rejects(s.ask(id,a.id,{text:'Invalid',model:'missing'}),/available model/);
 await assert.rejects(s.ask(id,a.id,{text:'Invalid',model:'deep',effort:'low'}),/supported effort/);
 assert.equal((await s.get(id)).annotations[0].messages.length,0);
 assert.deepEqual((await options.threadStore.all()).threads,{});
 await s.ask(id,a.id,{text:'Initial',model:'deep',effort:'high'});await started;
 try{
  await assert.rejects(s.ask(id,a.id,{text:'Change',model:'base',effort:'low'}),{status:409});
  await s.ask(id,a.id,{text:'Queued'});
  const t=await options.threadStore.get(a.id);
  assert.deepEqual([t.run.model,t.run.effort],['deep','high']);
  assert.deepEqual(t.messages.map(m=>m.text),['Initial','Queued']);
 }finally{release();await s.settled();}
 assert.deepEqual(requests,[['deep','high'],['deep','high']]);
}));
