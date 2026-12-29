import test from 'node:test';import assert from 'node:assert/strict';import {createProvider} from './provider.mjs';
const schema={type:'object',properties:{answer:{type:'string'}},required:['answer'],additionalProperties:false};
const config={provider:'private-lab',model:'organization-model',economyModel:'organization-small',settings:{endpoint:'https://private.example/v1'},credentials:{token:'fixture-secret'}};
test('both adapters honor structured output, images, model and secret scope without native tools',async()=>{
 const calls=[];const adapters=createProvider({apiVersion:1,fetch:async(url,options)=>{calls.push({url,body:JSON.parse(options.body),headers:options.headers});return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'{"answer":"fixture"}'}]}]})};}});
 for(const role of ['generation','conversation']){assert.equal(await adapters[role].available(config),true);const output=await adapters[role].generateText(config,{purpose:'discussion.turn',input:'Fixture only',instructions:'Return JSON',jsonSchema:schema,maxOutputTokens:120,images:['data:image/png;base64,YQ==']});assert.equal(JSON.parse(output.text).answer,'fixture');assert.equal(output.provider,'private-lab');}
 for(const call of calls){assert.equal(call.body.model,'organization-model');assert.deepEqual(call.body.text.format.schema,schema);assert.equal(call.body.tools,undefined);assert.equal(call.body.max_output_tokens,120);assert.equal(call.headers.Authorization,'Bearer fixture-secret');assert.equal(call.body.input[0].content[1].type,'input_image');}
});
test('provider errors never include response bodies or secrets',async()=>{const p=createProvider({apiVersion:1,fetch:async()=>({ok:false,json:async()=>({error:'fixture-secret'})})});await assert.rejects(p.generation.generateText(config,{instructions:'x',input:'x'}),e=>!e.message.includes('fixture-secret'));});

test('both provider roles honor cancellation before dispatch and during a pending response',async()=>{
 for(const role of ['generation','conversation']){
  const controller=new AbortController();let received,release;
  const provider=createProvider({apiVersion:1,fetch:async(_url,{signal})=>{received=signal;await new Promise(resolve=>{release=resolve;});return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'Late result'}]}]})};}});
  const pending=provider[role].generateText(config,{input:'Fixture',signal:controller.signal});
  controller.abort(Error('fixture-secret'));
  try{assert.equal(received.aborted,true,role+' must cancel its transport');}finally{release();}
  await assert.rejects(pending,error=>!error.message.includes('fixture-secret'));
  let called=false;const cancelled=createProvider({apiVersion:1,fetch:async()=>{called=true;throw Error('Must not dispatch');}});
  await assert.rejects(cancelled[role].generateText(config,{input:'Fixture',signal:controller.signal}));assert.equal(called,false);
 }
});

test('deadline remains active through response-body reading even when a caller signal is supplied',async t=>{
 const deadline=new AbortController(),controller=new AbortController();let received,release;
 t.mock.method(AbortSignal,'timeout',milliseconds=>{assert.equal(milliseconds,180000);return deadline.signal;});
 const provider=createProvider({apiVersion:1,fetch:async(_url,{signal})=>{received=signal;return {ok:true,json:async()=>{await new Promise(resolve=>{release=resolve;});return {output:[{content:[{type:'output_text',text:'Late body'}]}]};}};}});
 const pending=provider.conversation.generateText(config,{input:'Fixture',signal:controller.signal});await Promise.resolve();
 deadline.abort(Error('fixture-secret'));assert.equal(controller.signal.aborted,false);
 try{assert.equal(received.aborted,true);}finally{release();}
 await assert.rejects(pending,error=>!error.message.includes('fixture-secret'));
});

test('malformed provider response bodies cannot expose payloads or credentials',async()=>{
 const provider=createProvider({apiVersion:1,fetch:async()=>({ok:true,json:async()=>{throw Error('Unexpected token in fixture-secret');}})});
 await assert.rejects(provider.generation.generateText(config,{input:'Fixture'}),error=>!error.message.includes('fixture-secret'));
});
test('conversation web search forwards actual sources while generation cannot enable tools',async()=>{
 const bodies=[],activity=[];const p=createProvider({apiVersion:1,fetch:async(u,o)=>{bodies.push(JSON.parse(o.body));return {ok:true,json:async()=>({output:[{id:'s1',type:'web_search_call',action:{query:'public facts',sources:[{title:'Source',url:'https://example.com'}]}},{content:[{type:'output_text',text:'{"answer":"evidence"}'}]}]})};}});
 const request={instructions:'Research',input:'Public question',agentPolicy:{webSearch:true},onActivity:a=>activity.push(a)};
 await p.conversation.generateText(config,request);await p.generation.generateText(config,request);
 assert.deepEqual(bodies[0].tools,[{type:'web_search'}]);assert.equal(bodies[1].tools,undefined);assert.equal(activity.length,1);assert.equal(activity[0].sources[0].url,'https://example.com');
});

