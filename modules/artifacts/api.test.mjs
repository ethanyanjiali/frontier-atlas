import test from 'node:test';
import assert from 'node:assert/strict';
import {createArtifactApi} from '../../dist/artifacts/api.js';

test('artifact client preserves node/auto-generation metadata and uploads raw file bytes',async()=>{
  const calls=[],api=createArtifactApi({fetcher:async(path,options)=>{calls.push({path,options});return {ok:true,json:async()=>({artifact:{id:'saved'}})};}});
  await api.create({mode:'url',url:'https://example.com/paper',nodeIds:['infra'],autoTitle:true});
  assert.equal(calls[0].path,'/api/artifacts');assert.deepEqual(JSON.parse(calls[0].options.body).nodeIds,['infra']);assert.equal(JSON.parse(calls[0].options.body).autoTitle,true);
  const file=new File(['exact file bytes'],'notes.txt',{type:'text/plain'});await api.upload(file,{nodeIds:['infra'],autoTitle:true});
  assert.equal(calls[1].options.body,file);assert.equal(calls[1].options.headers['Content-Type'],'application/octet-stream');
  const metadata=JSON.parse(decodeURIComponent(calls[1].options.headers['X-Artifact-Metadata']));assert.equal(metadata.filename,'notes.txt');assert.deepEqual(metadata.nodeIds,['infra']);
});
test('client reads saved endpoints and never refetches an original internet source',async()=>{
  const paths=[],api=createArtifactApi({fetcher:async(path)=>{paths.push(path);return {ok:true,json:async()=>({artifact:{id:'saved'},text:'saved bytes',artifacts:[]})};}});
  await api.list();await api.get('id/with space');await api.preview('id/with space');await api.analyze('id/with space');
  assert.ok(paths.every(path=>path.startsWith('/api/artifacts')));assert.ok(paths.includes('/api/artifacts/id%2Fwith%20space/preview'));assert.equal(api.download('id/with space'),'/api/artifacts/id%2Fwith%20space/download');
});
test('server error states reach the caller without being mistaken for saved artifacts',async()=>{
  const api=createArtifactApi({fetcher:async()=>({ok:false,json:async()=>({error:'Source unavailable. Nothing saved.'})})});await assert.rejects(api.create({mode:'url'}),/Nothing saved/);
});
