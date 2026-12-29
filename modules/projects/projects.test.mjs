import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {Readable,Writable} from 'node:stream';
import {resolveContext,sourcePage,contextMarkdown} from './context.mjs';import {Projects} from './service.mjs';import {ProjectStore} from './store.mjs';
import {projectRoutes} from './routes.mjs';
const node=(id,parentId=null)=>({id,parentId,title:id,summary:'Topic '+id});const artifact=(id,nodeIds=[])=>({id,title:id,summary:'Existing summary '+id,nodeIds,files:[{key:'original',name:'original.pdf'}]});
const catalog=()=>({nodes:[node('root'),node('child','root'),node('outside')],artifacts:[artifact('direct',['root']),artifact('nested',['child']),artifact('unlinked')]});
const project=()=>({scope:[{type:'node',id:'root',descendants:false}],excluded:[],sharedContext:null,progress:[]});
async function fixture(t){const directory=await mkdtemp(join(tmpdir(),'atlas-project-test-'));t.after(()=>rm(directory,{recursive:true,force:true}));let data=catalog(),writes=true;const reads=[];const service=await new Projects({directory,graphId:'g',knowledge:{catalog:async()=>structuredClone(data),read:async ref=>{reads.push(ref);return {text:'Evidence '+ref.id};},file:async()=>({stream:Readable.from(['original bytes']),size:14})},canWrite:async()=>writes}).init();t.after(()=>service.close());return {service,directory,reads,setCatalog:c=>data=c,setWritable:v=>writes=v};}
test('live scope follows descendants, new artifacts, moves and exclusions without duplicating sources',()=>{
 const p=project(),c=catalog();assert.deepEqual(resolveContext(p,c).sources.map(s=>s.id).sort(),['direct','root']);p.scope[0].descendants=true;p.scope.push({type:'artifact',id:'direct'});assert.equal(resolveContext(p,c).sources.filter(s=>s.id==='direct').length,1);
 c.nodes.push(node('new','child'));c.artifacts.push(artifact('new-file',['new']));assert.ok(resolveContext(p,c).sources.some(s=>s.id==='new-file'));
 p.excluded=[{type:'node',id:'child'}];assert.ok(!resolveContext(p,c).sources.some(s=>['child','nested','new','new-file'].includes(s.id)));
 p.scope.push({type:'artifact',id:'nested'});assert.ok(!resolveContext(p,c).sources.some(s=>s.id==='nested'),'excluded branch overrides explicit inclusion');p.excluded=[];
 c.nodes.find(n=>n.id==='child').parentId='outside';assert.ok(!resolveContext(p,c).sources.some(s=>s.id==='new-file'));assert.ok(resolveContext(p,c).sources.some(s=>s.id==='nested'),'explicit artifact survives moving its topic');
});
test('context revisions change for summaries and attachments; pages are searchable and bounded',()=>{const p=project(),c=catalog(),before=resolveContext(p,c);p.sharedContext=before.entries;c.artifacts[0].summary='Latency improvements';c.artifacts[0].files.push({key:'transcript',name:'Transcript.txt'});const after=resolveContext(p,c);assert.notEqual(after.revision,before.revision);assert.equal(after.changes.updated,1);assert.equal(sourcePage(after,{q:'latency'}).sources[0].id,'direct');assert.equal(sourcePage(after,{limit:1}).nextOffset,1);assert.equal(sourcePage(after,{offset:999}).sources.length,0);});
test('project persistence rejects stale writes and keeps context, session pointers and progress',async t=>{const {service,directory}=await fixture(t);const p=await service.create({name:'Resume',objective:'Write a resume'});await service.update(p.id,{version:p.version,scope:project().scope,status:'active'});await assert.rejects(service.update(p.id,{version:p.version,name:'Lost update'}),e=>e.status===409);let saved=await service.store.get(p.id);await service.addSession(p.id,{version:saved.version,client:'codex',label:'Resume session',reference:'external-session'});await service.progress(p.id,{text:'Drafted an outline.'});const again=await new ProjectStore(directory).init();saved=await again.get(p.id);assert.equal(saved.status,'active');assert.equal(saved.sessions[0].reference,'external-session');assert.equal(saved.progress[0].text,'Drafted an outline.');assert.ok(!JSON.stringify(saved).includes('token'));});
test('scope is checked on each read; narrowing access immediately denies old agent references',async t=>{const {service,reads,setWritable}=await fixture(t);let p=await service.create({name:'Blog'});p=await service.update(p.id,{version:p.version,scope:project().scope});assert.equal((await service.source(p.id,{type:'artifact',id:'direct'})).text,'Evidence direct');await assert.rejects(service.source(p.id,{type:'artifact',id:'unlinked'}),e=>e.status===403);p=await service.update(p.id,{version:p.version,excluded:[{type:'artifact',id:'direct'}]});await assert.rejects(service.source(p.id,{type:'artifact',id:'direct',key:'original'}),e=>e.status===403);assert.equal(reads.length,1);setWritable(false);await assert.rejects(service.progress(p.id,{text:'No write'}),e=>e.status===423);await assert.rejects(service.update(p.id,{version:p.version,status:'completed'}),e=>e.status===423);assert.equal((await service.context(p.id)).project.name,'Blog');});
async function bridgeCall(bridge,path,{method='GET',token='a'.repeat(64),origin,host='127.0.0.1:1234',body}={}){const req=Readable.from(body?[JSON.stringify(body)]:[]);Object.assign(req,{url:path,method,headers:{host,authorization:'Bearer '+token,...(origin?{origin}:{})}});let bytes='';const res=new Writable({write(chunk,enc,done){bytes+=chunk;done();}});res.writeHead=(status,headers)=>{res.status=status;res.headers=headers;res.headersSent=true;};await bridge.handle(req,res);return {status:res.status,body:res.headers?.['Content-Type']?.includes('json')?JSON.parse(bytes):bytes};}
test('agent capability denies other sources/origins, rejects writes and supports revocation',async t=>{const {service}=await fixture(t);let p=await service.create({name:'Resume'});p=await service.update(p.id,{version:p.version,scope:project().scope});p=await service.addSession(p.id,{version:p.version,client:'claude-code',reference:'session'});const b=service.bridge;b.url='http://127.0.0.1:1234';b.tokens.set('a'.repeat(64),{projectId:p.id,sessionId:p.currentSessionId,expires:Date.now()+10000});
 assert.equal((await bridgeCall(b,'/sources')).body.sources.length,2);assert.equal((await bridgeCall(b,'/source?type=artifact&id=unlinked')).status,403);assert.equal((await bridgeCall(b,'/context',{origin:'https://evil.test'})).status,403);assert.equal((await bridgeCall(b,'/context',{host:'evil.test'})).status,403);assert.equal((await bridgeCall(b,'/context',{token:'wrong'})).status,401);
 assert.equal((await bridgeCall(b,'/progress',{method:'POST',body:{text:'Finished draft',status:'completed'}})).status,404);const saved=await service.store.get(p.id);assert.equal(saved.status,'active');assert.deepEqual(saved.progress,[]);assert.ok(!('latestCheckpoint' in (await bridgeCall(b,'/context')).body));assert.equal((await bridgeCall(b,'/projects',{method:'POST',body:{name:'No'}})).status,404);await service.revoke(p.id);assert.equal((await bridgeCall(b,'/context')).status,401);
});
test('handoff describes summaries, scope, file retrieval, status and truthful session capabilities',()=>{const p={...project(),name:'Resume',objective:'Write my resume',status:'active',id:'project'},c=resolveContext(p,catalog());const md=contextMarkdown(p,c,{url:'http://127.0.0.1:1234',token:'fixture',expiresAt:'2026-12-11'});assert.match(md,/Existing summary direct/);assert.doesNotMatch(md,/original.pdf/);assert.equal(contextMarkdown(p,c),md.replaceAll('http://127.0.0.1:1234','ATLAS_URL').replaceAll('fixture','PROJECT_TOKEN').replaceAll('2026-12-11','CONNECTION_EXPIRY'));assert.doesNotMatch(md,/POST|checkpoint|unsynced/i);assert.match(md,/read-only/);assert.match(md,/Keep drafts, code and output files in your external workspace/);assert.doesNotMatch(md,/unlinked/);});
test('invalid existing project data is not overwritten',async t=>{const {directory}=await fixture(t);const path=join(directory,'projects.json');await writeFile(path,'broken JSON');await assert.rejects(new ProjectStore(directory).init());assert.equal(await readFile(path,'utf8'),'broken JSON');});

