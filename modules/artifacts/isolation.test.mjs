import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {GraphStore} from '../../store.mjs';
import {ArtifactStore} from './store.mjs';
import {artifactRoutes} from './routes.mjs';
import {request,response} from '../../test/http-fixture.mjs';

test('graph reorganization, relayout and undo never alter artifact metadata, content, or links',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'atlas-isolation-'));
  try{
    const graph=await new GraphStore(join(folder,'graph.json')).init(),artifacts=await new ArtifactStore(join(folder,'artifacts')).init();
    const item=await artifacts.text({title:'Keep this evidence',text:'The original observation.',nodeIds:['models']});
    const index=await readFile(join(folder,'artifacts/index.json')),content=await readFile(artifacts.objectPath(item.id));
    const before=await graph.read();await graph.move('models',{parent:'product'});await graph.rename('models',{title:'Renamed model category'});await graph.archive('models');await graph.undo();await graph.relayout();await graph.undo();await graph.undo();await graph.undo();
    assert.deepEqual((await graph.read()).nodes,before.nodes);
    assert.deepEqual(await readFile(join(folder,'artifacts/index.json')),index);assert.deepEqual(await readFile(artifacts.objectPath(item.id)),content);assert.deepEqual((await artifacts.get(item.id)).nodeIds,['models']);
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('artifact reads and unlinked writes remain usable when graph node lookup fails',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'atlas-graph-offline-'));
  try{
    const store=await new ArtifactStore(folder).init();let graphCalls=0;
    const route=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>{graphCalls++;throw Error('Graph unavailable');}});
    let res=response();await route(request('POST','/api/artifacts',JSON.stringify({mode:'text',text:'Independent evidence',nodeIds:[]})),res,'/api/artifacts');const item=res.json().artifact;
    res=response();await route(request('GET','/api/artifacts'),res,'/api/artifacts');assert.equal(res.json().artifacts.length,1);
    res=response();await route(request('PATCH','/api/artifacts/'+item.id,JSON.stringify({tags:['independent']})),res,'/api/artifacts/'+item.id);assert.deepEqual(res.json().artifact.tags,['independent']);assert.equal(graphCalls,0);
    await assert.rejects(route(request('POST','/api/artifacts',JSON.stringify({mode:'text',text:'Cannot link',nodeIds:['missing']})),response(),'/api/artifacts'),/Graph unavailable/);assert.equal((await store.all()).length,1);
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('an unavailable artifact module is not consulted for graph-owned requests',async()=>{
  let accessed=0;const ready={then(){accessed++;throw Error('Broken artifacts');}};
  const route=artifactRoutes({ready,getNodes:async()=>{throw Error('Should not query graph');}});
  for(const path of ['/api/graph','/api/graph/undo','/api/graph/relayout','/api/nodes'])assert.equal(await route(request('GET',path),response(),path),false);
  assert.equal(accessed,0);
});
