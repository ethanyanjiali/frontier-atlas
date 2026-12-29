import test from 'node:test';
import assert from 'node:assert/strict';
import {contextMarkdown,projectContextPreview,preferredProject,projectApi} from '../../dist/projects/api.js';

import {categoryRows} from '../../dist/projects/memory-entries.js';

test('backfilled episodes follow their earliest evidence while other categories stay newest first',()=>{
 const episode=(id,dates,at='2026-04-01')=>({id,kind:'episode',at,evidence:dates.map(sourceAt=>({sourceAt}))});
 const rows=[{kind:'decision',id:'first'},episode('later',['2026-03-01']),
  episode('undated',[null,'bad'],'2026-02-01'),episode('earlier',['2026-05-01','2026-01-01']),
  {kind:'decision',id:'last'}];
 assert.deepEqual(categoryRows(rows,'episode').map(c=>c.id),['earlier','undated','later']);
 assert.deepEqual(categoryRows(rows,'decision').map(c=>c.id),['last','first']);
 assert.equal(rows[0].id,'first');
});

const project={id:'project',name:'Resume',objective:'Find my next role',status:'planned',scope:[{type:'node',id:'career',descendants:true}],excluded:[],progress:[],sessions:[]};
const detail={project,revision:'r1',selectionLabels:{'node:career':'Career'},sourceCount:40};
const page={revision:'r1',total:40,sources:[{type:'artifact',id:'review',title:'Self-review',summary:'Led the migration.',files:[{name:'review.pdf'}]}]};
const missing=()=>{throw Object.assign(Error('Not found.'),{status:404});};

test('project opens explicit/current, last opened or first list item, with missing and empty fallbacks',()=>{
 const projects=[{id:'a',updatedAt:'2026-12-01'},{id:'b',updatedAt:'2026-12-05'}];
 assert.equal(preferredProject(projects,'a','b'),'a');
 assert.equal(preferredProject(projects,null,'a'),'a');
 assert.equal(preferredProject(projects,'removed','from-another-graph'),'b');
 assert.equal(preferredProject([],null,'a'),null);
 assert.deepEqual(projects.map(p=>p.id),['a','b']);
});

test('planned project preview renders selected sources with an older running backend and no session',async()=>{
 const calls=[];
 const result=await projectContextPreview(project.id,{api:async path=>{
  calls.push(path);
  if(path.endsWith('/context-preview'))return missing();
  return path.includes('/sources?')?page:detail;
 }});
 assert.equal(result.credentialsIncluded,false);assert.equal(result.filename,'CONTEXT.md');
 assert.equal(result.markdown,contextMarkdown(project,{...detail,sources:page.sources,sourceCount:page.total}));
 assert.match(result.markdown,/\[artifact:review\]/);assert.match(result.markdown,/Led the migration/);assert.doesNotMatch(result.markdown,/review.pdf/);
 assert.match(result.markdown,/40 available/);assert.match(result.markdown,/remaining sources/);
 assert.equal(calls.length,3);assert.ok(calls.every(p=>!p.includes('handoff')));
});

test('preview uses live backend when supported and never falls back on permission/server failures',async()=>{
 const expected={markdown:'Live',revision:'r2',credentialsIncluded:false};let count=0;
 assert.equal(await projectContextPreview('project',{api:async()=>{count++;return expected;}}),expected);assert.equal(count,1);
 for(const status of [401,403,500,503]){count=0;await assert.rejects(projectContextPreview('project',{api:async()=>{count++;throw Object.assign(Error('backend failure'),{status});}}),/backend failure/);assert.equal(count,1);}
});

test('fallback retries a changed source revision and propagates genuinely missing projects',async()=>{
 let reads=0;
 const result=await projectContextPreview('project',{api:async path=>{
  if(path.endsWith('/context-preview'))return missing();
  if(!path.includes('/sources?'))return detail;
  reads++;return {...page,revision:reads===1?'r0':'r1'};
 }});
 assert.equal(reads,2);assert.equal(result.revision,'r1');
 await assert.rejects(projectContextPreview('project',{api:async path=>path.includes('/sources?')?page:missing()}),/Not found/);
 await assert.rejects(projectContextPreview('project',{api:async path=>path.endsWith('/context-preview')?missing():path.includes('/sources?')?{...page,revision:'r0'}:detail}),/Context changed/);
});

test('API transport retains HTTP status for preview compatibility without suppressing errors',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>Response.json({error:'Not found.'},{status:404});
 try{await assert.rejects(projectApi('/project/context-preview'),e=>e.status===404&&e.message==='Not found.');}finally{globalThis.fetch=original;}
});

test('Preview and agent handoff share the same source budget beyond the first page',()=>{
 const sources=Array.from({length:62},(_,id)=>({type:'artifact',id:String(id),title:'Entry '+id,summary:'Summary '+id}));
 const preview=contextMarkdown(project,{sources});
 assert.match(preview,/Summary 61/);
 assert.doesNotMatch(preview,/remaining sources/);
 const live=contextMarkdown(project,{sources},{url:'local',token:'fixture'});
 assert.match(live,/Summary 29/);
 assert.match(live,/Summary 61/);
 assert.doesNotMatch(live,/remaining sources/);
 const huge=Array.from({length:500},(_,id)=>({...sources[0],id:String(id),title:'Article '+id+'🦆'.repeat(100),summary:'long '.repeat(500)}));
 const bounded=contextMarkdown(project,{sources:huge},{url:'local',token:'fixture'});
 assert.equal(contextMarkdown(project,{sources:huge}).split('## Local Atlas connection')[0],bounded.split('## Local Atlas connection')[0]);
 assert.match(bounded,/remaining sources/);
 assert.ok(bounded.split('available)')[1].split('## Current project state')[0].trim().split('\n\n')[0].length<=12000);
 assert.ok(bounded.isWellFormed());
});

test('a large selection shares spare space across ordinary sources after priority excerpts',()=>{
 const sources=Array.from({length:95},(_,id)=>({type:'artifact',id:String(id).padStart(36,'0'),title:'Study entry '+id,recommended:id===0,summary:'Evidence '+('a'.repeat(180))+' priority tail'}));
 const md=contextMarkdown(project,{sources},{url:'local',token:'fixture'});
 assert.equal(md.match(/ — Evidence /g).length,95);
 assert.equal(md.match(/priority tail/g).length,1);
 assert.match(md,/★ Study entry 0 .*priority tail/);
});

test('legacy preview pages through the compact index without combining revisions',async()=>{
 const sources=Array.from({length:62},(_,id)=>({type:'artifact',id:String(id),title:'Source '+id,summary:'Evidence '+id}));
 const offsets=[];
 const preview=await projectContextPreview(project.id,{api:async path=>{
  if(path.endsWith('/context-preview'))return missing();
  if(!path.includes('/sources?'))return {...detail,sourceCount:sources.length};
  const offset=Number(new URL(path,'http://fixture').searchParams.get('offset'));
  offsets.push(offset);
  const stale=offsets.length===2;
  return {revision:stale?'other':detail.revision,total:sources.length,sources:sources.slice(offset,offset+50),nextOffset:offset?null:50};
 }});
 assert.deepEqual(offsets,[0,50,0,50]);
 assert.equal(preview.markdown,contextMarkdown(project,{...detail,sources,sourceCount:sources.length}));
 assert.match(preview.markdown,/Evidence 61/);
});

