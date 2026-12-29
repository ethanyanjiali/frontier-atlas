import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import {ArtifactStore} from './store.mjs';
import {mediaTranscripts} from './media-transcript.mjs';
import {artifactRoutes} from './routes.mjs';
import {createArtifactApi} from '../../dist/artifacts/api.js';

async function fixture(run){
 const dir=await mkdtemp(join(tmpdir(),'atlas-video-'));
 const store=await new ArtifactStore(dir).init();
 try{
  const {id}=await store.text({title:'Example',text:'Original',autoSummary:false});
  const saved=await store.addSupplement(id,Readable.from(['fixture']),{filename:'sample.mp4',mimeType:'video/mp4'});
  const key=saved.source.attachments[0].key;
  await run({dir,store,id,key});
 }finally{await store.settled();await rm(dir,{recursive:true,force:true});}
}
const approval={language:'zh',seconds:720,rate:0.0045,label:'Test adapter',confirmed:true};
test('video quote is local and only explicit approval attaches one ordered transcript for each language',()=>fixture(async({dir,store,id,key})=>{
 const calls=[];
 const video=mediaTranscripts({rate:approval.rate,label:approval.label,available:async()=>true,extract:async(bytes,mime,name,terms,lang)=>{
  assert.equal(mime,'audio/wav');assert.equal(name,'audio.wav');calls.push(lang);return {text:bytes.toString()};
 }},{probe:async()=>720,extract:async(path,seconds,consume)=>{
  assert.equal(path,join(dir,'objects',key));await consume(Buffer.from('一'));await consume(Buffer.from('二'));
 }});
 const route=artifactRoutes({ready:Promise.resolve(store),transcription:video});
 const api=createArtifactApi({fetcher:async(path,options)=>{
  const req=Object.assign(Readable.from([Buffer.from(options.body||'')]),{method:options.method||'GET',headers:{}});
  let body;
  assert.ok(await route(req,{writeHead(){},end(data){body=JSON.parse(data);}},path));
  return {ok:true,json:async()=>body};
 }});
 assert.deepEqual(await api.mediaTranscript(id,key),{seconds:720,rate:0.0045,label:'Test adapter',configured:true,attached:[]});
 for(const invalid of [{confirmed:false},{language:'fr'},{seconds:1},{rate:0}])await assert.rejects(api.mediaTranscript(id,key,{...approval,...invalid}),{status:409});
 assert.deepEqual(calls,[]);
 const {artifact}=await api.mediaTranscript(id,key,approval);
 const [original,added]=artifact.source.attachments;
 assert.equal(original.key,key);assert.equal(added.supplemental,true);assert.equal(added.mimeType,'text/plain');
 assert.equal(await readFile(join(dir,'objects',added.key),'utf8'),'一\n\n二\n');
 await assert.rejects(api.mediaTranscript(id,key,approval),{status:409});
 assert.deepEqual((await api.mediaTranscript(id,key)).attached,['zh']);
 await api.mediaTranscript(id,key,{...approval,language:'en'});
 assert.deepEqual(calls,['zh','zh','en','en']);
}));
test('missing key, duplicate submit, missing audio and failed chunks never save a partial transcript',()=>fixture(async({store,id,key})=>{
 let configured=false,failProbe=false,calls=0;
 const handle=mediaTranscripts({rate:approval.rate,label:approval.label,available:async()=>configured,extract:async()=>{
  if(++calls===2)throw Error('failed chunk');return {text:'first'};
 }},{probe:async()=>{if(failProbe)throw Error('no audio');return 720;},extract:async(p,s,consume)=>{
  await assert.rejects(handle(store,id,key,approval),{status:409});
  await consume('a');await consume('b');
 }});
 await assert.rejects(handle(store,id,key,approval),{status:503});
 configured=true;failProbe=true;
 await assert.rejects(handle(store,id,key,approval),/no audio/);assert.equal(calls,0);
 failProbe=false;await assert.rejects(handle(store,id,key,approval),/failed chunk/);
 assert.equal((await store.get(id)).source.attachments.length,1);
}));

