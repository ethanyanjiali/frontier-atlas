import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createLibrary} from './location.mjs';import {listGraphs,addGraph,registeredGraphs} from './catalog.mjs';import {atlasPaths} from '../../lib/storage-paths.mjs';
test('new graph has independent identity and stores, preserves existing library bytes and default',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'atlas-catalog-'));
 try{
  const {location}=await createLibrary(temp,'AI'),before=await listGraphs(location),ai=await atlasPaths('',{config:{dataRoot:location.path}}),graphBytes=await readFile(ai.graph);
  const added=await addGraph(location,'Golf'),golf=await atlasPaths('',{config:{dataRoot:location.path},graphId:added.id});
  assert.notEqual(golf.graphId,ai.graphId);assert.equal((await listGraphs(location)).currentGraphId,before.currentGraphId);
  for(const key of ['graph','artifacts','discussions','understanding','layout','workspace'])assert.notEqual(golf[key],ai[key]);
  assert.equal(JSON.parse(await readFile(golf.graph)).nodes[0].title,'Golf');assert.deepEqual(await readFile(ai.graph),graphBytes);
  await writeFile(join(golf.artifacts,'index.json'),'GOLF ONLY');await assert.rejects(readFile(join(ai.artifacts,'index.json')),/ENOENT/);
  assert.equal((await listGraphs(location,added.id)).graphs.length,2);
  await assert.rejects(listGraphs(location,'missing'),/does not exist/);
  const manifest=await readFile(join(location.path,'atlas.json'));await assert.rejects(addGraph(location,'  '),/graph name/);assert.deepEqual(await readFile(join(location.path,'atlas.json')),manifest);
  const duplicate=await addGraph(location,'Golf');assert.notEqual(duplicate.id,added.id);
 }finally{await rm(temp,{recursive:true,force:true});}
});

test('central-node rename repairs stale catalog labels without moving graph storage, and Undo restores labels',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'atlas-rename-'));
 try{
  const {GraphStore}=await import('../../store.mjs');const {defaultIcon}=await import('../../dist/graph-icons.js');
  const {location}=await createLibrary(temp,'My knowledge'),paths=await atlasPaths('',{config:{dataRoot:location.path}}),before=JSON.parse(await readFile(join(location.path,'atlas.json'))),store=await new GraphStore(paths.graph).init();
  const original=await store.read();await store.rename('world',{title:'Technology'});
  assert.equal((await registeredGraphs(location)).graphs[0].name,before.graphs[0].name);
  const catalog=await listGraphs(location);assert.equal(catalog.graphs[0].name,'Technology');assert.equal(defaultIcon(catalog.graphs[0].name),'chip');assert.equal((await store.read()).nodes[0].icon,'chip');
  const saved=JSON.parse(await readFile(join(location.path,'atlas.json')));assert.equal(saved.graphs[0].name,'Technology');assert.equal(saved.graphs[0].directory,before.graphs[0].directory);assert.equal(saved.graphs[0].id,before.graphs[0].id);assert.equal(saved.libraryId,before.libraryId);
  assert.equal((await atlasPaths('',{config:{dataRoot:location.path}})).graph,paths.graph);
  await store.undo();assert.equal((await listGraphs(location)).graphs[0].name,'My knowledge');assert.deepEqual((await store.read()).nodes,original.nodes);
  await store.rename('world',{title:'Economy'});const restarted=await listGraphs(location);assert.equal(restarted.graphs[0].name,'Economy');assert.equal(defaultIcon(restarted.graphs[0].name),'economy');
 }finally{await rm(temp,{recursive:true,force:true});}
});

test('intake catalog chooses a writable graph and fails closed for unreadable policy without starting a backend',async()=>{
 const {intakeCatalog}=await import('./intake-catalog.mjs'),{mkdir}=await import('node:fs/promises'),{dirname}=await import('node:path');const root=await mkdtemp(join(tmpdir(),'atlas-intake-catalog-'));
 try{const {location}=await createLibrary(root,'Example'),first=await listGraphs(location),second=await addGraph(location,'Other'),paths=await atlasPaths('',{config:{dataRoot:location.path},graphId:second.id});await mkdir(dirname(paths.workspace),{recursive:true});await writeFile(paths.workspace,JSON.stringify({schema:1,revision:1,value:{'atlas:graph-read-only':'true'}}));
 const before=await readFile(join(location.path,'atlas.json'));let result=await intakeCatalog(location,second.id);assert.equal(result.default_graph,first.currentGraphId);assert.equal(result.graphs.find(g=>g.id===second.id).readOnly,true);await writeFile(paths.workspace,'bad JSON');result=await intakeCatalog(location,second.id);assert.equal(result.graphs.find(g=>g.id===second.id).readOnly,true);assert.deepEqual(await readFile(join(location.path,'atlas.json')),before);
 }finally{await rm(root,{recursive:true,force:true});}
});
