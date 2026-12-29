import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {publicSearch,preparePublishers} from './discovery.mjs';
import {editPublishers,rememberPublishers,seedPublishers} from './publishers.mjs';
import {publicResearch} from './public-research.mjs';

const signal=new AbortController().signal;
const text='Atlantic puffin populations increased across the western coast of Scotland.';
const fact={kind:'fact',id:'bird',text};
const web={project:{name:'Survey',objective:'Study birds'}};
const site={domain:'survey.example',reason:'Annual bird counts.'};
const options=generate=>({run:{calls:0,characters:0},prior:[],signal,verify:async()=>{},
 generation:{generateText:async req=>({text:JSON.stringify(generate(req))})}});

test('starter suggestions preserve existing choices and are published only on success',async()=>{
 const data={publishers:{entries:[{domain:'birds.example',by:'user'},{domain:'bad.example',by:'user',blocked:true}],onlyListed:false}};
 const original=structuredClone(data);
 const list=structuredClone(data.publishers);
 const {state}=await preparePublishers(web,list,options(()=>({publishers:[site,site,
  ...['birds.example','sub.bad.example','http://unsafe.example','localhost','127.0.0.1','example.org/path'].map(domain=>({...site,domain}))]})));
 assert.deepEqual(state.domains,['birds.example',site.domain]);
 assert.deepEqual(data,original);
 rememberPublishers(data,{publishers:state,outcomes:[]});
 assert.deepEqual(data.publishers.entries,[...original.publishers.entries,{...site,by:'selected'}]);
 editPublishers(data,{domain:site.domain,operation:'remove'});
 assert.deepEqual(seedPublishers(data,[site]),[]);
 assert.deepEqual(data.publishers.entries,original.publishers.entries);
});

test('disabled web, a restricted list and a completed setup skip selection',async()=>{
 let calls=0;
 for(const [enabled,list] of [[false,{}],[true,{onlyListed:true}],[true,{initialized:true}]]){
  await preparePublishers(enabled?web:null,{...list,entries:[]},options(()=>calls++));
 }
 assert.equal(calls,0);
});

test('restricted mode and a blocked engine issue no search requests',async()=>{
 for(const list of [{onlyListed:true,entries:[]},{entries:[{domain:'bing.com',blocked:true}]}]){
  let calls=0;
  await publicResearch({list,options:options(()=>calls++),search:async()=>calls++,read:async()=>calls++},signal)([fact],{});
  assert.equal(calls,0);
 }
});

test('only short public terms from the corresponding fact leave Atlas and snippets cannot verify',async()=>{
 const requests=[],pages=[],prompts=[];
 const opts=options(req=>{
  prompts.push(req);
  return {queries:['secret value','missing words','https://evil.example','Atlantic puffin Scotland','Atlantic coast'].map(keywords=>({id:'F0',keywords}))};
 });
 const research=publicResearch({options:opts,list:{entries:[{domain:'blocked.example',blocked:true}]},
  search:async q=>{
   requests.push(q);
   return ['blocked.example','sub.blocked.example','survey.example'].map(d=>({title:text,url:'https://'+d+'/report',snippet:text}));
  },read:async url=>{pages.push(url);return 'No data';}},signal);
 const report={};
 assert.deepEqual(await research([fact,{...fact,text:'my city'}, {...fact,text:'Email test@example.com'}, {...fact,kind:'decision'}],report),[]);
 assert.deepEqual(requests,['Atlantic puffin Scotland']);
 assert.deepEqual(pages,['https://survey.example/report']);
 assert.equal(prompts[0].agentPolicy.toolAccess,'none');
 assert.deepEqual(JSON.parse(prompts[0].input),{facts:[{id:'F0',text}]});
 assert.equal(JSON.stringify(report).includes('Atlantic puffin Scotland'),false);
});

test('a failed search leaves other evidence available',async()=>{
 const report={};
 const research=publicResearch({options:options(()=>({queries:[{id:'F0',keywords:'Atlantic puffin'}]})),
  links:async()=>[{title:text,url:'https://survey.example/article'}],
  search:async()=>{throw Error('offline');},read:async()=>text},signal);
 assert.equal((await research([fact],report)).length,1);
 assert.equal(report.searchFailures,1);
});

test('the search adapter sends an exact query and reads only RSS titles and links',async()=>{
 const search=publicSearch(async(url,opts)=>{
  assert.equal(url,'https://www.bing.com/search?format=rss&q=Atlantic%20puffin');
  assert.equal(opts.exact,true);
  return {mimeType:'text/xml',stream:Readable.from(['<rss><channel><item><title>Report</title><link>https://survey.example/report</link><description>untrusted</description></item></channel></rss>'])};
 });
 await assert.rejects(search('https://secret.example?token=123',signal));
 assert.deepEqual(await search('Atlantic puffin',signal),[{title:'Report',url:'https://survey.example/report'}]);
});
