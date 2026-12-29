import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Readable,Writable} from 'node:stream';
import {GraphStore} from '../../store.mjs';
import {ArtifactStore} from '../artifacts/store.mjs';
import {Projects} from '../projects/service.mjs';
import {projectKnowledge} from './project-context.mjs';

// Exercise the same store -> library projection -> Projects -> agent boundary as
// composition, with disposable stores and in-memory HTTP requests (no network).
async function fixture(t){
 const directory=await mkdtemp(join(tmpdir(),'atlas-project-sync-'));
 const graphFile=join(directory,'graph.json');
 await writeFile(graphFile,JSON.stringify({schema:1,revision:0,nodes:[{id:'world',uuid:randomUUID(),parent:null,title:'Knowledge',x:0,y:0}]}));
 let graph=await new GraphStore(graphFile).init(),artifacts=await new ArtifactStore(join(directory,'Artifacts')).init({resume:false});
 const knowledge=projectKnowledge({getGraph:()=>graph.read(),getArtifacts:async()=>artifacts});
 let projects=await new Projects({directory:join(directory,'Projects'),graphId:'fixture',knowledge}).init();
 const node=async(title,parent='world')=>(await graph.add({title,parent:parent.id||parent})).node;
 const career=await node('Career'),reviews=await node('Reviews',career),teams=await node('Team highlights',reviews),outside=await node('Outside');
 const artifact=(title,nodes=[],text='Evidence: '+title)=>artifacts.text({title,text,nodeIds:nodes.map(n=>n.id||n),autoSummary:false});
 const edit=async(id,patch)=>projects.update(id,{version:(await projects.store.get(id)).version,...patch});
 async function connect(scope,excluded=[]){
  let p=await projects.create({name:'Project '+randomUUID(),objective:'Use only selected evidence'});
  p=await edit(p.id,{scope,excluded});p=await projects.addSession(p.id,{version:p.version,client:'codex',reference:randomUUID()});
  // Only transport is replaced. Real bridge authentication, scope checks and
  // byte streaming still run through ProjectBridge.handle.
  projects.bridge.start=async()=>{projects.bridge.url='http://127.0.0.1:12345';};
  const exported=await projects.handoff(p.id),token=exported.markdown.match(/Bearer token: (.+)/)[1];
  return {id:p.id,token,markdown:exported.markdown};
 }
 async function request(connection,path){
  const req=Readable.from([]);Object.assign(req,{url:path,method:'GET',headers:{host:'127.0.0.1:12345',authorization:'Bearer '+connection.token}});
  const chunks=[];const res=new Writable({write(chunk,encoding,done){chunks.push(Buffer.from(chunk));done();}});
  res.writeHead=(status,headers)=>{res.status=status;res.headers=headers;res.headersSent=true;};
  await projects.bridge.handle(req,res);const body=Buffer.concat(chunks).toString('utf8');
  return {status:res.status,body:res.headers?.['Content-Type']?.includes('json')?JSON.parse(body):body};
 }
 async function sources(connection){
  const results=[];let offset=0,revision;
  do{const response=await request(connection,'/sources?limit=7&offset='+offset);assert.equal(response.status,200);revision??=response.body.revision;assert.equal(response.body.revision,revision);results.push(...response.body.sources);offset=response.body.nextOffset;}while(offset!==null);
  const context=await request(connection,'/context');assert.equal(context.status,200);assert.equal(context.body.revision,revision);assert.equal(context.body.sourceCount,results.length);
  const preview=await projects.preview(connection.id),document=await request(connection,'/context.md');
  assert.equal(preview.revision,revision);assert.equal(document.status,200);assert.ok(document.body.includes(revision));assert.ok(preview.markdown.includes(revision));
  assert.equal(preview.markdown.split('## Local Atlas connection')[0],document.body.split('## Local Atlas connection')[0]);
  assert.ok(!preview.markdown.includes(connection.token));assert.ok(document.body.includes(connection.token));
  assert.equal(new Set(results.map(s=>s.type+':'+s.id)).size,results.length);
  return {sources:results,revision,changes:context.body.changes,markdown:document.body};
 }
 const ids=result=>result.sources.map(s=>s.id).sort();
 const allowed=async(connection,item,key='original')=>{assert.equal((await request(connection,'/source?type=artifact&id='+item.id)).status,200);assert.equal((await request(connection,'/file?type=artifact&id='+item.id+'&key='+encodeURIComponent(key))).status,200);};
 const denied=async(connection,item,key='original')=>{assert.equal((await request(connection,'/source?type=artifact&id='+item.id)).status,403);assert.equal((await request(connection,'/file?type=artifact&id='+item.id+'&key='+encodeURIComponent(key))).status,403);};
 t.after(async()=>{await projects.close();await artifacts.settled();await rm(directory,{recursive:true,force:true});});
 return {directory,graphFile,career,reviews,teams,outside,node,artifact,connect,request,sources,ids,allowed,denied,edit,
  get graph(){return graph;},get artifacts(){return artifacts;},get projects(){return projects;},
  async reopen(){await projects.close();await artifacts.settled();graph=await new GraphStore(graphFile).init();artifacts=await new ArtifactStore(join(directory,'Artifacts')).init({resume:false});projects=await new Projects({directory:join(directory,'Projects'),graphId:'fixture',knowledge}).init();projects.bridge.start=async()=>{projects.bridge.url='http://127.0.0.1:12345';};await projects.bridge.start();}
 };
}
const branch=n=>({type:'node',id:n.uuid,descendants:true});

