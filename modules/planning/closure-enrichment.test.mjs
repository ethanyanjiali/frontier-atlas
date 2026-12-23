import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {PlanningService} from './service.mjs';
import {PlanningStore,applyAction} from './store.mjs';
import {closureJob,closureUrls} from './closure-enrichment.mjs';
import {planningRoutes} from './routes.mjs';
import {createApplication} from '../../lib/application.mjs';
import {request,response} from '../../test/http-fixture.mjs';
import {createConversationClient} from '../conversation-runtime/index.mjs';

const gate=()=>{let release;const promise=new Promise(r=>release=r);return {promise,release};};
const output=(r,changes={})=>({model:'custom-model',text:JSON.stringify({summary:'Completed result',situation:'The deliverable is available.',note:'Recorded the delivered result.',readUrls:JSON.parse(r.input).sources.filter(s=>!s.unavailable).map(s=>s.url),...changes})});
async function fixture(t,overrides={}){
 const directory=await mkdtemp(join(tmpdir(),'atlas-closure-'));
 const options={directory,graphId:'fixture-graph',readUrl:async url=>({title:'Delivered result',text:'The finished report contains the benchmark results.',provenance:'provider-plugin'}),conversation:{generateText:async r=>output(r)},...overrides};
 const service=await new PlanningService(options).init();
 t.after(async()=>{await service.close();await rm(directory,{recursive:true,force:true});});
 return {service,options};
}
const add=(service,title='Task')=>service.store.change(s=>applyAction(s,{action:'create',kind:'task',title}));
const complete=async(service,item,note='Done: https://example.com/result')=>service.action({action:'close',id:item.id,status:'completed',note,revision:(await service.state()).revision});
async function settled(service){while(service.jobs.size)await Promise.all([...service.jobs]);}

test('completion button closes immediately; configured custom provider receives fetched evidence and updates the archived task',async t=>{
 const started=gate(),release=gate(),requests=[];
 const conversation=createConversationClient({readConfig:async()=>({provider:'private-fixture',model:'private-model',credentials:{token:'fixture-secret'}}),providers:{'private-fixture':{requiresKey:false,generateText:async(config,r)=>{requests.push({config,r});return output(r);}}}});
 const {service}=await fixture(t,{conversation,readUrl:async url=>{assert.equal(url,'https://internal.example/report');started.release();await release.promise;return {title:'Report',text:'Verified internal deliverable.',provenance:'provider-plugin'};}});
 const item=await add(service);await service.store.change(s=>{s.model='selected-private';s.effort='high';});
 const app=createApplication({port:4173,handlers:[planningRoutes({ready:service,graphId:'fixture-graph'})],assets:new Map(),readAsset:assert.fail,logError:assert.fail});
 const res=response();await app(request('POST','/api/planning/action',JSON.stringify({action:'close',id:item.id,status:'completed',note:'Finished [report](https://internal.example/report).',revision:(await service.state()).revision})),res);
 assert.equal(res.status,200);assert.equal(res.json().items[0].status,'completed');await started.promise;
 try{assert.equal(requests.length,0);assert.equal((await service.state()).items[0].timeline.at(-1).actor,'user');assert.equal(await service.busy(),true);}finally{release.release();}
 await settled(service);
 const state=await service.state(),updated=state.items[0];
 assert.equal(updated.status,'completed');assert.equal(updated.enrichment.status,'complete');assert.equal(updated.timeline.at(-1).actor,'assistant');assert.equal(updated.timeline.at(-1).sources[0].text,'Verified internal deliverable.');assert.equal(updated.timeline.at(-1).sources[0].provenance,'provider-plugin');
 assert.equal(updated.timeline[1].text,'Finished [report](https://internal.example/report).');assert.equal(updated.summary,'Completed result');assert.equal(state.messages.length,0);assert.equal(state.run,null);assert.doesNotMatch(JSON.stringify(state),/fixture-secret/);
 assert.equal(requests[0].r.purpose,'planning.closure');assert.equal(requests[0].r.model,'selected-private');assert.equal(requests[0].r.reasoningEffort,'high');assert.equal(requests[0].config.model,'selected-private');assert.equal(requests[0].config.credentials.token,'fixture-secret');
 assert.match(JSON.parse(requests[0].r.input).sources[0].text,/Verified internal/);
 await assert.rejects(service.enrich(item.id),/already updated/);assert.equal(requests.length,1);
});

