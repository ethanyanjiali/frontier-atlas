import test from 'node:test';import assert from 'node:assert/strict';import {apiConversationProvider} from './api-providers.mjs';
const link={url:'https://source.test/news',title:'Source'};
const research={muse:{output:[{type:'web_search_call',id:'search',action:{query:'public facts'}},{content:[{type:'output_text',text:'Research',annotations:[{type:'url_citation',...link}]}]}]},claude:{content:[{type:'server_tool_use',name:'web_search',id:'search',input:{query:'public facts'}},{type:'web_search_tool_result',content:[link]},{type:'text',text:'Research'}]},gemini:{candidates:[{content:{parts:[{text:'Research'}]},groundingMetadata:{webSearchQueries:['public facts'],groundingChunks:[{web:{uri:link.url,title:link.title}}]}}]},openrouter:{choices:[{message:{content:'Research',annotations:[{type:'url_citation',url_citation:link}]}}]}};
const formatted={muse:{output:[{content:[{type:'output_text',text:'{"answer":"Done"}'}]}]},claude:{content:[{type:'text',text:'{"answer":"Done"}'}]},gemini:{candidates:[{content:{parts:[{text:'{"answer":"Done"}'}]}}]},openrouter:{choices:[{message:{content:'{"answer":"Done"}'}}]}};
for(const id of Object.keys(research))test(id+' research publishes observed sources then formats JSON without tools',async()=>{const calls=[],events=[];const p=apiConversationProvider(id,{fetcher:async(url,options)=>{calls.push(JSON.parse(options.body));return {ok:true,json:async()=>calls.length===1?research[id]:formatted[id]};}});const result=await p.generateText({model:'fixture',apiKey:'secret'},{input:'Question',instructions:'Answer',images:['data:image/png;base64,YQ==','data:image/jpeg;base64,Yg=='],jsonSchema:{type:'object'},onActivity:a=>events.push(a)});assert.equal(JSON.parse(result.text).answer,'Done');assert.equal(result.provider,id);assert.equal(calls.length,2);assert.match(JSON.stringify(calls[0]),/YQ==.*Yg==/);assert.doesNotMatch(JSON.stringify(calls[1]),/YQ==/);assert.ok(calls[0].tools||calls[0].plugins);assert.equal(calls[1].tools,undefined);assert.equal(calls[1].plugins,undefined);assert.equal(events[0].sources[0].url,link.url);assert.ok(JSON.stringify(calls[1]).includes(link.url));});
test('tool availability never invents a completed search',async()=>{const p=apiConversationProvider('muse',{fetcher:async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'Stable knowledge'}]}]})})});const events=[];await p.generateText({model:'muse',apiKey:'x'},{input:'2+2',onActivity:a=>events.push(a)});assert.deepEqual(events,[]);});

test('Claude resumes a paused server search with its exact returned blocks',async()=>{
 const calls=[];
 const paused={type:'server_tool_use',id:'srvtool_fixture',name:'web_search',input:{query:'fixture query'}};
 const provider=apiConversationProvider('claude',{fetcher:async(url,options)=>{
  calls.push(JSON.parse(options.body));
  return Response.json(calls.length===1
   ?{stop_reason:'pause_turn',content:[paused]}
   :{stop_reason:'end_turn',content:[{type:'text',text:'Final answer'}]});
 }});
 const response=await provider.generateText({model:'claude-sonnet-5-5',apiKey:'fixture'},{instructions:'Research the question',input:'Question',webSearch:true});
 assert.equal(response.text,'Final answer');
 assert.equal(calls.length,2);
 assert.deepEqual(calls[1].messages.at(-1),{role:'assistant',content:[paused]});
});
