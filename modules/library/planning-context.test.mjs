import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,readFile,mkdir} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {createLibrary} from './location.mjs';import {addGraph} from './catalog.mjs';import {atlasPaths} from '../../lib/storage-paths.mjs';import {planningContext,planningSources} from './planning-context.mjs';
test('source resolver refuses sibling graphs even when caller knows a valid topic UUID',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'planning-context-'));t.after(()=>rm(dir,{recursive:true,force:true}));const {location}=await createLibrary(dir,'AI'),other=await addGraph(location,'Life');
 const paths=await atlasPaths('',{config:{dataRoot:location.path}}),life=await atlasPaths('',{graphId:other.id,config:{dataRoot:location.path}}),topic=JSON.parse(await readFile(life.graph,'utf8')).nodes[0];
 const read=planningContext({paths});await assert.rejects(read({graphId:other.id,type:'node',id:topic.uuid}),e=>e.status===403);
 const own=JSON.parse(await readFile(paths.graph,'utf8')).nodes[0];const source=await read({graphId:paths.graphId,type:'node',id:own.uuid});assert.equal(source.title,'AI');assert.equal(source.id,own.uuid);const found=await planningSources({paths})('AI');assert.ok(found.every(s=>s.graphId===paths.graphId));assert.equal(found[0].id,own.uuid);assert.deepEqual(await planningSources({paths})('Life'),[]);
});

test('mention discovery excludes pending and deleted artifacts, includes kept records, and tolerates an unavailable artifact index',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'planning-mentions-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const graph=join(dir,'graph.json'),artifacts=join(dir,'Artifacts');await mkdir(artifacts);await writeFile(graph,JSON.stringify({nodes:[{id:'active',title:'Visible topic'},{id:'archived',title:'Archived topic',archivedAt:'2026-11-26T00:00:00Z'}]}));
 const stamp='2026-11-26T00:00:00Z',items={};
 for(const [i,state]of ['pending','kept','deleted'].entries()){const id=`00000000-0000-4000-8000-00000000000${i}`;items[id]={id,title:state,size:0,sha256:'a'.repeat(64),filename:'source.txt',mimeType:'text/plain',tags:[],nodeIds:[],source:{type:'text'},createdAt:stamp,updatedAt:stamp,...(state==='deleted'?{deletedAt:stamp}:{inboxState:state})};}
 await writeFile(join(artifacts,'index.json'),JSON.stringify({schema:1,revision:0,artifacts:items}));
 const search=planningSources({paths:{graph,artifacts,graphId:'fixture'}});assert.deepEqual((await search('')).map(s=>s.title).sort(),['Visible topic','kept']);
 await rm(join(artifacts,'index.json'));assert.deepEqual((await search('topic')).map(s=>s.id),['active']);
});
test('recent artifact discovery uses capture time, searches title and summary, and stays metadata-only',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'planning-recent-'));t.after(()=>rm(dir,{recursive:true,force:true}));const graph=join(dir,'graph.json'),artifacts=join(dir,'Artifacts');await mkdir(artifacts);await writeFile(graph,JSON.stringify({nodes:[{id:'n',title:'Review topic'}]}));
 const items={};for(let i=0;i<35;i++){const id=`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`;items[id]={id,title:'Review '+i,summary:'Team highlights',size:0,sha256:'a'.repeat(64),filename:'source.txt',mimeType:'text/plain',tags:[],nodeIds:[],source:{type:'text'},createdAt:new Date(Date.UTC(2026,10,1+i)).toISOString(),updatedAt:'2026-12-31T00:00:00Z'};}
 await writeFile(join(artifacts,'index.json'),JSON.stringify({schema:1,revision:0,artifacts:items}));const search=planningSources({paths:{graph,artifacts,graphId:'g'}});
 const recent=await search('',{type:'artifact',sort:'recent'});assert.equal(recent.length,30);assert.equal(recent[0].title,'Review 34');assert.ok(recent.every(r=>r.type==='artifact'&&r.graphId==='g'&&!r.text&&!r.source));assert.equal((await search('review highlights',{type:'artifact',sort:'recent'}))[0].title,'Review 34');assert.deepEqual(await search('missing',{type:'artifact'}),[]);
});

test('planning reads every part of a long saved artifact and exposes supplementary filenames',async t=>{
 const {ArtifactStore}=await import('../artifacts/store.mjs'),dir=await mkdtemp(join(tmpdir(),'planning-full-read-'));t.after(()=>rm(dir,{recursive:true,force:true}));const artifacts=join(dir,'Artifacts'),store=await new ArtifactStore(artifacts).init();
 const text='Sentence with evidence.\n'.repeat(6000),a=await store.text({title:'Long source',text,nodeIds:[]}),read=planningContext({paths:{graphId:'g',artifacts}});let ref={graphId:'g',type:'artifact',id:a.id},combined='';
 do{const part=await read(ref);assert.equal(part.files[0].key,'original');combined+=part.text;ref=part.continuation;}while(ref);assert.equal(combined,text);
 await assert.rejects(read({graphId:'g',type:'artifact',id:a.id,offset:-1}),/offset/);await assert.rejects(read({graphId:'g',type:'artifact',id:a.id,fileKey:'unknown'}),/not found/);
});