test('one handoff discovers newly selected branches and new or changed artifacts throughout the session',async t=>{
 const {service,setCatalog,reads}=await fixture(t);let p=await service.create({name:'Live project'});
 p=await service.update(p.id,{version:p.version,scope:project().scope});
 p=await service.addSession(p.id,{version:p.version,client:'codex',reference:'session'});
 const b=service.bridge;b.start=async()=>{b.url='http://127.0.0.1:1234';};
 const handoff=await service.handoff(p.id),token=[...b.tokens.keys()][0],connection=structuredClone(b.tokens.get(token));
 const get=path=>bridgeCall(b,path,{token});
 assert.match(handoff.markdown,/adding or updating topics\/artifacts does not require another handoff/);
 assert.match(handoff.markdown,/During an ongoing session/);
 assert.match(handoff.markdown,/re-read the original local CONTEXT\.md path/);
 assert.doesNotMatch(handoff.markdown,/download a fresh CONTEXT\.md after restarting/);
 p=await service.store.get(p.id);const sharedAt=p.lastSharedAt,revision=(await get('/context')).body.revision;
 service.handoff=()=>assert.fail('No second handoff should be needed.');
 p=await service.addBranches(p.id,{version:p.version,ids:['outside']});
 const c=catalog();c.nodes.push({...node('accelerator','outside'),title:'Example accelerator'});
 for(const id of ['roadmap','benchmark','highlights'])c.artifacts.push(artifact(id,['accelerator']));
 setCatalog(c);
 const document=await get('/context.md');assert.equal(document.status,200);assert.match(document.body,/Example accelerator/);assert.match(document.body,/Existing summary benchmark/);
 assert.notEqual((await get('/context')).body.revision,revision);
 const ids=[];let offset=0;
 do{const page=(await get('/sources?limit=2&offset='+offset)).body;ids.push(...page.sources.map(s=>s.id));offset=page.nextOffset;}while(offset!==null);
 for(const id of ['roadmap','benchmark','highlights']){assert.ok(ids.includes(id));assert.equal((await get('/source?type=artifact&id='+id)).body.text,'Evidence '+id);}
 const exact=(await get('/sources?type=artifact&id=benchmark')).body;
 assert.deepEqual(exact.sources.map(s=>s.id),['benchmark']);
 assert.equal(exact.sources[0].files[0].name,'original.pdf');
 assert.equal((await get('/sources?type=node&id=benchmark')).body.total,0);
 const prior=(await get('/context')).body.revision;
 c.artifacts.find(a=>a.id==='benchmark').summary='Revised decode analysis';setCatalog(c);
 assert.match((await get('/context.md')).body,/Revised decode analysis/);assert.notEqual((await get('/context')).body.revision,prior);
 c.artifacts.find(a=>a.id==='benchmark').nodeIds=[];setCatalog(c);
 assert.equal((await get('/source?type=artifact&id=benchmark')).status,403);
 assert.equal(reads.filter(r=>r.id==='benchmark').length,1,'Removed source must not reach the knowledge reader.');
 assert.deepEqual([...b.tokens],[[token,connection]]);assert.equal((await service.store.get(p.id)).lastSharedAt,sharedAt);
});