test('Dream Flow separates future, active, skipped, failed and published work, with daily usage independent of missing tokens',async()=>{
 const {flowSteps,usageDays}=await import('../../dist/projects/dream-flow.js');
 const flow={review:['r'],older:[],checks:[],compared:['r'],duplicates:[],counts:{user:1},outcomes:[],retired:[],phase:'analyzing'};
 const data={settings:{},available:{review:[],older:[],human:[]},names:{c:{replaces:'r',conflict:true}},latest:{status:'running',flow,items:[]}};
 assert.equal(flowSteps(data,false).merge.status,'Not reached');
 assert.equal(flowSteps(data,true).merge.status,'Running');
 assert.equal(flowSteps(data,true).check.status,'Skipped');
 assert.equal(flowSteps(data,true).memory.status,'Not reached');
 data.latest.status='failed';
 assert.equal(flowSteps(data,true).result.status,'Not saved');
 flow.phase='completed';
 Object.assign(data.latest,{status:'completed',items:['c'],id:'run'});
 const steps=flowSteps(data,true);
 assert.deepEqual(steps.resolve.items,[['r','Previous'],['c','Conflict']]);
 assert.equal(steps.human.items[0][0],'c');
 assert.equal(steps.retire.status,'Skipped');
 assert.equal(flowSteps(data,false).result.items.length,0);
 const now=new Date(2026,11,27,12);
 const days=usageDays([{at:now,calls:1,status:'completed',metered:1,tokens:115,characters:40},
  {at:now,calls:1,status:'failed',characters:50},{at:new Date(2026,11,19),calls:2}],7,now);
 assert.equal(days.length,7);
 assert.equal(days.at(-1).calls,2);
 assert.equal(days.at(-1).characters,90);
 assert.equal(days.at(-1).metered,1);
 assert.equal(days.at(-1).failed,1);
 assert.equal(days[0].calls,0);
});

test('New evidence keeps preview inputs separate from previous results and reports actual review movement',async()=>{
 const {flowSteps,dreamStatus}=await import('../../dist/projects/dream-flow.js');
 const inputs={counts:{user:1,assistant:5},messages:6,first:'2026-12-27T21:42:46Z',last:'2026-12-27T21:53:25Z'};
 const flow={counts:{user:1},messages:1,review:['a','b','c'],older:[],checks:['b'],compared:['b','other'],outcomes:[{id:'b',result:'supported'}],phase:'completed',reviewAfter:2};
 const data={settings:{},available:{review:[],older:[],human:[]},names:{},latest:{id:'run',status:'completed',duration:3500,calls:1,flow,items:[]}};
 const preview=flowSteps(data,false,{once:true,inputs});
 assert.equal(preview.fresh.status,'6 messages');
 assert.match(preview.fresh.detail,/1 user message · 5 assistant messages/);
 assert.equal(preview.result.status,'Not reached');
 assert.equal(flowSteps(data,false).fresh.status,'Recent chat');
 const last=flowSteps(data,true);
 assert.equal(last.fresh.status,'1 message');
 assert.deepEqual(last.review.items[0],['b','Supported']);
 assert.match(dreamStatus(data).review,/3 → 2/);
 assert.match(dreamStatus(data).detail,/1 of 3 flagged entries checked/);
 assert.match(dreamStatus(data).title,/1 model call/);
 flow.reviewAfter=3;
 flow.outcomes=[{id:'b',result:'unresolved'}];
 assert.match(dreamStatus(data).review,/3 unchanged/);
 assert.match(dreamStatus(data).detail,/No changes saved/);
 delete flow.reviewAfter;
 assert.equal(dreamStatus(data).review,'Needs review');
 data.latest.status='failed';
 assert.equal(dreamStatus(data).state,'failed');
 assert.equal(dreamStatus(data).review,undefined);
});

test('corroboration and forgetting run independently and send unresolved checks to human review',async()=>{
 const {flowSteps}=await import('../../dist/projects/dream-flow.js');
 const flow={phase:'analyzing',review:['x'],older:['x'],counts:{user:1},checks:['x'],compared:['x','y'],duplicates:[],outcomes:[]};
 const data={settings:{},names:{},available:{review:[],older:[],human:[]},latest:{id:'test',flow,status:'running',items:[]}};
 let steps=flowSteps(data,true);
 assert.equal(steps.merge.status,'Running');
 assert.equal(steps.check.status,'Running');
 assert.deepEqual(steps.check.items,[['x','Pending']]);
 assert.equal(steps.resolve.status,'Not reached');
 assert.equal(steps.retire.status,'Running');
 flow.phase='validating';
 flow.outcomes.push({id:'x',result:'unresolved',reason:'repeated'});
 steps=flowSteps(data,true);
 assert.equal(steps.check.status,'1 checked');
 assert.equal(steps.resolve.status,'Validating');
 assert.equal(steps.merge.status,'2 compared');
 data.latest.status='completed';
 flow.phase='completed';
 steps=flowSteps(data,true);
 assert.match(steps.check.items[0][1],/Same evidence/);
 assert.equal(steps.human.items.length,1);
 assert.equal(steps.resolve.items.length,0);
 assert.match(steps.merge.detail,/No evidence merged/);
 for(const id of ['extract','merge','check','resolve','retire','result','memory','notes','human'])assert.ok(steps[id].detail,id);
 flow.duplicates=['y'];
 flow.outcomes[0]={id:'x',result:'supported'};
 steps=flowSteps(data,true);
 assert.deepEqual(steps.merge.items,[['x','Evidence added'],['y','Already saved']]);
 assert.match(steps.merge.detail,/Added evidence/);
 assert.equal(steps.result.items.length,1);
});

test('source ranges distinguish a supported implementation fact from a design discrepancy',async()=>{
 const {flowSteps}=await import('../../dist/projects/dream-flow.js');
 const file={path:'lib/routing.ts',start:8,end:15};
 const flow={phase:'completed',review:['f','d'],older:[],counts:{assistant:1},checks:['f','d'],compared:['f','d'],duplicates:[],
  outcomes:[{id:'f',result:'supported',file},{id:'d',result:'contradicted',file}]};
 const data={settings:{},names:{f:{kind:'fact'},d:{kind:'decision'}},available:{review:[],older:[],human:[]},
  latest:{id:'test',status:'completed',items:[],flow}};
 const steps=flowSteps(data,true);
 assert.deepEqual(steps.check.items,[['f','Supported · lib/routing.ts · L8–15'],['d','Implementation differs · lib/routing.ts · L8–15']]);
 assert.equal(steps.resolve.status,'No corrections');
});