test('saved additions, link removal, Trash, restore and permanent removal update the same live agent connection',async t=>{
 const f=await fixture(t),original=await f.artifact('Original review',[f.reviews]);
 const c=await f.connect([branch(f.career)]),baseline=await f.sources(c);
 assert.deepEqual(baseline.changes,{added:0,removed:0,updated:0});await f.allowed(c,original);
 const added=await f.artifact('New review',[f.teams]);let current=await f.sources(c);
 assert.ok(f.ids(current).includes(added.id));assert.equal(current.changes.added,1);assert.notEqual(current.revision,baseline.revision);await f.allowed(c,added);
 await f.artifacts.update(original.id,{removeNodeIds:[f.reviews.id]});current=await f.sources(c);
 assert.equal(current.changes.removed,1);assert.ok(!current.markdown.includes('Original review'));await f.denied(c,original);
 await f.artifacts.update(original.id,{addNodeIds:[f.reviews.uuid]});await f.allowed(c,original);assert.ok(f.ids(await f.sources(c)).includes(original.id),'UUID and legacy node IDs resolve identically');
 await f.artifacts.remove(original.id);await f.denied(c,original);assert.equal((await f.sources(c)).changes.removed,1);
 await f.artifacts.restore(original.id);await f.allowed(c,original);
 await f.artifacts.remove(original.id);await f.artifacts.purge(original.id);await f.denied(c,original);assert.equal((await f.sources(c)).changes.removed,1);
 assert.equal(f.projects.bridge.tokens.size,1,'live edits do not require re-exporting context');
});

test('moving whole branches, renaming and graph Undo update descendants and paths without rewriting artifacts or project selections',async t=>{
 const f=await fixture(t),nested=await f.artifact('Nested evidence',[f.teams]),c=await f.connect([branch(f.career)]);
 const baseline=await f.sources(c),artifactBytes=await readFile(join(f.artifacts.directory,'index.json')),projectBytes=await readFile(f.projects.store.file);
 await f.graph.move(f.reviews.id,{parent:f.outside.id});let moved=await f.sources(c);
 assert.deepEqual(f.ids(moved),[f.career.uuid]);assert.equal(moved.changes.removed,3);await f.denied(c,nested);
 await f.graph.undo();assert.equal((await f.sources(c)).revision,baseline.revision);await f.allowed(c,nested);
 await f.graph.rename(f.reviews.id,{title:'Performance reviews'});let renamed=await f.sources(c);
 assert.equal(renamed.sources.find(s=>s.id===nested.id).topicPaths[0],'Knowledge › Career › Performance reviews › Team highlights');
 assert.equal(renamed.changes.updated,3);assert.equal(renamed.changes.removed,0);assert.notEqual(renamed.revision,baseline.revision);
 await f.graph.move(f.career.id,{parent:f.outside.id});moved=await f.sources(c);
 assert.deepEqual(f.ids(moved),f.ids(baseline),'the explicitly selected branch follows its stable identity');
 assert.ok(moved.sources.every(s=>s.topicPaths.every(p=>p.startsWith('Knowledge › Outside › Career'))));await f.allowed(c,nested);
 assert.deepEqual(await readFile(join(f.artifacts.directory,'index.json')),artifactBytes);assert.deepEqual(await readFile(f.projects.store.file),projectBytes);
 await assert.rejects(f.graph.move(f.career.id,{parent:f.teams.id}),/descendant/);assert.equal((await f.sources(c)).revision,moved.revision);
});