test('only selected files stream; expired credentials and cross-project source IDs fail',async t=>{
 const {service}=await fixture(t);let p=await service.create({name:'One'});p=await service.update(p.id,{version:p.version,scope:project().scope});
 const second=await service.create({name:'Two'}),b=service.bridge;b.url='http://127.0.0.1:1234';b.tokens.set('a'.repeat(64),{projectId:p.id,sessionId:null,expires:Date.now()+10000});
 assert.deepEqual(await bridgeCall(b,'/file?type=artifact&id=direct&key=original'),{status:200,body:'original bytes'});
 assert.equal((await bridgeCall(b,'/file?type=artifact&id=unlinked&key=original')).status,403);
 assert.equal((await bridgeCall(b,'/context?projectId='+second.id)).body.id,p.id,'caller cannot override credential scope');
 b.tokens.get('a'.repeat(64)).expires=0;assert.equal((await bridgeCall(b,'/context')).status,401);
});

test('failed concurrent handoff preserves the previous connection and does not mark context shared',async t=>{
 const {service}=await fixture(t);let p=await service.create({name:'Handoff'});p=await service.addSession(p.id,{version:p.version,client:'codex'});
 const b=service.bridge;b.start=async()=>{b.url='http://127.0.0.1:1234';};const original=await b.connect(p.id,p.currentSessionId);const realConnect=b.connect.bind(b);
 b.connect=async(...args)=>{const result=await realConnect(...args);await service.progress(p.id,{text:'Concurrent checkpoint'});return result;};
 await assert.rejects(service.handoff(p.id),e=>e.status===409);assert.equal(b.tokens.size,1);assert.ok(b.tokens.has(original.token));assert.equal((await service.store.get(p.id)).sharedContext,null);
 b.connect=realConnect;const result=await service.handoff(p.id);assert.ok(result.markdown.includes('Bearer token: '));assert.equal(b.tokens.size,1);assert.ok(!b.tokens.has(original.token));
 const persisted=await readFile(service.store.file,'utf8');assert.ok(!persisted.includes([...b.tokens.keys()][0]));
});

