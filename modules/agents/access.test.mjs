import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AgentAccess,agentsRoutes} from './index.mjs';

async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'atlas-role-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const state={writable:true,prefs:[{id:'pref',scope:'graph',text:'Use fewer headings'}],p:{entries:[{id:'mine',kind:'decision',text:'Draft separately',origin:'manual',evidence:'private'}],hidden:[]}};
 const host={file:join(root,'grants.json'),canWrite:async()=>state.writable,
  targets:async source=>[{id:'one',name:source,chat:'secret text'},{id:'two',name:'Other'}],
  shared:async()=>state.prefs,summary:async id=>id==='one'?state.p:{hidden:[],entries:[]},
  change:async(id,input)=>{state.action={id,...input};}};
 const access=new AgentAccess(host);
 const call=async(role,id,purpose,client=access)=>client.wrap({generateText:r=>r}).generateText({
  purpose,memoryInstance:{role,id},instructions:'Follow the task',input:JSON.stringify({evidence:'original'})});
 const save=async(role,id,selected,fields={})=>access.save({role,id,selected,confirm:true,version:(await access.read()).version,...fields});
 return {state,host,access,save,call};
}
test('one agent per role independent of chat count, graph and personal permissions are separate',async t=>{
 const {access,host,state,call,save}=await fixture(t);
 state.prefs.push({id:'p2',scope:'personal',text:'Metric units'});
 const ask=(id,client)=>call('node',id,'discussion.turn',client);
 assert.deepEqual(JSON.parse((await ask('one')).input),{evidence:'original'});
 await save('node','default',['graph:pref']);
 await save('artifact','default',['personal:p2']);
 for(const id of ['one','two']){
  const answer=await ask(id,new AgentAccess(host));
  assert.deepEqual(JSON.parse(answer.input).atlasGuidance,[{kind:'preference',scope:'graph',text:'Use fewer headings'}]);
  assert.ok(!('memoryInstance' in answer));
 }
 assert.doesNotMatch(await readFile(host.file,'utf8'),/headings/);
 assert.equal(JSON.parse((await call('artifact','one','discussion.turn')).input).atlasGuidance[0].text,'Metric units');
 for(const r of [await call('study','one','study.turn'),await call('node','one','dashboard.research')])
  assert.ok(!JSON.parse(r.input).atlasGuidance);
 state.prefs=[];
 assert.ok(!JSON.parse((await ask('one')).input).atlasGuidance);
 await save('node','default',[]);
 assert.equal((await access.read()).grants['node:default'],undefined);
});
test('authorized guidance identifies scope and prioritizes narrower guidance regardless of selection order',async t=>{
 const {state,save,call}=await fixture(t);
 state.prefs.unshift({id:'personal',scope:'personal',text:'Use a formal tone'});
 await save('planning','default',['personal:personal','graph:pref','project:one:mine']);
 const result=await call('planning','current','planning.turn');
 const guidance=JSON.parse(result.input).atlasGuidance;
 assert.deepEqual(guidance.map(c=>c.scope),['project','graph','personal']);
 assert.doesNotMatch(result.input,/private|one:mine/);
 assert.match(result.instructions,/current user instructions/);
});
test('retiring assignments pauses both grants for that role without broadening or deleting access records',async t=>{
 const {access,save,call,host}=await fixture(t);
 const ask=async id=>JSON.parse((await call('study',id,'study.turn',new AgentAccess(host))).input).atlasGuidance;
 const agents=[{id:'books',role:'study',name:'Books',targets:['one']}];
 const grants={'study:default':['graph:pref'],'study:books':['project:one:mine']};
 const previous=JSON.stringify({schema:2,version:'old',agents,grants:{...grants,'node:default':['graph:pref']}});
 await writeFile(host.file,previous);
 assert.equal(await ask('one'),undefined);
 assert.equal(await ask('two'),undefined);
 const view=await access.directory();
 assert.deepEqual(view.pausedRoles,['study']);
 assert.deepEqual(view.grants,{'node:default':['graph:pref']});
 assert.doesNotMatch(JSON.stringify(view),/Books/);
 for(const action of ['create','edit','remove','grant'])
  await assert.rejects(save('study',action==='create'?null:'books',[],{action,name:'Books',targets:['one']}),/changed/);
 assert.equal(await readFile(host.file,'utf8'),previous);
 await save('planning','default',['graph:pref']);
 assert.equal(await ask('one'),undefined);
 await save('study','default',['graph:pref']);
 assert.deepEqual((await access.directory()).pausedRoles,[]);
 assert.deepEqual((await access.read()).retired,{agents,grants});
 for(const id of ['one','two'])assert.deepEqual(await ask(id),[{kind:'preference',scope:'graph',text:'Use fewer headings'}]);
});
test('project analysis reads only its own selected entries, honors exceptions and ignores conflicts',async t=>{
 const {state,save,call}=await fixture(t);
 await assert.rejects(save('summary','default',['project:one:mine']),/changed/);
 await assert.rejects(save('planning','default',['project:two:mine']),/changed/);
 await save('analysis','default',['graph:pref','project:one:mine']);
 const run=async(id='one')=>JSON.parse((await call('analysis',id,'projects.final-analysis')).input).atlasGuidance;
 assert.equal((await run()).length,2);
 assert.equal((await run('two')).length,1);
 assert.doesNotMatch(JSON.stringify(await run()),/private/);
 assert.ok(!JSON.parse((await call('progress','one','projects.progress-summary')).input).atlasGuidance);
 state.p.hidden=['pref'];assert.equal((await run()).length,1);
 state.p.entries[0].conflict=true;assert.equal(await run(),undefined);
 state.p.entries[0].conflict=false;state.p.entries[0].reason='Only supported by assistant messages';assert.equal((await run()).length,1);
 state.p.entries[0].revoked=true;assert.equal(await run(),undefined);
 await save('consolidation','default',[],{version:'ledger',project:'one'});
 assert.deepEqual(state.action,{id:'one',action:'prior',version:'ledger',ids:[]});
});
test('background grants exclude public lookup workers, direct progress questions, other tasks and stale edits',async t=>{
 const {access,host,state,call,save}=await fixture(t);
 await save('research','default',['graph:pref']);
 assert.ok(JSON.parse((await call('research','one','dashboard.render')).input).atlasGuidance);
 for(const purpose of ['dashboard.research','dashboard.research-plan','dashboard.table-data','projects.progress-question','artifact.research-date','artifact.enrich'])
  assert.ok(!JSON.parse((await call('research','one',purpose)).input).atlasGuidance);
 await assert.rejects(save('summary','default',['graph:pref'],{version:null}),/changed/);
 await assert.rejects(save('summary','missing',['graph:pref']),/changed/);
 await assert.rejects(save('dates','default',['graph:pref']),/review/);
 await assert.rejects(save('summary','default',['graph:pref'],{confirm:false}),/review/);
 state.writable=false;await assert.rejects(save('summary','default',['graph:pref']),/read-only/);
 await writeFile(host.file,'invalid');await assert.rejects(access.directory(),/unavailable/);
 assert.ok(!JSON.parse((await call('research','one','dashboard.render')).input).atlasGuidance);
});
test('directory never loads work or conversation lists and commits only one concurrent grant',async t=>{
 const {access}=await fixture(t);
 let queries=0;
 access.targets=async()=>{queries++;throw Error('private error');};
 const route=agentsRoutes({access});
 const request=async body=>{
  let result;
  await route({method:body?'POST':'GET',async *[Symbol.asyncIterator](){yield JSON.stringify(body);}},
   {writeHead(){},end:v=>{result=JSON.parse(v);}},'/api/agents/access');
  return result;
 };
 const view=await request();
 assert.equal(queries,0);assert.ok(!('agents' in view));
 for(const id of ['study','node','artifact','planning'])assert.equal(view.roles.filter(r=>r.id===id).length,1);
 const body={selected:['graph:pref'],version:null,confirm:true,role:'summary',id:'default'};
 const results=await Promise.allSettled([request(body),request(body)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.deepEqual((await request()).grants,{'summary:default':['graph:pref']});
});
test('legacy work-specific permissions stay inactive and cannot broaden to the entire role',async t=>{
 const {host,access,save,call}=await fixture(t);
 const grants={'study:one':['pref'],'discussion:two':['pref']};
 await writeFile(host.file,JSON.stringify({schema:1,version:'previous',grants}));
 assert.equal((await access.directory()).legacyCount,2);
 assert.equal(JSON.parse((await call('study','one','study.turn')).input).atlasGuidance,undefined);
 await save('planning','default',['graph:pref']);
 assert.deepEqual((await access.read()).legacy,grants);
 assert.equal(JSON.parse((await call('study','two','study.turn')).input).atlasGuidance,undefined);
});