test('Dream preview explains the exact gate and permits recent chat when tracking is empty',async()=>{
 const {previewBlocker}=await import('../../dist/projects/dream-flow.js');
 const next=Date.parse('2026-12-28T22:04:23.000Z');
 assert.equal(previewBlocker({key:'batch',automaticNext:next}),'');
 assert.equal(previewBlocker({canPreview:true,automaticNext:next}),'');
 assert.match(previewBlocker({reason:'Waiting for project activity to finish.',automaticNext:next}),/activity/);
 assert.match(previewBlocker({enabled:true}),/previous schedule/);
 assert.match(previewBlocker({pending:true,canPreview:true}),/running/);
 assert.equal(previewBlocker({restart:true,reason:'Conversation changed.'}),'Conversation changed.');
 assert.equal(previewBlocker({canPreview:true,reason:'Waiting for new chat.'}),'');
 assert.equal(previewBlocker({key:'batch'}),'');
});

test('Project memory is its own input with eligible and selected rows separate from sources and writes',async()=>{
 const {flowSteps}=await import('../../dist/projects/dream-flow.js');
 const flow={phase:'completed',review:[],older:[],counts:{user:1},checks:[],compared:['a'],duplicates:[],outcomes:[]};
 const data={settings:{},names:{},available:{review:[],older:[],human:[],permitted:['a','b']},
  latest:{id:'done',status:'completed',items:['new'],flow}};
 const next=flowSteps(data,false),last=flowSteps(data,true);
 assert.equal(next.prior.status,'2 eligible');
 assert.deepEqual(next.prior.items,[['a','Eligible'],['b','Eligible']]);
 assert.equal(last.prior.status,'1 selected');
 assert.deepEqual(last.prior.items,[['a','Selected']]);
 assert.deepEqual(next.lookup.items,[]);
 assert.deepEqual(last.lookup.items,[]);
 assert.deepEqual(last.memory.items,[['new','Saved']]);
});

test('the Scheduled node shows only the signals that govern its next check',async()=>{
 const {scheduleSummary}=await import('../../dist/projects/dream-flow.js');
 const now=Date.UTC(2026,11,27),minute=60000,pressure={percent:260,characters:31200};
 const label=(mode,minutes)=>scheduleSummary({mode,pressure,nextSlot:minutes==null?undefined:now+minutes*minute},now);
 assert.equal(label('manual',120),'Off');
 assert.equal(scheduleSummary({mode:'delayed',projectPaused:true},now),'Paused');
 assert.equal(scheduleSummary({mode:'manual',projectPaused:true},now),'Off');
 assert.equal(scheduleSummary({mode:'manual',paused:{mode:'delayed',calendar:{time:'02:00'}}},now),'Delayed · Off');
 assert.equal(scheduleSummary({mode:'manual',paused:{mode:'scheduled'}},now),'Time · Off');
 assert.equal(scheduleSummary({mode:'manual',paused:{mode:'automatic'}},now),'Readiness · Off');
 assert.equal(label('automatic',120),'260%');
 assert.equal(label('scheduled',150),'in 2h 30m');
 assert.equal(label('delayed',150),'260% · in 2h 30m');
 assert.equal(label('scheduled',.2),'in 1m');
 assert.equal(label('scheduled',4320),'in 3d');
 assert.equal(label('scheduled',1500),'in 1d 1h');
 assert.equal(label('delayed',0),'260% · Due');
 assert.equal(label('scheduled',-10),'Due');
 assert.equal(label('scheduled'),'Ended');
 assert.equal(scheduleSummary({mode:'automatic',pressure:{percent:0,characters:5}},now),'<1%');
});

test('the project offers research by default at provider selection and remembers opting out',async()=>{
 const {config}=await import('../../dist/projects/dream-flow.js');
 const catalog={provider:'codex',models:[{id:'a',label:'Codex'}],defaultModel:'a'};
 const workspace={key:'root',offer:true,enabled:false,provider:'codex'};
 const settings={available:true,staged:true,workspace,providerChange:{from:'fixture',to:'codex'}};
 const budget=()=>config({settings},catalog,true);
 assert.match(budget(),/name="saveResearch" checked.*Codex may receive read-only guide and code excerpts/);
 assert.match(budget(),/name="dfNotes" checked>Use working notes for Current state/);
 assert.doesNotMatch(config({settings},catalog,true,true),/saveResearch|dfNotes|Research project files/);
 assert.doesNotMatch(config({settings},catalog,false),/dfNotes/);
 workspace.offer=false;
 settings.enabled=true;settings.notes=false;
 assert.match(budget(),/name="saveResearch">/);
 assert.match(budget(),/name="dfNotes">/);
 workspace.enabled=true;settings.notes=true;
 assert.match(budget(),/name="saveResearch" checked/);
 assert.match(budget(),/name="dfNotes" checked/);
});

test('Dream Flow routes shared evidence to four stages without chaining independent reviews',async()=>{
 const {edges}=await import('../memory/dream-graph.mjs');
 const {flowSteps}=await import('../../dist/projects/dream-flow.js');
 const inputs=node=>edges.filter(([,to])=>to===node).map(([from])=>from).sort();
 assert.deepEqual(inputs('saved'),['agent','current','existing']);
 assert.deepEqual(inputs('resolve'),['agent','current','merge']);
 assert.deepEqual(inputs('check'),['agent','current','publishers','review']);
 assert.deepEqual(inputs('retire'),['agent','current','older','publishers']);
 assert.deepEqual(inputs('result'),['existing','merge','resolve','saved']);
 assert.deepEqual(inputs('existing'),['check','peers','retire']);
 assert.deepEqual(inputs('peers'),['index','prior']);
 assert.deepEqual(inputs('merge'),['agent','current','search']);
 assert.deepEqual(inputs('search'),['extract','index','prior']);
 assert.deepEqual(inputs('extract'),['fresh']);
 assert.deepEqual(inputs('current'),['extract','lookup','original']);
 assert.deepEqual(inputs('sync'),['memory']);
 assert.deepEqual(inputs('lookup'),['agent']);
 for(const source of ['fresh','prior'])assert.deepEqual(inputs(source),['schedule','trigger']);
 assert.deepEqual(inputs('agent'),['older','review']);
 assert.equal(edges.length,47);
 const flow={phase:'completed',counts:{user:1},compared:[],review:['x','y'],older:['x','y'],corroboration:['x'],forgetting:['y'],
  checks:['x','y'],outcomes:[{id:'x',result:'unresolved'},{id:'y',result:'unresolved'}]};
 const steps=flowSteps({settings:{},names:{},available:{},latest:{status:'completed',flow,items:[]}},true);
 assert.equal(steps.review.status,'1 of 2');
 assert.equal(steps.older.status,'1 of 2');
 assert.equal(steps.human.items[0][0],'x');
 assert.equal(steps.human.items.length,1);
 assert.equal(steps.retire.items[0][0],'y');
 const final=flowSteps({settings:{},names:{},available:{},latest:{status:'completed',items:[],
  flow:{...flow,retired:['y'],existingActions:[{id:'y',action:'contradicted'}]}}},true);
 assert.equal(final.existing.status,'Skipped');
 assert.deepEqual(final.existing.items,[]);
 assert.deepEqual(final.result.items,[['y','Retired']]);
});