test('graph-specific route contracts reject stale mutations and isolate module failure',async t=>{
 const {service}=await fixture(t),route=projectRoutes({ready:Promise.resolve(service)});
 async function call(path,method='GET',body){const req=Readable.from(body?[JSON.stringify(body)]:[]);req.method=method;req.url=path;let value;const res={writeHead(status){this.status=status;},end(data){value=JSON.parse(data);}};const handled=await route(req,res,path.split('?')[0]);return {handled,status:res.status,value};}
 const created=await call('/api/projects','POST',{name:'Feature'}),id=created.value.id;assert.equal(created.status,201);
 assert.equal((await call('/api/projects/'+id)).value.canWrite,true);assert.equal((await call('/api/projects/'+id+'/context-preview')).value.filename,'CONTEXT.md');assert.equal((await call('/api/projects/discover?q=Existing')).value.sources.length,3);
 await call('/api/projects/'+id,'PATCH',{version:1,scope:project().scope});assert.equal((await call('/api/projects/'+id+'/sources?limit=1')).value.nextOffset,1);
 await assert.rejects(call('/api/projects/'+id,'PATCH',{version:1,name:'Stale'}),e=>e.status===409);
 assert.equal((await call('/api/graph')).handled,false);
 const unavailable=projectRoutes({ready:Promise.reject(Error('fixture storage error'))});await assert.rejects(unavailable({},{},'/api/projects'),e=>e.status===503);assert.equal(await unavailable({},{},'/api/graph'),false);
});

test('graph branch selection adds whole live branches, preserves exclusions and validates before saving',async t=>{
 const {service,setCatalog}=await fixture(t);let p=await service.create({name:'Graph selection'});p=await service.update(p.id,{version:p.version,scope:[{type:'node',id:'root',descendants:false}],excluded:[{type:'artifact',id:'direct'}]});
 p=await service.addBranches(p.id,{version:p.version,ids:['root','outside']});assert.equal(p.scope.length,2);assert.equal(p.scope[0].descendants,true);assert.deepEqual(p.excluded,[{type:'artifact',id:'direct'}]);
 const c=catalog();c.nodes.push(node('future','child'));c.artifacts.push(artifact('future-file',['future']));setCatalog(c);assert.ok((await service.context(p.id)).sources.some(s=>s.id==='future-file'));
 for(const ids of ['root',['missing'],['root','root']]){const before=await readFile(service.store.file,'utf8');await assert.rejects(service.addBranches(p.id,{version:p.version,ids}));assert.equal(await readFile(service.store.file,'utf8'),before);}
 await assert.rejects(service.addBranches(p.id,{version:1,ids:['root']}),e=>e.status===409);
 p=await service.update(p.id,{version:p.version,excluded:[{type:'node',id:'root'}]});await assert.rejects(service.addBranches(p.id,{version:p.version,ids:['child']}),e=>e.status===409);
 assert.equal((await service.discover('','artifact')).sources.every(s=>s.type==='artifact'),true);
});
test('replacing a connection immediately revokes the old session capability',async t=>{
 const {service}=await fixture(t);let p=await service.create({name:'One connection'});p=await service.addSession(p.id,{version:p.version,client:'codex',reference:'first'});const b=service.bridge;b.url='http://127.0.0.1:1234';b.tokens.set('a'.repeat(64),{projectId:p.id,sessionId:p.currentSessionId,expires:Date.now()+10000});p=await service.addSession(p.id,{version:p.version,client:'claude-code',reference:'second'});assert.equal(b.tokens.size,0);assert.equal((await bridgeCall(b,'/context')).status,401);assert.equal(p.sessions.find(s=>s.id===p.currentSessionId).reference,'second');
});

