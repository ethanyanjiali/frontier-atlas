import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createAntigravitySession,readAntigravityHistory,listAntigravity} from './antigravity.mjs';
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
   send({jsonrpc:'2.0',id:request.id,result:{protocolVersion:1,agentCapabilities:{loadSession:mode!=='unsupported',sessionCapabilities:{list:{}}}}});
  }else if(request.method==='session/list'){
   const more=!request.params.cursor;
   send({jsonrpc:'2.0',id:request.id,result:{sessions:more?[{sessionId:'invalid'}]:[{sessionId:id,cwd:process.cwd(),title:'My project',updatedAt:'2026-01-01T00:00:00Z'}],...(more?{nextCursor:'next'}:{})}});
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
 const options=await fixture(t,mode);await assert.rejects(createAntigravitySession(process.execPath,options),mode==='not-persisted'?/could not load/:mode==='oversized'?/safe read limit/:pattern);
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
 const calls=[];const clients=agentSessions({home:'/missing-fixture-home',env:{PATH:'/fixture'},clients:[{id:'plugin:company-agy',label:'Company Antigravity',protocol:'antigravity',executable:'/fixture/company-agy',args:['--company','literal value']}],readAntigravity:async(binary,sessionId,options)=>{calls.push({binary,sessionId,options});return 'Saved discussion evidence';},runner:()=>{throw Error('must not run a headless prompt');}});
 for(const client of ['antigravity','plugin:company-agy']){
  const listed=clients.list().find(c=>c.id===client);assert.equal(listed.capabilities.terminalLaunch,true);assert.equal(listed.capabilities.progressCheck,true);assert.equal(clients.supports(client),true);
  assert.deepEqual(await clients.ask({client,reference:id,directory:'/fixture/project'},'Progress?'),{text:'Saved discussion evidence',client,sessionId:id});
 }
 assert.deepEqual(calls.map(c=>c.sessionId),[id,id]);assert.deepEqual(calls[1].options.prefixArgs,['--company','literal value']);assert.equal(calls[1].binary,'/fixture/company-agy');assert.equal(calls[1].options.cwd,'/fixture/project');
});

