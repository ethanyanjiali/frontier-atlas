import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {GraphStore,activeNodes} from './store.mjs';
import {seedNodes} from './seed.mjs';

test('Economy, edits, and reversible subtree archives survive reopening the data file',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'atlas-test-')),file=join(folder,'graph.json');
  try{
    let store=await new GraphStore(file).init();
    assert.deepEqual((await store.read()).nodes.filter(n=>n.parent==='economy').map(n=>n.title),['Employment','Inflation','Productivity']);
    const {node:parent}=await store.add({title:'Economics of AI',parent:'world'});
    const {node:child}=await store.add({title:'Original name',parent:parent.id});
    await store.rename(child.id,{title:'Renamed topic'});
    await store.archive(parent.id);
    store=await new GraphStore(file).init();
    let data=await store.read();
    assert.equal(data.nodes.find(n=>n.id===child.id).title,'Renamed topic');
    assert.equal(data.nodes.length,27);
    assert.ok(!activeNodes(data.nodes).some(n=>n.id===child.id));
    await assert.rejects(store.add({parent:child.id,title:'Hidden child'}),/Restore/);
    await store.restore(parent.id);
    data=await (await new GraphStore(file).init()).read();
    assert.ok(activeNodes(data.nodes).some(n=>n.id===child.id));
    await store.archive(child.id);await store.archive(parent.id);await store.restore(parent.id);
    assert.ok(!activeNodes((await store.read()).nodes).some(n=>n.id===child.id));
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('parallel edits are retained; invalid changes do not alter disk',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'atlas-test-')),file=join(folder,'graph.json');
  try{
    const store=await new GraphStore(file).init();
    await Promise.all(Array.from({length:15},(_,i)=>store.add({title:'Topic '+i,parent:'technology'})));
    assert.equal((await store.read()).nodes.length,40);
    const before=await readFile(file,'utf8');
    await assert.rejects(store.archive('world'),/root/);
    await assert.rejects(store.rename('economy',{title:'  '}),/name/);
    await assert.rejects(store.rename('missing',{title:'Test'}),/not found/);
    assert.equal(await readFile(file,'utf8'),before);
    assert.equal((await (await new GraphStore(file).init()).read()).revision,15);
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('moving a branch preserves stable IDs and descendants, survives reopening, and rejects cycles',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'atlas-move-')),file=join(folder,'graph.json');
  try{
    const store=await new GraphStore(file).init(),before=await store.read();
    const original=before.nodes.find(n=>n.id==='claude'),coding=before.nodes.find(n=>n.id==='coding');
    await store.move('coding',{parent:'technology'});
    const after=await (await new GraphStore(file).init()).read(),moved=after.nodes.find(n=>n.id==='coding'),child=after.nodes.find(n=>n.id==='claude');
    assert.equal(moved.parent,'technology');assert.equal(child.parent,'coding');assert.equal(child.id,original.id);assert.equal(child.x-moved.x,original.x-coding.x);assert.equal(after.nodes.length,before.nodes.length);
    const disk=await readFile(file,'utf8');
    await assert.rejects(store.move('technology',{parent:'claude'}),/descendants/);
    await assert.rejects(store.move('coding',{parent:'coding'}),/itself/);
    await assert.rejects(store.move('world',{parent:'technology'}),/root/);
    await assert.rejects(store.move('coding',{parent:'missing'}),/existing/);
    assert.equal(await readFile(file,'utf8'),disk);
    await store.archive('economy');await assert.rejects(store.move('coding',{parent:'economy'}),/Restore/);
    await store.move('coding',{parent:'world'});assert.equal((await store.read()).nodes.find(n=>n.id==='coding').parent,'world');
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('undo persists graph-only history and preserves created node identities as archived references',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'atlas-undo-')),file=join(folder,'graph.json');
  try{
    let store=await new GraphStore(file).init();assert.equal((await store.read()).canUndo,false);
    const {node}=await store.add({title:'Keep this identity',parent:'technology'});
    await store.move(node.id,{parent:'product'});await store.rename(node.id,{title:'Renamed'});
    store=await new GraphStore(file).init();await store.undo();assert.equal((await store.read()).nodes.find(n=>n.id===node.id).title,'Keep this identity');
    await store.undo();assert.equal((await store.read()).nodes.find(n=>n.id===node.id).parent,'technology');
    await store.undo();const data=await store.read();assert.ok(data.nodes.find(n=>n.id===node.id).archivedAt);assert.equal(data.canUndo,false);assert.ok(!('history' in data));
    await assert.rejects(store.undo(),/no graph change/);
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('invalid saved hierarchy or undo history is rejected without overwriting data',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'atlas-invalid-')),file=join(folder,'graph.json');
  try{
    const malformed=[
      nodes=>nodes.push({...nodes[0]}),
      nodes=>nodes.find(n=>n.id==='technology').parent='models',
      nodes=>nodes.find(n=>n.id==='technology').parent='missing',
      nodes=>nodes[0].x=null,
      nodes=>nodes[0].archivedAt='2026-11-15'
    ];
    for(const change of malformed){
      const nodes=structuredClone(seedNodes);change(nodes);
      const bytes=JSON.stringify({schema:1,revision:1,nodes});await writeFile(file,bytes);
      await assert.rejects(new GraphStore(file).init(),/invalid/);assert.equal(await readFile(file,'utf8'),bytes);
    }
    const bytes=JSON.stringify({schema:1,revision:1,nodes:seedNodes,history:[{nodes:[]} ]});await writeFile(file,bytes);
    await assert.rejects(new GraphStore(file).init(),/invalid/);assert.equal(await readFile(file,'utf8'),bytes);
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('no-op edits preserve history and a failed disk write leaves memory/disk usable',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'atlas-recovery-')),file=join(folder,'graph.json');
  try{
    const store=await new GraphStore(file).init(),before=await readFile(file,'utf8');
    await store.rename('technology',{title:' Technology '});await store.restore('technology');await store.move('technology',{parent:'world'});
    assert.equal(await readFile(file,'utf8'),before);assert.equal((await store.read()).canUndo,false);
    const persist=store.persist;store.persist=async()=>{throw Error('disk unavailable');};
    await assert.rejects(store.rename('technology',{title:'Changed'}),/disk unavailable/);
    assert.equal((await store.read()).nodes.find(n=>n.id==='technology').title,'Technology');assert.equal(await readFile(file,'utf8'),before);
    store.persist=persist;await store.rename('technology',{title:'Recovered'});
    assert.equal((await new GraphStore(file).init().then(s=>s.read())).revision,1);
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('opening an existing library never seeds a missing graph',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-existing-')),file=join(dir,'graph.json');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 await assert.rejects(new GraphStore(file).init({requireExisting:true}),{code:'ENOENT'});
 await assert.rejects(readFile(file),{code:'ENOENT'});
});
