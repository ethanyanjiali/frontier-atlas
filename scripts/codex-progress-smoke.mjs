// Opt-in native contract check. Uses an empty temporary Codex profile, no login,
// no personal session, and no model turn. Not part of the offline npm test suite.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {agentSessions} from '../modules/agent-sessions/index.mjs';
import {runSession} from '../modules/agent-sessions/process.mjs';

const root=await mkdtemp(join(tmpdir(),'atlas-codex-progress-')),binary=process.argv[2]||'codex';
const profile=join(root,'profile'),workspace=join(root,'project');
await mkdir(profile);await mkdir(workspace);
const env={...process.env,CODEX_HOME:profile};
for(const key of ['OPENAI_API_KEY','CODEX_API_KEY','CODEX_ACCESS_TOKEN','ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN'])delete env[key];
const child=spawn(binary,['app-server','--listen','stdio://','--disable','apps','--disable','plugins','--disable','browser_use'],{cwd:workspace,env,stdio:['pipe','pipe','pipe']});
let sequence=0,buffer='',closed=false;const pending=new Map();
const fail=error=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(error);}pending.clear();};
const exited=new Promise(resolve=>{child.on('exit',()=>{closed=true;fail(Error('Fixture server exited.'));resolve();});child.on('error',error=>{closed=true;fail(error);resolve();});});
child.stderr.on('data',()=>{});child.stdin.on('error',fail);
child.stdout.on('data',chunk=>{buffer+=chunk;let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);try{const m=JSON.parse(line),p=pending.get(m.id);if(!p)continue;clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}catch{}}});
const call=(method,params)=>new Promise((resolve,reject)=>{if(closed)return reject(Error('Fixture server is closed.'));const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Fixture RPC timed out: '+method));},15000);pending.set(id,{resolve,reject,timer});child.stdin.write(JSON.stringify({id,method,params})+'\n');});
let sessions;
try{
 await call('initialize',{clientInfo:{name:'atlas_progress_smoke',version:'1'},capabilities:{experimentalApi:true}});child.stdin.write('{"method":"initialized"}\n');
 const {thread}=await call('thread/start',{cwd:workspace,ephemeral:false});
 await call('thread/inject_items',{threadId:thread.id,items:[{type:'message',role:'user',content:[{type:'input_text',text:'Fixture checkpoint: outline completed; review remains.'}]}]});
 await call('thread/name/set',{threadId:thread.id,name:'Atlas progress fixture'});
 const before=await call('thread/read',{threadId:thread.id,includeTurns:true});
 let snapshots=0;
 sessions=agentSessions({readConfig:async()=>({codexBinary:binary}),env,runner:async(executable,args,options)=>{
  // Native forking itself needs no model or credentials. Exercise the production
  // argument builder. CLI requires a prompt for ephemeral forks, so this no-model
  // fixture makes a durable fork inside the disposable profile. The live report
  // check separately verifies production ephemeral execution.
  if(args[0]==='login')return {code:0,stdout:'Logged in using ChatGPT',stderr:''};
  assert.deepEqual(args.slice(0,2),['exec','fork']);assert.ok(args.includes('--ephemeral'));assert.deepEqual(args.slice(-2),[thread.id,'-']);
  const resumeArgs=[...args];resumeArgs[1]='resume';const locked=await runSession(executable,resumeArgs,{...options,timeout:15000});
  assert.notEqual(locked.code,0);assert.match(locked.stderr,/already has an active writer/);
  const nativeArgs=args.slice(0,-1);nativeArgs.splice(nativeArgs.indexOf('--output-last-message'),2);nativeArgs.splice(nativeArgs.indexOf('--json'),1);
  nativeArgs.splice(nativeArgs.indexOf('--ephemeral'),1);
  const result=await runSession(executable,nativeArgs,{...options,input:'',timeout:30000});
  assert.equal(result.code,0,result.stderr);snapshots++;
  const snapshot=(result.stdout+result.stderr).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];assert.ok(snapshot,'Native fork must return a new session ID.');assert.notEqual(snapshot,thread.id);
  await writeFile(args[args.indexOf('--output-last-message')+1],'Fixture report (no model called).');
  return result;
 }});
 const report=await sessions.ask({client:'codex',reference:thread.id},'Fixture status?');
 assert.equal(report.sessionId,thread.id);assert.equal(snapshots,1);
 const after=await call('thread/read',{threadId:thread.id,includeTurns:true});
 assert.deepEqual(after.thread.turns,before.thread.turns);
 assert.equal(closed,false);
 console.log('PASS: native Codex snapshot succeeds while the source session remains open and unchanged; no model turn.');
}finally{
 await sessions?.terminal.close();child.stdin.end();
 const soft=setTimeout(()=>child.kill('SIGTERM'),500),hard=setTimeout(()=>child.kill('SIGKILL'),2000);
 await exited;clearTimeout(soft);clearTimeout(hard);await rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});
}
