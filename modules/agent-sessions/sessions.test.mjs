import test from 'node:test';import assert from 'node:assert/strict';
import {writeFile,stat} from 'node:fs/promises';
import {agentSessions,sessionId} from './index.mjs';import {runSession} from './process.mjs';
const id='11111111-2222-4333-8444-555555555555';
test('session references require an exact ID or supported HTTPS session link',()=>{
 assert.equal(sessionId({client:'codex',reference:id}),id);assert.equal(sessionId({client:'claude-code',url:'https://claude.ai/code/'+id}),id);
 for(const ref of [{reference:'--last'},{reference:'workspace/resume'},{url:'https://evil.test/'+id},{client:'codex',url:'http://chatgpt.com/c/'+id},{client:'codex',url:'https://user@chatgpt.com/c/'+id}])assert.throws(()=>sessionId(ref),/exact agent session ID/);
});
test('Codex snapshots the exact session with tools disabled and subscription authentication',async()=>{
 const calls=[];let directory;
 const sessions=agentSessions({home:'/missing-fixture-home',readConfig:async()=>({codexBinary:'/fixture/codex'}),env:{PATH:'/fixture',OPENAI_API_KEY:'not-real',ANTHROPIC_API_KEY:'not-real'},runner:async(binary,args,options)=>{calls.push({binary,args,options});if(args[0]==='login')return {code:0,stdout:'',stderr:'Logged in using ChatGPT'};directory=options.cwd;await writeFile(args[args.indexOf('--output-last-message')+1],'Completed outline; blockers unknown.');return {code:0,stdout:'',stderr:''};}});
 const result=await sessions.ask({client:'codex',reference:id},'What changed?');assert.equal(result.sessionId,id);assert.match(result.text,/outline/);
 const {args,options}=calls[1];assert.deepEqual(args.slice(0,2),['exec','fork']);assert.deepEqual(args.slice(-2),[id,'-']);assert.ok(args.includes('--ephemeral'));assert.ok(args.includes('--ignore-user-config'));assert.ok(args.includes('sandbox_mode="read-only"'));assert.ok(!args.includes('--last'));assert.ok(args.includes('web_search="disabled"'));for(const tool of ['shell_tool','unified_exec','apps','plugins','browser_use','computer_use','code_mode_host'])assert.ok(args.includes(tool));
 assert.equal(options.env.OPENAI_API_KEY,undefined);assert.equal(options.env.ANTHROPIC_API_KEY,undefined);assert.match(options.input,/Do not continue the project/);await assert.rejects(stat(directory),e=>e.code==='ENOENT');
});
test('Codex never runs a session when subscription sign-in is unavailable',async()=>{
 let calls=0;const sessions=agentSessions({home:'/missing-fixture-home',runner:async()=>{calls++;return {code:0,stdout:'Logged in using API key',stderr:''};}});await assert.rejects(sessions.ask({client:'codex',reference:id},'Status'),/Sign in to Codex with ChatGPT/);assert.equal(calls,1);
});
test('unsupported snapshot commands fail without falling back to a writer on the original session',async()=>{
 const calls=[];let directory;
 const sessions=agentSessions({home:'/missing-fixture-home',runner:async(_binary,args,options)=>{calls.push(args);if(args[0]==='login')return {code:0,stdout:'Logged in using ChatGPT',stderr:''};directory=options.cwd;return {code:1,stdout:'',stderr:"error: unrecognized subcommand 'fork'\nPRIVATE_DIAGNOSTICS"};}});
 await assert.rejects(sessions.ask({client:'codex',reference:id},'Status'),error=>/Update the selected Codex client/.test(error.message)&&!error.message.includes('PRIVATE_DIAGNOSTICS'));
 assert.equal(calls.length,2);assert.equal(calls[1][1],'fork');await assert.rejects(stat(directory),e=>e.code==='ENOENT');
});
test('Claude Code uses the exact session and returns a bounded report without saving a turn',async()=>{
 let call;const sessions=agentSessions({home:'/missing-fixture-home',runner:async(binary,args,options)=>{call={args,options};return {code:0,stdout:JSON.stringify({result:'a'.repeat(50000)}),stderr:''};}});const reply=await sessions.ask({client:'claude-code',reference:id},'Status');assert.equal(reply.text.length,48000);assert.equal(call.args[call.args.indexOf('--resume')+1],id);assert.ok(call.args.includes('--no-session-persistence'));assert.ok(call.args.includes('--safe-mode'));assert.equal(call.args[call.args.indexOf('--tools')+1],'');assert.ok(call.args.includes('--strict-mcp-config'));await assert.rejects(stat(call.options.cwd),e=>e.code==='ENOENT');
});
test('native failures are explicit, clean up and do not expose native logs',async()=>{
 for(const result of [{code:1,stdout:'',stderr:'SECRET'}, {code:0,stdout:'not JSON',stderr:'SECRET'}, {code:0,stdout:'{"is_error":true,"result":"SECRET"}',stderr:''}]){
  let cwd;const sessions=agentSessions({home:'/missing-fixture-home',runner:async(_b,_a,o)=>{cwd=o.cwd;return result;}});await assert.rejects(sessions.ask({client:'claude-code',reference:id},'Status'),e=>!/SECRET/.test(e.message));await assert.rejects(stat(cwd),e=>e.code==='ENOENT');
 }
});
test('unsupported clients, debug profiles and invalid references make no native calls',async()=>{
 let calls=0;const sessions=agentSessions({home:'/missing-fixture-home',readConfig:async()=>({provider:'debug-disabled'}),runner:async()=>{calls++;}});for(const s of [{client:'grok',reference:id},{client:'codex',reference:'--last'},{client:'claude-code',reference:id}])await assert.rejects(sessions.ask(s,'Status'));assert.equal(calls,0);
});
test('bounded runner passes stdin without a shell and reports process/timeout failures safely',async()=>{
 const result=await runSession(process.execPath,['-e','process.stdin.pipe(process.stdout)'],{input:'$(do-not-run); literal'});assert.equal(result.stdout,'$(do-not-run); literal');assert.equal(result.code,0);
 await assert.rejects(runSession('/not-an-executable',[]),/unavailable/);await assert.rejects(runSession(process.execPath,['-e','setInterval(()=>{},1000)'],{timeout:50}),/did not respond in time/);
});