test('Dream inspectors separate index coverage from vector use and keyword fallback',async()=>{
 const {indexMetrics,searchMetrics}=await import('../../dist/projects/dream-flow.js');
 const stats=indexMetrics({encoder:'local',model:'apple-sentence',eligible:5,reusable:3,dimensions:[512],bytes:2048});
 for(const value of ['3 of 5','512','2 KiB','Apple sentence embedding'])assert.ok(stats.includes(value));
 const settings={embedding:'keywords'};
 assert.doesNotMatch(searchMetrics(settings),/Cosine/);
 const last={staged:true,encoder:'local',fallback:true,search:{queries:5,vectorQueries:3}};
 assert.match(searchMetrics(settings,last),/Cosine similarity.*Reciprocal rank fusion.*3 of 5.*Some comparisons/);
 last.search.vectorQueries=0;
 assert.doesNotMatch(searchMetrics(settings,last),/Cosine|fusion/);
 assert.match(searchMetrics(settings,last),/keywords only/);
 assert.doesNotMatch(searchMetrics(settings,{staged:true,encoder:'local',fallback:true}),/Claims using vectors/);
});

test('Dream search reports ranking coverage, low contrast, fallback and equivalent pair handles',async()=>{
 const {flowSteps,searchMetrics}=await import('../../dist/projects/dream-flow.js');
 const flow={phase:'completed',staged:true,extracted:2,counts:{},checks:[],review:[],older:[],outcomes:[],compared:[],matches:[],
  search:{queries:2,vectorQueries:2},flatQueries:2,ranking:{status:'ranked',model:'economy',count:112,recovered:3,pairs:[{id:'x',target:'y'}]}};
 assert.match(searchMetrics({},flow),/Low contrast.*2 queries.*economy · 112 memories.*Additional matches.*3/);
 assert.doesNotMatch(searchMetrics({},flow),/Suggested pairs/);
 assert.match(searchMetrics({},flow,'peers'),/Suggested pairs.*1/);
 assert.doesNotMatch(searchMetrics({},flow,'peers'),/Claims using vectors|Additional matches/);
 const steps=flowSteps({settings:{},names:{},available:{},latest:{status:'completed',flow,items:[]}},true);
 assert.deepEqual(steps.search.items,[]);
 assert.deepEqual(steps.peers.items.map(([id])=>id),['x','y']);
 flow.ranking.status='invalid';
 assert.match(searchMetrics({},flow),/Invalid response/);
});

test('E5 is identified as a multilingual device model in the project inspector',async()=>{
 const {indexMetrics}=await import('../../dist/projects/dream-flow.js');
 const {searchNotice}=await import('../../dist/projects/view.js');
 assert.match(indexMetrics({encoder:'e5',model:'multilingual-e5-small',eligible:114,reusable:114,dimensions:[384],bytes:1000}),/114 of 114.*Multilingual E5 Small.*384/);
 assert.match(searchNotice('e5'),/Multilingual E5 on device/);
});

test('Dream outputs track edges, deduplicate writes and separate unresolved checks from referrals',async()=>{
 const {edges}=await import('../memory/dream-graph.mjs');
 const {flowSteps,dreamStatus}=await import('../../dist/projects/dream-flow.js');
 const flow={phase:'completed',staged:true,counts:{user:1},messages:1,review:['a','b'],older:['a','c'],checks:['a','b','c'],
  corroboration:['a','b'],forgetting:['a','c'],compared:['b'],reviewAfter:1,
  agent:'consulted',questions:['a','b'],hints:2,investigation:{files:[],branches:{
   incoming:{hints:1,rounds:[]},corroboration:{hints:2,rounds:[]},forgetting:{hints:1,rounds:[]},reconciliation:{hints:1,rounds:[]},saved:{hints:1,rounds:[]}}},
  saved:{entries:3,total:2,candidates:[{id:'a',target:'b',relation:'conflict',search:true}],pairs:[{id:'a',target:'b',result:'compatible'}],selected:1,checked:1},
  outcomes:[{id:'a',result:'supported'},{id:'b',result:'unresolved',reason:'noCitation'},{id:'c',result:'contradicted'}],
  retired:['c'],incomingConflicts:[{id:'x',target:'b'}],matches:[{candidate:'x',ids:['b'],conflicts:['b'],action:'replace'},{candidate:'y',ids:[],action:'add'}],ranking:{pairs:[{id:'a',target:'b'}]}};
 const data={edges,settings:{indexResult:{id:'older',indexed:9}},names:{x:{replaces:'b'}},available:{},latest:{id:'run',status:'completed',flow,items:['x','y']}};
 const steps=flowSteps(data,true);
 for(const [id,step] of Object.entries(steps)){
  assert.ok(step.output,id);
  assert.deepEqual(Object.keys(step.routes).sort(),edges.filter(([from])=>from===id).map(([,to])=>to).sort(),id);
 }
 assert.deepEqual(Object.keys(steps.original.routes),['current']);
 assert.equal(steps.review.routes.agent,'2 questions');
 assert.equal(steps.older.routes.agent,'1 question');
 assert.equal(steps.search.routes.merge,'2 claims · 1 match');
 assert.deepEqual(steps.merge.items,[['x','Claim 1 · To Reconciliation'],['y','Claim 2 · New claim']]);
 assert.equal(steps.peers.routes.existing,'1 saved pair');
 assert.equal(steps.check.summary,'1/2 verified');
 assert.equal(steps.human.summary,'0 referred');
 assert.equal(steps.retire.summary,'1/2 retired');
 assert.equal(steps.sync.summary,'Skipped');
 assert.match(steps.memory.summary,/1 new · 2 updated · 1 retired/);
 assert.match(dreamStatus(data).detail,/1\/2 verified/);
 flow.matches[1]={action:'duplicate',target:'a',ids:['a']};
 assert.deepEqual(flowSteps(data,true).merge.items[1],['a','Claim 2 · Already saved · Evidence added']);
 flow.matches[1]={action:'duplicate',target:'b',ids:['b']};
 assert.deepEqual(flowSteps(data,true).merge.items[1],['b','Claim 2 · Already saved']);
 flow.outcomes[1].human=true;
 flow.combined=[{id:'c',target:'a'}];flow.retired=[];
 data.names.x.conflict=true;
 const updated=flowSteps(data,true);
 assert.equal(updated.human.summary,'2 referred');
 assert.match(updated.memory.output,/1 new · 1 updated · 1 merged/);
 data.latest.status='failed';
 assert.equal(flowSteps(data,true).memory.output,'No changes saved');
});

