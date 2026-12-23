import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable,Writable} from 'node:stream';
import {Projects} from './service.mjs';
import {ProjectStore} from './store.mjs';
import {projectRoutes} from './routes.mjs';

async function fixture(t){
 const directory=await mkdtemp(join(tmpdir(),'atlas-project-closure-'));
 const catalog={nodes:[{id:'topic',title:'Career'}],artifacts:[{id:'resume',title:'Final résumé',nodeIds:[]},{id:'handoff',title:'Handoff document',nodeIds:[]}]};
 let writable=true;
 const service=await new Projects({directory,graphId:'fixture',knowledge:{catalog:async()=>structuredClone(catalog)},canWrite:async()=>writable}).init();
 t.after(async()=>{await service.close();await rm(directory,{recursive:true,force:true});});
 const project=await service.create({name:'Resume'});
 return {service,project,catalog,directory,setWritable:value=>writable=value};
}
test('closing links existing outputs, persists the final entry, and never expands context',async t=>{
 const {service,project:p,catalog,directory}=await fixture(t),before=JSON.stringify(catalog);
 const saved=await service.closeProject(p.id,{version:p.version,status:'completed',note:'Resume and handoff are ready.',artifactIds:['resume','handoff']});
 assert.equal(saved.status,'completed');assert.equal(saved.progress.length,1);assert.deepEqual(saved.scope,[]);
 const final=saved.progress[0];assert.equal(final.kind,'closure');assert.equal(final.outcome,'completed');assert.equal(final.text,'Resume and handoff are ready.');assert.deepEqual(final.artifacts,[{id:'resume',title:'Final résumé'},{id:'handoff',title:'Handoff document'}]);assert.equal(JSON.stringify(catalog),before);
 assert.deepEqual((await new ProjectStore(directory).init()).data.projects[0],saved);
 await assert.rejects(service.source(p.id,{type:'artifact',id:'resume'}),e=>e.status===403);
 catalog.artifacts[0].title='Renamed';assert.equal((await service.store.get(p.id)).progress[0].artifacts[0].title,'Final résumé');
});
test('stale, duplicate and simultaneous closure requests cannot append twice',async t=>{
 const {service,project:p}=await fixture(t),request={version:p.version,status:'completed',artifactIds:['resume']};
 const results=await Promise.allSettled([service.closeProject(p.id,request),service.closeProject(p.id,request)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
 const saved=await service.store.get(p.id);await assert.rejects(service.closeProject(p.id,{...request,version:saved.version}),e=>e.status===409);assert.equal((await service.store.get(p.id)).progress.length,1);
});
test('unavailable, unsaved, invalid and duplicate output IDs fail without closing or changing history',async t=>{
 const {service,project:p,catalog}=await fixture(t);
 catalog.artifacts.push({id:'trash',title:'Deleted',deletedAt:'2026-12-07'},{id:'pending',title:'Inbox',inboxState:'pending'},{id:'discarded',title:'Discarded',inboxState:'discarded'});
 for(const ids of [['missing'],['topic'],['trash'],['pending'],['discarded'],['resume','resume'],['../escape'],[{}],null,'resume',Array.from({length:51},(_,i)=>'a'+i)]){
  await assert.rejects(service.closeProject(p.id,{version:p.version,status:'completed',artifactIds:ids}));assert.deepEqual(await service.store.get(p.id),p);
 }
});
test('closing with no outputs and reopening preserve each historical final entry',async t=>{
 const {service,project:p}=await fixture(t);
 let saved=await service.closeProject(p.id,{version:p.version,status:'abandoned'});assert.deepEqual(saved.progress[0].artifacts,[]);
 await assert.rejects(service.progress(p.id,{text:'Late update'}),e=>e.status===409);await assert.rejects(service.checks.start(p.id),e=>e.status===409);
 saved=await service.update(p.id,{version:saved.version,status:'planned'});assert.equal(saved.status,'planned');
 saved=await service.closeProject(p.id,{version:saved.version,status:'completed',artifactIds:['resume']});assert.deepEqual(saved.progress.map(e=>e.outcome),['abandoned','completed']);
});
test('read-only, failed persistence and history bounds preserve both status and timeline',async t=>{
 const {service,project:p,setWritable}=await fixture(t),request={version:p.version,status:'completed',artifactIds:['resume']};
 setWritable(false);await assert.rejects(service.closeProject(p.id,request),e=>e.status===423);setWritable(true);
 const file=service.store.file;service.store.file=join(file,'cannot-write');await assert.rejects(service.closeProject(p.id,request));service.store.file=file;assert.deepEqual(await service.store.get(p.id),p);
 await service.store.change(p.id,undefined,d=>{d.progress=Array.from({length:5000},()=>({text:'Earlier',at:p.createdAt,actor:'user',sessionId:null}));});const full=await service.store.get(p.id);
 await assert.rejects(service.closeProject(p.id,{...request,version:full.version}),e=>e.status===413);assert.deepEqual(await service.store.get(p.id),full);
});
test('desktop close route uses the same atomic closure contract',async t=>{
 const {service,project:p}=await fixture(t),path='/api/projects/'+p.id+'/close';let bytes='';
 const req=Readable.from([JSON.stringify({version:p.version,status:'completed',artifactIds:['handoff']})]);req.url=path;req.method='POST';
 const res=new Writable({write(chunk,_encoding,done){bytes+=chunk;done();}});res.writeHead=status=>{res.statusCode=status;};
 assert.equal(await projectRoutes({ready:Promise.resolve(service)})(req,res,path),true);assert.equal(res.statusCode,200);assert.equal(JSON.parse(bytes).progress[0].artifacts[0].id,'handoff');
});
test('invalid stored output references are rejected without rewriting the store',async t=>{
 const {service,project:p,directory}=await fixture(t);await service.closeProject(p.id,{version:p.version,status:'completed',artifactIds:['resume']});
 const file=service.store.file,data=JSON.parse(await readFile(file,'utf8'));data.projects[0].progress[0].artifacts[0].id='../outside';const bytes=JSON.stringify(data);await writeFile(file,bytes);
 await assert.rejects(new ProjectStore(directory).init());assert.equal(await readFile(file,'utf8'),bytes);
});

test('adding outputs preserves the completed entry, other history and context across reload',async t=>{
 const {service,project:p,directory,setWritable}=await fixture(t);
 const add=(version,...artifactIds)=>service.addOutputs(p.id,{version,artifactIds});
 await assert.rejects(add(p.version,'resume'),e=>e.status===409);
 const closed=await service.closeProject(p.id,{version:p.version,status:'completed',note:'Delivered'});
 const first=await add(closed.version,'resume');
 await assert.rejects(add(closed.version,'handoff'),e=>e.status===409);
 await assert.rejects(add(first.version,'handoff','resume'),e=>e.status===409);
 await assert.rejects(add(first.version,'missing'),e=>e.status===409);
 await assert.rejects(add(first.version));
 setWritable(false);await assert.rejects(add(first.version,'handoff'));setWritable(true);
 assert.deepEqual(await service.store.get(p.id),first);
 const saved=await add(first.version,'handoff');
 assert.equal(saved.status,'completed');
 assert.deepEqual(saved.progress,[{...closed.progress[0],artifacts:[{id:'resume',title:'Final résumé'},{id:'handoff',title:'Handoff document'}]}]);
 assert.deepEqual(saved.scope,closed.scope);
 assert.deepEqual((await new ProjectStore(directory).init()).data.projects[0],saved);
 const reopened=await service.update(p.id,{version:saved.version,status:'planned'});
 const next=await service.closeProject(p.id,{version:reopened.version,status:'completed'});
 const after=await add(next.version,'resume');
 assert.deepEqual(after.progress[0],saved.progress[0]);assert.equal(after.progress[1].artifacts.length,1);
});

const report={outcome:'A draft was delivered.',decisions:'Use a short draft.',followUp:'Verify final delivery.'};
test('analysis runs after closure, uses limited evidence and tracks a later output',async t=>{
 const {service,project:p,catalog,directory}=await fixture(t);
 catalog.artifacts[0].summary='Selected summary';catalog.artifacts[1].summary='Other summary';
 const requests=[];
 service.analyses.generation={generateText:async r=>{requests.push(r);return {model:'fixture',text:JSON.stringify(report)};}};
 await service.store.change(p.id,p.version,d=>d.progress.push({at:p.createdAt,actor:'user',text:'Drafted',evidence:{reply:'Private raw evidence'}}));
 const closed=await service.closeProject(p.id,{version:p.version+1,status:'completed',note:'Closing note',artifactIds:['resume']});
 await service.analyses.settled();
 assert.equal(requests.length,1);assert.equal(requests[0].purpose,'projects.final-analysis');
 assert.match(requests[0].input,/Selected summary/);assert.doesNotMatch(requests[0].input,/Private raw evidence|Other summary/);
 const saved=await service.store.get(p.id),entry=saved.progress.at(-1);
 assert.equal(entry.analysis.outcome,report.outcome);assert.equal(entry.text,'Closing note');assert.equal(entry.at,closed.progress.at(-1).at);
 await service.addOutputs(p.id,{version:saved.version,artifactIds:['handoff']});
 await service.analyses.settled();
 assert.equal(requests.length,2);assert.match(requests[1].input,/Other summary/);
 const reloaded=await new ProjectStore(directory).init();
 assert.equal((await reloaded.get(p.id)).progress.at(-1).analysis.outputCount,2);
 const evidence=await service.planning.read({id:p.id,graphId:'fixture'});
 assert.equal(JSON.parse(evidence.text).timeline.entries[0].finalAnalysis.decisions,report.decisions);
});
test('failed analysis leaves closure intact and permits retry without overwriting a good report',async t=>{
 const {service,project:p,setWritable}=await fixture(t);
 let result='{}';
 service.analyses.generation={generateText:async()=>({text:result})};
 const saved=await service.closeProject(p.id,{version:p.version,status:'abandoned'});
 await service.analyses.settled();assert.equal(service.analyses.status(p.id),'error');
 assert.deepEqual(await service.store.get(p.id),saved);
 setWritable(false);await assert.rejects(service.analyses.retry(p.id,saved.version),e=>e.status===423);setWritable(true);
 result=JSON.stringify(report);await service.analyses.retry(p.id,saved.version);await service.analyses.settled();
 const updated=await service.store.get(p.id);
 assert.equal(updated.progress[0].analysis.followUp,report.followUp);
 await assert.rejects(service.analyses.retry(p.id,saved.version),e=>e.status===409);
 result='invalid';await service.analyses.retry(p.id,updated.version);await service.analyses.settled();
 assert.deepEqual(await service.store.get(p.id),updated);
});
test('a reopened project rejects late analysis and duplicate requests share one job',async t=>{
 const {service,project:p}=await fixture(t);
 let release,calls=0;
 const gate=new Promise(resolve=>release=resolve);
 service.analyses.generation={generateText:async()=>{calls++;await gate;return {text:JSON.stringify(report)};}};
 try{
  const closed=await service.closeProject(p.id,{version:p.version,status:'completed'});
  await service.analyses.retry(p.id,closed.version);assert.equal(await service.busy(),true);
  await service.update(p.id,{version:closed.version,status:'planned'});
 }finally{release();await service.analyses.settled();}
 assert.equal(calls,1);assert.equal((await service.store.get(p.id)).progress[0].analysis,undefined);
});
