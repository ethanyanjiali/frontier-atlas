import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ArtifactStore} from './store.mjs';
import {relocateArtifacts} from './relocate.mjs';
import {artifactDirectory} from '../../lib/storage-paths.mjs';
test('relocation preserves IDs, original bytes and unrelated destination documents; source remains intact',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-relocate-'));try{
 const source=join(dir,'old'),target=join(dir,'Atlas','Artifacts'),store=await new ArtifactStore(source).init(),item=await store.text({title:'Evidence',text:'original source',nodeIds:['node-id']});
 await mkdir(target,{recursive:true});await writeFile(join(target,'my.pdf'),'existing file');const before=await readFile(join(source,'index.json'));
 assert.equal((await relocateArtifacts(source,target)).artifacts,1);assert.deepEqual(await readFile(join(target,'index.json')),before);assert.deepEqual(await readFile(join(source,'index.json')),before);assert.deepEqual(await readFile(join(target,'objects',item.id)),await readFile(store.objectPath(item.id)));assert.equal(await readFile(join(target,'my.pdf'),'utf8'),'existing file');
 const reopened=await new ArtifactStore(target).init();assert.deepEqual((await reopened.get(item.id)).nodeIds,['node-id']);await assert.rejects(relocateArtifacts(source,target),/already has/);
 assert.equal(await artifactDirectory(dir),join(dir,'artifacts'));await writeFile(join(dir,'storage.json'),JSON.stringify({artifacts:target}));assert.equal(await artifactDirectory(dir),target);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('corrupt content cannot activate a destination index',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-relocate-'));try{const store=await new ArtifactStore(join(dir,'old')).init(),item=await store.text({text:'source'});await writeFile(store.objectPath(item.id),'corrupt');await assert.rejects(relocateArtifacts(store.directory,join(dir,'new')),/integrity/);await assert.rejects(readFile(join(dir,'new','index.json')),e=>e.code==='ENOENT');}finally{await rm(dir,{recursive:true,force:true});}
});
