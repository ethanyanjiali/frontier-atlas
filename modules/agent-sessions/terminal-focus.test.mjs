import test from 'node:test';
import assert from 'node:assert/strict';
import {interactiveAgentArgs,runningAgentTerminals,focusRunningTerminal} from './terminal-focus.mjs';
import {terminalLauncher} from './terminal.mjs';
import {mkdtemp,rm,readFile,writeFile,stat,symlink,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const id='11111111-2222-4333-8444-555555555555',other='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

test('interactive detection requires the correct native client and exact resume/session argument',()=>{
 for(const [client,command,exe] of [
  ['codex','/native/codex resume '+id+' -C /work prompt','/native/codex'],
  ['codex','/symlink/codex resume '+id,'/native/codex'],
  ['codex','node /package/codex/bin/codex.js resume '+id,'/bin/node'],
  ['claude-code','claude --resume '+id+' prompt','/bin/claude'],
  ['claude-code','/bin/claude --session-id '+id,'/bin/claude'],
  ['claude-code','node /package/@anthropic-ai/claude-code/cli.js --resume '+id,'/bin/node']
  ,['grok','/bin/grok --session-id '+id+' prompt','/bin/grok']
  ,['grok','/bin/grok --resume '+id,'/bin/grok']
 ])assert.equal(interactiveAgentArgs(client,id,command,exe),true,command);
 for(const [command,exe] of [
  ['codex exec resume '+id,'/bin/codex'], // Progress check is not the interactive terminal.
  ['codex resume '+other+' prompt mentions resume '+id,'/bin/codex'],
  ['codex resume '+id+'extra','/bin/codex'],
  ['codex app-server --listen stdio:// prompt resume '+id,'/bin/codex'],
  ['node /other-script.js resume '+id,'/bin/node'],
  ['sh -c codex resume '+id,'/bin/sh'],
  ['claude --resume '+id,'/bin/claude']
 ])assert.equal(interactiveAgentArgs('codex',id,command,exe),false,command);
 assert.equal(interactiveAgentArgs('claude-code',id,'claude --print --resume '+id,'/bin/claude'),false);
 assert.equal(interactiveAgentArgs('grok',id,'grok -p prompt --resume '+id,'/bin/grok'),false);
 const profile={processNames:['private-cli'],prefixArgs:['codex','--profile','work']};
 assert.equal(interactiveAgentArgs('codex',id,'private-cli codex --profile work resume '+id,'/bin/private-cli',profile),true);
 assert.equal(interactiveAgentArgs('codex',id,'private-cli codex --profile work exec resume '+id,'/bin/private-cli',profile),false);
 assert.equal(interactiveAgentArgs('codex',id,'codex resume '+id,'/bin/codex',profile),true,'A wrapper may exec the native client');
});

function runnerFixture({list='101 s001 /bin/codex\n102 ttys002 /bin/codex\n103 ?? /bin/node\n104 s004 /bin/sh',detail='101 s001 /bin/codex resume '+id+' -C /work\n102 ttys002 /bin/codex resume '+id+' -C /work\n103 ?? node /script.js',focus='focused',error=0,stderr=''}={}){
 const calls=[];return {calls,runner:async(binary,args)=>{calls.push({binary,args});if(binary==='/bin/ps')return {code:0,stdout:args.includes('-axo')?list:detail};assert.equal(binary,'/usr/bin/osascript');assert.ok(!args[1].includes('do script'),'Focusing must not type commands into a running agent');assert.ok(!args[1].includes('contents'));assert.ok(!args[1].includes('history'));return {code:error,stdout:focus,stderr};}};
}
test('focus finds exact-session TTYs after restart and selects the existing tab without creating or typing into one',async()=>{
 const f=runnerFixture();assert.equal(await focusRunningTerminal({client:'codex',reference:id},f.runner),true);
 assert.deepEqual(f.calls[1].args,['-ww','-p','101,102,103','-o','pid=,tty=,args=']);assert.deepEqual(f.calls[2].args.slice(2),['/dev/ttys002','/dev/ttys001']);
 // No memory from a previous launcher instance is necessary.
 const terminal=terminalLauncher({readConfig:async()=>({}),platform:'darwin',runner:f.runner});assert.equal(await terminal.focus({client:'codex',reference:id}),true);
});
test('exited sessions return to resume, and a process that exits during inspection is not mistaken for a running tab',async()=>{
 for(const f of [runnerFixture({list:''}),runnerFixture({detail:'101 s001 /bin/codex resume '+other})]){assert.equal(await focusRunningTerminal({client:'codex',reference:id},f.runner),false);assert.ok(f.calls.every(c=>c.binary==='/bin/ps'));}
 let calls=0;assert.deepEqual(await runningAgentTerminals({client:'codex',reference:id},async()=>++calls===1?{code:0,stdout:'101 s001 /bin/codex'}:{code:1,stdout:''}),[]);
});
test('checking running state reads exact-session process metadata without focusing or opening Terminal',async()=>{
 for(const [f,expected]of [[runnerFixture(),true],[runnerFixture({list:''}),false],[runnerFixture({detail:'101 s001 /bin/codex resume '+other}),false]]){
  const terminal=terminalLauncher({readConfig:async()=>({}),platform:'darwin',runner:f.runner});
  assert.equal(await terminal.isRunning({client:'codex',reference:id}),expected);
  assert.ok(f.calls.every(c=>c.binary==='/bin/ps'));
 }
 const disabled=terminalLauncher({readConfig:async()=>({provider:'debug-disabled'}),platform:'darwin',runner:async()=>assert.fail('Debug libraries do not inspect real agent processes')});
 assert.equal(await disabled.isRunning({client:'codex',reference:id}),null);
});
test('lookup failures, missing/non-Terminal TTYs and denied focus are errors, never permission to duplicate the process',async()=>{
 for(const f of [runnerFixture({focus:'missing'}),runnerFixture({list:'101 ?? /bin/codex',detail:'101 ?? /bin/codex resume '+id})])await assert.rejects(focusRunningTerminal({client:'codex',reference:id},f.runner),/already running/);
 await assert.rejects(focusRunningTerminal({client:'codex',reference:id},runnerFixture({error:1,stderr:'Not authorized to send Apple events. (-1743)'}).runner),/Automation/);
 for(const stderr of ['Terminal got an error: AppleEvent handler failed. (-10000)','private native details']){
  const f=runnerFixture({error:1,stderr});await assert.rejects(focusRunningTerminal({client:'codex',reference:id},f.runner),e=>/Could not switch/.test(e.message)&&!/Automation|private native/.test(e.message));
  assert.equal(f.calls.filter(c=>c.binary==='/usr/bin/osascript').length,1,'Focus failure must not launch or submit input.');
 }
 await assert.rejects(focusRunningTerminal({client:'codex',reference:id},async()=>({code:1,stdout:''})),/Could not check/);
 await assert.rejects(focusRunningTerminal({client:'codex',reference:'--last'},async()=>assert.fail('No process lookup for invalid ID')),/invalid/);
});
test('a second click during Terminal startup focuses its returned TTY; the grace period expires without trusting a stale tab',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-terminal-starting-'));let now=1000,focusCalls=0,opens=0;
 const terminal=terminalLauncher({contextRoot:join(directory,'context'),readConfig:async()=>({}),platform:'darwin',now:()=>now,runner:async(binary,args)=>{
  if(binary==='/bin/ps')return {code:0,stdout:''};
  if(args[1].includes('do script')){opens++;return {code:0,stdout:'/dev/ttys009\n'};}
  focusCalls++;assert.equal(args.at(-1),'/dev/ttys009');return {code:0,stdout:'focused'};
 }});t.after(async()=>{await terminal.close();await rm(directory,{recursive:true,force:true});});
 const session={client:'codex',reference:id};await terminal.open({client:'codex',directory,binary:'/bin/codex'},session,{markdown:'Fixture context'});
 assert.equal(await terminal.focus(session),true);assert.equal(opens,1);assert.equal(focusCalls,1);
 now+=5000;assert.equal(await terminal.focus(session),false);assert.equal(focusCalls,1);
});