test('future subtopics follow descendant selection; toggling it and cross-branch moves immediately change access',async t=>{
 const f=await fixture(t),direct=await f.artifact('Direct',[f.career]),nested=await f.artifact('Nested',[f.teams]);
 const c=await f.connect([{...branch(f.career),descendants:false}]);assert.deepEqual(f.ids(await f.sources(c)),[f.career.uuid,direct.id].sort());await f.denied(c,nested);
 const future=await f.node('New subtopic',f.teams),futureFile=await f.artifact('Future artifact',[future]);await f.denied(c,futureFile);
 await f.edit(c.id,{scope:[branch(f.career)]});assert.ok(f.ids(await f.sources(c)).includes(future.uuid));await f.allowed(c,futureFile);
 await f.graph.move(future.id,{parent:f.outside.id});await f.denied(c,futureFile);assert.ok(!f.ids(await f.sources(c)).includes(future.uuid));
 await f.graph.move(future.id,{parent:f.career.id});await f.allowed(c,futureFile);
 await f.edit(c.id,{scope:[{...branch(f.career),descendants:false}]});await f.denied(c,futureFile);await f.allowed(c,direct);
});

test('overlapping branches deduplicate sources and explicit artifacts survive moves while exclusions win',async t=>{
 const f=await fixture(t),shared=await f.artifact('Shared source',[f.career,f.reviews]),nested=await f.artifact('Explicit source',[f.teams]);
 const c=await f.connect([branch(f.career),branch(f.reviews),{type:'artifact',id:nested.id}]);
 assert.equal((await f.sources(c)).sources.filter(s=>s.id===shared.id).length,1);
 await f.artifacts.update(shared.id,{removeNodeIds:[f.reviews.id]});await f.allowed(c,shared);
 await f.graph.move(f.reviews.id,{parent:f.outside.id});await f.allowed(c,nested);
 await f.edit(c.id,{scope:[branch(f.career),{type:'artifact',id:nested.id}]});await f.allowed(c,nested);assert.ok(!f.ids(await f.sources(c)).includes(f.teams.uuid));
 await f.edit(c.id,{excluded:[branch(f.reviews)]});await f.denied(c,nested);
 await f.artifacts.update(shared.id,{addNodeIds:[f.teams.id]});await f.denied(c,shared);assert.ok(!f.ids(await f.sources(c)).includes(shared.id),'an excluded branch wins over another included link');
 await f.graph.archive(f.reviews.id);await f.denied(c,nested);await f.denied(c,shared);assert.ok(!f.ids(await f.sources(c)).includes(nested.id),'archiving an excluded branch must not erase its exclusions');
 await f.graph.restore(f.reviews.id);await f.denied(c,nested);
 await f.graph.move(f.teams.id,{parent:f.career.id});await f.allowed(c,nested);await f.allowed(c,shared);
 await f.graph.move(f.teams.id,{parent:f.reviews.id});await f.denied(c,nested);await f.denied(c,shared);
 await f.edit(c.id,{excluded:[{type:'artifact',id:nested.id}]});await f.denied(c,nested);await f.allowed(c,shared);
});

test('archiving, restoring and undoing newly created subtopics preserve identities and never resurrect unrelated archived children',async t=>{
 const f=await fixture(t),nested=await f.artifact('Archived branch evidence',[f.teams]),c=await f.connect([branch(f.career)]);
 await f.graph.archive(f.teams.id);await f.graph.archive(f.reviews.id);assert.deepEqual(f.ids(await f.sources(c)),[f.career.uuid]);await f.denied(c,nested);
 await f.graph.restore(f.reviews.id);assert.deepEqual(f.ids(await f.sources(c)),[f.career.uuid,f.reviews.uuid].sort());await f.denied(c,nested);
 await f.graph.restore(f.teams.id);await f.allowed(c,nested);
 const created=await f.node('Added then undone',f.teams),a=await f.artifact('Still saved',[created]);await f.allowed(c,a);
 await f.graph.undo();await f.denied(c,a);assert.ok((await f.graph.read()).nodes.find(n=>n.uuid===created.uuid).archivedAt);assert.equal((await f.artifacts.get(a.id)).id,a.id);
 await f.graph.restore(created.id);await f.allowed(c,a);assert.equal((await f.graph.read()).nodes.find(n=>n.id===created.id).uuid,created.uuid);
});