test('consult only requests search hints in a disposable fork of the exact session',async()=>{
 const calls=[];
 const sessions=agentSessions({home:'/missing-fixture-home',env:{},runner:async(binary,args,options)=>{
  if(args[0]==='login')return {code:0,stdout:'Logged in using ChatGPT',stderr:''};
  calls.push({args,options});
  await writeFile(args[args.indexOf('--output-last-message')+1],'winterSupply');
  return {code:0};
 }});
 const session={client:'codex',reference:id};
 assert.ok(sessions.canConsult(session));
 assert.equal(sessions.canConsult({client:'antigravity'}),false);
 assert.equal(await sessions.consult(session,'["winter rules"]',new AbortController().signal),'winterSupply');
 assert.equal(calls.length,1);
 assert.match(calls[0].options.input,/guide, implementation and tests.*prerequisites and exceptions.*only search terms/);
 assert.deepEqual(calls[0].args.slice(-2),[id,'-']);
 assert.ok(calls[0].args.includes('--ephemeral')&&calls[0].args.includes('fork'));
});

test('consultation exposes a safe reason without relaying provider diagnostics',async()=>{
 const sessions=agentSessions({home:'/missing-fixture-home',env:{},runner:async(_binary,args)=>args[0]==='login'?
  {code:0,stdout:'Logged in using ChatGPT',stderr:''}:
  {code:1,stderr:'',stdout:JSON.stringify({type:'turn.failed',error:{message:'usage limit reached for private account'}})}});
 await assert.rejects(sessions.consult({client:'codex',reference:id},'[]',new AbortController().signal),error=>{
  assert.equal(error.consultFailure,'quota');assert.doesNotMatch(error.message,/private/);return true;
 });
});
