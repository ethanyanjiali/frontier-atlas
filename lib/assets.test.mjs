import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {assets} from './assets.mjs';
import {snapshotAssets} from './asset-snapshot.mjs';
import {createApplication} from './application.mjs';
import {request,response} from '../test/http-fixture.mjs';

test('every imported stylesheet remains reachable through the public runtime snapshot',async()=>{
 const snapshot=await snapshotAssets(assets,file=>readFile(new URL('../dist/'+file,import.meta.url)));
 const app=createApplication({port:4173,handlers:[],assets,readAsset:snapshot});
 let imports=0;
 for(const [path,[file,mime]] of assets){
  if(!mime.startsWith('text/css'))continue;
  const css=(await snapshot(file)).toString();
  for(const match of css.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)){
   const url=new URL(match[1],'http://127.0.0.1:4173'+path);
   assert.equal(url.origin,'http://127.0.0.1:4173','App styles must remain local');
   const res=response();await app(request('GET',url.pathname),res);
   assert.equal(res.status,200,`${path} imports missing public CSS ${url.pathname}`);
   assert.match(res.headers['content-type']||res.headers['Content-Type']||'',/text\/css/);
   assert.ok(res.bytes().length>0);imports++;
  }
 }
 assert.ok(imports>0,'Exercise the shared theme imports, not only stylesheet entry points');
});