test('Project agent stays enabled during extraction and a stopped run never borrows the project switch',async()=>{
 const {flowSteps}=await import('../../dist/projects/dream-flow.js');
 const flow={phase:'extracting',staged:true,counts:{user:1},review:[],older:[],checks:[],outcomes:[],compared:[]};
 const data={settings:{workspace:{consult:true}},available:{review:[],older:[],human:[]},names:{},latest:{status:'running',flow,items:[]}};
 const last=()=>flowSteps(data,true);
 assert.equal(flowSteps(data,false).agent.status,'On');
 assert.equal(last().agent.status,'On');
 assert.equal(last().agent.output,undefined);
 data.settings.workspace.consult=false;
 assert.equal(last().agent.status,'Off');
 data.latest.status='canceled';
 assert.equal(last().extract.status,'Stopped');
 flow.phase='searching';
 flow.matches=[{ids:[],candidate:'draft'}];
 assert.equal(last().search.status,'Stopped');
 assert.equal(last().search.output,undefined);
 for(const id of ['agent','merge','check','retire','resolve','existing'])assert.equal(last()[id].status,'Not reached',id);
 data.settings.workspace.consult=true;
 assert.equal(last().agent.status,'Not reached');
 assert.equal(flowSteps(data,false).agent.status,'On');
 flow.agent='running';
 assert.equal(last().agent.status,'Stopped');
 flow.agent='off';
 assert.equal(last().agent.status,'Off');
 assert.equal(flowSteps(data,false).agent.status,'On');
});

test('live search exposes claims and routes while only Workspace is investigating',async()=>{
 const {flowSteps,dreamStatus}=await import('../../dist/projects/dream-flow.js');
 const flow={phase:'investigating',staged:true,counts:{user:1},messages:1,review:['a'],older:['a'],checks:['a'],
  pages:2,page:1,corroboration:['a'],forgetting:['a'],compared:['a'],agent:'consulted',questions:['a'],hints:1,
  investigation:{status:'running',files:[],depth:6,rounds:[{}]},outcomes:[],extracted:1,matches:[{candidate:'x',ids:['a']}]};
 const data={settings:{},names:{x:{text:'Extracted claim'}},available:{},latest:{id:'run',status:'running',flow,items:[]}};
 const steps=flowSteps(data,true);
 assert.equal(steps.lookup.status,'Running');
 assert.equal(steps.current.status,'Not reached');
 assert.equal(steps.search.routes.merge,'1 claim · 1 match');
 assert.deepEqual(steps.agent.routes,{lookup:'1 search hint'});
 flow.investigation.branches={forgetting:{hints:1,rounds:[]},corroboration:{hints:0,rounds:[]}};
 assert.deepEqual(flowSteps(data,true).agent.routes,{lookup:'1 search hint',retire:'1 hint'});
 assert.equal(steps.extract.items[0][0],'x');
 assert.equal(steps.result.output,undefined);
 assert.match(dreamStatus(data).title,/Workspace · Turn 1 of 6/);
 assert.doesNotMatch(dreamStatus(data).title,/Batch/);
});

test('individual researchers own their spinners, turns and evidence while Current state stays ready',async()=>{
 const {flowSteps,dreamStatus}=await import('../../dist/projects/dream-flow.js');
 const branch={status:'running',ids:['a'],files:[],depth:6,rounds:[{}]};
 const branches={corroboration:branch,forgetting:{...branch,rounds:[{},{}]},reconciliation:{...branch,status:'done'}};
 const flow={phase:'researching',staged:true,counts:{user:1},review:['a'],older:['a'],checks:['a'],outcomes:[],
  compared:['a'],reconcile:['a'],corroboration:['a'],forgetting:['a'],extracted:1,matches:[{candidate:'x',ids:['a']}],
  investigation:{status:'matched',files:[],initial:0,branches}};
 const data={settings:{},names:{},available:{},latest:{status:'running',flow,items:[]}};
 const steps=flowSteps(data,true);
 assert.deepEqual(Object.keys(steps).filter(k=>steps[k].status==='Running').sort(),['check','retire']);
 assert.equal(steps.check.summary,'Turn 1 of 6');
 assert.equal(steps.retire.summary,'Turn 2 of 6');
 assert.equal(steps.resolve.summary,'Awaiting decision');
 assert.equal(steps.current.status,'Complete');
 assert.equal(steps.prior.status,'1 selected');
 assert.equal(steps.result.output,undefined);
 assert.equal(dreamStatus(data).title,'Researching · Corroboration 1/6 · Forgetting 2/6');
 data.latest.status='canceled';
 assert.match(dreamStatus(data).detail,/unread position unchanged/);
 assert.equal(Object.values(flowSteps(data,true)).some(s=>s.status==='Running'),false);
});

test('saved reconciliation owns its live status and records both supersession and owner referrals',async()=>{
 const {flowSteps,dreamStatus}=await import('../../dist/projects/dream-flow.js');
 const flow={phase:'reconcilingSaved',staged:true,counts:{user:1},compared:[],checks:[],review:[],older:[],
  extracted:0,corroboration:[],forgetting:[],outcomes:[],matches:[],saved:{entries:4,total:3,selected:2,checked:0,candidates:[{id:'a',target:'b',relation:'conflict',search:true},{id:'c',target:'d',relation:'conflict',search:true}],
   pairs:[{id:'a',target:'b'},{id:'c',target:'d'}]}};
 const latest={status:'running',flow,items:[]};
 const data={settings:{},available:{},latest,names:{}};
 let steps=flowSteps(data,true);
 assert.equal(steps.saved.status,'Running');
 assert.equal(steps.resolve.status,'Not reached');
 assert.equal(steps.existing.routes.saved,'2 possible conflicts');
 assert.match(dreamStatus(data).title,/Reconciliation · Existing entries/);
 flow.saved.checked=2;
 Object.assign(flow.saved.pairs[0],{result:'superseded',winner:'a',superseded:'b',updated:true});
 Object.assign(flow.saved.pairs[1],{result:'conflict',flagged:['c','d']});
 flow.phase='completed';latest.status='completed';
 steps=flowSteps(data,true);
 assert.equal(steps.saved.routes.result,'1 superseded · 1 conflict');
 assert.deepEqual(steps.human.items,[['c','Saved conflict'],['d','Saved conflict']]);
 assert.match(steps.memory.output,/1 updated · 1 superseded · 2 flagged/);
 assert.deepEqual(steps.memory.items.map(([key])=>key),['a','b','c','d']);
});

