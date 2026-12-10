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
