import test from 'node:test';import assert from 'node:assert/strict';
import {museProvider} from './providers/muse.mjs';import {claudeProvider} from './providers/claude.mjs';import {geminiProvider} from './providers/gemini.mjs';import {openrouterProvider} from './providers/openrouter.mjs';import {createLlmClient} from './index.mjs';
const schema={type:'object',properties:{title:{type:'string'}},required:['title'],additionalProperties:false};
const bodies={muse:{output:[{content:[{type:'output_text',text:'{"title":"Fixture"}'}]}]},claude:{content:[{type:'text',text:'{"title":"Fixture"}'}],stop_reason:'end_turn'},gemini:{candidates:[{content:{parts:[{text:'{"title":"Fixture"}'}]}}]},openrouter:{choices:[{message:{content:'{"title":"Fixture"}'}}]}};
for(const [id,factory] of Object.entries({muse:museProvider,claude:claudeProvider,gemini:geminiProvider,openrouter:openrouterProvider})){
 test(id+' restricted adapter honors schema/images/output bounds and keeps tools disabled',async()=>{let call;const p=factory({fetcher:async(url,options)=>{call={url,headers:options.headers,body:JSON.parse(options.body)};return {ok:true,json:async()=>bodies[id]};}});const config={model:'fixture-model',apiKey:'test-secret'};const response=await p.generateText(config,{instructions:'Return JSON',input:'saved evidence',jsonSchema:schema,images:['data:image/png;base64,YQ==','data:image/jpeg;base64,Yg=='],maxOutputTokens:700});assert.equal(response.provider,id);assert.equal(JSON.parse(response.text).title,'Fixture');assert.equal(id==='gemini'?call.body.generationConfig.maxOutputTokens:id==='muse'?call.body.max_output_tokens:call.body.max_tokens,700);assert.equal(call.headers[id==='claude'?'x-api-key':id==='gemini'?'x-goog-api-key':'Authorization'],['claude','gemini'].includes(id)?'test-secret':'Bearer test-secret');assert.ok(id==='gemini'?call.url.includes('/fixture-model:generateContent'):call.body.model==='fixture-model');assert.equal(call.body.tools,undefined);assert.equal(call.body.plugins,undefined);assert.match(JSON.stringify(call.body),/YQ==.*Yg==/);assert.ok(!JSON.stringify(call.body).includes('test-secret'));assert.ok(!call.url.includes('test-secret'));assert.deepEqual(id==='claude'?call.body.output_config.format.schema:id==='gemini'?call.body.generationConfig.responseJsonSchema:id==='muse'?call.body.text.format.schema:call.body.response_format.json_schema.schema,schema);});
 test(id+' rejects empty and malformed responses without returning false success',async()=>{for(const response of [{ok:true,json:async()=>({})},{ok:true,json:async()=>{throw Error('private body');}}]){const p=factory({fetcher:async()=>response});await assert.rejects(p.generateText({model:'fixture',apiKey:'test-secret'},{input:'x'}),e=>!e.message.includes('private body'));}});
 test(id+' provider errors are sanitized and do not retry another vendor',async()=>{let calls=0;const p=factory({fetcher:async()=>{calls++;return {ok:false,status:401,json:async()=>({error:'test-secret'})};}});await assert.rejects(p.generateText({model:'fixture',apiKey:'test-secret'},{instructions:'x',input:'x'}),e=>e.code==='provider-authentication'&&!e.message.includes('test-secret'));assert.equal(calls,1);});
}
test('economy model selection uses metadata or explicit configuration, not vendor names',async()=>{const calls=[];const provider={requiresKey:false,defaultEffort:'default',models:()=>[{id:'research-z',efforts:['default']},{id:'internal-17',costTier:'economy',efforts:['low','high']}],generateText:async(c,r)=>{calls.push({c,r});return {text:'{}'};}};let config={provider:'private',model:'research-z'};const client=createLlmClient({readConfig:async()=>config,providers:{private:provider}});await client.generateText({purpose:'artifact.enrich',modelClass:'economy',input:'x'});assert.equal(calls[0].c.model,'internal-17');assert.equal(calls[0].r.reasoningEffort,'low');config={...config,economyModel:'explicit-small'};await client.generateText({modelClass:'economy',input:'x'});assert.equal(calls[1].c.model,'explicit-small');await assert.rejects(client.generateText({purpose:'discussion.turn',input:'x'}),/wrong service role/);assert.equal(calls.length,2);});

test('Claude retries an empty completed turn with an explicit request for the final answer', async () => {
 const calls=[];
 const provider=claudeProvider({fetcher:async (url,options)=>{
  calls.push(JSON.parse(options.body));
  return Response.json(calls.length===1
   ?{stop_reason:'end_turn',content:[]}
   :{stop_reason:'end_turn',content:[{type:'text',text:'Answer'}]});
 }});
 const config={model:'claude-sonnet-5-5',apiKey:'fixture'};
 const response=await provider.generateText(config,{instructions:'Complete the task',input:'Evidence'});
 assert.equal(response.text,'Answer');
 assert.equal(calls.length,2);
 assert.equal(calls[1].model,calls[0].model);
 assert.equal(calls[1].messages[0].content[0].text,'Evidence');
 assert.match(calls[1].messages[0].content[1].text,/final answer/);
 assert.equal(calls[1].tools,undefined);
});
