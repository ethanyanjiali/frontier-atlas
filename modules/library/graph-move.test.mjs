import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile,rename,mkdir,access} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {createLibrary} from './location.mjs';
import {addGraph} from './catalog.mjs';
import {atlasPaths} from '../../lib/storage-paths.mjs';
import {ProjectStore} from '../projects/store.mjs';
import {Ledger} from '../memory/store.mjs';
import {planMemoryMove} from '../memory/transfer.mjs';
import {transferProjects,planProjectMove} from '../projects/transfer.mjs';
import {ArtifactStore} from '../artifacts/store.mjs';
import {graphMove} from './graph-move.mjs';
import {acquireWriterLock} from './writer-lock.mjs';

async function setup(t){
 const temp=await mkdtemp(join(tmpdir(),'atlas-move-'));
 t.after(()=>rm(temp,{recursive:true,force:true}));
 const config=join(temp,'config');
 const {location}=await createLibrary(temp,'AI');
 const paths=graphId=>atlasPaths('',{config:{dataRoot:location.path},graphId});
 const from=await paths(),to=await paths((await addGraph(location,'Life')).id);
 const ai=await new ProjectStore(from.projects).init();
 const project=await ai.create({name:'Game'},p=>{
  p.scope=[{type:'node',id:'old-topic'}];p.excluded=[{type:'artifact',id:'old-artifact'}];
  p.sessions=[{client:'codex',label:'Agent',id:'active',reference:'thread'}];p.currentSessionId='active';
  p.memory={key:randomUUID()};
 });
 await writeFile(join(from.projects,'conversation-'+project.id+'-'+project.memory.key+'.json'),JSON.stringify({project:project.id,messages:[]}));
 const ledger=(paths,local=false)=>new Ledger({graphId:paths.graphId,directory:local?join(config,'dreaming',paths.libraryId,paths.graphId):join(paths.graphRoot,'Memory'),canWrite:async()=>true});
 await ledger(from).change(project.id,null,d=>{d.revisions=[{id:randomUUID(),parent:null,claims:[{text:'Retain this'}]}];});
 await ledger(from,true).change(project.id,null,d=>{d.schedule={flow:true,mode:'scheduled',from:{bytes:124}};});
 const request={kind:'project',projectId:project.id,source:from.graphId,destination:to.graphId};
 const move=(action,options={},publish)=>graphMove({location,config,input:{...request,action,...options},projects:transferProjects,planProject:planProjectMove,planMemory:planMemoryMove,publish});
 return {from,to,project,move,ledger};
}
test('project transfer keeps identity, archive, ledger and schedule but no linked sources',async t=>{
 const {from,to,move,ledger,project}=await setup(t);
 const old=await readFile(from.graph);
 const {key,memory}=await move('preview');
 assert.equal(memory.claims,1);assert.equal(memory.scheduled,true);
 assert.equal((await transferProjects(from)).length,1);
 await assert.rejects(move('apply',{key:'stale'}),/Preview/);
 const release=await acquireWriterLock(from);
 try{await assert.rejects(move('apply',{key}),/already open/);}finally{await release();}
 const {backup}=await move('apply',{key});
 await access(join(backup,'files.json'));
 const [after]=await transferProjects(to);
 assert.equal(after.id,project.id);assert.equal(after.sessions[0].reference,'thread');
 assert.deepEqual(after.scope,[]);assert.deepEqual(after.excluded,[]);
 assert.deepEqual(await transferProjects(from),[]);
 await access(join(to.projects,'conversation-'+project.id+'-'+project.memory.key+'.json'));
 assert.deepEqual(await readFile(from.graph),old);
 assert.equal((await ledger(to).read(project.id)).revisions[0].claims[0].text,'Retain this');
 assert.equal((await ledger(to,true).read(project.id)).schedule.from.bytes,124);
 assert.equal((await ledger(from,true).read(project.id)).version,null);
});
test('late publication failure restores original project, memory and graph schedules',async t=>{
 const {from,to,move,ledger,project}=await setup(t);
 const {key}=await move('preview');
 await assert.rejects(move('apply',{key},async(a,b)=>{
  if(b===join(from.projects,'projects.json'))throw Error('simulated write failure');
  await rename(a,b);
 }),/simulated/);
 assert.equal((await transferProjects(from))[0].id,project.id);
 assert.equal((await ledger(from,true).read(project.id)).schedule.from.bytes,124);
 assert.equal((await ledger(to).read(project.id)).version,null);
 assert.deepEqual(await transferProjects(to),[]);
});
test('topic transfer verifies originals, preserves hierarchy and links and leaves projects alone',async t=>{
 const {from,to,move}=await setup(t);
 const graph=JSON.parse(await readFile(from.graph));
 for(const [id,parent] of [['city','world'],['food','city']])graph.nodes.push({id,title:id,parent,uuid:randomUUID(),x:10,y:20});
 await writeFile(from.graph,JSON.stringify(graph));
 const store=await new ArtifactStore(from.artifacts).init();
 const a=await store.text({text:'Evidence',title:'Title',nodeIds:['food'],read:true,autoSummary:false});
 const input={kind:'items',projectId:null,nodes:['city'],archive:true};
 const {key,nodes,artifacts}=await move('preview',input);
 assert.equal(nodes.length,2);assert.equal(artifacts.length,1);
 await writeFile(store.objectPath(a.id),'tampered');
 await assert.rejects(move('apply',{...input,key}),/verification/);
 assert.equal(JSON.parse(await readFile(to.graph)).nodes.length,1);
 await writeFile(store.objectPath(a.id),'Evidence');
 await move('apply',{...input,key});
 const saved=await new ArtifactStore(to.artifacts).init({resume:false});
 assert.equal((await saved.get(a.id)).read,true);
 assert.deepEqual((await saved.get(a.id)).nodeIds,['food']);
 assert.equal(await readFile(saved.objectPath(a.id),'utf8'),'Evidence');
 assert.equal(JSON.parse(await readFile(to.graph)).nodes.find(n=>n.id==='food').parent,'city');
 assert.equal((await transferProjects(from)).length,1);
 assert.ok(JSON.parse(await readFile(from.graph)).nodes.find(n=>n.id==='city').archivedAt);
});
test('copying an individual artifact preserves original and never grants project access',async t=>{
 const {from,to,move}=await setup(t);
 const store=await new ArtifactStore(from.artifacts).init();
 const record=await store.text({text:'Standalone',title:'Standalone',nodeIds:['world'],autoSummary:false});
 const input={kind:'items',projectId:null,artifacts:[record.id]};
 const {key}=await move('preview',input);
 await move('apply',{...input,key});
 const copy=await new ArtifactStore(to.artifacts).init({resume:false});
 assert.deepEqual((await copy.get(record.id)).nodeIds,[]);
 const original=await new ArtifactStore(from.artifacts).init({resume:false});
 assert.deepEqual((await original.get(record.id)).nodeIds,['world']);
 assert.equal((await transferProjects(to)).length,0);
 await assert.rejects(move('preview',input),/already exists/);
});
