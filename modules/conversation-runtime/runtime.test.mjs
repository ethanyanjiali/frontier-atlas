import test from 'node:test';import assert from 'node:assert/strict';import {writeFile,stat} from 'node:fs/promises';
import {codexConversationProvider} from './codex.mjs';import {openaiConversationProvider} from './openai.mjs';import {webActivity} from './web-activity.mjs';
import {codexProvider} from '../llm/providers/codex.mjs';
import {toolLabel} from '../../dist/discussions/message-view.js';

test('conversation enables live native search while artifact generation remains restricted',async()=>{
 const activities=[];let directory;
 const runner=async(binary,args,options)=>{
  directory=options.cwd;assert.equal(options.env.OPENAI_API_KEY,undefined);
  if(args.includes('--search')){assert.ok(args.includes('web_search="live"'));assert.ok(args.includes('standalone_web_search'));assert.ok(!args.includes('--ignore-user-config'));assert.ok(!args.includes('--disable'));assert.ok(args.includes('read-only'));assert.match(options.input,/any available configured tools/);assert.match(options.input,/conversation agent/);assert.doesNotMatch(options.input,/text transformation service/);
    options.onEvent({type:'item.completed',item:{id:'w',type:'web_search',action:{type:'search',query:'public AI news'}}});
    options.onEvent({type:'item.completed',item:{id:'r',type:'web_search',action:{type:'open_page',url:'https://example.com/news'}}});
  }else{assert.ok(args.includes('web_search="disabled"'));assert.match(options.input,/Do not use tools, browse/);}
  await writeFile(args[args.indexOf('--output-last-message')+1],'{"kind":"answer","text":"[News](https://example.com/news)","tool":"","arguments":"{}"}');return {code:0,stdout:'',stderr:''};
 };
 const options={models:async()=>[],env:{OPENAI_API_KEY:'fixture-secret'},runner};
 await codexConversationProvider(options).generateText({model:'fixture'},{instructions:'Research',input:'Public question',onActivity:async e=>activities.push(e)});
 assert.deepEqual(activities.map(e=>e.tool),['web_search','web_read']);await assert.rejects(stat(directory),e=>e.code==='ENOENT');
 await codexProvider(options).generateText({model:'fixture'},{instructions:'Title',input:'Evidence'});
});
test('activity excludes reasoning, logs, unsafe URLs and unsupported native tools',()=>{
 assert.equal(webActivity({type:'item.completed',item:{type:'reasoning',text:'private'}}),null);
 assert.equal(webActivity({type:'item.completed',item:{type:'command_execution',command:'private'}}),null);
 const a=webActivity({type:'item.completed',item:{type:'web_search',action:{type:'open_page',url:'https://user:secret@example.com'}}});assert.equal(a.url,null);
 assert.match(toolLabel(JSON.stringify({tool:'web_search',arguments:{query:'current chips'},result:{status:'complete'}})),/Searched the web: current chips/);
});
test('explicit API conversation provider includes web tools and forwards source activity',async()=>{
 const events=[];const p=openaiConversationProvider({fetcher:async(url,options)=>{
   const body=JSON.parse(options.body);assert.deepEqual(body.tools,[{type:'web_search'}]);assert.equal(body.store,false);
   return {ok:true,json:async()=>({model:'fixture',output:[{id:'s',type:'web_search_call',action:{type:'search',queries:['public research'],sources:[{title:'Official',url:'https://example.com'}]}},{type:'message',content:[{type:'output_text',text:'{"kind":"answer","text":"[Official](https://example.com)"}'}]}]})};
 }});await p.generateText({model:'fixture',apiKey:'fixture'},{instructions:'Research',input:'Query',onActivity:async e=>events.push(e)});assert.equal(events.length,1);assert.equal(events[0].sources[0].title,'Official');
});

test('web activity source badges reject unsafe links and escape titles',async()=>{
 const {toolActivityHtml}=await import('../../dist/discussions/message-view.js');
 const html=toolActivityHtml(JSON.stringify({tool:'web_read',arguments:{url:'https://example.com'},result:{status:'complete',sources:[{title:'<script>bad</script>',url:'https://safe.example'},{title:'unsafe',url:'javascript:alert(1)'}]}}));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('javascript:'));assert.match(html,/href="https:\/\/example.com\//);
});

test('custom conversation providers receive the optional follow-up handshake unchanged',async()=>{
 const {createLlmClient}=await import('../llm/index.mjs');let acknowledged=[];
 const client=createLlmClient({role:'conversation',readConfig:async()=>({provider:'custom',model:'custom'}),providers:{custom:{requiresKey:false,generateText:async(config,request)=>{const messages=await request.getFollowUps();assert.equal(messages[0].text,'Follow-up');await request.acknowledgeFollowUps(messages.map(m=>m.id));return {text:'Included'};}}}});
 const response=await client.generateText({purpose:'discussion.turn',input:'Initial',getFollowUps:async()=>[{id:'queued',text:'Follow-up'}],acknowledgeFollowUps:async ids=>{acknowledged=ids;}});assert.equal(response.text,'Included');assert.deepEqual(acknowledged,['queued']);
});

test('OpenAI preserves image order and automatically selects detail in both roles',async()=>{
 const {openaiProvider}=await import('../llm/providers/openai.mjs');
 const images=['data:image/png;base64,YQ==','data:image/jpeg;base64,Yg=='];
 for(const factory of [openaiProvider,openaiConversationProvider]){
  let body;
  const provider=factory({fetcher:async(url,options)=>{
   body=JSON.parse(options.body);
   return Response.json({output:[{content:[{type:'output_text',text:'ok'}]}]});
  }});
  await provider.generateText({model:'fixture'},{input:'test',instructions:'fixture',images});
  assert.deepEqual(body.input[0].content.slice(1),images.map(image_url=>({type:'input_image',image_url,detail:'auto'})));
 }
});

test('completion notes use the configured text-only transport while ordinary planning keeps search',async()=>{
 const {createConversationClient}=await import('./index.mjs');
 const stub=text=>({requiresKey:false,generateText:async()=>({text})});
 const runtime=createConversationClient({readConfig:async()=>({provider:'openai'}),providers:{openai:stub('search')},restrictedProviders:{openai:stub('text')}});
 assert.equal((await runtime.generateText({purpose:'planning.closure'})).text,'text');
 assert.equal((await runtime.generateText({purpose:'planning.turn'})).text,'search');
});
