import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from './application.mjs';
import {sendJson,HttpError} from './http.mjs';
import {request,response} from '../test/http-fixture.mjs';

function app(handlers=[],options={}){return createApplication({port:4173,handlers,assets:new Map([['/',['index.html','text/html']]]),readAsset:async file=>`asset:${file}`,logError:()=>{},...options});}

test('feature dispatch short-circuits without invoking unrelated modules',async()=>{
  let artifactCalls=0;
  const handle=app([async(req,res,path)=>{if(path!=='/api/graph')return false;sendJson(res,200,{nodes:[]});return true;},async()=>{artifactCalls++;throw Error('must not be called');}]);
  const res=response();await handle(request('GET','/api/graph'),res);assert.equal(res.status,200);assert.equal(artifactCalls,0);
});
test('a failed artifact request cannot poison a later graph request',async()=>{
  const handle=app([async(req,res,path)=>{if(path==='/api/artifacts')throw new HttpError('Artifact storage unavailable.',503);if(path==='/api/graph'){sendJson(res,200,{nodes:[{id:'world'}]});return true;}return false;}]);
  const failed=response();await handle(request('GET','/api/artifacts'),failed);assert.equal(failed.status,503);
  const healthy=response();await handle(request('GET','/api/graph'),healthy);assert.equal(healthy.status,200);assert.equal(healthy.json().nodes[0].id,'world');
});
test('unknown host and cross-origin writes fail before feature handlers run',async()=>{
  let calls=0;const handle=app([async()=>{calls++;return false;}]);
  for(const headers of [{host:'attacker.test:4173'},{origin:'https://elsewhere.test'}]){
    const res=response();await handle(request('POST','/api/nodes','{}',headers),res);assert.equal(res.status,403);
  }assert.equal(calls,0);
});
test('only declared assets are served; local configuration and data never reach the asset reader',async()=>{
  const reads=[];const handle=app([],{readAsset:async file=>{reads.push(file);return 'page';}});
  for(const path of ['/.env.local','/.local/graph.json','/../.env.local','/not-an-asset']){const res=response();await handle(request('GET',path),res);assert.equal(res.status,404);}
  assert.deepEqual(reads,[]);const res=response();await handle(request('GET','/'),res);assert.equal(res.status,200);assert.deepEqual(reads,['index.html']);
});
test('refreshing a node or conversation URL serves the shell without exposing other project paths',async()=>{
  const handle=app();
  for(const path of ['/node/infra','/node/infra/chat/thread-id','/artifact/saved-id','/artifacts']){const res=response();await handle(request('GET',path),res);assert.equal(res.status,200);assert.equal(res.bytes().toString(),'asset:index.html');}
  const res=response();await handle(request('GET','/node/infra/unknown'),res);assert.equal(res.status,404);
});
test('unexpected error bodies remain private; streaming errors do not write a second response',async()=>{
  const handle=app([async()=>{throw Error('private path or credential context');}]);const res=response();await handle(request('GET','/api/failure'),res);assert.equal(res.status,500);assert.ok(!res.bytes().toString().includes('private path'));
  let destroyed=false;const streaming=app([async(req,res)=>{res.writeHead(200);throw Error('stream failed');}]);const stream=response();stream.destroy=()=>{destroyed=true;};await streaming(request('GET','/api/stream'),stream);assert.equal(destroyed,true);assert.equal(stream.status,200);assert.equal(stream.bytes().length,0);
});

test('desktop session token gates both assets and APIs before dispatch',async()=>{let calls=0;const handle=app([async()=>{calls++;return false;}],{accessToken:'fixture-token'});for(const path of ['/','/api/graph'])for(const token of ['', 'wrong']){const res=response();await handle(request('GET',path,'',{'x-atlas-session':token}),res);assert.equal(res.status,401);}assert.equal(calls,0);const res=response();await handle(request('GET','/','',{'x-atlas-session':'fixture-token'}),res);assert.equal(res.status,200);});
