import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotAssets} from './asset-snapshot.mjs';
import {createApplication} from './application.mjs';
import {request,response} from '../test/http-fixture.mjs';

test('reload and lazy imports keep running UI/backend paired until an explicit new runtime',async()=>{
 const assets=new Map([['/',['index.html','text/html']],['/artifacts/api.js',['api.js','text/javascript']],['/alias.js',['api.js','text/javascript']]]);
 const disk=new Map([['index.html','UI v1'],['api.js','API v1']]),reads=[];
 const read=async file=>{reads.push(file);if(!disk.has(file))throw Error('Missing asset');return disk.get(file);};
 const old=createApplication({port:4173,handlers:[],assets,readAsset:await snapshotAssets(assets,read)});
 disk.set('index.html','UI v2');disk.set('api.js','API v2');
 for(const [path,body] of [['/','UI v1'],['/artifacts/api.js','API v1'],['/alias.js','API v1']]){const res=response();await old(request('GET',path),res);assert.equal(res.status,200);assert.equal(res.bytes().toString(),body);}
 assert.deepEqual(reads,['index.html','api.js'],'Every declared asset is captured once before any request');
 const fresh=createApplication({port:4173,handlers:[],assets,readAsset:await snapshotAssets(assets,read)});
 for(const [path,body] of [['/','UI v2'],['/artifacts/api.js','API v2']]){const res=response();await fresh(request('GET',path),res);assert.equal(res.bytes().toString(),body);}
});

test('snapshot never falls back to disk for unlisted assets, and incomplete runtimes fail startup',async()=>{
 const read=await snapshotAssets(new Map([['/',['index.html','text/html']]]),async()=>Buffer.from('Ready'));
 await assert.rejects(read('../settings.json'),/not included/);
 await assert.rejects(snapshotAssets(new Map([['/',['missing.html','text/html']]]),async()=>{throw Error('ENOENT');}),/ENOENT/);
});
