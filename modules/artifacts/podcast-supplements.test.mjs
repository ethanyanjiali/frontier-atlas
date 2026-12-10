import test from 'node:test';import assert from 'node:assert/strict';import {Readable} from 'node:stream';
import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {ArtifactStore} from './store.mjs';import {podcastSupplements} from './podcast-supplements.mjs';import {podcastTranscript} from './podcast-transcript.mjs';
const url='https://podscripts.co/podcasts/show/episode',text='Speaker: This is the podcast dialogue and its evidence. '.repeat(100);
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'atlas-podcast-'));const store=await new ArtifactStore(dir).init();try{const item=await store.put(Readable.from(['Original episode description']),{title:'Episode',autoSummary:false},{mimeType:'text/plain',source:{type:'url',originalUrl:'https://show.libsyn.com/episode'}});let verdict={sameEpisode:true,transcript:true,complete:true,publicAccess:true,reason:'Same episode and guest.'};let time=0,captures=0;
 const options={research:{models:async()=>({}),generateText:async()=>({text:JSON.stringify({podcast:true,candidates:[{url,title:'Transcript'}]})})},verifier:{generateText:async()=>({text:JSON.stringify(verdict)})},capture:async()=>{captures++;return {stream:Readable.from([text]),mimeType:'text/plain',finalUrl:url};},extract:async()=>({text:'Episode description'}),now:()=>time};
 await run({store,item,options,service:podcastSupplements(options),verdict,advance:()=>time=1000000,captures:()=>captures});}finally{await store.settled();await rm(dir,{recursive:true,force:true});}}
test('finding does not save; selected transcript joins original with provenance, no extra artifact',()=>fixture(async({store,item,service})=>{
 const result=await service.find(store,item.id);assert.equal(result.candidates.length,1);assert.equal((await store.get(item.id)).source.attachments?.length||0,0);
 const saved=await service.attach(store,item.id,result.candidates[0].token);assert.equal((await store.all()).length,1);assert.equal(saved.source.attachments[0].sourceUrl,url);assert.equal(await readFile(store.objectPath(item.id),'utf8'),'Original episode description');assert.match(await readFile(join(store.directory,'objects',saved.source.attachments[0].key),'utf8'),/Source: https:\/\/podscripts/);assert.equal(saved.summaryGeneration.status,'pending');
 await assert.rejects(service.attach(store,item.id,result.candidates[0].token),/expired/);assert.equal((await service.find(store,item.id)).candidates.length,0);
}));
test('related episode and show notes are rejected independently',()=>fixture(async({store,item,service,verdict})=>{verdict.sameEpisode=false;assert.equal((await service.find(store,item.id)).candidates.length,0);verdict.sameEpisode=true;verdict.transcript=false;assert.equal((await service.find(store,item.id)).candidates.length,0);}));
test('expired and cross-artifact candidates cannot be attached',()=>fixture(async({store,item,service,advance})=>{const result=await service.find(store,item.id),token=result.candidates[0].token;await assert.rejects(service.attach(store,'other',token),/expired/);advance();await assert.rejects(service.attach(store,item.id,token),/expired/);}));
test('deleted artifact cannot be resurrected by an outstanding candidate',()=>fixture(async({store,item,service})=>{const result=await service.find(store,item.id);await store.remove(item.id);await assert.rejects(service.attach(store,item.id,result.candidates[0].token));assert.equal((await store.all()).length,0);}));
test('non-podcast, unsupported research and capture failure are explicit',()=>fixture(async({store,item,options})=>{
 options.research.generateText=async()=>({text:'{"podcast":false,"candidates":[]}'});await assert.rejects(podcastSupplements(options).find(store,item.id),/podcast episodes only/);
 options.research.models=async()=>({capabilities:{webSearch:false}});await assert.rejects(podcastSupplements(options).find(store,item.id),/does not support/);
}));
test('duplicate saves from separate searches attach only once',()=>fixture(async({store,item,service})=>{const a=(await service.find(store,item.id)).candidates[0],b=(await service.find(store,item.id)).candidates[0];await service.attach(store,item.id,a.token);await assert.rejects(service.attach(store,item.id,b.token),/already attached/);assert.equal((await store.get(item.id)).source.attachments.length,1);}));
test('PodScripts transcript span extraction preserves timestamps and omits adjacent recommendations',()=>{
 const raw='<h1>Episode</h1><p>Show description</p><div class="psb-ep__paragraph"><span class="psb-ep__time">00:01</span><span class="psb-ep__sentence">Hello &amp; welcome.</span><span class="psb-ep__sentence">Our guest is here.</span></div><p>Unrelated recommendation</p>';
 assert.deepEqual(podcastTranscript(raw,'text/html',url),{title:'Episode',text:'00:01 Hello & welcome. Our guest is here.'});
});
test('capture failures and oversized pages cannot become transcript supplements',()=>fixture(async({store,item,options})=>{
 for(const capture of [async()=>{throw Error('unreachable');},async()=>({mimeType:'text/html',stream:Readable.from([Buffer.alloc(2*1024*1024+1)]),finalUrl:url})]){
  const result=await podcastSupplements({...options,capture}).find(store,item.id);assert.equal(result.candidates.length,0);assert.match(result.warning,/could not be verified/);
 }
 assert.equal((await store.get(item.id)).source.attachments?.length||0,0);
}));
test('source changes invalidate an already verified candidate',()=>fixture(async({store,item,service})=>{
 const result=await service.find(store,item.id);await store.commit(items=>{items[item.id].source.refetchedAt='2026-11-29T00:00:00Z';return items[item.id];});await assert.rejects(service.attach(store,item.id,result.candidates[0].token),/source changed/);
}));

