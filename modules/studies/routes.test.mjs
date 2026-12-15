import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {assets} from '../../lib/assets.mjs';import {createApplication} from '../../lib/application.mjs';import {request,response} from '../../test/http-fixture.mjs';import {studyRoutes} from './routes.mjs';import {readOnlyGuard} from '../library/read-only.mjs';
test('Study entry page and module dependencies are served',async()=>{const app=createApplication({port:4173,handlers:[],assets,readAsset:f=>readFile(new URL('../../dist/'+f,import.meta.url))});for(const path of ['/study.html','/studies/index.js','/artifacts/calibre-icon.png','/artifacts/calibre.js','/studies/outline.js','/studies/transcript.js','/studies/source-tables.js','/studies/source-markdown.js','/studies/style.css','/html-visual.js','/discussions/vendor/markdown.js','/discussions/model-controls.js','/discussions/model-controls.css']){const res=response();await app(request('GET',path),res);assert.equal(res.status,200,path);}});
test('Study read failure is isolated and graph read-only guard denies study mutations',async()=>{const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';let called=false;const route=studyRoutes({ready:Promise.resolve({open:()=>{called=true;}})}),guard=readOnlyGuard({workspace:Promise.resolve({read:async()=>({value:{'atlas:graph-read-only':'true'}})})});const app=createApplication({port:4173,handlers:[guard,route],assets:new Map(),readAsset:()=>{},logError:()=>{}});const res=response();await app(request('POST','/api/studies/'+id+'/open','{}'),res);assert.equal(res.status,423);assert.equal(called,false);});
test('graph-scoped excerpt listing is a read endpoint and does not open or mutate a Study',async()=>{
 const expected=[{artifactId:'a',annotationId:'b',quote:'Selected text'}];let reads=0;
 const app=createApplication({port:4173,handlers:[studyRoutes({ready:Promise.resolve({excerpts:async()=>{reads++;return expected;}})})],assets:new Map(),readAsset:()=>{}});
 const res=response();await app(request('GET','/api/studies/excerpts'),res);assert.equal(res.status,200);assert.deepEqual(res.json(),{excerpts:expected});assert.equal(reads,1);
});

test('artifact excerpt query validates one stable artifact ID and filters through the public service',async()=>{
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',calls=[];
 const app=createApplication({port:4173,handlers:[studyRoutes({ready:Promise.resolve({excerpts:async id=>{calls.push(id);return [];}})})],assets:new Map(),readAsset:()=>{},logError:()=>{}});
 const res=response();await app(request('GET','/api/studies/excerpts?artifact='+id),res);assert.equal(res.status,200);assert.deepEqual(calls,[id]);
 for(const query of ['artifact=','artifact=bad','artifact='+id+'&artifact='+id]){const res=response();await app(request('GET','/api/studies/excerpts?'+query),res);assert.equal(res.status,400);}
 assert.equal(calls.length,1);
});


test('unhighlight is a source-scoped mutation and the readonly boundary rejects it',async()=>{
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',source='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',calls=[];let locked=false;
 const route=studyRoutes({ready:Promise.resolve({unhighlight:async(...args)=>{calls.push(args);return {annotations:[]};}})}),guard=readOnlyGuard({workspace:Promise.resolve({read:async()=>({value:{'atlas:graph-read-only':String(locked)}})})});
 const app=createApplication({port:4173,handlers:[guard,route],assets:new Map(),readAsset:()=>{},logError:()=>{}}),path='/api/studies/'+id+'/unhighlight?source='+source;
 let res=response();await app(request('POST',path,JSON.stringify({annotationId:'highlight'})),res);assert.equal(res.status,200);assert.deepEqual(calls,[[id+':'+source,'highlight']]);
 locked=true;res=response();await app(request('POST',path,JSON.stringify({annotationId:'highlight'})),res);assert.equal(res.status,423);assert.equal(calls.length,1);
});

test('retired edition actions do not reach Study storage',async()=>{
 const route=studyRoutes({ready:null});
 for(const action of ['preview','export','review','import']){
  const path='/api/studies/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/oasis-'+action;
  assert.equal(await route(request('POST',path,'{}'),response(),path),false);
 }
});
