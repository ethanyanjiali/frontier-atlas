import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pluginCapture} from '../provider-plugins/capture.mjs';
import {ArtifactStore} from './store.mjs';
import {artifactRoutes} from './routes.mjs';
import {captureArtifactUrl} from './capture.mjs';
import {captureActions} from '../desktop/capture-actions.mjs';
import {saveDesktopPage,nativeRequest} from '../browser-capture/extension/desktop.js';
import {createApplication} from '../../lib/application.mjs';
import {request,response} from '../../test/http-fixture.mjs';

test('failed ordinary fetch/refetch reports nested network cause and preserves saved bytes',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-capture-network-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 let failure=false;
 const store=await new ArtifactStore(dir,{capture:async url=>{if(failure)throw Error('private URL',{cause:Object.assign(Error('private certificate'),{code:'UNABLE_TO_VERIFY_LEAF_SIGNATURE'})});return {stream:Readable.from(['Saved original']),mimeType:'text/plain',filename:'original.txt',originalUrl:url,finalUrl:url};}}).init();
 const saved=await store.url({url:'https://example.invalid/source'});failure=true;
 await assert.rejects(store.url({url:'https://example.invalid/new'}),error=>error.code==='CAPTURE_TLS');
 await assert.rejects(store.refetch(saved.id),error=>error.code==='CAPTURE_TLS');
 assert.equal(await readFile(store.objectPath(saved.id),'utf8'),'Saved original');assert.deepEqual(await store.get(saved.id),saved);
});

test('Google source diagnostics survive plugin, store, desktop and Chrome without saving or falling back',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-source-diagnostic-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const url='https://docs.google.com/document/d/private-fixture/edit',graphId='11111111-1111-4111-8111-111111111111';
 let failure,invalid=false,calls=0;
 const plugin=pluginCapture({capture:{hosts:['docs.google.com']}},{fetch:async()=>{calls++;if(invalid)return {title:'Private',text:'',mimeType:'text/plain'};throw failure;}});
 const store=await new ArtifactStore(dir,{capture:url=>captureArtifactUrl(url,{pluginFetch:()=>plugin.fetch({},url),capture:()=>assert.fail('No unauthenticated fallback')})}).init();
 const app=createApplication({port:4173,accessToken:'fixture',assets:new Map(),handlers:[artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[],pluginSupports:url=>plugin.supports(url)})]});
 const fetcher=async(path,options={})=>{
  if(new URL(path).pathname==='/api/presentation/workspace')return {ok:true,json:async()=>({value:{}})};
  const headers=Object.fromEntries(Object.entries(options.headers||{}).map(([key,value])=>[key.toLowerCase(),value]));
  const res=response();await app(request(options.method||'GET',new URL(path).pathname,options.body||'',{origin:'http://localhost:4173',...headers}),res);
  return {ok:res.status<400,json:async()=>res.json()};
 };
 const actions=captureActions({getRuntime:async()=>({origin:'http://localhost:4173',graphId,token:'fixture'}),openArtifact:()=>assert.fail('No artifact to open'),fetcher});
 const tab={id:4,url,title:'Private document'};
 const chrome={
  tabs:{get:async()=>tab},
  scripting:{executeScript:async()=>{throw Error('No progress overlay in this fixture');}},
  runtime:{sendNativeMessage:async(_host,message)=>{try{return await actions(message);}catch(error){return {error:error.message};}}}
 };
 for(const [error,code] of [[Object.assign(Error('private token'),{code:'ENOENT'}),'CAPTURE_EXECUTABLE'],[Object.assign(Error('private token'),{status:401}),'CAPTURE_AUTH'],[Object.assign(Error('private token'),{code:'ETIMEDOUT'}),'CAPTURE_TIMEOUT'],[Error('private raw stderr'),'CAPTURE_INTEGRATION']]){
  failure=error;
  const direct=await fetcher('http://localhost:4173/api/artifacts',{method:'POST',headers:{'X-Atlas-Session':'fixture'},body:JSON.stringify({mode:'url',url})});assert.equal(direct.ok,false);const message=(await direct.json()).error;
  assert.ok(message.includes(code));assert.doesNotMatch(message,/private token|raw stderr|private-fixture/);
  await assert.rejects(saveDesktopPage(chrome,tab,{request:m=>nativeRequest(chrome,m)}),error=>error.message===message);
 }
 invalid=true;await assert.rejects(store.url({url}),error=>error.code==='CAPTURE_FORMAT');
 assert.equal(calls,9);assert.deepEqual(await store.all({deleted:true}),[]);assert.deepEqual(await readdir(join(dir,'objects')),[]);
});

test('authenticated body keeps a deferred ending and failed refresh cannot downgrade to a snapshot',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-body-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const url='https://mail.google.com/mail/u/0/#inbox/example';
 let available=true;
 const store=await new ArtifactStore(dir,{capture:(input,options)=>captureArtifactUrl(input,{...options,capture:assert.fail,pluginFetch:async target=>{
  assert.equal(target,url);if(!available)return null;
  return {originalUrl:url,finalUrl:url,mimeType:'text/plain',filename:'message',captureMethod:'provider-plugin',stream:Readable.from((async function*(){yield 'First section';await Promise.resolve();yield ' FINAL_MARKER';})())};
 }})}).init();
 const item=await store.url({url},{readerOnly:true});await store.settled();available=false;
 await assert.rejects(store.refetch(item.id));assert.match(await readFile(store.objectPath(item.id),'utf8'),/FINAL_MARKER$/);
 const {coverageView}=await import('../../dist/artifacts/summary.js');
 const view=coverageView({source:{captureMethod:'chrome-print'},summaryGeneration:{status:'ready',totalPages:4,pagesRead:4,inputChars:48000,inputLimit:48000,inputTruncated:true}});
 assert.match(view,/Snapshot/);assert.match(view,/4 of 4/);assert.match(view,/48,000.*text shortened/);
});
