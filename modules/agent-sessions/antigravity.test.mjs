import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createAntigravitySession} from './antigravity.mjs';
import {agentSessions} from './index.mjs';import {interactiveAgentArgs} from './terminal-focus.mjs';

const id='11111111-2222-4333-8444-555555555555';
async function fixture(t,mode='ok'){
 const cwd=await mkdtemp(join(tmpdir(),'atlas-acp-'));t.after(()=>rm(cwd,{recursive:true,force:true}));
 const file=join(cwd,'client.mjs');
 await writeFile(file,`
 import {createInterface} from 'node:readline';import {appendFile,writeFile,readFile} from 'node:fs/promises';
 const mode=${JSON.stringify(mode)},id=${JSON.stringify(id)};
 const send=value=>process.stdout.write(JSON.stringify(value)+'\\n');
 await appendFile('starts.txt','start\\n');
 if(process.argv.at(-1)!=='acp')process.exit(2);
 for await(const line of createInterface({input:process.stdin})){
  const request=JSON.parse(line);await appendFile('calls.jsonl',JSON.stringify(request)+'\\n');
  if(!request.method)continue;
  if(mode==='timeout')continue;
  if(mode==='oversized'){process.stdout.write('x'.repeat(1024*1024+1));continue;}
  if(mode==='exit')process.exit(1);
  if(mode==='auth'){send({jsonrpc:'2.0',id:request.id,error:{code:-32000,message:'sensitive server detail'}});continue;}
  if(request.method==='initialize'){
   if(mode==='capability-request')send({jsonrpc:'2.0',id:99,method:'fs/read_text_file',params:{path:'/private/not-authorized'}});
   send({jsonrpc:'2.0',id:request.id,result:{protocolVersion:1,agentCapabilities:{loadSession:mode!=='unsupported'}}});
  }else if(request.method==='session/new'){
   if(mode!=='not-persisted')await writeFile('session.txt',id);
   send({jsonrpc:'2.0',id:request.id,result:{sessionId:mode==='bad-id'?'latest':id}});
  }else if(request.method==='session/load'){
   const saved=await readFile('session.txt','utf8').catch(()=>null);
   send(saved===request.params.sessionId?{jsonrpc:'2.0',id:request.id,result:{}}:{jsonrpc:'2.0',id:request.id,error:{code:-32002,message:'not found'}});
  }else process.exit(3);
 }
 `);
 return {cwd,prefixArgs:[file],env:{PATH:process.env.PATH},timeout:mode==='timeout'?100:15000};
}

test('Antigravity creates a durable exact conversation over ACP without any model or tool turn',async t=>{
 const options=await fixture(t);assert.equal(await createAntigravitySession(process.execPath,options),id);
 const calls=(await readFile(join(options.cwd,'calls.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
 assert.deepEqual(calls.map(c=>c.method),['initialize','session/new','initialize','session/load']);
 assert.deepEqual(calls[0].params.clientCapabilities,{});assert.deepEqual(calls[1].params,{cwd:options.cwd,mcpServers:[]});assert.deepEqual(calls[3].params,{sessionId:id,cwd:options.cwd,mcpServers:[]});
 assert.equal((await readFile(join(options.cwd,'starts.txt'),'utf8')).trim().split('\n').length,2);
});
for(const [mode,pattern] of [['auth',/Sign in/],['unsupported',/Update Antigravity/],['bad-id',/unsupported conversation ID/],['not-persisted',/resumable conversation/],['exit',/resumable conversation/],['oversized',/resumable conversation/],['timeout',/timed out/]])test('Antigravity rejects '+mode+' without fabricating a session',async t=>{
 const options=await fixture(t,mode);await assert.rejects(createAntigravitySession(process.execPath,options),pattern);
});
test('ACP rejects unexpected file/tool capability requests',async t=>{
 const options=await fixture(t,'capability-request');assert.equal(await createAntigravitySession(process.execPath,options),id);
 const calls=(await readFile(join(options.cwd,'calls.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
 assert.ok(calls.some(c=>c.id===99&&c.error?.code===-32601));
});
test('Antigravity focus matches only the exact interactive conversation',()=>{
 assert.equal(interactiveAgentArgs('antigravity',id,'agy --conversation '+id,'/usr/local/bin/agy'),true);
 assert.equal(interactiveAgentArgs('antigravity',id,'agy --conversation '+id+' --prompt-interactive Read the Atlas project context','agy'),true);
 assert.equal(interactiveAgentArgs('antigravity',id,'node /lib/@anthropic-ai/claude-code/cli.js --conversation '+id,'node'),false);
 for(const args of ['--continue','acp','--conversation '+id+' --print Status','--print Status --conversation '+id,'--conversation 22222222-3333-4444-8555-666666666666'])assert.equal(interactiveAgentArgs('antigravity',id,'agy '+args,'agy'),false);
});
test('Antigravity and compatible launchers advertise only implemented capabilities',async()=>{
 const clients=agentSessions({clients:[{id:'plugin:company-agy',label:'Company Antigravity',protocol:'antigravity',executable:'company-agy'}],runner:()=>{throw Error('must not query a session');}});
 for(const client of ['antigravity','plugin:company-agy']){
  const listed=clients.list().find(c=>c.id===client);assert.equal(listed.capabilities.terminalLaunch,true);assert.equal(listed.capabilities.progressCheck,false);assert.equal(clients.supports(client),false);
  await assert.rejects(clients.ask({client,reference:id},'Progress?'),/not connected/);
 }
});
