import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,readdir} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createLibrary} from './location.mjs';import {addGraph,listGraphs} from './catalog.mjs';import {atlasPaths} from '../../lib/storage-paths.mjs';import {exportLibrary,importLibrary} from './transfer.mjs';import {planGraphImport,updateLibrary} from './update.mjs';import {acquireWriterLock} from './writer-lock.mjs';
async function fixture(fn){const root=await mkdtemp(join(tmpdir(),'atlas-update-'));try{await fn(root);}finally{await rm(root,{recursive:true,force:true});}}
const paths=location=>atlasPaths('',{config:{dataRoot:location.path}});
test('repeated import replaces same UUID only, preserves other graphs, and produces recoverable backups',()=>fixture(async root=>{
 const {location:source}=await createLibrary(root,'AI'),src=await paths(source),first=join(root,'first.atlas-library');
 await exportLibrary({location:source,graphIds:[src.graphId],destination:first});
 const {location:destination}=await importLibrary({file:first,parent:root}),old=await paths(destination),oldGraph=await readFile(old.graph);
 const other=await addGraph(destination,'Golf'),otherPaths=await atlasPaths('',{config:{dataRoot:destination.path},graphId:other.id}),otherGraph=await readFile(otherPaths.graph);
 const registry=JSON.parse(await readFile(join(source.path,'atlas.json'),'utf8'));registry.graphs[0].name='Renamed AI';await writeFile(join(source.path,'atlas.json'),JSON.stringify(registry));
 const graph=JSON.parse(await readFile(src.graph,'utf8'));graph.nodes[0].title='Updated knowledge';graph.revision++;await writeFile(src.graph,JSON.stringify(graph));
 await mkdir(join(src.graphRoot,'Workspace'));await writeFile(src.workspace,JSON.stringify({schema:1,revision:3,value:{'atlas:graph-read-only':'true'}}));
 const second=join(root,'second.atlas-library');await exportLibrary({location:source,graphIds:[src.graphId],destination:second});
 const plan=await planGraphImport(destination,second);assert.equal(plan.graphs[0].action,'update');assert.equal(plan.graphs[0].localName,'AI');
 const result=await updateLibrary({location:destination,file:second,expectedFingerprint:plan.fingerprint});assert.equal(result.updated,1);assert.equal(result.added,0);assert.ok(result.backup);
 const next=await paths(destination);assert.equal(next.graphId,old.graphId);assert.notEqual(next.graphRoot,old.graphRoot);assert.deepEqual(await readFile(next.graph),await readFile(src.graph));assert.deepEqual(await readFile(next.workspace),await readFile(src.workspace));assert.deepEqual(await readFile(otherPaths.graph),otherGraph);
 const restored=await importLibrary({file:result.backup,parent:root});assert.deepEqual(await readFile((await paths(restored.location)).graph),oldGraph);
 const again=await updateLibrary({location:destination,file:second});assert.notEqual(again.backup,result.backup);assert.equal((await listGraphs(destination)).graphs.length,2);
}));
test('new graphs are added by UUID even with the same name; corrupt files and busy graphs cannot change registry',()=>fixture(async root=>{
 const {location:destination}=await createLibrary(root,'AI');const original=await paths(destination),before=await readFile(join(destination.path,'atlas.json'));
 const own=join(root,'own.atlas-library');await exportLibrary({location:destination,graphIds:[original.graphId],destination:own});
 const directories=await readdir(join(destination.path,'Graphs')),graphBefore=await readFile(original.graph);
 await assert.rejects(updateLibrary({location:destination,file:own},{publish:async()=>{throw Error('Fixture disk failure');}}),/disk failure/);
 assert.deepEqual(await readFile(join(destination.path,'atlas.json')),before);assert.deepEqual(await readFile(original.graph),graphBefore);assert.deepEqual(await readdir(join(destination.path,'Graphs')),directories);
 const unlock=await acquireWriterLock(original);try{await assert.rejects(updateLibrary({location:destination,file:own}),/already open/);}finally{await unlock();}assert.deepEqual(await readFile(join(destination.path,'atlas.json')),before);
 await assert.rejects(updateLibrary({location:destination,file:own,expectedFingerprint:'changed'}),/changed since confirmation/);assert.deepEqual(await readFile(join(destination.path,'atlas.json')),before);
 const bad=join(root,'bad.atlas-library');await writeFile(bad,'bad');await assert.rejects(updateLibrary({location:destination,file:bad}));assert.deepEqual(await readFile(join(destination.path,'atlas.json')),before);
 const different=await addGraph(destination,'AI'),all=await listGraphs(destination);assert.equal(all.graphs.length,2);
 const incoming=join(root,'different.atlas-library');await exportLibrary({location:destination,graphIds:[different.id],destination:incoming});
 const parent=join(root,'other-computer');await mkdir(parent);const {location:receiving}=await createLibrary(parent,'AI');
 const result=await updateLibrary({location:receiving,file:incoming});assert.equal(result.updated,0);assert.equal(result.added,1);assert.equal(result.backup,null);assert.equal((await listGraphs(receiving)).graphs.length,2);
}));