test('live document preview follows selections and current sources without creating a handoff or writing state',async t=>{
 const {service,setCatalog,setWritable}=await fixture(t);let p=await service.create({name:'Preview',objective:'Use selected evidence'});p=await service.update(p.id,{version:p.version,scope:[{type:'node',id:'root',descendants:true}]});const before=await readFile(service.store.file,'utf8');setWritable(false);
 const first=await service.preview(p.id);assert.equal(first.filename,'CONTEXT.md');assert.equal(first.credentialsIncluded,false);assert.match(first.markdown,/★ root \[node:root\]/);assert.match(first.markdown,/Existing summary nested/);assert.match(first.markdown,/PROJECT_TOKEN/);assert.equal(service.bridge.server,undefined);assert.equal(service.bridge.tokens.size,0);
 const data=catalog();data.nodes[0].title='Renamed branch';data.artifacts[0].summary='New verified evidence';data.artifacts[0].files.push({key:'notes',name:'new-notes.txt'});setCatalog(data);const next=await service.preview(p.id);assert.notEqual(next.revision,first.revision);assert.match(next.markdown,/Renamed branch/);assert.match(next.markdown,/New verified evidence/);assert.doesNotMatch(next.markdown,/new-notes.txt/);assert.equal(await readFile(service.store.file,'utf8'),before);
 setWritable(true);p=await service.update(p.id,{version:p.version,scope:[{type:'node',id:'root',descendants:false}],excluded:[{type:'artifact',id:'direct'}]});const narrowed=await service.preview(p.id);assert.match(narrowed.markdown,/1 selection, 1 exclusion/);assert.doesNotMatch(narrowed.markdown,/\[artifact:direct\]|\[node:child\]/);assert.doesNotMatch(narrowed.markdown,/New verified evidence|Existing summary nested/);
});
test('the existing agent connection serves live Markdown and source revisions without rotating its token',async t=>{
 const {service,setCatalog}=await fixture(t);let p=await service.create({name:'Live handoff'});p=await service.update(p.id,{version:p.version,scope:project().scope});p=await service.addSession(p.id,{version:p.version,client:'codex',reference:'session'});
 const b=service.bridge,token='a'.repeat(64);b.url='http://127.0.0.1:1234';b.tokens.set(token,{projectId:p.id,sessionId:p.currentSessionId,expires:Date.now()+10000});const first=await bridgeCall(b,'/context.md');assert.equal(first.status,200);assert.equal(first.body,contextMarkdown((await service.context(p.id)).project,await service.context(p.id),{url:b.url,token,expiresAt:new Date(b.tokens.get(token).expires).toISOString()}));
 const prior=(await bridgeCall(b,'/sources')).body.sources.find(s=>s.id==='direct').revision;const data=catalog();data.artifacts[0].contentRevision='new-full-content';data.artifacts[0].summary='Updated source';setCatalog(data);
 const updated=await bridgeCall(b,'/context.md');assert.match(updated.body,/Updated source/);assert.match(updated.body,/GET \/context.md/);assert.match(updated.body,/re-read changed sources/);assert.notEqual((await bridgeCall(b,'/sources')).body.sources.find(s=>s.id==='direct').revision,prior);assert.equal(b.tokens.size,1);
 await service.preview(p.id);assert.equal(b.tokens.size,1);p=await service.store.get(p.id);await service.update(p.id,{version:p.version,excluded:[{type:'artifact',id:'direct'}]});assert.doesNotMatch((await bridgeCall(b,'/context.md')).body,/Updated source/);assert.equal((await bridgeCall(b,'/source?type=artifact&id=direct')).status,403);
 await service.revoke(p.id);assert.equal((await bridgeCall(b,'/context.md')).status,401);
});

test('handoff uses scoped cached excerpts without changing revisions or sending metadata up front',()=>{
 const p=project(),c=catalog(),a=c.artifacts[0];
 Object.assign(a,{topicPaths:['hidden-path'],summaryStatus:'hidden-status',eventDate:'hidden-date',coverage:'hidden-coverage',originalUrl:'https://hidden.example',contentRevision:'hidden-hash'});
 const before=resolveContext(p,c);
 c.agentSummaries=new Map(c.artifacts.map(s=>[s.id,{brief:'Brief '+s.id,recommended:'Extended '+s.id}]));
 const context=resolveContext(p,c);
 assert.equal(context.revision,before.revision);
 assert.deepEqual([...context.agentSummaries.keys()],['direct']);
 const md=contextMarkdown(p,context,{token:'fixture'});
 assert.match(md,/Brief direct/);
 assert.doesNotMatch(md,/hidden-|hidden\.example|original\.pdf|Extended direct|Existing summary direct/);
 assert.equal(sourcePage(context,{id:a.id}).sources[0].originalUrl,a.originalUrl);
 p.scope.push({type:'artifact',id:a.id});
 const updated=contextMarkdown(p,resolveContext(p,c),{token:'fixture'});
 assert.match(updated,/★ direct \[artifact:direct\] — Extended direct/);
 assert.equal(updated.split('[artifact:direct]').length,2);
});

