import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLlmClient,localLlmConfig} from './index.mjs';
import {openaiProvider} from './providers/openai.mjs';

test('provider contract normalizes output and keeps credentials out of public status',async()=>{
  let request;
  const openai=openaiProvider({fetcher:async(url,options)=>{request={url,...options};return {ok:true,json:async()=>({output:[{type:'message',content:[{type:'output_text',text:'Serving LLMs Efficiently'}]}],usage:{output_tokens:5}})};}});
  const llm=createLlmClient({readConfig:async()=>({provider:'openai',model:'small-model',apiKey:'test-only-key'}),providers:{openai}});
  const value=await llm.generateText({instructions:'Title only',input:'Artifact source',maxOutputTokens:80});
  assert.equal(value.text,'Serving LLMs Efficiently');assert.equal(value.provider,'openai');
  const body=JSON.parse(request.body);assert.equal(body.store,false);assert.equal(body.max_output_tokens,80);assert.equal(body.reasoning.effort,'none');
  assert.ok(!JSON.stringify(await llm.status()).includes('test-only-key'));
  const replacement=createLlmClient({readConfig:async()=>({provider:'different-vendor',model:'another-small-model',apiKey:'key'}),providers:{'different-vendor':{generateText:async()=>({text:'Same feature, new vendor',provider:'different-vendor'})}}});
  assert.equal((await replacement.generateText({input:'anything'})).text,'Same feature, new vendor');
});

test('local key edits are picked up without restart; credentials are not needed for fallback status',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'atlas-llm-'));try{
    const file=join(dir,'.env.local'),readConfig=localLlmConfig(file,{env:{}}),llm=createLlmClient({readConfig});
    assert.equal((await llm.status()).configured,false);
    await writeFile(file,'OPENAI_API_KEY=test-only-secret\nLLM_MODEL=small-custom-model\n');
    assert.equal((await llm.status()).configured,true);assert.equal((await llm.status()).model,'small-custom-model');
  }finally{await rm(dir,{force:true,recursive:true});}
});

test('provider selection is re-read, supports per-request models, and never falls back to another vendor',async()=>{
  let selected='first';const calls=[];
  const make=provider=>({requiresKey:false,generateText:async config=>{calls.push([provider,config.model]);return {text:'ok',provider,model:config.model};}});
  const llm=createLlmClient({readConfig:async()=>({provider:selected,model:'default'}),providers:{first:make('first'),second:make('second')}});
  await llm.generateText({input:'source',model:'override'});selected='second';await llm.generateText({input:'source'});
  assert.deepEqual(calls,[['first','override'],['second','default']]);selected='missing';
  assert.equal((await llm.status()).configured,false);await assert.rejects(llm.generateText({input:'source'}),/not installed/);assert.equal(calls.length,2);
});

test('an unavailable native login blocks generation instead of silently using API billing',async()=>{
  let generated=0;
  const llm=createLlmClient({readConfig:async()=>({provider:'codex',apiKey:'a-key-must-not-help'}),providers:{codex:{requiresKey:false,available:async()=>false,generateText:async()=>{generated++;}}}});
  assert.equal((await llm.status()).configured,false);await assert.rejects(llm.generateText({input:'source'}),/not signed in/);assert.equal(generated,0);
});

test('configuration never forwards an OpenAI key to another vendor',async()=>{
  const config=await localLlmConfig('/nonexistent-test-env',{env:{LLM_PROVIDER:'another-vendor',OPENAI_API_KEY:'test-only-openai-key'}})();
  assert.equal(config.apiKey,'');
  const explicit=await localLlmConfig('/nonexistent-test-env',{env:{LLM_PROVIDER:'another-vendor',OPENAI_API_KEY:'test-only-openai-key',LLM_API_KEY:'test-only-vendor-key'}})();
  assert.equal(explicit.apiKey,'test-only-vendor-key');
});

test('OpenAI adapter forwards schemas but returns only sanitized provider errors',async()=>{
  let body;const schema={type:'object',properties:{summary:{type:'string'}},required:['summary'],additionalProperties:false};
  const provider=openaiProvider({fetcher:async(url,options)=>{body=JSON.parse(options.body);return {ok:false,status:429,json:async()=>({error:{code:'credit_balance_exhausted',message:'private-provider-debug-value'}})};}});
  await assert.rejects(provider.generateText({apiKey:'test-key',model:'small'},{instructions:'Return JSON',input:'source',jsonSchema:schema}),e=>e.code==='credit_balance_exhausted'&&!e.message.includes('private-provider-debug-value'));
  assert.deepEqual(body.text.format.schema,schema);assert.equal(body.text.format.strict,true);
});
