import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {inspectPlugin,loadPlugin} from './registry.mjs';
import {agentSessions} from '../agent-sessions/index.mjs';
import {dreamSource} from '../projects/dream-source.mjs';
import {memoryEvidence} from '../projects/memory.mjs';
import {Projects} from '../projects/service.mjs';

test('kit launches an independent CLI, retries and resumes an opaque ID with scoped context',async t=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-custom-cli-')),binary=join(root,'fixture cli');
 let service;t.after(async()=>{await service?.close();await rm(root,{recursive:true,force:true});});
 await writeFile(binary,`#!${process.execPath}
 const fs=require('node:fs'),[action,...args]=process.argv.slice(2);
 const sessionId='Team/Case:42';
 fs.appendFileSync('actions',action+'\\n');
 if(action!=='allocate'&&args[args.indexOf('--id')+1]!==sessionId)process.exit(1);
 if(action==='start'||action==='resume'){
  if(!fs.readFileSync(args.at(-1),'utf8').includes('Fixture objective'))process.exit(2);
  if(!fs.existsSync('retry')){fs.writeFileSync('retry','');throw Error('private-error');}
 }
 console.log(JSON.stringify({sessionId,opened:true,text:'Fixture update'}));
 `,{mode:0o700});
 const info=await inspectPlugin(resolve('examples/private-provider/custom-agent/plugin.json'));
 const {agent}=await loadPlugin(info);
 let active=false,attempts=0;
 const sessions=agentSessions({clients:[{...agent,driver:{...agent.driver,
  terminalStatus:async(_,r)=>({sessionId:r.sessionId,directory:r.directory,running:active,tty:'/dev/ttys123'})},config:{settings:{binary},credentials:{}}}],platform:'darwin',contextRoot:join(root,'private'),runner:async(_,args)=>{
  if(args[1].includes('choose folder'))return {code:0,stdout:root};
  if(args[1].includes('selected tab'))return {code:0,stdout:'focused'};
  assert.ok(args[2].includes("'Team/Case:42'"));
  assert.ok(args[2].includes(++attempts<=2?"'start'":"'resume'"));
  active=attempts>1;
  return {code:active?0:1,stdout:'/dev/ttys123'};
 }});
 assert.equal(sessions.list().at(-1).capabilities.progressCheck,true);
 assert.ok(!JSON.stringify(sessions.list()).includes(root));
 service=await new Projects({directory:join(root,'projects'),graphId:'test',sessions,knowledge:{catalog:async()=>({nodes:[],artifacts:[]})}}).init();
 service.bridge.start=async()=>{service.bridge.url='http://127.0.0.1:1';};

 const p=await service.create({name:'Fixture',objective:'Fixture objective'});
 const launch=async()=>service.launch(p.id,{client:agent.id,version:(await service.store.get(p.id)).version});
 await assert.rejects(launch(),e=>e.code==='AGENT_TERMINAL'&&!e.message.includes('private-error'));assert.equal(service.bridge.tokens.size,0);
 await launch();assert.equal((await launch()).focused,true);active=false;await launch();assert.equal(attempts,3);
 const saved=await service.store.get(p.id),session=saved.sessions[0];
 assert.equal(saved.sessions.length,1);assert.equal(session.reference,'Team/Case:42');
 assert.equal(await sessions.key(session),'plugin:internal-cli:Team/Case:42');
 assert.equal((await sessions.ask(session,'Status?')).text,'Fixture update');
 assert.equal(await readFile(join(root,'actions'),'utf8'),'allocate\nreport\n');
 assert.ok(!JSON.stringify(saved).includes(binary));
});
test('launch-only plugins omit progress and reject mismatched replies',async()=>{
 const info=await inspectPlugin(resolve('examples/private-provider/custom-agent/plugin.json'));
 const load=driver=>loadPlugin(info,{importer:async()=>({createPlugin:()=>({agent:driver})})});
 await assert.rejects(load({}),/createSession/);
 const driver={createSession:async()=>({sessionId:'A'}),openSession:async()=>({sessionId:'B',opened:true})};
 const {agent}=await load(driver),sessions=agentSessions({clients:[agent]});
 assert.equal(sessions.supports(agent.id),false);
 assert.equal(sessions.list().at(-1).capabilities.progressCheck,false);
 const wrong=await load({...driver,checkProgress:async()=>({sessionId:'B',text:'wrong'})});
 await assert.rejects(agentSessions({clients:[wrong.agent]}).ask({client:agent.id,reference:'A'},'Status?'),/Invalid progress/);
});