test('closures queue behind an active Planning conversation and process multiple tasks once',async t=>{
 const started=gate(),release=gate(),ids=[];
 const {service}=await fixture(t,{conversation:{generateText:async r=>{
  if(r.purpose==='planning.turn'){started.release();await release.promise;return {text:JSON.stringify({kind:'answer',text:'Done',tool:'',arguments:''})};}
  ids.push(JSON.parse(r.input).item.id);return output(r);
 }}});
 const a=await add(service,'First'),b=await add(service,'Second');await service.ask({text:'Review my plan',revision:(await service.state()).revision});await started.promise;
 try{await complete(service,a);await complete(service,b);assert.deepEqual(ids,[]);assert.ok((await service.state()).items.every(i=>i.status==='completed'));}finally{release.release();}
 await settled(service);assert.deepEqual(ids,[a.id,b.id]);assert.ok((await service.state()).items.every(i=>i.enrichment.status==='complete'));assert.equal((await service.state()).messages.length,2);
});

test('failed link reads retain completion, record unavailable evidence, and retry without creating a new task',async t=>{
 let available=false,calls=0;
 const {service}=await fixture(t,{readUrl:async url=>{calls++;if(url.endsWith('/private')&&!available)throw Error('private credentials or response body');return {text:'Read '+url};}});
 const item=await add(service);await complete(service,item,'Results: https://example.com/public and https://example.com/private');await settled(service);
 let updated=(await service.state()).items[0];assert.equal(updated.status,'completed');assert.equal(updated.enrichment.status,'partial');assert.match(updated.enrichment.error,/Context saved.*links could not be read/);assert.equal(updated.timeline.at(-1).sources[1].unavailable,true);assert.doesNotMatch(JSON.stringify(updated),/private credentials/);
 assert.equal(calls,2);available=true;await service.enrich(item.id);await settled(service);updated=(await service.state()).items[0];assert.equal(updated.enrichment.status,'complete');assert.equal(updated.timeline.at(-1).sources[1].text,'Read https://example.com/private');assert.equal((await service.state()).items.length,1);assert.equal(calls,3);
});

test('provider claims cannot turn missing evidence into a verified read',async t=>{
 const {service}=await fixture(t,{readUrl:async()=>{throw Error('Unavailable to source reader');},conversation:{generateText:async r=>{const {sources}=JSON.parse(r.input);assert.equal(sources[0].unavailable,true);assert.match(r.instructions,/native tools/);return output(r,{readUrls:[sources[0].url],note:'Provider read the internal result using its connected tools.'});}}});
 const item=await add(service);await complete(service,item);await settled(service);const updated=(await service.state()).items[0];assert.equal(updated.enrichment.status,'partial');assert.equal(updated.timeline.at(-1).sources[0].verified,false);
});

test('reopening and closing again prevents an earlier result from changing the new completion',async t=>{
 const started=gate(),release=gate();let calls=0;
 const {service}=await fixture(t,{conversation:{generateText:async r=>{calls++;if(calls===1){started.release();await release.promise;}return output(r,{summary:calls===1?'Obsolete result':'New completion'});}}});
 const item=await add(service);await complete(service,item);await started.promise;
 try{await service.action({action:'reopen',id:item.id,revision:(await service.state()).revision});await complete(service,item,'New note https://example.com/new');}finally{release.release();}
 await settled(service);const updated=(await service.state()).items[0];assert.equal(updated.summary,'New completion');assert.equal(updated.timeline.filter(e=>e.actor==='assistant').length,1);assert.doesNotMatch(JSON.stringify(updated),/Obsolete result/);assert.equal(calls,2);
});

test('manual edits made during enrichment survive and make the old result retryable',async t=>{
 const started=gate(),release=gate();
 const {service}=await fixture(t,{conversation:{generateText:async r=>{started.release();await release.promise;return output(r);}}});
 const item=await add(service);await complete(service,item);await started.promise;
 try{await service.action({action:'update',id:item.id,summary:'My newer summary',revision:(await service.state()).revision});}finally{release.release();}
 await settled(service);const updated=(await service.state()).items[0];assert.equal(updated.summary,'My newer summary');assert.equal(updated.enrichment.status,'error');assert.match(updated.enrichment.error,/Task changed/);assert.equal(updated.timeline.filter(e=>e.actor==='assistant').length,0);
});

