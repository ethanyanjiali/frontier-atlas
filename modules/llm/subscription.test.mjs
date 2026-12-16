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
