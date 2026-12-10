import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {GraphStore} from '../../store.mjs';
import {seedNodes} from '../../seed.mjs';
import {UUID} from './identity.mjs';
import {ArtifactStore} from '../artifacts/store.mjs';
import {DiscussionStore} from '../discussions/store.mjs';

test('legacy graph migration assigns stable UUIDs to EVERY node and Undo snapshot without rewriting links or discussions',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'atlas-uuid-'));try{
    const file=join(dir,'graph.json'),legacy={schema:1,revision:4,nodes:structuredClone(seedNodes),history:[{nodes:structuredClone(seedNodes)}]},original=JSON.stringify(legacy);
    await writeFile(file,original);
    const artifacts=await new ArtifactStore(join(dir,'artifacts')).init();await artifacts.text({title:'Source',text:'Preserved evidence',nodeIds:['infra']});
    const discussions=await new DiscussionStore(join(dir,'discussions.json')).init();const thread=await discussions.create({type:'node',id:'infra'},'Discussion');
    const artifactBefore=await readFile(join(dir,'artifacts/index.json'),'utf8'),threadBefore=await readFile(join(dir,'discussions.json'),'utf8');
    let store=await new GraphStore(file).init();const graph=await store.read(),uuids=new Map(graph.nodes.map(n=>[n.id,n.uuid]));
    assert.ok(graph.nodes.every(n=>UUID.test(n.uuid)));assert.equal(new Set(uuids.values()).size,graph.nodes.length);
    assert.ok(UUID.test(uuids.get('world')),'central AI/root has a UUID');assert.ok(graph.nodes.filter(n=>n.parent==='world').every(n=>UUID.test(n.uuid)),'every top-level category has a UUID');
    assert.deepEqual(graph.nodes.map(n=>[n.id,n.parent]),legacy.nodes.map(n=>[n.id,n.parent]));assert.equal(graph.revision,4);
    assert.equal(await readFile(file+'.before-url-uuids.bak','utf8'),original);
    await store.rename('world',{title:'Renamed AI'});await store.rename('infra',{title:'Infrastructure'});await store.move('infra',{parent:'product'});await store.undo();await store.undo();await store.undo();await store.undo();
    const created=(await store.add({parent:'world',title:'Another category'})).node;assert.ok(UUID.test(created.uuid));
    store=await new GraphStore(file).init();for(const n of (await store.read()).nodes)if(uuids.has(n.id))assert.equal(n.uuid,uuids.get(n.id));
    const saved=JSON.parse(await readFile(file,'utf8'));assert.ok(saved.history.every(h=>h.nodes.every(n=>n.uuid===uuids.get(n.id)||n.id===created.id)));
    assert.equal(await readFile(join(dir,'artifacts/index.json'),'utf8'),artifactBefore);assert.equal(await readFile(join(dir,'discussions.json'),'utf8'),threadBefore);assert.equal((await discussions.get(thread.id)).owner.id,'infra');
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('invalid or conflicting UUID identities are rejected without replacing saved data',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'atlas-uuid-invalid-'));try{
    const file=join(dir,'graph.json'),data={schema:1,revision:1,nodes:structuredClone(seedNodes)};data.nodes[0].uuid='not-a-uuid';const bytes=JSON.stringify(data);await writeFile(file,bytes);
    await assert.rejects(new GraphStore(file).init(),/invalid/i);assert.equal(await readFile(file,'utf8'),bytes);
  }finally{await rm(dir,{recursive:true,force:true});}
});