test('saved consolidation finishes before reconciliation and independent pairs require no investigation',async()=>{
 const {flowSteps,dreamStatus}=await import('../../dist/projects/dream-flow.js');
 const flow={phase:'consolidatingSaved',staged:true,counts:{user:1},compared:[],checks:[],review:[],older:[],
  extracted:0,corroboration:[],forgetting:[],outcomes:[],matches:[],saved:{entries:2,total:1,classified:0,
   candidates:[{id:'a',target:'b',search:true}],pairs:[]}};
 const latest={status:'running',flow,items:[]};
 const data={settings:{},available:{},latest,names:{}};
 let steps=flowSteps(data,true);
 assert.equal(steps.existing.status,'Running');
 assert.equal(steps.existing.summary,'0/1 pairs');
 assert.equal(steps.saved.status,'Not reached');
 assert.equal(steps.peers.routes.existing,'1 saved pair');
 assert.match(dreamStatus(data).title,/Consolidation · Existing entries/);
 flow.saved.candidates[0].relation='separate';
 flow.saved.classified=1;flow.saved.selected=0;
 flow.phase='completed';latest.status='completed';
 steps=flowSteps(data,true);
 assert.equal(steps.saved.status,'Skipped');
 assert.match(steps.existing.output,/1 independent/);
});

test('new consolidation leads with all five outgoing claims while 48 comparisons are expandable',async()=>{
 const {details,flowSteps,dreamStatus}=await import('../../dist/projects/dream-flow.js');
 const compared=Array.from({length:48},(_,i)=>'old'+i);
 const matches=Array.from({length:5},(_,i)=>({candidate:'candidate'+i,ids:compared.slice(i*10,i*10+10)}));
 const flow={phase:'researching',staged:true,counts:{user:1},review:[],older:[],checks:[],outcomes:[],
  compared,reconcile:compared,corroboration:[],forgetting:[],extracted:5,matches};
 const names=Object.fromEntries(compared.map(k=>[k,{text:'Earlier '+k,kind:'procedure'}]));
 for(const {candidate} of matches)names[candidate]={text:'Review <'+candidate+'>',kind:'decision'};
 const nodes={merge:'done',resolve:'running',search:'running',current:'done',extract:'done'};
 const data={settings:{},names,available:{},latest:{nodes,status:'running',flow,items:[]}};
 const html=details(data,'merge',true,0);
 assert.match(html,/5 claims · 48 comparisons/);
 assert.match(html,/data-route="resolve"/);
 assert.equal(html.match(/<summary>/g).length,5);
 for(const {candidate} of matches)assert.ok(html.includes('Review &lt;'+candidate+'&gt;'));
 assert.doesNotMatch(html,/1–5 of 48|<candidate/);
 assert.equal(flowSteps(data,true).merge.items.length,5);
 assert.match(dreamStatus(data).title,/Similarity search/);
 assert.match(dreamStatus(data).title,/Reconciliation/);
 flow.failedNode='resolve';
 flow.investigation={files:[],branches:{reconciliation:{operation:'open',rounds:[{},{}],status:'failed'}}};
 Object.assign(data.latest,{status:'failed',reason:'source'});
 Object.assign(nodes,{resolve:'failed',search:'canceled'});
 assert.match(dreamStatus(data).title,/Dream failed.*Reconciliation.*file read.*Turn 2/);
 assert.equal(flowSteps(data,true).search.summary,'Interrupted');
 assert.equal(flowSteps(data,true).resolve.summary,'Failed');
 assert.ok(details(data,'merge',true,0).includes('Review &lt;candidate4&gt;'));
 data.latest.reason='format';
 Object.assign(flow,{failedNode:'assessment',reviewFailure:'count'});
 assert.match(dreamStatus(data).title,/Review assessment/);
 assert.match(dreamStatus(data).detail,/review count did not match.*unread position unchanged/);
 data.latest.status='canceled';
 assert.equal(dreamStatus(data).title,'Dream stopped');
});

test('a late file failure preserves completed decisions and shows the publication boundary in every inspector',async()=>{
 const {edges,nodeStates,processing}=await import('../memory/dream-graph.mjs');
 const {flowSteps,details,dreamStatus}=await import('../../dist/projects/dream-flow.js');
 const nodes=nodeStates(Object.fromEntries(Object.keys(processing).map(k=>[k,'done'])));
 const ids=['a','b','c'],names=Object.fromEntries([...ids,'x','y'].map(id=>[id,{kind:'fact',text:'Memory '+id}]));
 const flow={phase:'validating',trigger:'manual',staged:true,counts:{user:1},messages:1,characters:27,files:[],
  review:['a','b'],older:['a','c'],corroboration:['a','b'],forgetting:['a','c'],checks:ids,
  outcomes:ids.map(id=>({id,result:'unresolved',reason:'noCitation'})),agent:'off',
  investigation:{files:[{path:'source.js',start:42,end:45,targets:['a']}],initial:1},failedRange:0,
  matches:[{candidate:'x',ids:['a','b'],action:'add'},{candidate:'y',ids:['b'],action:'replace',target:'b'}],
  compared:['a','b'],claimIds:['x','y'],extracted:2,
  saved:{entries:3,total:3,selected:1,checked:1,candidates:[
   {id:'a',target:'b',search:true,relation:'separate'},{id:'b',target:'c',search:true,relation:'complementary'},
   {id:'a',target:'c',relation:'conflict'}],pairs:[{id:'a',target:'c',result:'compatible'}]}};
 const latest={status:'failed',nodes,items:[],flow,reason:'source',ports:['trigger']};
 const data={settings:{},available:{},names,edges,latest};
 const steps=flowSteps(data,true),panel=id=>details(data,id,true,0);
 assert.equal(Object.keys(steps).length,27);
 for(const id of Object.keys(steps)){
  const html=panel(id);
  assert.match(html,/>Input</,id);assert.match(html,/>Output</,id);
  assert.ok(html.includes('aria-describedby="df-output-help-'+id+'"')&&html.includes('id="df-output-help-'+id+'"'),id);
  assert.doesNotMatch(html,/Interrupted|Researched|undefined|NaN/,id);
  for(const [from,to] of edges)if(to===id&&from!=='schedule')assert.ok(html.includes('data-route="'+from+'"'),from+' → '+id);
 }
 assert.match(panel('search'),/Memory x/);
 assert.doesNotMatch(panel('search'),/Pair 1|Memory c|Existing entries/);
 assert.match(panel('peers'),/Pair 1.*Memory a.*Memory b/);
 assert.doesNotMatch(panel('peers'),/Memory x|New claims|Pair 3/);
 assert.equal(steps.result.status,'Failed');
 assert.equal(steps.memory.summary,'0 written');
 assert.equal(steps.human.summary,'0 sent');
 assert.equal(steps.check.summary,'0/2 verified');
 assert.equal(steps.retire.summary,'0/2 to retire');
 assert.match(panel('retire'),/No retirement proposed · Still open · No citation in verdict/);
 assert.match(panel('merge'),/2 claims · 3 comparisons · 2 distinct memories/);
 assert.match(panel('resolve'),/Memory x.*Carried forward.*Memory y.*Correction.*Memory b/);
 assert.equal(steps.resolve.summary,'1 kept · 1 correction');
 assert.equal(steps.saved.summary,'1 compatible');
 assert.match(panel('existing'),/3 candidate pairs \(1 from checks\) · 3 distinct checks/);
 assert.doesNotMatch(steps.existing.output,/3 pairs/);
 assert.ok(panel('existing').indexOf('Pair 3')<panel('existing').indexOf('Pair 1'));
 assert.match(panel('saved'),/Pair 3.*Memory a.*Memory c.*Compatible/);
 assert.match(dreamStatus(data).detail,/Could not recheck source.js/);
 flow.fileChanged=true;flow.retryRange=flow.investigation.files[0];
 assert.match(dreamStatus(data).detail,/source.js.*changed again/);
 assert.match(panel('existing'),/Complementary means.*Independent means.*Possible conflict · To Reconciliation means/);
 Object.assign(flow,{agent:'offline',questions:['a'],queue:{remaining:3},last:'2026-12-28T04:09:24.408Z'});
 latest.questions=[{id:'Q1',target:'a',text:'check <warehouse>'}];
 assert.match(panel('agent'),/df-questions.*1 project question.*Q1.*check &lt;warehouse&gt;/);
 assert.match(panel('agent'),/No reply · Reason unavailable/);
 assert.match(panel('agent'),/1 in both queues/);
 assert.match(panel('agent'),/check &lt;warehouse&gt;.*Needs review · Older entries/);
 assert.match(panel('review'),/1 question.*→ Project agent/);
 assert.match(panel('older'),/1 question.*→ Project agent/);
 latest.consultationRoute=[['existing','agent'],['agent','saved']];
 flow.questionSources=[['existing']];
 assert.match(panel('agent'),/data-route="existing".*Consolidation · Existing entries/);
 assert.doesNotMatch(panel('agent'),/data-route="review"|data-route="older"|1 in both queues/);
 assert.match(panel('existing'),/1 question.*→ Project agent/);
 delete latest.consultationRoute;
 delete flow.questionSources;
 assert.match(panel('extract'),/Chat through .*2 later batches queued.*stays unread/);
 flow.agentFailure='quota';
 assert.match(panel('agent'),/Quota reached/);
 flow.changedRange={path:'edited.js',start:12,end:17};
 assert.match(dreamStatus(data).detail,/edited.js.*changed again/);
});

