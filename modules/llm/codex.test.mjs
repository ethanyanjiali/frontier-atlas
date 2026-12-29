import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFile,stat} from 'node:fs/promises';
import {codexProvider} from './providers/codex.mjs';

test('Codex provider uses native ChatGPT auth, disables action tools and does not pass API credentials',async()=>{
  const provider=codexProvider({models:async()=>[],runner:async(binary,args,options)=>{
    if(args[0]==='login')return {code:0,stdout:'Logged in using ChatGPT',stderr:''};
    assert.ok(args.includes('--ephemeral'));assert.ok(args.includes('analytics.enabled=false'));assert.ok(args.includes('feedback.enabled=false'));assert.ok(args.includes('--ignore-user-config'));assert.ok(args.includes('read-only'));assert.ok(args.includes('shell_tool'));assert.equal(options.env.OPENAI_API_KEY,undefined);assert.equal(options.env.CODEX_API_KEY,undefined);
    await writeFile(args[args.indexOf('--output-last-message')+1],'{"title":"Saved evidence","summary":"A summary"}');return {code:0,stdout:'',stderr:''};
  }});
  assert.equal(await provider.available({}),true);const value=await provider.generateText({model:'codex-default'},{instructions:'Summarize',input:'Evidence',jsonSchema:{type:'object'}});assert.equal(value.provider,'codex');assert.match(value.text,/Saved evidence/);
});

test('Codex rejects API-key-only login, strips configured credentials, and cleans failed request files',async()=>{
  let directory;
  const provider=codexProvider({models:async()=>[],env:{OPENAI_API_KEY:'test-secret',CODEX_API_KEY:'test-secret',LLM_API_KEY:'test-secret',CODEX_ACCESS_TOKEN:'test-secret',KEEP:'yes'},runner:async(binary,args,options)=>{
    assert.deepEqual(options.env,{KEEP:'yes'});
    if(args[0]==='login')return {code:0,stdout:'Logged in using an API key',stderr:''};
    directory=options.cwd;return {code:1,stdout:'',stderr:'Usage limit reached. private-provider-debug-value'};
  }});
  assert.equal(await provider.available({}),false);
  await assert.rejects(provider.generateText({},{instructions:'Summarize',input:'source'}),e=>e.code==='subscription-limit'&&!e.message.includes('private-provider-debug-value'));
  await assert.rejects(stat(directory),e=>e.code==='ENOENT');
});

test('Codex explicitly passes the discovered model and reports that exact selection',async()=>{
  const provider=codexProvider({models:async()=>[{id:'fixture-model',label:'Fixture'}],env:{},runner:async(binary,args)=>{
    assert.equal(args[args.indexOf('--model')+1],'fixture-model');
    await writeFile(args[args.indexOf('--output-last-message')+1],'A response');return {code:0,stdout:'',stderr:''};
  }});
  assert.equal((await provider.generateText({model:'codex-default'},{instructions:'Answer',input:'Test'})).model,'fixture-model');
});

test('Codex forwards explicit high effort rather than the old hard-coded low setting',async()=>{
  const provider=codexProvider({models:async()=>[],env:{},runner:async(binary,args,options)=>{
    assert.ok(args.includes('model_reasoning_effort="high"'));assert.ok(!args.includes('model_reasoning_effort="low"'));assert.equal(options.timeout,600000);
    await writeFile(args[args.indexOf('--output-last-message')+1],'An answer');return {code:0,stdout:'',stderr:''};
  }});
  assert.equal((await provider.generateText({model:'fixture'},{instructions:'Answer',input:'Test',reasoningEffort:'high'})).reasoningEffort,'high');
});
test('combined import cleanup allows long output without changing ordinary low-effort timeout',async()=>{const times=[];const provider=codexProvider({models:async()=>[],env:{},runner:async(_binary,args,options)=>{times.push(options.timeout);await writeFile(args[args.indexOf('--output-last-message')+1],'text');return {code:0,stdout:'',stderr:''};}});await provider.generateText({model:'fixture'},{purpose:'import.cleanup',instructions:'Clean',input:'text'});await provider.generateText({model:'fixture'},{purpose:'import.extract',instructions:'Extract',input:'text'});assert.deepEqual(times,[600000,120000]);});

test('Codex counts only final usage, including cached input once',async()=>{
 const provider=codexProvider({runner:async(binary,args,{onEvent})=>{
  onEvent({type:'item.completed',usage:{input_tokens:90,output_tokens:80}});
  onEvent({type:'turn.completed',usage:{input_tokens:100,cached_input_tokens:75,output_tokens:3,private:'excluded'}});
  await writeFile(args[args.indexOf('--output-last-message')+1],'ok');
  return {code:0,stdout:'',stderr:''};
 }});
 const response=await provider.generateText({model:'fixture'},{input:'test'});
 assert.deepEqual(response.usage,{input_tokens:100,output_tokens:3});
});

test('large Codex memory requests have time to finish at low effort',async()=>{
 const provider=codexProvider({runner:async(binary,args,{timeout})=>{
  assert.equal(timeout,600000);
  assert.ok(args.includes('model_reasoning_effort="low"'));
  await writeFile(args[args.indexOf('--output-last-message')+1],'ok');
  return {code:0,stdout:'',stderr:''};
 }});
 for(const purpose of ['memory.consolidate','memory.investigate','memory.reconcile','memory.rank'])
  await provider.generateText({model:'fixture'},{purpose,input:'test'});
});
