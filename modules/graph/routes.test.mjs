import test from 'node:test';
import assert from 'node:assert/strict';
import {graphRoutes} from './routes.mjs';
import {request,response} from '../../test/http-fixture.mjs';

function fixture(){const calls=[];const store=new Proxy({},{get:(target,method)=>async(...args)=>{calls.push({method,args});return method==='read'?{nodes:[],canUndo:false}:{graph:{nodes:[]},node:{id:'node'}};}});return {calls,route:graphRoutes(store)};}

test('graph route dispatch preserves each public command contract',async()=>{
  const cases=[['GET','/api/graph',{},'read',[]],['POST','/api/graph/undo',{},'undo',[]],['POST','/api/graph/relayout',{},'relayout',[]],['POST','/api/nodes',{title:'New',parent:'world'},'add',[{title:'New',parent:'world'}]],['PATCH','/api/nodes/a',{title:'Renamed'},'rename',['a',{title:'Renamed'}]],['PATCH','/api/nodes/a',{parent:'b'},'move',['a',{parent:'b'}]],['POST','/api/nodes/a/archive',{},'archive',['a']],['POST','/api/nodes/a/restore',{},'restore',['a']]];
  for(const [method,path,body,command,args] of cases){const {calls,route}=fixture(),res=response();assert.equal(await route(request(method,path,JSON.stringify(body)),res,path),true);assert.deepEqual(calls,[{method:command,args}]);assert.equal(res.status,command==='add'?201:200);}
});
test('unrelated routes and invalid mixed edits never touch the graph store',async()=>{
  const {calls,route}=fixture();
  for(const [method,path] of [['GET','/api/artifacts'],['GET','/api/artifacts/title-status'],['DELETE','/api/nodes/a']])assert.equal(await route(request(method,path),response(),path),false);
  await assert.rejects(route(request('PATCH','/api/nodes/a',JSON.stringify({title:'New',parent:'b'})),response(),'/api/nodes/a'),e=>e.status===400);
  assert.equal(calls.length,0);
});
