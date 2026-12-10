import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Projects} from './service.mjs';
import {terminalLauncher} from '../agent-sessions/terminal.mjs';
import {runSession} from '../agent-sessions/process.mjs';

const reference='11111111-2222-4333-8444-555555555555';

// Execute the generated shell command with a harmless argv-printing client.
// Feed its actual argv into process discovery, rather than inventing a prompt
// fixture that can disagree with the command Atlas really sends to Terminal.
for(const client of ['codex','claude-code','grok','antigravity'])test(client+': refresh focuses the same process; exited sessions resume silently across further refreshes',async t=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-restart-contract-')),binary=join(root,client==='codex'?'codex':client==='grok'?'grok':client==='antigravity'?'agy':'claude');
 await writeFile(binary,'#!/usr/bin/env node\nconsole.log(JSON.stringify(process.argv.slice(2)))',{mode:0o700});
 let service,running=false,denied=false,argv=[],creates=0,focuses=0,launches=0,now=1000;
 const commands=[];
 const runner=async(command,args)=>{
  if(command==='/bin/ps')return {code:0,stdout:running?'101 ttys001 '+(args.includes('-axo')?binary:[binary,...argv].join(' ')):''};
  assert.equal(command,'/usr/bin/osascript');
  if(args[1].includes('choose folder'))return {code:0,stdout:root};
  if(args[1].includes('do script')){
   if(denied)return {code:1,stdout:''};
   const result=await runSession('/bin/sh',['-c',args.at(-1)],{env:process.env});
   assert.equal(result.code,0);argv=JSON.parse(result.stdout);commands.push(argv);launches++;running=true;return {code:0,stdout:'/dev/ttys001'};
  }
  assert.equal(args.at(-1),'/dev/ttys001');assert.ok(!args[1].includes('contents'));focuses++;return {code:0,stdout:'focused'};
 };
 async function boot(){
  const terminal=terminalLauncher({contextRoot:join(root,'handoffs'),readConfig:async()=>({}),platform:'darwin',resolveBinary:async()=>binary,runner,now:()=>now,createThread:async()=>{creates++;return reference;},createAntigravity:async()=>{creates++;return reference;}});
  service=new Projects({directory:join(root,'Projects'),graphId:'fixture',sessions:{terminal},knowledge:{catalog:async()=>({nodes:[],artifacts:[]})}});
  service.bridge.start=async()=>{service.bridge.url='http://127.0.0.1:12345';};await service.init();
 }
 t.after(async()=>{await service?.close();await rm(root,{recursive:true,force:true});});
 await boot();let p=await service.create({name:'Resume fixture',objective:'Read only the selected sources'});
 await service.launch(p.id,{version:p.version,client});p=await service.store.get(p.id);
 const session=p.sessions[0],id=session.reference,contextFile=session.contextFile;
 assert.ok(contextFile);assert.equal(launches,1);assert.match(commands[0].at(-1),/before working, review/);
 assert.ok(commands[0].at(-1).includes(contextFile));assert.equal(session.launchState,'opened');
 const firstContext=await readFile(contextFile,'utf8');
 assert.ok(!JSON.stringify(commands).includes([...service.bridge.tokens.keys()][0]));
 // Older records lack the path; the real first-launch argv must recover it.
 await service.store.change(p.id,p.version,d=>{delete d.sessions[0].contextFile;d.sessions[0].launchState='prepared';});
 await service.close();assert.ok(await readFile(contextFile));await boot();
 p=await service.store.get(p.id);assert.equal((await service.launch(p.id,{version:p.version})).focused,true);
 assert.equal(focuses,1);assert.equal(launches,1);p=await service.store.get(p.id);assert.equal(p.sessions[0].contextFile,contextFile);
 assert.equal(p.sessions[0].launchState,'opened','Recover a dispatch that succeeded before Atlas saved the result');
 assert.notEqual(await readFile(contextFile,'utf8'),firstContext);
 assert.ok(!(await readFile(service.store.file,'utf8')).includes([...service.bridge.tokens.keys()][0]));

 running=false;now+=6000;await service.launch(p.id,{version:p.version});
 assert.equal(launches,2);assert.deepEqual(commands[1],client==='codex'?['resume',id,'-C',session.directory]:client==='antigravity'?['--conversation',id]:['--resume',id]);
 assert.equal(creates,['codex','antigravity'].includes(client)?1:0);p=await service.store.get(p.id);assert.equal(p.sessions[0].contextFile,contextFile);
 // This process has no prompt/path in argv. Persisted metadata must renew the
 // same file, still with zero keystrokes or additional user/model turns.
 await service.close();await boot();p=await service.store.get(p.id);
 assert.equal((await service.launch(p.id,{version:p.version})).focused,true);assert.equal(launches,2);assert.equal(focuses,2);
 const liveContext=await readFile(contextFile),tokens=[...service.bridge.tokens.keys()];
 assert.ok(liveContext.toString().includes(tokens[0]));
 // A failed silent resume must not replace working credentials with a dead one.
 running=false;denied=true;now+=6000;p=await service.store.get(p.id);
 await assert.rejects(service.launch(p.id,{version:p.version}),/Automation/);
 assert.equal(launches,2);assert.deepEqual(await readFile(contextFile),liveContext);assert.deepEqual([...service.bridge.tokens.keys()],tokens);
});