async function historyFixture(t,mode='normal'){
 const options=await fixture(t),file=join(options.cwd,'history.mjs');
 await writeFile(file,`
 import {createInterface} from 'node:readline';import {appendFile} from 'node:fs/promises';
 const id=${JSON.stringify(id)},mode=${JSON.stringify(mode)};
 const send=m=>process.stdout.write(JSON.stringify(m)+'\\n');
 const update=(sessionId,sessionUpdate,content,messageId)=>send({jsonrpc:'2.0',method:'session/update',params:{sessionId,update:{sessionUpdate,content,messageId}}});
 for await(const line of createInterface({input:process.stdin})){
  const r=JSON.parse(line);await appendFile('history-calls.jsonl',JSON.stringify(r)+'\\n');
  if(!r.method)continue;
  if(r.method==='initialize'){send({jsonrpc:'2.0',id:r.id,result:{protocolVersion:1,agentCapabilities:{loadSession:true}}});continue;}
  if(r.method!=='session/load'||r.params.sessionId!==id)process.exit(3);
  if(mode==='missing'){send({jsonrpc:'2.0',id:r.id,error:{code:-32002,message:'private detail'}});continue;}
  if(mode==='oversized'){process.stdout.write('x'.repeat(32*1024*1024+1));continue;}
  if(mode==='empty'){send({jsonrpc:'2.0',id:r.id,result:{}});continue;}
  send({jsonrpc:'2.0',id:99,method:'session/request_permission',params:{}});
  update('22222222-3333-4444-8555-666666666666','agent_message_chunk',{type:'text',text:'UNRELATED'});
  update(id,'agent_thought_chunk',{type:'text',text:'PRIVATE_REASONING'});
  update(id,'tool_call_update',{type:'text',text:'TOOL_OUTPUT'});
  update(id,'user_message_chunk',{type:'image',data:'OMITTED_ATTACHMENT'});
  update(id,'user_message_chunk',{type:'text',text:'Please report the design.'},'user1');
  if(mode==='long')for(let n=0;n<100;n++)update(id,'agent_message_chunk',{type:'text',text:'Old text '.repeat(1000)},'old'+n);
  // Split a Unicode code point across process writes to exercise UTF-8 decoding.
  const message=Buffer.from(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId:id,update:{sessionUpdate:'agent_message_chunk',messageId:'reply1',content:{type:'text',text:'Finished résumé 中文'}}}})+'\\n');
  const cut=message.indexOf(Buffer.from('é'))+1;process.stdout.write(message.subarray(0,cut));await new Promise(r=>setTimeout(r,10));process.stdout.write(message.subarray(cut));
  update(id,'agent_message_chunk',{type:'text',text:' with source references.'},'reply1');
  send({jsonrpc:'2.0',id:r.id,result:{}});
 }
 `);return {...options,prefixArgs:[file]};
}
test('Antigravity history reads only the exact session without prompting or allowing tools',async t=>{
 const options=await historyFixture(t),text=await readAntigravityHistory(process.execPath,id,options);
 assert.match(text,/User:\nPlease report/);assert.match(text,/Assistant:\nFinished résumé 中文 with source references\./);assert.match(text,/Non-text attachments are omitted/);
 assert.doesNotMatch(text,/UNRELATED|PRIVATE_REASONING|TOOL_OUTPUT|OMITTED_ATTACHMENT|�/);
 const calls=(await readFile(join(options.cwd,'history-calls.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
 assert.deepEqual(calls.filter(c=>c.method).map(c=>c.method),['initialize','session/load']);assert.deepEqual(calls[0].params.clientCapabilities,{});assert.deepEqual(calls[1].params,{sessionId:id,cwd:options.cwd,mcpServers:[]});assert.ok(calls.some(c=>c.id===99&&c.error?.code===-32601));
});
test('Antigravity history keeps a bounded recent tail and explicitly labels missing earlier context',async t=>{
 const options=await historyFixture(t,'long'),text=await readAntigravityHistory(process.execPath,id,options);assert.ok(text.length<48000);assert.match(text,/earlier messages omitted/);assert.ok(text.endsWith('with source references.'));
});
for(const [mode,pattern] of [['empty',/no readable saved messages/],['missing',/could not load/],['oversized',/safe read limit/]])test('Antigravity history rejects '+mode+' without substituting another session',async t=>{
 const options=await historyFixture(t,mode);await assert.rejects(readAntigravityHistory(process.execPath,id,options),pattern);
});
test('explicit switch reads beyond the progress tail and labels attachment omissions',async t=>{
 const options=await historyFixture(t,'long');
 const data=await readAntigravityHistory(process.execPath,id,{...options,transcript:true});
 assert.ok(data.messages.length>=100);
 assert.ok(data.messages.some(m=>m.text.includes('Old text')));
 assert.doesNotMatch(JSON.stringify(data),/UNRELATED|PRIVATE_REASONING|TOOL_OUTPUT/);
});


test('Antigravity import lists metadata across pages without loading a conversation',async t=>{
 const options=await fixture(t);
 const rows=await listAntigravity(process.execPath,options);
 assert.equal(rows.length,1);assert.equal(rows[0].id,id);assert.equal(rows[0].title,'My project');
 const calls=(await readFile(join(options.cwd,'calls.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
 assert.deepEqual(calls.map(c=>c.method),['initialize','session/list','session/list']);
 assert.equal(calls[2].params.cursor,'next');
});
test('Antigravity tracks exact visible messages, validates prefixes and leaves appended chat unread',async()=>{
 const messages=[{role:'user',text:'开始'}];
 let calls=0;
 const adapters=agentSessions({listAntigravitySessions:async()=>[{id,cwd:'/fixture',updated:'2026-01-01',title:'Campaign'}],
  readAntigravity:async(binary,ref,opts)=>{
   assert.equal(ref,id);assert.equal(opts.transcript,true);calls++;
   return {messages:structuredClone(messages),partial:false};
  }});
 const importer=adapters.importers.get('antigravity');
 assert.deepEqual(await importer.search('campaign'),[{id,title:'Campaign',updated:'2026-01-01'}]);
 assert.equal((await importer.inspect(id)).cwd,'/fixture');assert.equal(calls,0);
 const reader=()=>adapters.antigravityReader({client:'antigravity',reference:id,directory:'/fixture'});
 const from=await reader().boundary();
 messages.push({role:'assistant',text:'🌿 completed'});
 const r=reader(),to=await r.boundary();
 messages.push({role:'user',text:'Next task'});
 assert.deepEqual((await reader().range({from,to})).messages,[messages[1]]);
 assert.deepEqual(await r.boundaryAt(to.bytes),to);
 assert.deepEqual((await r.range({to,recent:true})).messages,messages.slice(0,2));
 assert.equal((await reader().range({from:to,to:await reader().boundary()})).messages[0].text,'Next task');
 await assert.rejects(reader().range({from:{...from,bytes:5},to}));
 messages[0].text='结束';
 await assert.rejects(reader().range({from,to}),/changed/);
 assert.notEqual((await r.boundaryAt(to.bytes)).hash,to.hash);
 assert.equal(adapters.canConsult({client:'antigravity'}),false);
});


test('an Antigravity sample excludes older attachments while tracking reads every new message',async t=>{
 const options=await historyFixture(t,'long');
 const adapters=agentSessions({readAntigravity:()=>readAntigravityHistory(process.execPath,id,{...options,transcript:true})});
 const reader=adapters.antigravityReader({client:'antigravity',reference:id});
 const to=await reader.boundary();
 const from=await reader.boundaryAt(0);
 const sample=await reader.range({recent:true,to});
 assert.ok(sample.messages.length<=20&&sample.messages.length>0);
 assert.equal(sample.omittedImages,0);
 const tracked=await reader.range({from,to});
 assert.equal(tracked.omittedImages,1);
 assert.equal(tracked.messages.length,102);
 assert.ok(tracked.messages.at(-1).text.includes('résumé 中文'));
});