test('approved custom session supplies a Dream range and isolated consultation without native forks',async()=>{
 const info=await inspectPlugin(resolve('examples/private-provider/custom-agent/plugin.json'));
 const load=agent=>loadPlugin(info,{importer:async()=>({createPlugin:()=>({agent})})});
 const driver={createSession:assert.fail,openSession:assert.fail,checkProgress:assert.fail,
  consultMemory:async(_,r)=>({sessionId:r.sessionId,isolated:true,text:'Q1: stock.js'})};
 await assert.rejects(load(driver),/readMemory/);
 let messages=[];
 const {agent}=await load({...driver,readMemory:async(_,r)=>({sessionId:r.sessionId,updatedAt:'2026-12-28T12:00:00Z',complete:true,messages})});
 const session={id:'current',client:agent.id,reference:'Case/42',directory:tmpdir()};
 const p={id:'sample',version:1,status:'active',formatVersion:2,sessions:[session],currentSessionId:session.id};
 const projects={sessions:agentSessions({clients:[agent]}),launches:new Set(),store:{get:async()=>p},
  evidence:(...args)=>memoryEvidence(projects,...args)};
 const from=await dreamSource(projects,p).boundary();
 messages=[{role:'user',text:'Use inventory'}];
 const source=dreamSource(projects,p),to=await source.boundary();
 assert.equal((await source.evidence({range:{...source.identity,from,to}})).rows[0].text,'Use inventory');
 assert.equal(await source.consult('[]',new AbortController().signal),'Q1: stock.js');
 assert.equal(messages.length,1);
});

test('concurrent custom imports refresh only their own bridge and never create or open a session',async t=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-plugin-import-'));
 const calls=[],main={provider:'codex'},reference='Remote/Case:9';
 let offline=false,identity='source-1';
 const clients=['one','two'].map(label=>({
  id:'plugin:'+label,label,protocol:'custom',
  prepare:async()=>{
   if(offline&&label==='one')throw Error('unavailable');
   const n=calls.push(label);
   return {settings:{label},credentials:{token:label+n}};
  },
  driver:{
   createSession:assert.fail,openSession:assert.fail,
   inspectSession:async({settings,credentials},{sessionId})=>{
    assert.equal(settings.label,label);assert.ok(credentials.token.startsWith(label));
    if(sessionId==='unauthorized')return {error:'auth'};
    return {sessionId,verified:true,identity,title:label};
   },
   searchSessions:async()=>[{sessionId:reference,title:label,secret:'omit'}]
  }
 }));
 const sessions=agentSessions({clients,platform:'darwin',readConfig:async()=>main,runner:async()=>({code:0,stdout:root})});
 const service=await new Projects({directory:join(root,'projects'),graphId:'test',sessions}).init();
 t.after(async()=>{await service.close();await rm(root,{recursive:true,force:true});});
 const act=(client,action,fields={})=>service.importSession.perform({client,action,...fields});
 const previews=await Promise.all(clients.map(async({id,label})=>{
  assert.deepEqual((await act(id,'search')).sessions,[{id:reference,title:label,updated:''}]);
  return act(id,'preview',{reference,archive:false});
 }));
 assert.equal(calls.length,4);
 const {id}=await act(clients[0].id,'attach',{ticket:previews[0].ticket,confirm:true,name:'Existing'});
 const project=await service.store.get(id);
 assert.equal(project.sessions[0].reference,reference);
 assert.equal(project.sessions[0].launchState,undefined);
 identity='replaced';
 await assert.rejects(act(clients[1].id,'attach',{ticket:previews[1].ticket,confirm:true,name:'Other'}),/changed/);
 offline=true;
 await assert.rejects(act(clients[0].id,'preview',{reference}),{code:'AGENT_BRIDGE'});
 await assert.rejects(act(clients[1].id,'preview',{reference:'unauthorized'}),{code:'AGENT_AUTH'});
 assert.equal(main.provider,'codex');
 assert.equal(sessions.list().at(-1).capabilities.terminalLaunch,false);
});