test('pending and interrupted closures resume on startup without replaying completed work',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-closure-restart-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const store=await new PlanningStore(directory).init();
 for(const status of ['pending','running','complete'])await store.change(s=>{const item=applyAction(s,{action:'create',kind:'task',title:status});applyAction(s,{action:'close',id:item.id,status:'completed',note:'Result https://example.com/report'});item.enrichment={...closureJob('Result https://example.com/report'),status};});
 const titles=[];const options={directory,graphId:'fixture',readUrl:async()=>({text:'Delivered'}),conversation:{generateText:async r=>{titles.push(JSON.parse(r.input).item.title);return output(r);}}};
 const service=await new PlanningService(options).init();await settled(service);await service.close();assert.deepEqual(titles,['pending','running']);
 const restarted=await new PlanningService(options).init();await settled(restarted);await restarted.close();assert.equal(titles.length,2);
});

test('provider failure preserves the closure note, stays retryable, and never exposes raw errors',async t=>{
 const {service}=await fixture(t,{conversation:{generateText:async()=>{throw Error('private provider token');}}});const item=await add(service);
 await complete(service,item);await settled(service);const state=await service.state();assert.equal(state.items[0].status,'completed');assert.equal(state.items[0].enrichment.status,'error');assert.equal(state.items[0].timeline.length,2);assert.match(state.items[0].timeline[1].text,/https:/);assert.doesNotMatch(JSON.stringify(state),/private provider token/);assert.equal(state.run,null);
});

test('read-only state prevents background context and error writes',async t=>{
 const started=gate(),release=gate();let writable=true;
 const {service}=await fixture(t,{canWrite:async()=>writable,conversation:{generateText:async r=>{started.release();await release.promise;return output(r);}}});const item=await add(service);
 await complete(service,item);await started.promise;writable=false;release.release();await settled(service);const updated=(await service.state()).items[0];assert.equal(updated.timeline.length,2);assert.equal(updated.enrichment.status,'running');await assert.rejects(service.enrich(item.id),e=>e.status===423);
});

test('completion links support Markdown, punctuation, deduplication and balanced URL parentheses',()=>{
 assert.deepEqual(closureUrls('See [report](https://example.com/a_(b)). Also <https://example.com/a_(b)> and https://example.com/c, plus https://user:secret@example.com/.'),['https://example.com/a_(b)','https://example.com/c']);
 assert.deepEqual(closureUrls('No links here'),[]);assert.throws(()=>closureUrls(Array.from({length:13},(_,n)=>`https://example.com/${n}`).join(' ')),/12 completion links/);
});

test('shutdown leaves queued work durable and restart picks it up after the other agent releases its lease',async t=>{
 const {service,options}=await fixture(t),item=await add(service),release=await service.store.lock('agent',0);
 try{await complete(service,item);await settled(service);await service.close();assert.equal((await service.state()).items[0].enrichment.status,'pending');}finally{await release();}
 const reopened=await new PlanningService(options).init();try{await settled(reopened);assert.equal((await reopened.state()).items[0].enrichment.status,'complete');}finally{await reopened.close();}
});

test('invalid model output or invented sources cannot replace task context',async t=>{
 const {service}=await fixture(t,{conversation:{generateText:async r=>output(r,{readUrls:['https://not-supplied.example/']})}}),item=await add(service);
 await complete(service,item);await settled(service);const updated=(await service.state()).items[0];assert.equal(updated.enrichment.status,'error');assert.equal(updated.summary,'');assert.equal(updated.timeline.length,2);assert.doesNotMatch(JSON.stringify(updated),/not-supplied/);
});

test('closing with no note or deleting an item does not start enrichment',async t=>{
 const {service}=await fixture(t,{readUrl:assert.fail,conversation:{generateText:assert.fail}}),a=await add(service),b=await add(service);
 await complete(service,a,'');await service.action({action:'close',id:b.id,status:'deleted',note:'https://example.com/result',revision:(await service.state()).revision});await settled(service);
 assert.equal((await service.state()).items[0].enrichment,undefined);
});

test('without a reader, completion uses the saved note with provider tools disabled',async t=>{
 let input,policy;
 const {service}=await fixture(t,{readUrl:null,conversation:{generateText:async r=>{policy=r.agentPolicy;input=JSON.parse(r.input);return output(r);}}});
 const item=await add(service);await complete(service,item);await settled(service);
 assert.equal(policy.toolAccess,'none');assert.match(input.completionNote,/Done/);assert.equal(input.sources[0].unavailable,true);
 const updated=(await service.state()).items[0];assert.equal(updated.summary,'Completed result');assert.equal(updated.enrichment.status,'partial');
});
