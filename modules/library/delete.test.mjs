import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile,mkdir,symlink} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createLibrary} from './location.mjs';import {addGraph,listGraphs} from './catalog.mjs';import {deleteGraph} from './delete.mjs';import {atlasPaths} from '../../lib/storage-paths.mjs';import {acquireWriterLock} from './writer-lock.mjs';
test('deletion removes graph files and owned intake only, repairs default and preserves sibling bytes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-delete-'));try{
 const {location}=await createLibrary(dir,'AI'),old=await atlasPaths('',{config:{dataRoot:location.path}}),golf=await addGraph(location,'Golf');
 const other=await atlasPaths('',{config:{dataRoot:location.path},graphId:golf.id}),before=await readFile(other.graph);
 await mkdir(old.artifacts);await writeFile(join(old.artifacts,'private.pdf'),'saved source');
 const intake=join(location.path,'Inbox','Old-name--'+old.graphId.slice(0,8));await mkdir(intake,{recursive:true});await writeFile(join(intake,'one.txt'),'url');
 const outside=join(dir,'external');await mkdir(outside);await writeFile(join(outside,'keep'),'unchanged');
 const result=await deleteGraph(location,old.graphId);assert.equal(result.nextGraphId,golf.id);assert.deepEqual(result.cleanupPending,[]);
 await assert.rejects(readFile(old.graph),{code:'ENOENT'});await assert.rejects(readFile(join(intake,'one.txt')),{code:'ENOENT'});assert.deepEqual(await readFile(other.graph),before);assert.equal(await readFile(join(outside,'keep'),'utf8'),'unchanged');assert.equal((await listGraphs(location)).graphs.length,1);
 await assert.rejects(deleteGraph(location,golf.id),/last graph/);assert.deepEqual(await readFile(other.graph),before);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('deletion rejects active writers and graph aliases without modifying registry',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-delete-lock-'));let release;try{
 const {location}=await createLibrary(dir,'AI');await addGraph(location,'Golf');const paths=await atlasPaths('',{config:{dataRoot:location.path}}),manifest=await readFile(join(location.path,'atlas.json'));release=await acquireWriterLock(paths);
 await assert.rejects(deleteGraph(location,paths.graphId),{code:'ATLAS_LIBRARY_IN_USE'});assert.deepEqual(await readFile(join(location.path,'atlas.json')),manifest);await release();release=null;
 const outside=join(dir,'outside');await mkdir(outside);await writeFile(join(outside,'graph.json'),await readFile(paths.graph));await rm(paths.graphRoot,{recursive:true});await symlink(outside,paths.graphRoot);
 await assert.rejects(deleteGraph(location,paths.graphId),/aliased/);assert.deepEqual(await readFile(join(location.path,'atlas.json')),manifest);assert.ok(await readFile(join(outside,'graph.json')));
 }finally{await release?.();await rm(dir,{recursive:true,force:true});}
});