test('provider change offers the new model and keeps chat even when Atlas defaults still use Claude',async()=>{
 const {config}=await import('../../dist/projects/dream-flow.js');
 const settings={available:true,enabled:true,mode:'manual',inherit:true,
  defaults:{provider:'claude-code',model:'opus',threshold:'early',limits:{check:7}},
  providerChange:{from:'claude-code',to:'codex'}};
 const catalog={provider:'codex',models:[{id:'new',label:'New model'}],defaultModel:'new'};
 for(const inline of [true,false]){
  const html=config({settings},catalog,true,inline);
  assert.match(html,/Switch to Codex/);
  assert.match(html,/Keep all unread/);
  assert.match(html,/value="new" selected/);
  assert.match(html,/value="no" selected/);
  assert.doesNotMatch(html,/Restart tracking|Use Atlas defaults|opus/);
 }
});

test('new and saved memories merged across categories show one update with the actual wording',async()=>{
 const {edges}=await import('../memory/dream-graph.mjs');
 const {flowSteps,details}=await import('../../dist/projects/dream-flow.js');
 const match={candidate:'x',ids:['a'],target:'a',action:'merge',relation:'complementary',joined:true};
 const flow={phase:'completed',staged:true,counts:{user:1},messages:1,files:[],review:[],older:[],checks:[],
  corroboration:[],forgetting:[],compared:['a'],reviewAfter:0,agent:'off',investigation:{files:[]},
  saved:{entries:1,total:0,candidates:[],pairs:[],selected:0,checked:0},
  outcomes:[],matches:[match],synthesized:['z'],combined:[{id:'a',target:'z'},{id:'x',target:'z'}]};
 const names={a:{kind:'decision',text:'Saved rule'},x:{kind:'preference',text:'New rationale'},z:{kind:'decision',text:'Unified rule'}};
 const data={edges,settings:{},available:{},names,latest:{id:'run',status:'completed',flow,items:[]}};
 const steps=flowSteps(data,true);
 assert.match(steps.memory.summary,/0 new · 1 updated/);
 assert.equal(steps.memory.items.filter(([id])=>id==='z').length,1);
 assert.ok(!steps.memory.items.some(([id])=>id==='x'));
 assert.doesNotMatch(steps.existing.summary,/into 1|1 merged/);
 for(const node of ['merge','resolve']){
  assert.match(steps[node].summary,/1 merged/);
  assert.match(details(data,node,true,0),/New rationale.*Unified rule.*Merged result.*Saved rule.*Merge match/);
 }
 flow.incomingConflicts=[];
 const routed=flowSteps(data,true);
 assert.deepEqual(routed.merge.routes,{result:'1 merged'});
 assert.deepEqual(routed.merge.items,[['z','Claim 1 · Merged']]);
 assert.equal(routed.resolve.status,'Skipped');
 assert.deepEqual(routed.resolve.routes,{});
 assert.doesNotMatch(details(data,'resolve',true,0),/New rationale|Unified rule/);
 delete names.x;
 const reopened=details(data,'merge',true,0);
 assert.match(reopened,/Merged result · Unified rule/);
 assert.equal(reopened.split('Unified rule').length,2);
 names.b={kind:'decision',text:'Second saved rule'};
 flow.compared.push('b');match.ids.push('b');match.links=[{target:'a',joined:true},{target:'b',joined:true}];
 flow.combined.push({id:'b',target:'z'});
 const group=flowSteps(data,true);
 assert.deepEqual(group.merge.routes,{result:'3 into 1'});
 assert.doesNotMatch(group.existing.summary,/into/);
 assert.match(details(data,'merge',true,0),/Saved rule.*Merged.*Second saved rule.*Merged/);
 delete match.links;
 delete match.joined;match.held='synthesis';flow.combined=[];flow.synthesized=[];data.latest.items=['x'];
 assert.match(details(data,'merge',true,0),/Kept separate · No verified synthesis/);
});

test('saved synthesis displays one updated memory with its originals and keeps research leads separate from proof',async()=>{
 const {edges}=await import('../memory/dream-graph.mjs');
 const {flowSteps,details}=await import('../../dist/projects/dream-flow.js');
 const flow={phase:'completed',staged:true,counts:{user:1},messages:1,files:[],review:['c'],older:[],checks:['c'],
  corroboration:['c'],forgetting:[],compared:[],reviewAfter:1,agent:'off',investigation:{files:[]},
  saved:{entries:3,total:1,candidates:[{id:'a',target:'b',relation:'complementary',joined:true,search:true}],pairs:[],selected:0,checked:0},
  outcomes:[{id:'c',result:'unresolved',reason:'history',findings:1}],incomingConflicts:[],matches:[],synthesized:['z'],
  combined:[{id:'a',target:'z'},{id:'b',target:'z'}]};
 const names=Object.fromEntries(['a','b','c','z'].map(id=>[id,{kind:'procedure',text:'Procedure '+id}]));
 const data={edges,settings:{},available:{},names,latest:{id:'run',status:'completed',flow,items:[]}};
 const steps=flowSteps(data,true);
 assert.match(steps.memory.summary,/0 new · 1 updated/);
 assert.equal(steps.result.summary,'1 change');
 assert.match(steps.existing.summary,/2 into 1/);
 assert.deepEqual(steps.existing.routes,{result:'2 into 1'});
 assert.equal(steps.saved.status,'Skipped');
 assert.deepEqual(steps.saved.routes,{});
 assert.equal(steps.memory.items.filter(([id])=>id==='z').length,1);
 assert.match(details(data,'existing',true,0),/Procedure z.*2 originals.*Procedure a.*Procedure b/);
 assert.match(details(data,'check',true,0),/Past event unverified · 1 research lead/);
 assert.equal(steps.human.summary,'0 referred');
});

