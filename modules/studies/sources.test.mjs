import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {StudyService} from './service.mjs';
import {studyKey,studyIdentity} from './identity.mjs';
import {studyRoutes} from './routes.mjs';
import {DiscussionStore} from '../discussions/store.mjs';
import {createApplication} from '../../lib/application.mjs';
import {request,response} from '../../test/http-fixture.mjs';
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',first='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',second='cccccccc-cccc-cccc-cccc-cccccccccccc';

test('PDF studies isolate snapshots, concurrent jobs, notes and threads while retaining artifact ownership across restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-study-sources-'));let service;
 try{
  const calls=[],exports=[],sources={'':{title:'Artifact',text:'Original artifact text.'},[first]:{title:'First PDF',filename:'first.pdf',text:'First PDF evidence.'},[second]:{title:'Second PDF',filename:'second.pdf',text:'Second PDF evidence.'}};
  const threadStore=await new DiscussionStore(join(dir,'threads.json')).init();
  const options={file:join(dir,'studies.json'),threadStore,readSource:async(artifactId,key)=>{assert.equal(artifactId,id);if(!sources[key])throw Error('Removed');return {...sources[key],artifactId:id,sourceKey:key,sha256:key||id,basis:'document'};},
   listSources:async()=>Object.entries(sources).map(([key,source])=>({key,title:source.title})),
   structureModel:{generateText:async r=>{const input=JSON.parse(r.input);calls.push(input);return {text:JSON.stringify({sections:[{start:0,title:input.title}]})};}},
   conversation:{generateText:async()=>({text:JSON.stringify({text:'A contextual answer.',html:'',title:'',height:240})})},saveArtifact:async v=>{exports.push(v);return v;}};
  service=await new StudyService(options).init();const a=studyKey(id,first),b=studyKey(id,second);
  await service.open(id);await service.annotate(id,{start:0,end:8,highlighted:true});const original=await service.get(id);
  await Promise.all([service.open(a),service.open(b)]);
  await Promise.all([service.organize(a),service.organize(b)]);await service.settled();
  assert.deepEqual(calls.map(c=>c.title).sort(),['First PDF','Second PDF']);
  assert.ok(calls.every(c=>c.blocks.map(b=>b.text).join('')===sources[c.title==='First PDF'?first:second].text));
  await Promise.all([service.annotate(a,{start:0,end:5,highlighted:true,note:'My first note'}),service.annotate(b,{start:0,end:6,highlighted:true})]);
  const annotation=(await service.get(a)).annotations[0];await service.ask(a,annotation.id,{text:'Explain this PDF.'});await service.settled();
  const t=await threadStore.get(annotation.id);assert.deepEqual(t.owner,{type:'artifact',id});assert.equal(t.study.sourceKey,first);
  assert.equal((await service.get(b)).annotations.length,1);assert.deepEqual(await service.get(id),original);
  await assert.rejects(service.ask(b,annotation.id,{text:'Wrong file'}),/Annotation not found/);
  const general=await threadStore.create({type:'artifact',id},'Shared artifact discussion');await threadStore.update(general.id,t=>t.messages.push({id:'m',role:'user',text:'General question'}));
  assert.ok((await service.get(b)).annotations.some(a=>a.id===general.id));
  const excerpts=await service.excerpts();assert.equal(excerpts.length,3);assert.ok(excerpts.every(e=>e.artifactId===id));assert.deepEqual(excerpts.map(e=>e.sourceKey||'').sort(),['',first,second]);assert.deepEqual(await service.excerpts(id),excerpts);assert.deepEqual(await service.excerpts(first),[]);
  await service.export(a);assert.match(exports[0].text,/Source file: first.pdf/);assert.match(exports[0].text,new RegExp('Source artifact: '+id));
  const previous=await service.get(a);await service.unhighlight(a,annotation.id);const unmarked=(await service.get(a)).annotations.find(x=>x.id===annotation.id);assert.equal(unmarked.highlighted,false);assert.deepEqual(unmarked.messages,previous.annotations.find(x=>x.id===annotation.id).messages);assert.deepEqual(unmarked.insertions,annotation.insertions);assert.deepEqual((await service.excerpts(id)).map(x=>x.sourceKey||'').sort(),['',second]);
  const before=await service.get(a);sources[first].text='Changed PDF contents';assert.deepEqual((await service.open(a)).source,before.source);
  delete sources[first];assert.deepEqual((await service.open(a)).source,before.source,'removal retains the pinned historical text');assert.ok(!(await service.listSources(id)).some(s=>s.key===first));
  service=await new StudyService(options).init();assert.deepEqual(await service.get(a),before);assert.equal((await service.get(b)).source.text,'Second PDF evidence.');
  const disk=JSON.parse(await readFile(options.file,'utf8'));assert.deepEqual(Object.keys(disk.studies).sort(),[id,a,b].sort());assert.equal(disk.studies[a].id,id);
 }finally{await service?.settled();await rm(dir,{recursive:true,force:true});}
});

test('source routes use separate identities for every operation and reject malformed or ambiguous selectors',async()=>{
 const calls=[],mock={listSources:async id=>{calls.push(['sources',id]);return [{key:first,title:'First PDF'}];},get:async id=>{calls.push(['get',id]);return null;}};
 for(const action of ['open','organize','regroup','annotate','ask','insert','removeInsertion','unhighlight','export'])mock[action]=async(...args)=>{calls.push([action,...args]);return {};};
 const app=createApplication({port:4173,handlers:[studyRoutes({ready:Promise.resolve(mock)})],assets:new Map(),readAsset:()=>{},logError:()=>{}});
 for(const [path,method] of [['sources','GET'],['','GET'],...['open','organize','regroup','annotations','ask','insert','remove-insertion','unhighlight','export'].map(p=>[p,'POST'])]){
  const res=response();await app(request(method,'/api/studies/'+id+(path?'/'+path:'')+'?source='+first,method==='POST'?'{}':undefined),res);assert.equal(res.status,200,path);
  assert.equal(calls.at(-1)[1],path==='sources'?id:studyKey(id,first));
 }
 for(const query of ['source=../../secret','source='+first+'&source='+second]){const res=response();await app(request('POST','/api/studies/'+id+'/open?'+query,'{}'),res);assert.equal(res.status,400);}
 assert.deepEqual(studyIdentity(studyKey(id,first)),{artifactId:id,sourceKey:first});assert.throws(()=>studyIdentity(id+':'+first+':extra'),/Invalid/);
});
