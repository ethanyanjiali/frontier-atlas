import test from 'node:test';import assert from 'node:assert/strict';import {prepareProviderSettings,providerDefinitions} from './providers.mjs';import {providerConfig} from './settings.mjs';
test('changing provider isolates endpoints, credentials and model profiles',()=>{const old={provider:'openai',model:'old-model',baseUrl:'https://old.example/v1',fields:{openai:{baseUrl:'https://old.example/v1'}},profiles:{openai:{model:'old-model'}}};const input={provider:'claude',model:'new-model',economyModel:'small-model',fields:{claude:{baseUrl:'https://claude.example/v1',apiKey:'must-not-persist'}},secrets:{'claude:apiKey':'new-secret'}};const next=prepareProviderSettings(input,old,{'openai:apiKey':'old-secret'},[]);assert.equal(next.fields.claude.apiKey,undefined);assert.equal(next.profiles.openai.model,'old-model');assert.equal(next.profiles.claude.model,'new-model');const config=providerConfig(next,{'openai:apiKey':'old-secret','claude:apiKey':'new-secret','claude:tenant':'tenant'});assert.equal(config.baseUrl,'https://claude.example/v1');assert.deepEqual(config.credentials,{apiKey:'new-secret',tenant:'tenant'});assert.ok(!JSON.stringify(next).includes('new-secret'));});
test('required secret deletion and credential-bearing endpoints fail before persistence',()=>{const input={provider:'gemini',model:'model',fields:{},secrets:{'gemini:apiKey':''}};assert.throws(()=>prepareProviderSettings(input,{}, {'gemini:apiKey':'saved'},[]),/API key/);assert.throws(()=>prepareProviderSettings({...input,secrets:{'gemini:apiKey':'x'},fields:{gemini:{baseUrl:'https://user:password@example.test'}}},{},{},[]),/without credentials/);});
test('private plugin fields drive setup without another feature change',()=>{const plugin={id:'private-model',manifest:{label:'Private model',capabilities:{webSearch:false},fields:[{key:'tenant',type:'text',label:'Tenant'},{key:'ticket',type:'secret',label:'Ticket',required:true}]}};assert.ok(providerDefinitions([plugin]).some(d=>d.id==='private-model'));const next=prepareProviderSettings({provider:'private-model',model:'private-1',fields:{'private-model':{tenant:'test'}},secrets:{'private-model:ticket':'private-fixture-value'}},{},{},[plugin]);assert.equal(next.fields['private-model'].tenant,'test');assert.ok(!JSON.stringify(next).includes('private-fixture-value'));});

test('transcription key is accepted separately and never passed into the LLM provider config',()=>{const secrets={'capture:transcriptionToken':'audio-only'};const next=prepareProviderSettings({provider:'codex',model:'fixture',fields:{},secrets},{},{},[]);const config=providerConfig(next,secrets);assert.ok(!JSON.stringify(config).includes('audio-only'));assert.ok(!JSON.stringify(next).includes('audio-only'));});

test('agent-only plugins stay independent of the LLM provider and retain enabled settings',()=>{
 const plugin={id:'private-codex',manifest:{label:'Private Codex',capabilities:{models:false},fields:[],agent:{protocol:'codex',executable:'private-codex'}}};
 assert.ok(!providerDefinitions([plugin]).some(d=>d.id===plugin.id));
 const input={provider:'codex',model:'fixture',fields:{}},enabled=prepareProviderSettings(input,{},{},[plugin]);assert.equal(enabled.integrationEnabled[plugin.id],true);
 const disabled=prepareProviderSettings({...input,integrationEnabled:{[plugin.id]:false}},enabled,{},[plugin]);assert.equal(disabled.provider,'codex');assert.equal(disabled.integrationEnabled[plugin.id],false);
 assert.equal(prepareProviderSettings(input,disabled,{},[plugin]).integrationEnabled[plugin.id],false);
 assert.throws(()=>prepareProviderSettings({...input,integrationEnabled:{[plugin.id]:'yes'}},disabled,{},[plugin]),/enabled setting/);
});
test('CLI providers save independent models without API credentials',()=>{
 let old={};
 for(const provider of ['claude-code','antigravity','grok-build']){
  old=prepareProviderSettings({provider,model:provider+'-model'},old,{},[]);
  assert.equal(providerConfig(old,{'claude:apiKey':'unrelated'}).apiKey,'');
  assert.equal(old.profiles['claude-code'].model,'claude-code-model');
 }
});

test('embedding settings require explicit remote selection and an isolated secret',()=>{
 const input={provider:'codex'},remote={...input,memoryEmbedding:'openai'};
 const stored={'capture:embeddingToken':'only-for-embeddings'};
 assert.equal(prepareProviderSettings(input,{},stored,[]).memoryEmbedding,'local');
 assert.throws(()=>prepareProviderSettings(remote,{}, {'openai:apiKey':'other'},[]),/key/);
 assert.throws(()=>prepareProviderSettings({...remote,secrets:{'capture:embeddingToken':''}},{},stored,[]),/key/);
 assert.throws(()=>prepareProviderSettings({...input,memoryEmbedding:'custom'},{},stored,[]),/memory search/);
 const next=prepareProviderSettings({...remote,secrets:stored},{},{},[]);
 assert.equal(next.memoryEmbedding,'openai');
 assert.equal(prepareProviderSettings(input,next,stored,[]).memoryEmbedding,'openai');
 assert.equal(prepareProviderSettings({...input,memoryEmbedding:'keywords'},next,stored,[]).memoryEmbedding,'keywords');
 for(const value of [next,providerConfig(next,stored)])assert.doesNotMatch(JSON.stringify(value),/only-for-embeddings/);
});