test('podcast discovery and verification pass through real provider clients and role contracts',()=>fixture(async({store,item,options})=>{
 const {createLlmClient}=await import('../llm/index.mjs'),{createConversationClient}=await import('../conversation-runtime/index.mjs');const calls=[];
 const provider={requiresKey:false,capabilities:{webSearch:true},models:async()=>[{id:'fixture-model'}],generateText:async(config,request)=>{calls.push(request.purpose);assert.equal(config.provider,'fixture-private');return request.purpose==='artifact.find-podcast-transcript'?{text:JSON.stringify({podcast:true,candidates:[{url,title:'Episode transcript'}]})}:{text:JSON.stringify({sameEpisode:true,transcript:true,complete:true,publicAccess:true,reason:'Exact episode.'})};}};
 const config={readConfig:async()=>({provider:'fixture-private',model:'fixture-model'}),providers:{'fixture-private':provider}};
 const service=podcastSupplements({...options,research:createConversationClient(config),verifier:createLlmClient(config)});
 const found=await service.find(store,item.id);assert.equal(found.candidates.length,1);assert.deepEqual(calls,['artifact.find-podcast-transcript','artifact.verify-podcast-transcript']);
 await service.attach(store,item.id,found.candidates[0].token);assert.equal((await store.get(item.id)).source.attachments.length,1);
}));

test('PDF-backed podcast capture supplies extracted episode evidence to transcript research',()=>fixture(async({store,options})=>{
 const {default:PDFDocument}=await import('pdfkit');const pdf=new PDFDocument(),chunks=[];const bytes=new Promise((resolve,reject)=>{pdf.on('data',c=>chunks.push(c));pdf.on('end',()=>resolve(Buffer.concat(chunks)));pdf.on('error',reject);});pdf.text('All-In podcast. Databricks CEO Ali Ghodsi on enterprise AI. November 17, 2026.');pdf.end();
 const item=await store.put(Readable.from([await bytes]),{title:'Databricks CEO',autoSummary:false},{mimeType:'application/pdf',filename:'episode.pdf',source:{type:'url',originalUrl:'https://show.libsyn.com/databricks'}});
 let evidence;options.research.generateText=async request=>{evidence=JSON.parse(request.input);return {text:JSON.stringify({podcast:true,candidates:[{url,title:'Transcript'}]})};};
 const {extract,...realExtraction}=options;const result=await podcastSupplements(realExtraction).find(store,item.id);assert.match(evidence.text,/Ali Ghodsi/);assert.equal(result.candidates.length,1);
}));


test('incomplete, gated and unknown verification results never receive attach tokens',()=>fixture(async({store,item,service,verdict})=>{
 for(const field of ['complete','publicAccess']){verdict[field]=false;assert.equal((await service.find(store,item.id)).candidates.length,0);delete verdict[field];assert.equal((await service.find(store,item.id)).candidates.length,0);verdict[field]=true;}
 assert.equal((await store.get(item.id)).source.attachments?.length||0,0);
}));
test('login redirects and long teaser pages are rejected before model verification',()=>fixture(async({store,item,options})=>{
 let verified=0;options.verifier.generateText=async()=>{verified++;throw Error('must not verify');};
 for(const [finalUrl,tail] of [['https://example.com/login',''],[url,'Sign in to read the full transcript'],[url,'Transcript preview']]){
  options.capture=async()=>({mimeType:'text/html',finalUrl,stream:Readable.from(['<article><p>'+text+'</p></article><aside>'+tail+'</aside>'])});
  assert.equal((await podcastSupplements(options).find(store,item.id)).candidates.length,0);
 }
 assert.equal(verified,0);
}));
test('verification receives ending beyond old 70000 character cutoff',()=>fixture(async({store,item,options,verdict})=>{
 const full=text.repeat(15)+' END OF EPISODE: goodbye everyone.';
 options.capture=async()=>({mimeType:'text/plain',finalUrl:url,stream:Readable.from([full])});
 options.verifier.generateText=async request=>{const input=JSON.parse(request.input);assert.equal(input.candidate.text,full);assert.match(input.candidate.pageEnding,/goodbye everyone/);return {text:JSON.stringify(verdict)};};
 assert.equal((await podcastSupplements(options).find(store,item.id)).candidates.length,1);
}));

test('YouTube Inbox transcript lookup uses direct captions without podcast classification or saving the draft',()=>fixture(async({store,item,options})=>{
 await store.commit(items=>{items[item.id].source.originalUrl='https://www.youtube.com/watch?v=gnc7UgWWugE';items[item.id].inboxState='pending';});
 const youtube=async()=>({stream:Readable.from([JSON.stringify({videoId:'gnc7UgWWugE',url:'https://www.youtube.com/watch?v=gnc7UgWWugE',metadata:{title:'Interview'},transcript:{status:'available',language:'en',segments:[{offset:62,text:'Original English captions'}]}})])});
 const service=podcastSupplements({...options,youtube,research:{models:()=>assert.fail('Direct captions require no research model')}});
 const found=await service.find(store,item.id);assert.equal(found.candidates.length,1);const saved=await service.attach(store,item.id,found.candidates[0].token);assert.equal(saved.inboxState,'pending');assert.equal(saved.source.attachments.length,1);
 const unavailable=podcastSupplements({...options,youtube:async()=>({stream:Readable.from([JSON.stringify({videoId:'gnc7UgWWugE',transcript:{status:'unavailable'}})])})});await assert.rejects(unavailable.find(store,item.id),/captions are unavailable/);
}));
