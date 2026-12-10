import test from 'node:test';import assert from 'node:assert/strict';
import {codevizClient} from './codeviz-client.mjs';import {codebaseAgent} from './codebase-agent.mjs';
import {codebasePreferenceKey,codebaseQueryKey} from '../../dist/graph-codebase-link.js';
import {cityMarkup} from '../../dist/graph-city.js';import {graphNodeMarkup} from '../../dist/graph-mind.js';

const catalog={machines:[{id:'local',label:'This Mac',state:'connected'},{id:'box1',label:'Dev box',host:'dev.test',state:'connected'}],codebases:[{id:'local/repo',path:'/repo',name:'Local repo'},{id:'box1/repo',path:'/repo',name:'Remote repo',revision:'abc',indexer_outdated:true}]};
function client(handler,options={}){let tokenReads=0;const calls=[];return {calls,get tokenReads(){return tokenReads;},api:codevizClient({home:'/fixture',read:async p=>p.endsWith('server.json')?JSON.stringify({agent_url:'http://127.0.0.1:43210',agent_token_file:'/fixture/token'}):(++tokenReads,'a'.repeat(32)),fetcher:async(url,init)=>{assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer '+'a'.repeat(32));const path=new URL(url).pathname;calls.push({path,init});return new Response(JSON.stringify(await handler(path,init)),{status:200});},sleep:async()=>{},...options})};}
test('exact linked machine/path resolves through the gateway and polls one unsaved question',async()=>{
 let polls=0,activity=0;const c=client(path=>path==='/v1/codebases'?catalog:path.endsWith('/ask')?{id:'job123',status:'queued'}:++polls===1?{status:'running'}:{status:'done',result:{answer:'See src/run.py:42.',model:'box-model',revision:'newrev'}});
 const result=await c.api.query({source:'/repo/',backend:'dev.test',path:'scheduler'},{action:'ask',question:'How are batches scheduled?',onActivity:async()=>activity++});
 assert.equal(result.text,'See src/run.py:42.');assert.equal(result.model,'box-model');assert.equal(result.revision,'newrev');assert.equal(result.indexerOutdated,true);assert.equal(activity,1);assert.equal(c.calls[1].path,'/v1/codebases/box1/repo/ask');assert.deepEqual(JSON.parse(c.calls[1].init.body),{question:'How are batches scheduled?',component:'scheduler'});assert.equal(c.calls[2].path,'/v1/jobs/box1/job123');assert.equal(c.tokenReads,c.calls.length);assert.ok(!JSON.stringify(result).includes('Bearer'));
});
test('overview is read-only and preserves saved diagram freshness',async()=>{
 const c=client(path=>path==='/v1/codebases'?catalog:{markdown:'Architecture',revision:'abc',diagram:{made_at:'2026-12-09'}});
 assert.deepEqual(await c.api.query({source:'/repo'},{action:'overview'}),{codebase:'Local repo',revision:'abc',madeAt:'2026-12-09',indexerOutdated:false,text:'Architecture',partial:false});assert.ok(c.calls.every(c=>c.init.method==='GET'));
});
test('never guesses a codebase by basename, crosses machines, or accepts gateway redirects',async()=>{
 for(const target of [{source:'/other/repo'},{source:'/repo',backend:'missing'},{source:'https://example.test/repo.git'}]){const c=client(()=>catalog);await assert.rejects(c.api.query(target,{action:'ask',question:'test'}));assert.equal(c.calls.length,1);}
 let calls=0;const api=codevizClient({read:async()=>JSON.stringify({agent_url:'https://external.test',agent_token_file:'/secret'}),fetcher:()=>{calls++;}});await assert.rejects(api.query({source:'/repo'},{action:'overview'}),/discovery is invalid/);assert.equal(calls,0);
});
test('token rotation retries once, unavailable machines and failed jobs have actionable errors',async()=>{
 let reads=0,calls=0;const api=codevizClient({read:async p=>p.endsWith('server.json')?JSON.stringify({agent_url:'http://127.0.0.1:43210',agent_token_file:'/token'}):String(++reads).repeat(32),fetcher:async(url,init)=>{calls++;if(calls===1)return new Response('{}',{status:401});assert.equal(init.headers.Authorization,'Bearer '+String(reads).repeat(32));return new Response(JSON.stringify(url.endsWith('/codebases')?catalog:{markdown:'Ready'}));}});
 await api.query({source:'/repo'},{action:'overview'});assert.equal(reads,3);
 for(const [status,message] of [[403,/Let tools/],[503,/Connect this machine/]]){const c=client(()=>null,{fetcher:async()=>new Response('{}',{status})});await assert.rejects(c.api.query({source:'/repo'},{action:'overview'}),message);}
 const failed=client(path=>path.endsWith('/codebases')?catalog:{id:'job123',status:'error',error_info:{title:'unsafe diagnostics'}});await assert.rejects(failed.api.query({source:'/repo'},{action:'ask',question:'test'}),/could not answer/);
});
test('polling is bounded and revoked access stops further requests',async()=>{
 let clock=0;const c=client(path=>path.endsWith('/codebases')?catalog:{id:'job123',status:'running'},{now:()=>clock,sleep:async()=>{clock+=2000;},timeout:3000});await assert.rejects(c.api.query({source:'/repo'},{action:'ask',question:'test'}),/three minutes/);assert.ok(c.calls.length<=4);
 let allowed=true;const revoked=client(path=>{if(path.endsWith('/ask'))allowed=false;return path.endsWith('/codebases')?catalog:{id:'job123',status:'running'};});await assert.rejects(revoked.api.query({source:'/repo'},{action:'ask',question:'test',authorize:async()=>{if(!allowed)throw Error('revoked');}}),/revoked/);assert.equal(revoked.calls.length,2);
});
test('topic permission follows UUID and exact destination; archive/remove/relink revoke access without mutations',async()=>{
 const node={id:'topic',uuid:'permanent',title:'Repo',parent:null},nodes=[node],prefs={[codebasePreferenceKey(node.uuid)]:'/repo'};let calls=0;
 const service=codebaseAgent({readGraph:async()=>({nodes}),readPreferences:async()=>prefs,client:{query:async(target,{authorize})=>{calls++;await authorize();assert.equal(target.source,'/repo');return {text:'Code evidence'};}}});
 const owner={type:'node',id:node.id};assert.equal((await service.catalog())[0].enabled,false);await assert.rejects(service.tool(owner,{action:'ask',question:'How?'}),/Enable Allow/);assert.equal(calls,0);
 prefs[codebaseQueryKey(node.uuid)]='/repo';node.title='Renamed';assert.equal((await service.tool(owner,{action:'ask',question:'How?'})).title,'Renamed');
 prefs[codebasePreferenceKey(node.uuid)]='/another';await assert.rejects(service.tool(owner,{action:'overview'}),/Enable Allow/);node.archivedAt='now';assert.deepEqual(await service.catalog(),[]);delete node.archivedAt;prefs[codebasePreferenceKey(node.uuid)]='';assert.deepEqual(await service.catalog(),[]);
});
test('both graph presentations show an accessible badge only when linked',()=>{
 const n={id:'topic',title:'Repository',width:160,height:64,x:0,y:0,parent:'root',depth:1,lines:['Repository'],hiddenCount:4},before=structuredClone(n);
 for(const renderer of [cityMarkup,graphNodeMarkup]){const options={scale:.5,selected:false,color:'#333'};assert.doesNotMatch(renderer(n,options),/codebase-badge/);const html=renderer(n,{...options,codebase:true});assert.match(html,/aria-label="Linked to Codeviz"/);assert.match(html,/class="cluster"/);}
 assert.deepEqual(n,before);
});