test('Dashboard uses the custom conversation adapter with structured visual output',async()=>{const visual={headline:'Example',text:'Updated visual',html:'<p>Example</p>',sources:[],fetchPlan:{mode:'public',urls:['https://example.com/data'],instructions:'Read current metrics.'}};let body;const p=createProvider({apiVersion:1,fetch:async(u,o)=>{body=JSON.parse(o.body);return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(visual)}]}]})};}});const schema={type:'object',properties:{headline:{type:'string'},text:{type:'string'},html:{type:'string'},fetchPlan:{type:'object',properties:{mode:{type:'string',enum:['public','research']},urls:{type:'array',items:{type:'string'},maxItems:4},instructions:{type:'string'}},required:['mode','urls','instructions'],additionalProperties:false},sources:{type:'array',items:{type:'object',properties:{title:{type:'string'},url:{type:'string'}},required:['title','url'],additionalProperties:false}}},required:['headline','text','html','sources','fetchPlan'],additionalProperties:false};const result=await p.conversation.generateText(config,{purpose:'dashboard.routine',instructions:'Update tile',input:JSON.stringify({title:'Example',previousVisual:'<p>Old</p>',messages:[]}),jsonSchema:schema,agentPolicy:{webSearch:true}});assert.deepEqual(JSON.parse(result.text),visual);assert.deepEqual(body.text.format.schema,schema);assert.deepEqual(body.tools,[{type:'web_search'}]);});

test('Memory accepts concurrent request-specific schemas after renaming the plugin',async()=>{
 const adapter=createProvider({apiVersion:1,fetch:async(_url,options)=>{
  const body=JSON.parse(options.body),format=body.text.format;
  assert.equal(body.tools,undefined);assert.equal(format.strict,true);
  const field=format.schema.required[0];
  assert.equal(body.model,field==='matches'?'organization-small':'organization-model');
  return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({[field]:[]})}]}]})};
 }}).generation;
 await Promise.all([['rank','matches'],['investigate','findings'],['reconcile','decisions'],
  ['consolidate','changes'],['consolidate','relationships'],['consolidate','summaries']].map(async([job,key])=>{
  const jsonSchema={type:'object',required:[key],additionalProperties:false,properties:{[key]:{type:'array',items:{type:'string'}}}};
  const answer=await adapter.generateText({...config,provider:'renamed',model:job==='rank'?config.economyModel:config.model},
   {purpose:'memory.'+job,input:'Synthetic fixture',jsonSchema,instructions:'Return an empty list.'});
  assert.equal(answer.provider,'renamed');assert.deepEqual(JSON.parse(answer.text),{[key]:[]});
 }));
});
test('Memory can split on explicit capacity failures without accepting truncated output',async()=>{
 for(const [status,code] of [[413,'context-length'],[200,'output-limit'],[429,undefined]]){
  const adapter=createProvider({apiVersion:1,fetch:async()=>({ok:status===200,status,json:async()=>({
   status:'incomplete',incomplete_details:{reason:'max_output_tokens'},output:[{content:[{type:'output_text',text:'{}'}]}]
  })})}).generation;
  await assert.rejects(adapter.generateText(config,{purpose:'memory.consolidate',input:'Synthetic'}),e=>e.code===code);
 }
});

test('a single claim can carry distinct saved targets through a structured provider response',async()=>{
 const properties={candidate:{type:'string',enum:['C1']},target:{type:'string',enum:['M1','M2']},
  action:{type:'string',enum:['duplicate','complementary','conflict']}};
 const links={type:'array',items:{type:'object',properties,required:Object.keys(properties),additionalProperties:false}};
 const jsonSchema={type:'object',required:['links'],properties:{links},additionalProperties:false};
 const result={links:['M1','M2'].map(target=>({candidate:'C1',target,action:'complementary'}))};
 const adapter=createProvider({apiVersion:1,fetch:async(_url,options)=>{
  const body=JSON.parse(options.body);
  assert.deepEqual(body.text.format.schema,jsonSchema);
  assert.equal(body.tools,undefined);
  return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]})};
 }}).generation;
 const answer=await adapter.generateText(config,{purpose:'memory.consolidate',input:'Synthetic multi-target example',jsonSchema});
 assert.deepEqual(JSON.parse(answer.text),result);
});
