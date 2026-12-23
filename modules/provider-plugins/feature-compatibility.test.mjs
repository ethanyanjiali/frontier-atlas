import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {inspectPlugin,loadPlugin} from './registry.mjs';
import {featureContracts} from '../llm/contracts.mjs';import {createLlmClient} from '../llm/index.mjs';import {createConversationClient} from '../conversation-runtime/index.mjs';
import {createProvider} from '../../examples/private-provider/provider.mjs';
test('all registered feature purposes cross the approved plugin and real role clients with schema/model preserved',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-plugin-features-'));try{
  const path=join(dir,'provider.json');await writeFile(path,JSON.stringify({apiVersion:1,id:'fixture-private',label:'Fixture',entry:'provider.mjs',fields:[{key:'endpoint',type:'text',label:'Endpoint'},{key:'token',type:'secret',label:'Token'}],capabilities:{webSearch:true}}));await writeFile(join(dir,'provider.mjs'),'// injected offline transport');
  const calls=[];let waitForCancellation;
  const fetch=async(url,options)=>{calls.push(JSON.parse(options.body));if(waitForCancellation)await new Promise((_resolve,reject)=>{waitForCancellation(options.signal);options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});});return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'{"ok":true}'}]}]})};};
  const plugin=await loadPlugin(await inspectPlugin(path),{importer:async()=>({createProvider:host=>createProvider({...host,fetch})})});
  const readConfig=async()=>({provider:'fixture-private',model:'fixture-main',economyModel:'fixture-small',settings:{endpoint:'https://example.invalid/v1'},credentials:{token:'fake-only'}});
  const clients={generation:createLlmClient({readConfig,providers:{'fixture-private':plugin.generation}}),conversation:createConversationClient({readConfig,providers:{'fixture-private':plugin.conversation}})};
  const schema={type:'object',properties:{ok:{type:'boolean'}},required:['ok'],additionalProperties:false};
  for(const [purpose,contract] of Object.entries(featureContracts)){
   const request={purpose,jsonSchema:schema,input:'Synthetic evidence',instructions:'Fixture',maxOutputTokens:321,...(contract.modelClass?{modelClass:contract.modelClass}:{})};
   assert.deepEqual(JSON.parse((await clients[contract.role].generateText(request)).text),{ok:true},purpose);
   const sent=calls.at(-1);assert.deepEqual(sent.text.format.schema,schema,purpose);assert.equal(sent.model,contract.modelClass==='economy'?'fixture-small':'fixture-main',purpose);assert.equal(sent.max_output_tokens,321);
   assert.equal(Boolean(sent.tools),contract.role==='conversation'&&purpose!=='planning.closure',purpose+' tool isolation');
   const before=calls.length;await assert.rejects(clients[contract.role==='generation'?'conversation':'generation'].generateText(request),/wrong service role/);assert.equal(calls.length,before,'wrong role must fail before transport');
  }
  for(const [role,purpose] of [['generation','artifact.enrich'],['conversation','discussion.turn']]){
   const controller=new AbortController(),entered=new Promise(resolve=>{waitForCancellation=resolve;});
   const pending=clients[role].generateText({purpose,input:'Cancellation fixture',signal:controller.signal});
   const transportSignal=await entered;controller.abort(Error('fake-only'));
   assert.equal(transportSignal.aborted,true,role+' preserves cancellation through the loader and service');
   await assert.rejects(pending,error=>error.code==='plugin-request-failed'&&!error.message.includes('fake-only'));
  }
 }finally{await rm(dir,{recursive:true,force:true});}
});