test('Corroboration names each independent source without claiming user approval',async()=>{
 const {edges}=await import('../memory/dream-graph.mjs');
 const {details}=await import('../../dist/projects/dream-flow.js');
 const ids=['a','b','c','d','e'];
 const flow={phase:'completed',staged:true,counts:{user:1},messages:1,files:[],review:ids,older:[],checks:ids,
  corroboration:ids,forgetting:[],compared:[],reviewAfter:0,agent:'off',investigation:{files:[]},
  outcomes:ids.map((id,i)=>({id,result:'supported',support:['user','implementation','userAndFiles','files'][i]})),matches:[]};
 const names=Object.fromEntries(ids.map(id=>[id,{kind:'decision',text:'Rule '+id}]));
 const data={edges,settings:{},available:{},names,latest:{id:'run',status:'completed',flow,items:[]}};
 const html=details(data,'check',true,0);
 assert.match(html,/Rule a.*Confirmed in chat.*Rule b.*Implementation verified.*Rule c.*Verified in chat and code.*Rule d.*Verified in files.*Rule e.*Supported/);
 assert.doesNotMatch(html,/Approved|undefined/);
 flow.outcomes[0]={id:'a',result:'supported',support:'document',gapDetail:'Author is <unknown>.'};
 names.a={kind:'fact',text:'Updated guidance',beforeDocument:'Assistant attribution'};
 assert.match(details(data,'check',true,0),/Updated guidance.*Original.*Assistant attribution.*Outside the verified scope.*&lt;unknown&gt;.*Verified in project documents/);
});


test('Corroboration separates pending document corrections from verified, unsaved and unresolved entries',async()=>{
 const {edges}=await import('../memory/dream-graph.mjs');
 const {details,flowSteps}=await import('../../dist/projects/dream-flow.js');
 const ids=['a','b'];
 const flow={phase:'consolidatingSaved',staged:true,counts:{user:1},messages:1,files:[],review:ids,older:[],checks:ids,
  corroboration:ids,forgetting:[],compared:[],agent:'off',investigation:{files:[]},matches:[],
  outcomes:[{id:'a',result:'unresolved',documentProposed:true},{id:'b',result:'unresolved',documentIssue:'coverage'}]};
 const names={a:{kind:'fact',text:'Original guide',proposedDocument:'Use <new> guide'},b:{kind:'fact',text:'Different guide'}};
 const data={edges,settings:{},available:{},names,latest:{id:'run',status:'running',flow,items:[]}};
 const check=()=>flowSteps(data,true).check;
 assert.equal(check().summary,'1 pending');
 assert.match(check().output,/1 pending publication · 1 unresolved/);
 assert.match(details(data,'check',true,0),/Use &lt;new&gt; guide.*Pending publication.*A document was missing/);
 data.latest.status='failed';
 assert.equal(check().summary,'1 unsaved');
 assert.match(details(data,'check',true,0),/Document correction · Not saved/);
 assert.doesNotMatch(details(data,'check',true,0),/Pending publication|Use &lt;new&gt; guide/);
 data.latest.status='completed';
 flow.phase='completed';
 Object.assign(flow.outcomes[0],{result:'supported',support:'document'});
 assert.equal(check().summary,'1/2 verified');
});

test('an evidence-based compression is one update and exposes what was removed',async()=>{
 const {edges}=await import('../memory/dream-graph.mjs');
 const {details,flowSteps}=await import('../../dist/projects/dream-flow.js');
 const flow={phase:'completed',staged:true,counts:{user:1},messages:1,files:[],review:['x'],older:['x'],checks:['x'],
  corroboration:['x'],forgetting:['x'],compared:[],reviewAfter:0,agent:'off',investigation:{files:[]},
  outcomes:[{id:'x',result:'supported',support:'user',compress:true,cuts:[{start:14,end:22,reason:'example',sources:[{role:'user'}]}]}],
  matches:[],compressed:['x'],combined:[],synthesized:[],saved:{entries:1,total:0,selected:0,checked:0,candidates:[],pairs:[]}};
 const data={edges,settings:{},available:{},names:{x:{kind:'procedure',text:'Check winter.',beforeCompression:'Check winter. <unsafe>'}},latest:{id:'run',status:'completed',flow,items:[]}};
 const steps=flowSteps(data,true);
 assert.match(steps.retire.summary,/1 compressed/);
 assert.match(steps.existing.summary,/1 compressed/);
 assert.match(steps.memory.summary,/0 new · 1 updated/);
 assert.equal(steps.memory.items.length,1);
 for(const id of ['existing','retire','memory']){
  const html=details(data,id,true,0);
  assert.match(html,/Check winter\..*Original.*Example · &lt;unsafe&gt;.*User message/);
  assert.doesNotMatch(html,/<unsafe>/);
 }
});

test('two standalone additions and twenty saved inputs rewritten into eight outputs count ten changes',async()=>{
 const {edges}=await import('../memory/dream-graph.mjs');
 const {flowSteps,dreamStatus}=await import('../../dist/projects/dream-flow.js');
 const sizes=[2,2,3,3,4,2,2,2],synthesized=sizes.map((_,i)=>'out'+i);
 const combined=sizes.flatMap((n,i)=>Array.from({length:n},(_,j)=>({id:i+'-'+j,target:synthesized[i]})));
 const items=['a','b'],flow={phase:'completed',staged:true,counts:{user:1},messages:1,files:[],review:[],older:[],checks:[],
  corroboration:[],forgetting:[],compared:[],reviewAfter:0,agent:'off',investigation:{files:[]},outcomes:[],
  saved:{entries:164,total:0,candidates:[],pairs:[],selected:0,checked:0},incomingConflicts:[],synthesized,combined,
  matches:[{candidate:'a',ids:[],action:'add'},{candidate:'b',ids:[],action:'merge',held:'synthesis'}]};
 const data={edges,settings:{},available:{},names:{},latest:{id:'run',status:'completed',flow,items}};
 const steps=flowSteps(data,true);
 assert.equal(steps.memory.summary,'2 new · 8 updated');
 assert.equal(steps.result.summary,'10 changes');
 assert.equal(steps.memory.items.length,30);
 assert.match(dreamStatus(data).detail,/2 new · 8 updated · 20 into 8/);
});
