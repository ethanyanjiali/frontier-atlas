import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {assets} from '../../lib/assets.mjs';import {createApplication} from '../../lib/application.mjs';import {request,response} from '../../test/http-fixture.mjs';
test('Workspace and every relative module dependency are served as JavaScript',async()=>{
 const handle=createApplication({port:4173,handlers:[],assets,readAsset:file=>readFile(new URL('../../dist/'+file,import.meta.url)),logError:()=>{}}),seen=new Set();
 async function visit(path){if(seen.has(path))return;seen.add(path);const res=response();await handle(request('GET',path),res);assert.equal(res.status,200,`${path} must be publicly served`);assert.match(assets.get(path)[1],/javascript/);const source=res.bytes().toString();for(const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.[^"']+)["']/g))await visit(new URL(match[1],'http://localhost'+path).pathname);}
 await visit('/recent-work/index.js');assert.ok(seen.has('/recent-work/dismissals.js'));
});