test('saved list, details and sources can load during connection restore, mutations wait',async t=>{
 const {service}=await fixture(t);
 const project=await service.create({name:'Restoring'});
 const gate=Promise.withResolvers();
 const route=projectRoutes({ready:gate.promise,readIndex:async()=>{await service.indexReady;return service;}});
 const base='/api/projects',detail=base+'/'+project.id;
 async function request(url,patch){
  const req=Readable.from(patch?[JSON.stringify(patch)]:[]);
  req.method=patch?'PATCH':'GET';req.url=url;
  let result;
  await route(req,{writeHead(code){assert.equal(code,200);},end(body){result=JSON.parse(body);}},url);
  return result;
 }
 assert.equal((await request(base)).projects[0].id,project.id);
 assert.equal((await request(detail)).project.name,'Restoring');
 assert.deepEqual((await request(detail+'/sources')).sources,[]);
 const change=request(detail,{version:project.version,name:'Ready'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal((await service.store.get(project.id)).name,'Restoring');
 gate.resolve(service);await change;
 assert.equal((await service.store.get(project.id)).name,'Ready');
});

test('agent handoffs distinguish authorship, reading and familiarity without implying agreement',()=>{
 const p={...project(),name:'Reading',objective:'Research',id:'example',status:'active'},c=catalog();
 c.artifacts.push({...artifact('written',['root']),authoredByUser:true},{...artifact('reviewed',['root']),read:true});
 const ctx=resolveContext(p,c);
 assert.deepEqual(ctx.sources.filter(s=>s.type==='artifact').map(s=>s.id),['written','reviewed','direct']);
 const md=contextMarkdown(p,ctx,{url:'http://127.0.0.1:1234',token:'test',expiresAt:'2027'});
 assert.match(md,/\[My writing\] ★ written/);
 assert.match(md,/\[Marked read\] ★ reviewed/);
 assert.match(md,/\[Not marked read\] direct/);
 assert.match(md,/never endorsement/);
});

test('pausing requires an idle active project, survives edits and reload, and resumes without closure',async t=>{
 const {service,directory,setWritable}=await fixture(t);
 let p=await service.create({name:'Long running'});
 const update=patch=>service.update(p.id,{version:p.version,...patch});
 await assert.rejects(update({status:'paused'}),/Only active/);
 p=await service.addSession(p.id,{version:p.version,client:'codex',reference:'session'});
 const active=p;
 service.launches.set(p.id,Promise.resolve());
 await assert.rejects(update({status:'paused'}),/finish before pausing/);
 service.launches.delete(p.id);
 p=await update({status:'paused'});
 assert.equal(p.status,'paused');
 assert.ok(p.pausedAt);
 await assert.rejects(service.update(p.id,{version:active.version,status:'active'}),/Reload/);
 p=await update({objective:'Return later'});
 const afterRestart=await new ProjectStore(directory).init();
 assert.equal((await afterRestart.get(p.id)).status,'paused');
 assert.equal((await afterRestart.all())[0].pausedAt,p.pausedAt);
 setWritable(false);
 await assert.rejects(update({status:'active'}),e=>e.status===423);
 setWritable(true);
 p=await update({status:'active'});
 assert.equal(p.status,'active');
 assert.equal(p.pausedAt,undefined);
 assert.equal(p.startedAt,active.startedAt);
 assert.deepEqual(p.sessions,active.sessions);
 assert.deepEqual(p.progress,active.progress);
 p=await update({status:'paused'});
 p=await update({status:'abandoned'});
 assert.equal(p.pausedAt,undefined);
 await assert.rejects(update({status:'paused'}),/Only active/);
 p=await update({status:'planned'});
 assert.equal(p.status,'active');
 await service.close();
});

test('legacy paused labels without a pause timestamp retain derived status',async t=>{
 const {service,directory}=await fixture(t);
 const p=await service.create({name:'Legacy'});
 const path=join(directory,'projects.json');
 const data=JSON.parse(await readFile(path,'utf8'));
 data.projects[0].status='paused';
 data.projects[0].startedAt=p.createdAt;
 await writeFile(path,JSON.stringify(data));
 const store=await new ProjectStore(directory).init();
 assert.equal((await store.get(p.id)).status,'active');
 await service.close();
});
