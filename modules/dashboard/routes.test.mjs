import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {assets} from '../../lib/assets.mjs';import {createApplication} from '../../lib/application.mjs';import {request,response} from '../../test/http-fixture.mjs';import {dashboardRoutes} from './routes.mjs';import {readOnlyGuard} from '../library/read-only.mjs';
test('dashboard entry and modules are served independently',async()=>{const app=createApplication({port:4173,handlers:[],assets,readAsset:f=>readFile(new URL('../../dist/'+f,import.meta.url))});for(const path of ['/dashboard.html','/dashboard/index.js','/dashboard/layout.js','/dashboard/style.css']){const res=response();await app(request('GET',path),res);assert.equal(res.status,200);}});
test('read-only graph rejects dashboard creation and jobs',async()=>{let called=false;const app=createApplication({port:4173,handlers:[readOnlyGuard({workspace:Promise.resolve({read:async()=>({value:{'atlas:graph-read-only':'true'}})})}),dashboardRoutes({ready:Promise.resolve({create:()=>{called=true;}})})],assets:new Map(),readAsset:()=>{}});for(const action of ['create','ask','tile']){const res=response();await app(request('POST','/api/dashboard/'+action,'{}'),res);assert.equal(res.status,423);}assert.equal(called,false);});

test('all transitive Dashboard imports are served with JavaScript MIME types',async()=>{
 const app=createApplication({port:4173,handlers:[],assets,readAsset:file=>readFile(new URL('../../dist/'+file,import.meta.url)),logError:()=>{}}),seen=new Set();
 async function visit(path){
  if(seen.has(path))return;seen.add(path);
  const res=response();await app(request('GET',path),res);assert.equal(res.status,200,`Missing dashboard dependency: ${path}`);assert.match(assets.get(path)?.[1]||'',/javascript/,path);
  for(const match of res.bytes().toString().matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.[^"']+)["']/g))await visit(new URL(match[1],'http://localhost'+path).pathname);
 }
 await visit('/dashboard/index.js');assert.ok(seen.has('/dashboard/layout.js'));assert.ok(seen.has('/html-visual.js'));
});