test('a restarted launcher restores only the private original handoff file, without sending input to the running agent',async t=>{
 const contextRoot=await mkdtemp(join(tmpdir(),'atlas-context-root-'));t.after(()=>rm(contextRoot,{recursive:true,force:true}));let contextFile;
 const original=terminalLauncher({contextRoot,readConfig:async()=>({}),platform:'darwin',runner:async(_b,args)=>{contextFile=args.at(-1).match(/Read the Atlas project context at (.*?)\. Check its live revision/)[1];return {code:0,stdout:'/dev/ttys001'};}});
 await original.open({client:'codex',directory:tmpdir(),binary:'/bin/codex'},{client:'codex',reference:id},{markdown:'Old credential',fresh:true});await original.close();
 const f=runnerFixture({list:'101 s001 /bin/codex',detail:'101 s001 /bin/codex resume '+id+' Read the Atlas project context at '+contextFile+'. Check its live revision before working, review the objective and sources.'});
 const restarted=terminalLauncher({contextRoot,readConfig:async()=>({}),platform:'darwin',runner:f.runner});t.after(()=>restarted.close());
 assert.equal(await restarted.focus({client:'codex',reference:id}),true);assert.deepEqual(await restarted.refreshContext({client:'codex',reference:id},'Fresh credential'),{contextFile});
 assert.equal(await readFile(contextFile,'utf8'),'Fresh credential');assert.equal((await stat(contextFile)).mode&0o777,0o600);
 assert.ok(f.calls.every(c=>c.binary==='/bin/ps'||!c.args[1].includes('do script')));
 await restarted.close();assert.equal(await readFile(contextFile,'utf8'),'Fresh credential');
});

test('context renewal rejects unrelated paths, symlink files/directories and public folders',async t=>{
 for(const kind of ['unrelated','file symlink','directory symlink','public'])await t.test(kind,async t=>{
  const directory=await mkdtemp(join(tmpdir(),'atlas-agent-context-')),outside=await mkdtemp(join(tmpdir(),'atlas-unrelated-'));t.after(async()=>{await rm(directory,{recursive:true,force:true});await rm(outside,{recursive:true,force:true});});
  const protectedFile=join(outside,'CONTEXT.md');await writeFile(protectedFile,'Do not change');let contextFile=join(directory,'CONTEXT.md');
  if(kind==='unrelated')contextFile=protectedFile;
  if(kind==='file symlink')await symlink(protectedFile,contextFile);
  if(kind==='directory symlink'){await rm(directory,{recursive:true});await symlink(outside,directory);}
  if(kind==='public')await chmod(directory,0o755);
  const f=runnerFixture({list:'101 s001 /bin/codex',detail:'101 s001 /bin/codex resume '+id+' Read the Atlas project context at '+contextFile+'. Fetch its live CONTEXT.md before working, review the objective and sources.'});
  const terminal=terminalLauncher({contextRoot:outside,readConfig:async()=>({}),platform:'darwin',runner:f.runner});t.after(()=>terminal.close());
  await terminal.focus({client:'codex',reference:id});await assert.rejects(terminal.refreshContext({client:'codex',reference:id},'SECRET'),/unavailable|private/);assert.equal(await readFile(protectedFile,'utf8'),'Do not change');
 });
});