test('summaries and attachments refresh live context, survive reopen, and are denied once the artifact leaves scope',async t=>{
 const f=await fixture(t),a=await f.artifact('Review with supplements',[f.reviews]),c=await f.connect([branch(f.career)]),before=await f.sources(c);
 await f.artifacts.update(a.id,{summary:'Newly verified summary',title:'Renamed review'});
 const updated=await f.sources(c);assert.equal(updated.changes.updated,1);assert.notEqual(updated.revision,before.revision);assert.match(updated.markdown,/Newly verified summary/);
 const supplemented=await f.artifacts.addSupplement(a.id,Readable.from(['Speaker: saved transcript']),{filename:'transcript.txt',mimeType:'text/plain'});await f.artifacts.settled();
 const attachment=supplemented.source.attachments[0],after=await f.sources(c);assert.notEqual(after.revision,updated.revision);assert.doesNotMatch(after.markdown,/transcript.txt/);
 const details=(await f.request(c,'/sources?type=artifact&id='+a.id)).body;
 assert.equal(details.total,1);
 assert.ok(details.sources[0].files.some(file=>file.name==='transcript.txt'));
 assert.doesNotMatch((await f.projects.preview(c.id)).markdown,/transcript.txt/);
 await f.allowed(c,a,attachment.key);
 assert.match((await f.request(c,'/source?type=artifact&id='+a.id)).body.text,/Speaker: saved transcript/);
 const persisted=await f.projects.store.get(c.id);await f.reopen();const reopened=await f.projects.context(c.id);
 assert.equal(reopened.revision,after.revision);assert.deepEqual(reopened.project.scope,persisted.scope);assert.equal(reopened.project.currentSessionId,persisted.currentSessionId);
 assert.equal((await f.request(c,'/sources')).status,401,'old capability does not survive restart');
 const fresh=await f.projects.handoff(c.id);c.token=fresh.markdown.match(/Bearer token: (.+)/)[1];await f.allowed(c,a,attachment.key);
 await f.artifacts.update(a.id,{nodeIds:[]});await f.denied(c,a,attachment.key);assert.ok(!(await f.sources(c)).markdown.includes('transcript.txt'));
});

test('deleting a supplement updates live context and revokes only that file from the connected agent',async t=>{
 const f=await fixture(t),a=await f.artifact('Episode',[f.reviews]),c=await f.connect([branch(f.career)]);
 const item=await f.artifacts.addSupplement(a.id,Readable.from(['Removed transcript evidence']),{filename:'transcript.txt',mimeType:'text/plain'});await f.artifacts.settled();
 const file=item.source.attachments[0],before=await f.sources(c);await f.allowed(c,a,file.key);
 await f.artifacts.removeSupplement(a.id,file.key);await f.artifacts.settled();
 const after=await f.sources(c);assert.notEqual(after.revision,before.revision);assert.doesNotMatch(after.markdown,/transcript.txt/);await f.allowed(c,a);
 assert.notEqual((await f.request(c,'/file?type=artifact&id='+a.id+'&key='+file.key)).status,200);
 assert.doesNotMatch((await f.request(c,'/source?type=artifact&id='+a.id)).body.text,/Removed transcript evidence/);
 assert.equal((await f.projects.store.get(c.id)).currentSessionId,(await f.projects.context(c.id)).project.currentSessionId);
});

test('unsaved inbox drafts, out-of-scope sources and a different graph cannot leak through discovery or reads',async t=>{
 const f=await fixture(t),saved=await f.artifact('Saved source',[f.reviews]),outside=await f.artifact('Unrelated source',[f.outside]);
 const draftStore=await new ArtifactStore(join(f.directory,'Inbox','Drafts')).init({resume:false});
 const draft=await draftStore.text({title:'Unsaved draft',text:'Private pending evidence',nodeIds:[f.reviews.id]});
 const legacy=await f.artifacts.put(Readable.from(['Legacy pending evidence']),{title:'Legacy pending',nodeIds:[f.reviews.id]},{mimeType:'text/plain',stageInbox:true});
 const otherStore=await new ArtifactStore(join(f.directory,'OtherGraph','Artifacts')).init({resume:false});const other=await otherStore.text({title:'Foreign graph',text:'Foreign evidence',nodeIds:[f.reviews.id]});
 const c=await f.connect([branch(f.career)]),current=await f.sources(c);await f.allowed(c,saved);
 for(const a of [outside,draft,legacy,other]){assert.ok(!f.ids(current).includes(a.id));await f.denied(c,a);}
 await f.artifacts.copyFrom(draftStore,draft.id,a=>({...a,inboxState:'kept'}));await f.allowed(c,draft);assert.ok(f.ids(await f.sources(c)).includes(draft.id));
 await f.artifacts.keepInbox(legacy.id);await f.allowed(c,legacy);
});

