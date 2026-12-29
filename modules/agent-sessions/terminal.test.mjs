import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,stat,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {terminalCommand,terminalLauncher} from './terminal.mjs';import {createCodexThread} from './codex-thread.mjs';import {runSession} from './process.mjs';
const id='11111111-2222-4333-8444-555555555555';
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'atlas-terminal-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}

test('Terminal shell transport preserves hostile-looking paths/prompts as literal arguments',async t=>{
 const dir=await fixture(t),directory=join(dir,"project ' $(touch HACKED)"),binary=join(dir,"agent ' executable"),contextFile=join(dir,"context `touch HACKED` ' file.md");await mkdir(directory);
 await writeFile(binary,'#!/usr/bin/env node\nconsole.log(JSON.stringify({args:process.argv.slice(2),cwd:process.cwd()}))',{mode:0o700});
 for(const client of ['codex','claude-code','grok','antigravity']){
  const command=terminalCommand({binary,directory,client,reference:id,contextFile,fresh:true});const result=await runSession('/bin/sh',['-c',command],{env:process.env});assert.equal(result.code,0);
  const parsed=JSON.parse(result.stdout);assert.ok(parsed.args.includes(id));assert.ok(parsed.args.at(-1).includes(contextFile));assert.equal(parsed.cwd,await import('node:fs/promises').then(fs=>fs.realpath(directory)));assert.ok(!command.includes('--dangerously'));
  const resumed=await runSession('/bin/sh',['-c',terminalCommand({binary,directory,client,reference:id,contextFile})],{env:process.env});assert.equal(resumed.code,0);assert.deepEqual(JSON.parse(resumed.stdout).args,client==='codex'?['resume',id,'-C',directory]:client==='antigravity'?['--conversation',id]:['--resume',id]);
 }
 await assert.rejects(stat(join(directory,'HACKED')),e=>e.code==='ENOENT');
});
test('first launch chooses one folder, prepares an exact session, and passes private context to Terminal without exposing its token in commands',async t=>{
 const dir=await fixture(t);let chooses=0,created=0,contextFile,fail=false;
 const terminal=terminalLauncher({contextRoot:join(dir,'context'),readConfig:async()=>({}),platform:'darwin',resolveBinary:async()=>process.execPath,createThread:async(binary,input)=>{created++;assert.equal(input.cwd,await import('node:fs/promises').then(fs=>fs.realpath(dir)));return id;},runner:async(binary,args)=>{
  assert.equal(binary,'/usr/bin/osascript');if(args[1].includes('choose folder')){chooses++;return {code:0,stdout:dir+'\n'};}
  const command=args.at(-1);assert.ok(command.includes(id));assert.ok(!command.includes('SECRET_TOKEN'));contextFile=command.match(/Read the Atlas project context at (.*?)\. Check its live revision/)[1];assert.equal(await readFile(contextFile,'utf8'),'Bearer token: SECRET_TOKEN');assert.equal((await stat(contextFile)).mode&0o777,0o600);return {code:fail?1:0};
 }});t.after(()=>terminal.close());
 const prepared=await terminal.prepare({client:'codex',name:'A project'});assert.equal(await terminal.create(prepared,'A project'),id);
 await terminal.open(prepared,{reference:id},{markdown:'Bearer token: SECRET_TOKEN',fresh:true});assert.equal(chooses,1);assert.equal(created,1);
 await terminal.prepare({client:'codex',name:'A project',session:{reference:id,directory:prepared.directory}});assert.equal(chooses,1);
 await terminal.close();assert.equal(await readFile(contextFile,'utf8'),'Bearer token: SECRET_TOKEN');
 fail=true;await assert.rejects(terminal.open(prepared,{reference:id},{markdown:'Bearer token: SECRET_TOKEN',fresh:true}),/Automation/);await assert.rejects(readFile(contextFile),e=>e.code==='ENOENT');
});
test('cancellation, missing clients and disabled debug environments launch nothing',async()=>{
 let calls=0;const options={readConfig:async()=>({}),platform:'darwin',resolveBinary:async()=>process.execPath,runner:async()=>{calls++;return {code:0,stdout:'\n'};}};
 assert.equal(await terminalLauncher(options).prepare({client:'claude-code',name:'Cancelled'}),null);assert.equal(calls,1);
 await assert.rejects(terminalLauncher({...options,resolveBinary:async()=>'/missing-agent'}).prepare({client:'codex'}),/unavailable/);
 await assert.rejects(terminalLauncher({...options,readConfig:async()=>({provider:'debug-disabled'})}).prepare({client:'codex'}),/disabled/);
 await assert.rejects(terminalLauncher(options).prepare({client:'other'}),/Codex, Claude/);assert.equal(calls,1);
});
test('Codex initialization persists a native thread before resume, requests no model turn, and closes the subprocess',async t=>{
 const dir=await fixture(t),script=join(dir,'fake-agent.mjs'),log=join(dir,'requests.jsonl');
 await writeFile(script,`import {appendFileSync} from 'node:fs';import {createInterface} from 'node:readline';const lines=createInterface({input:process.stdin});lines.on('line',line=>{const m=JSON.parse(line);appendFileSync(${JSON.stringify(log)},line+'\\n');if(m.id)console.log(JSON.stringify({id:m.id,result:m.method==='thread/start'?{thread:{id:${JSON.stringify(id)}}}:{}}));});`);
 let child;const result=await createCodexThread(process.execPath,{cwd:dir,name:'Project',env:process.env,spawnProcess:(binary,args,options)=>{assert.deepEqual(args,['app-server','--listen','stdio://']);child=spawn(binary,[script],options);return child;}});
 assert.equal(result,id);assert.notEqual(child.exitCode,null);const requests=(await readFile(log,'utf8')).trim().split('\n').map(JSON.parse);
 assert.deepEqual(requests.map(r=>r.method),['initialize','initialized','thread/start','thread/inject_items','thread/name/set']);assert.equal(requests[2].params.cwd,dir);assert.equal(requests[3].params.threadId,id);
 await assert.rejects(createCodexThread('/missing-native-agent',{cwd:dir,name:'Missing'}),/exited|create/);
});

test('a suggested folder is only the initial picker location, including on cancellation',async t=>{
 const dir=await fixture(t);
 const hint=join(dir,'Project "one"');
 await mkdir(hint);
 let count=0;
 const terminal=terminalLauncher({readConfig:async()=>({}),platform:'darwin',resolveBinary:async()=>process.execPath,runner:async(bin,args)=>{
  assert.equal(bin,'/usr/bin/osascript');
  assert.match(args[1],/default location/);
  assert.ok(!args[1].includes(hint));
  assert.equal(args[3],hint);
  return {code:0,stdout:count++?'\n':dir+'\n'};
 }});
 const input={client:'codex',name:'Imported',suggestedDirectory:hint};
 assert.equal((await terminal.prepare(input)).directory,await import('node:fs/promises').then(fs=>fs.realpath(dir)));
 assert.equal(await terminal.prepare(input),null);
 assert.equal(count,2);
});
