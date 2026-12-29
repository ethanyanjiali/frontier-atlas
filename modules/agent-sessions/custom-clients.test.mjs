import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,stat} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {agentSessions} from './index.mjs';
const id='11111111-2222-4333-8444-555555555555';
const profile={id:'plugin:private-codex',label:'Private Codex',protocol:'codex',executable:'private-cli',args:['codex','--profile','company'],auth:'native',modelProvider:'company'};

test('custom Codex preserves identity, private transport and the restricted progress protocol',async()=>{
 const calls=[];const sessions=agentSessions({home:'/missing-fixture-home',clients:[profile],runner:async(binary,args,options)=>{calls.push({binary,args,options});assert.equal(binary,'private-cli');assert.deepEqual(args.slice(0,3),profile.args);if(args[3]==='login')return {code:0,stdout:'Signed in to company',stderr:''};await writeFile(args[args.indexOf('--output-last-message')+1],'Finished the outline.');return {code:0};}});
 assert.ok(sessions.list().some(c=>c.id===profile.id&&c.capabilities.progressCheck));
 const reply=await sessions.ask({client:profile.id,reference:id},'What changed?');assert.equal(reply.client,profile.id);assert.equal(reply.sessionId,id);
 const args=calls[1].args;assert.deepEqual(args.slice(profile.args.length,profile.args.length+2),['exec','fork']);assert.ok(args.includes('--ephemeral'));assert.ok(args.includes('model_provider="company"'));assert.ok(args.includes('sandbox_mode="read-only"'));assert.ok(args.includes('web_search="disabled"'));assert.ok(!args.includes('model_provider="openai"'));assert.ok(!args.includes('--ignore-user-config'));assert.deepEqual(args.slice(-2),[id,'-']);
 for(const tool of ['shell_tool','unified_exec','apps','plugins','browser_use','computer_use'])assert.ok(args.includes(tool));
 await assert.rejects(sessions.ask({client:'plugin:missing',reference:id},'Status'),/plugin is unavailable/);assert.equal(calls.length,2);
});

test('custom launcher uses literal prefix arguments for creation, first start, silent resume and process discovery',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-private-launch-')),binary=join(dir,'private-cli');await writeFile(binary,'#!/bin/sh\nexit 0',{mode:0o700});
 const definition={...profile,executable:binary,args:['codex','--profile','company $(not-a-command)']};let running=false,opens=[],created=0;
 const sessions=agentSessions({home:dir,contextRoot:join(dir,'context'),clients:[definition],platform:'darwin',createThread:async(executable,options)=>{created++;assert.equal(executable,binary);assert.deepEqual(options.prefixArgs,definition.args);return id;},runner:async(command,args)=>{
  if(command==='/bin/ps')return {code:0,stdout:running?'101 ttys001 '+(args.includes('-axo')?binary:[binary,...definition.args,'resume',id].join(' ')):''};
  assert.equal(command,'/usr/bin/osascript');if(args[1].includes('do script')){opens.push(args.at(-1));return {code:0,stdout:'/dev/ttys001'};}assert.ok(!args[1].includes('contents'));return {code:0,stdout:'focused'};
 }});t.after(async()=>{await sessions.terminal.close();await rm(dir,{recursive:true,force:true});});
 const session={client:definition.id,reference:id,directory:dir},prepared=await sessions.terminal.prepare({client:definition.id,session,name:'Private work'});
 assert.equal(prepared.client,definition.id);assert.equal(await sessions.terminal.create(prepared,'Private work'),id);
 const first=await sessions.terminal.open(prepared,session,{markdown:'Private scoped context',fresh:true});session.contextFile=first.contextFile;
 assert.match(opens[0],/'company \$\(not-a-command\)'/);assert.match(opens[0],/Read the Atlas project context/);
 running=true;assert.equal(await sessions.terminal.isRunning(session),true);assert.equal(await sessions.terminal.focus(session),true);assert.equal(opens.length,1);
 await sessions.terminal.open(prepared,session,{markdown:'Updated context',fresh:false});assert.doesNotMatch(opens[1],/Read the Atlas|CONTEXT.md/);assert.equal(created,1);
});

test('Grok progress exports only the exact saved session without prompting a model or retaining temporary files',async()=>{
 let directory;const sessions=agentSessions({env:{XAI_API_KEY:'not-real'},runner:async(_binary,args,options)=>{assert.deepEqual(args.slice(0,2),['export',id]);assert.equal(args.length,3);assert.equal(options.input,undefined);assert.equal(options.env.XAI_API_KEY,undefined);directory=options.cwd;await writeFile(args[2],'old history\n'.repeat(8000)+'Latest: drafted the resume; review remains.');return {code:0};}});
 const reply=await sessions.ask({client:'grok',reference:id},'Recent progress?');assert.equal(reply.client,'grok');assert.equal(reply.sessionId,id);assert.ok(reply.text.length<=48000);assert.match(reply.text,/earlier history omitted/);assert.match(reply.text,/review remains/);await assert.rejects(stat(directory),e=>e.code==='ENOENT');
});

test('custom Dream reader verifies prefixes and isolated questions never resume or check progress',async()=>{
 const session={client:'plugin:fixture',directory:tmpdir(),reference:'caseSensitive'};
 let history=[{role:'user',text:'First'}],identity=session.reference,complete=true,isolated=true;
 const driver={openSession:assert.fail,checkProgress:assert.fail,readMemory:async()=>({sessionId:identity,complete,updatedAt:'2026-12-28T00:00:00Z',messages:history})};
 const sessions=agentSessions({clients:[{id:session.client,label:'Local',protocol:'custom',driver}]});
 assert.equal(sessions.canConsult(session),false);
 const reader=()=>sessions.pluginReader(session);
 const from=await reader().boundary();
 history.push({role:'assistant',text:'Second'});
 const to=await reader().boundary();
 assert.deepEqual((await reader().range({from,to})).messages,history.slice(1));
 history[0].text='Other';
 await assert.rejects(reader().range({from,to}),/changed/);
 complete=false;await assert.rejects(reader().activity(),/Incomplete/);complete=true;
 driver.consultMemory=async(_,r)=>({sessionId:identity,isolated,text:'Q1: inventory'});
 assert.equal(sessions.canConsult(session),true);
 const ask=signal=>sessions.consult(session,'[]',signal||new AbortController().signal);
 assert.equal(await ask(),'Q1: inventory');
 isolated=false;await assert.rejects(ask(),/isolated/);isolated=true;
 identity='wrong';await assert.rejects(ask(),/isolated/);await assert.rejects(reader().boundary(),/changed/);
 let transport;
 driver.consultMemory=(_,r)=>{transport=r.signal;return new Promise(()=>{});};
 const stop=new AbortController(),pending=ask(stop.signal);
 await Promise.resolve();stop.abort(Error('cancelled'));await assert.rejects(pending,/cancelled/);
 assert.ok(transport.aborted);
});