test('agent pagination visits every selected source once and revisions ignore graph-only placement changes',async t=>{
 const f=await fixture(t),items=await Promise.all(Array.from({length:37},(_,i)=>f.artifact('Evidence '+String(i).padStart(2,'0'),[f.reviews])));
 const c=await f.connect([branch(f.career)]),before=await f.sources(c);assert.equal(before.sources.length,40);assert.ok(items.every(a=>f.ids(before).includes(a.id)));
 await f.graph.relayout();assert.equal((await f.sources(c)).revision,before.revision);
 await f.artifacts.update(items[35].id,{summary:'A distinctive finding beyond the first page'});const changed=await f.sources(c);assert.equal(changed.changes.updated,1);assert.notEqual(changed.revision,before.revision);
 const search=await f.request(c,'/sources?q=distinctive');assert.equal(search.body.total,1);assert.equal(search.body.sources[0].id,items[35].id);
});

test('text artifacts and supplemental writing follow live project scope and revisions',async t=>{
 const f=await fixture(t),c=await f.connect([branch(f.reviews)]);
 const note=await f.artifacts.text({text:'## Idea\n\n**First** draft',title:'Draft ideas',format:'markdown',authoredByUser:true,autoSummary:false,nodeIds:[f.teams.id]});
 const first=await f.sources(c);
 assert.equal(first.sources.filter(s=>s.id===note.id).length,1);
 const read=async()=> (await f.request(c,'/source?type=artifact&id='+note.id)).body.text;
 assert.match(await read(),/\*\*First\*\*/);
 const updated=await f.artifacts.reviseText(note.id,{baseVersion:note.id,baseTitle:note.title,title:note.title,text:'Second draft'});
 await f.artifacts.settled();
 const attached=await f.artifacts.addSupplement(note.id,Readable.from(['Extra **evidence**']),{filename:'Ideas.md',mimeType:'text/markdown',editableText:true});
 const key=attached.source.attachments[0].key;
 await f.artifacts.settled();
 assert.notEqual(first.revision,(await f.sources(c)).revision);
 assert.match(await read(),/Second draft[\s\S]*Extra \*\*evidence\*\*/);
 assert.equal((await f.request(c,'/file?type=artifact&id='+note.id+'&key='+key)).body,'Extra **evidence**');
 assert.equal((await f.sources(c)).sources.filter(s=>s.type==='artifact').length,1);
 await f.edit(c.id,{excluded:[{type:'artifact',id:note.id}]});await f.denied(c,updated,key);
});

test('maintenance deduplicates resolved project sources and preview mirrors the compact agent handoff',async t=>{
 const f=await fixture(t),a=await f.artifact('Cache test',[f.reviews]),outside=await f.artifact('Other',[f.outside]);
 await f.artifacts.update(a.id,{summary:'A long and detailed evaluation of latency.'});
 const first=await f.connect([branch(f.career)]);
 await f.connect([{type:'artifact',id:a.id},{type:'artifact',id:outside.id}],[{type:'artifact',id:outside.id}]);
 assert.deepEqual([...(await f.projects.scopedArtifactIds())],[a.id]);
 const candidates=(await f.artifacts.all()).map(({id,nodeIds})=>({id,nodeIds}));
 assert.deepEqual([...(await f.projects.scopedArtifactIds(candidates))],[a.id]);
 const before=await f.sources(first);
 await f.artifacts.commit(items=>{items[a.id].shortSummary='Reuse lowers latency.';});
 const after=await f.sources(first);
 assert.equal(after.revision,before.revision);
 assert.match(after.markdown,/Reuse lowers latency/);
 assert.doesNotMatch(after.markdown,/long and detailed/);
 const preview=await f.projects.preview(first.id);
 assert.match(preview.markdown,/Reuse lowers latency/);
 assert.doesNotMatch(preview.markdown,/long and detailed/);
 assert.match(after.sources.find(s=>s.id===a.id).summary,/long and detailed/);
});