test('primary audio upload and supplemental audio share the same guarded path',()=>fixture(async({store})=>{
 const audio=await store.put(Readable.from(['local recording']),{title:'Recording',autoSummary:false},{filename:'voice.mp3',mimeType:'audio/mpeg'});
 const item=await store.addSupplement(audio.id,Readable.from(['more']),{filename:'extra.m4a',mimeType:'audio/mp4'});
 const handle=mediaTranscripts({rate:approval.rate,label:approval.label,available:async()=>true,extract:async()=>({text:'Example recording'})},{probe:async()=>720,extract:async(p,s,consume)=>{await consume(Buffer.from('wav'));await consume(Buffer.from('more'));}});
 await assert.rejects(handle(store,audio.id,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',approval),{status:404});
 await handle(store,audio.id,audio.id,approval);
 const {artifact}=await handle(store,audio.id,item.source.attachments[0].key,approval);
 assert.deepEqual(artifact.source.attachments.slice(1).map(f=>f.transcriptOf),[audio.id,item.source.attachments[0].key]);
 const {extractArtifact}=await import('./extract.mjs');
 const context=await extractArtifact(artifact,store.objectPath(audio.id));
 assert.equal(context.basis,'transcript');assert.match(context.text,/Example recording/);
}));

test('background route returns once accepted, tracks real parts, and finishes once without an open request',()=>fixture(async({store,id,key})=>{
 const second=Promise.withResolvers(),release=Promise.withResolvers();
 let calls=0;
 const service=mediaTranscripts({...approval,available:async()=>true,extract:async()=>{
  if(++calls===2){second.resolve();await release.promise;}
  return {text:'private part '+calls};
 }},{probe:async()=>720,extract:async(p,s,consume)=>{await consume('one');await consume('two');}});
 const route=artifactRoutes({ready:Promise.resolve(store),transcription:service});
 const api=createArtifactApi({fetcher:async(path,options)=>{
  const req=Object.assign(Readable.from([Buffer.from(options.body||'')]),{method:options.method||'GET'});
  let body;
  assert.ok(await route(req,{writeHead(status){assert.equal(status,options.method==='POST'?202:200);},end(data){body=JSON.parse(data);}},path));
  return {ok:true,json:async()=>body};
 }});
 const {job}=await api.mediaTranscript(id,key,{...approval,background:true});
 try{
  assert.equal(job.status,'transcribing');assert.equal(job.total,2);
  assert.ok(service.busy(id));assert.equal(service.busy('other'),false);
  await second.promise;
  const [active]=await api.transcriptionJobs();
  assert.equal(active.id,job.id);assert.equal(active.completed,1);
  assert.doesNotMatch(JSON.stringify(active),/private part/);
  assert.equal((await store.get(id)).source.attachments.length,1);
  await assert.rejects(api.mediaTranscript(id,key,{...approval,background:true}),{status:409});
 }finally{release.resolve();await service.settled();}
 const [done]=await api.transcriptionJobs();
 assert.equal(done.status,'completed');assert.equal(done.completed,2);
 assert.equal(calls,2);assert.equal(service.busy(),false);
 assert.equal((await store.get(id)).source.attachments.length,2);
}));

test('failed, missing and interrupted parts never auto-retry, expose private errors or attach partial text',()=>fixture(async({store,id,key})=>{
 for(const reason of ['short','failure','stop','removed']){
  let calls=0;
  const service=mediaTranscripts({...approval,available:async()=>true,extract:async()=>{
   if(++calls===2)throw Error('private provider data');
   return {text:'private data'};
  }},{probe:async()=>720,extract:async(p,s,consume)=>{
   await consume('one');
   if(reason==='stop')service.stop();
   if(reason==='removed')await store.removeSupplement(id,key);
   if(reason!=='short')await consume('two');
  }});
  await service(store,id,key,{...approval,background:true});
  await service.settled();
  assert.equal(calls,reason==='failure'?2:1);
  assert.equal(service.jobs()[0].status,'failed');
  assert.doesNotMatch(JSON.stringify(service.jobs()),/private/);
  assert.equal(service.busy(),false);
  assert.ok(!(await store.get(id)).source.attachments.some(a=>a.transcriptOf));
 }
}));
