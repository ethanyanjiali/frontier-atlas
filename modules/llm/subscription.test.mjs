import test from 'node:test';
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';
import {subscriptionProvider} from './providers/subscription.mjs';
import {createLlmClient} from './index.mjs';
for(const id of ['claude-code','antigravity','grok-build']){
 test(id+' isolates sign-in, source, structured response and temporary workspace',async()=>{
  let directory;
  const runner=async(binary,args,{env,input,cwd})=>{
   assert.equal(env.XAI_API_KEY,undefined);assert.equal(env.ANTHROPIC_API_KEY,undefined);
   assert.ok(!args.join(' ').includes('private example'));
   if(!input)return binary==='claude'?'{"loggedIn":true,"authMethod":"claude.ai","apiProvider":"firstParty","subscriptionType":"pro"}':binary==='agy'?'Weekly Limit Remaining':'{"isAuthenticated":true,"hasAccessToken":true,"hasRefreshToken":true}';
   directory=cwd;assert.match(input,/private example/);
   if(binary==='agy'){
    assert.ok(args.includes('atlas-text'));assert.equal(JSON.parse(input).event,'user');
    return '{"event":"init","init":{"agent":"atlas-text"}}\n'+JSON.stringify({event:'result',result:{status:'SUCCESS',response:'{"answer":"ok"}'}});
   }
   if(binary==='claude')assert.equal(args[args.indexOf('--tools')+1],'');
   else assert.ok(args.includes('--deny'));
   return JSON.stringify({result:'{"answer":"ok"}'});
  };
  const adapter=subscriptionProvider(id,{home:'/fixture',runner,environment:{XAI_API_KEY:'secret',ANTHROPIC_API_KEY:'secret'}});
  const client=createLlmClient({readConfig:async()=>({provider:id,model:'fixture'}),providers:{[id]:adapter}});
  const response=await client.generateText({input:'private example',jsonSchema:{type:'object'}});
  assert.equal(response.text,'{"answer":"ok"}');await assert.rejects(stat(directory),{code:'ENOENT'});
  await assert.rejects(client.generateText({images:['x']}),{code:'unsupported-input'});
 });
 test(id+' rejects missing subscription sign-in',async()=>{
  const adapter=subscriptionProvider(id,{home:'/fixture',runner:async()=>'{"loggedIn":true,"authMethod":"api_key"}'});
  assert.equal(await adapter.available(),false);
 });
}

const images=['data:image/png;base64,YQ==','data:image/jpeg;base64,Yg=='];
test('Claude Code receives ordered image blocks on stdin and returns only its final result',async()=>{
 const adapter=subscriptionProvider('claude-code',{runner:async(binary,args,{input})=>{
  assert.equal(args[args.indexOf('--input-format')+1],'stream-json');
  assert.equal(args[args.indexOf('--output-format')+1],'stream-json');
  assert.ok(args.includes('--verbose')&&args.includes('--safe-mode'));
  assert.equal(args[args.indexOf('--tools')+1],'');
  assert.doesNotMatch(args.join(' '),/private|YQ==/);
  const content=JSON.parse(input).message.content;
  assert.match(content[0].text,/private/);
  assert.deepEqual(content.slice(1),[{type:'image',source:{type:'base64',media_type:'image/png',data:'YQ=='}},{type:'image',source:{type:'base64',media_type:'image/jpeg',data:'Yg=='}}]);
  return '{"type":"assistant","message":{}}\n{"type":"result","result":"answer"}\n';
 }});
 assert.equal((await adapter.generateText({model:'haiku'},{images,input:'private'})).text,'answer');
});
for(const id of ['antigravity','grok-build'])test(id+' sends ACP images with selected model and tool restrictions',async()=>{
 let dir;
 const adapter=subscriptionProvider(id,{home:'/fixture',runner:assert.fail,vision:async(binary,args,{cwd,model,prompt})=>{
  dir=cwd;assert.equal(model,'vision');
  assert.doesNotMatch(args.join(' '),/private|YQ==/);
  assert.match(prompt[0].text,/private/);
  assert.deepEqual(prompt.slice(1),[{type:'image',mimeType:'image/png',data:'YQ=='},{type:'image',mimeType:'image/jpeg',data:'Yg=='}]);
  if(id==='antigravity')assert.deepEqual(args,['acp','--agent','atlas-text','--sandbox']);
  else assert.ok(args.includes('--deny')&&args.includes('--no-leader')&&args.includes('--disable-web-search'));
  return '{"ok":true}';
 }});
 const result=await adapter.generateText({model:'vision'},{images,input:'private',jsonSchema:{type:'object'}});
 assert.deepEqual(JSON.parse(result.text),{ok:true});
 await assert.rejects(stat(dir),{code:'ENOENT'});
});

test('Claude Code reports usage including cached inputs without retaining other response metadata',async()=>{
 const adapter=subscriptionProvider('claude-code',{runner:async()=>JSON.stringify({result:'ok',
  usage:{input_tokens:10,cache_creation_input_tokens:25,cache_read_input_tokens:15,output_tokens:3,extra:'private'}})});
 const response=await adapter.generateText({model:'opus'},{input:'sample',reasoningEffort:'high'});
 assert.deepEqual(response.usage,{input_tokens:50,output_tokens:3});
 assert.equal(response.reasoningEffort,'high');
});

test('Claude Code reports context exhaustion without leaking the diagnostic',async()=>{
 const adapter=subscriptionProvider('claude-code',{home:'/fixture',runner:async(_bin,_args,{input})=>JSON.stringify(input?
  {is_error:true,result:'Prompt is too long: private text'}:{loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',subscriptionType:'pro'})});
 const client=createLlmClient({readConfig:async()=>({provider:'claude-code',model:'fixture'}),providers:{'claude-code':adapter}});
 await assert.rejects(client.generateText({input:'example'}),err=>err.code==='context-length'&&!err.message.includes('private text'));
});

test('Antigravity reports quota exhaustion without leaking CLI details or misreading successful text',async()=>{
 const limit='HTTP 429: Individual quota reached. Resets in 3h49m28s. private details';
 const stream=result=>'{"event":"init","init":{"agent":"atlas-text"}}\n'+JSON.stringify({event:'result',result});
 const run=async raw=>subscriptionProvider('antigravity',{runner:async()=>raw}).generateText({model:'fixture'},{input:'example'});
 for(const raw of [limit,stream({status:'ERROR',error:'Individual quota reached.'}),stream({status:'ERROR',error:{code:'RESOURCE_EXHAUSTED'}}),'{"event":"error","error":"HTTP 429"}'])
  await assert.rejects(run(raw),{code:'subscription-limit',message:'Subscription limit reached.'});
 await assert.rejects(run(stream({status:'ERROR',error:'offline'})),{code:'provider-unavailable'});
 assert.equal((await run(stream({status:'SUCCESS',response:limit}))).text,limit);
});
