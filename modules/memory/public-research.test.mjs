import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {publicResearch,publicReader,validPublicUrl,assessPublic} from './public-research.mjs';
const signal=new AbortController().signal;
const url='https://www.bloomberg.com/news/articles/2026-10-14/compute-infrastructure';
const title='New leadership of compute infrastructure';
const text='Bloomberg reported a reorganization of compute infrastructure leadership this month.';
const reporting={basis:'report',reason:'The publication reports directly on the change in leadership.',attribution:''};
const fact={id:'f',kind:'fact',text,origin:'inferred',evidence:[]};

test('URL screening protects transport without granting authority to any host',async()=>{
 for(const bad of ['http://www.bloomberg.com/news/articles/article','https://www.bloomberg.com.evil.net/news/articles/article',
  url+'?token=private',url+'#anchor','https://username@www.bloomberg.com/news/articles/article',
  'https://www.bloomberg.com/profile/person','https://www.bloomberg.com:4430/news/articles/test',
  'https://www.reuters.com/advertising/placement','https://www.nist.gov/login/','https://localhost/doc'])assert.ok(!validPublicUrl(bad),bad);
 const requests=[];
 const linksNist='https://www.nist.gov/news-events/compute-infrastructure';
 const links=async()=>[url,linksNist,'https://www.reuters.com/advertising/placement'].map(url=>({url,title}));
 const search=publicResearch({read:async u=>{requests.push(u);return text;},links},signal);
 const report={};
 const rows=await search([fact,{...fact,kind:'preference',id:'p'}],report);
 assert.deepEqual(requests,[url,linksNist]);
 assert.equal(rows.length,2);
 assert.deepEqual(rows[0].targets,['f']);
 assert.ok(rows.every(r=>!r.web.basis));
 assert.equal(report.sources.length,2);
 assert.ok(!JSON.stringify(report).includes(text));
});
test('a feed finds articles locally, offsite links and snippets can never verify',async()=>{
 const feed='https://www.nist.gov/news-events/news/rss.xml';
 const page='https://www.nist.gov/news-events/news/measurement-standards';
 const text='NIST released updated measurement standards for precision calibration.';
 const calls=[];
 const search=publicResearch({read:async url=>{
  calls.push(url);
  if(url===feed)return '<item><title>'+text+'</title><link>'+page+'</link></item><item><title>'+text+'</title><link>https://evil.test/</link></item>';
  return 'No article here.';
 }},signal);
 assert.deepEqual(await search([{...fact,text}],{}),[]);
 assert.deepEqual(calls,[feed,page]);
});
test('public reading rejects binary pages and requests exact URLs only',async()=>{
 const reader=publicReader(async(input,opts)=>{
  assert.equal(opts.exact,true);assert.equal(opts.signal,signal);assert.equal(input,url);
  return {stream:Readable.from(['data']),mimeType:'application/octet-stream'};
 },()=>{throw Error('unexpected extraction');});
 await assert.rejects(reader(url,signal),/Unsupported content/);
 await assert.rejects(reader('https://localhost/private/article',signal),/Unsupported public URL/);
});
test('one secondary publisher cannot certify an unattributed business conclusion',async()=>{
 const rows=await publicResearch({links:async()=>[{url,title}],read:async()=>text},signal)([fact],{});
 const view={outcomes:[{id:'f',result:'unresolved'}]};
 const generation={generateText:async()=>({text:JSON.stringify({verdict:'supported',citations:[{...reporting,id:'W1',quote:text}]})})};
 await assessPublic([{...fact,text:'A reorganization of compute infrastructure leadership happened this month.'}],rows,view,
  {generation,signal,verify:async()=>{},run:{calls:0,characters:0}},{});
 assert.equal(view.outcomes[0].reason,'webAuthority');
 assert.equal(view.outcomes[0].result,'unresolved');
});

test('only the matching publication can substantiate the attribution, and missing figures stay open',async()=>{
 const rows=await publicResearch({links:async()=>[{url,title}],read:async()=>text},signal)([fact],{});
 for(const [statement,expected] of [[text,'supported'],[text.replace('Bloomberg','Reuters'),'webAuthority'],
  [text.replace('this month','with 412 engineers'),'partial']]){
  const outcome={id:'f',result:'unresolved'};
  const generation={generateText:async()=>({text:JSON.stringify({verdict:'supported',citations:[{...reporting,id:'W1',quote:text,attribution:'Bloomberg'}]})})};
  await assessPublic([{...fact,text:statement}],rows,{outcomes:[outcome]},
   {generation,signal,verify:async()=>{},run:{calls:0,characters:0}},{});
  assert.equal(outcome.reason||outcome.result,expected);
 }
});

test('private conclusions mixed into public facts are ineligible even with a public identifier',async()=>{
 const requests=[];
 const search=publicResearch({read:async url=>requests.push(url),links:async()=>[{title,url}]},signal);
 const facts=['RFC 9110 is what the user wants for our project.','用户选择使用 RFC 9110 作为开发参考。'].map(text=>({...fact,text}));
 assert.deepEqual(await search(facts,{}),[]);
 assert.deepEqual(requests,[]);
});

test('a syndicated quote cannot count as independent corroboration',async()=>{
 const statement='A reorganization of compute infrastructure leadership happened this month.';
 const links=async()=>[url,'https://www.reuters.com/business/compute-infrastructure'].map(url=>({url,title}));
 const rows=await publicResearch({links,read:async()=>statement},signal)([fact],{});
 assert.equal(rows.length,2);
 const outcome={id:'f',result:'unresolved'};
 const generation={generateText:async()=>({text:JSON.stringify({verdict:'supported',citations:['W1','W2'].map(id=>({...reporting,id,quote:statement}))})})};
 await assessPublic([{...fact,text:statement}],rows,{outcomes:[outcome]},
  {generation,signal,verify:async()=>{},run:{calls:0,characters:0}},{});
 assert.equal(outcome.reason,'webAuthority');
});

test('the agent can prefer an unlisted primary source cited by another publisher on a new topic',async()=>{
 const statement='The coastal bird census recorded 320 nesting pairs of Atlantic puffins.';
 const guide='https://birdwatch.example/features/coastal-bird-census';
 const original='https://island-observatory.example/research/atlantic-puffins';
 const requests=[];
 const read=publicReader(async url=>{
  requests.push(url);
  const body=url===guide?
   '<article>'+statement+' <a href="'+original+'">Coastal bird census</a>'+
   '<a href="https://other.example/private/census">Coastal bird census</a>'+
   '<a href="https://127.0.0.1/atlantic-puffins">Coastal bird census</a></article>':
   '<article>'+statement+' <a href="https://third.example/atlantic-puffins">Coastal bird census</a></article>';
  return {stream:Readable.from([body]),mimeType:'text/html'};
 },raw=>({text:raw.replace(/<[^>]+>/g,' '),title:'Coastal bird census',author:'Survey team',published:'2026-01-01'}));
 const candidate={...fact,text:statement};
 const rows=await publicResearch({read,links:async()=>[{title:'Coastal bird census',url:guide}]},signal)([candidate],{});
 assert.deepEqual(requests,[guide,original]);
 const reason='The observatory conducted the census and published the original nesting counts.';
 let request;
 const generation={generateText:async input=>{
  request=input;
  return {text:JSON.stringify({verdict:'supported',citations:[{id:'W2',basis:'primary',reason,attribution:'',quote:statement}]})};
 }};
 const outcome={id:'f',result:'unresolved'};
 await assessPublic([candidate],rows,{outcomes:[outcome]},{generation,signal,verify:async()=>{},run:{calls:0,characters:0}},{});
 assert.equal(request.agentPolicy.toolAccess,'none');
 assert.equal(JSON.parse(request.input).passages[1].author,'Survey team');
 assert.equal(outcome.result,'supported');
 assert.deepEqual(outcome.web,[{publisher:'island-observatory.example',url:original,basis:'primary',reason}]);
});

test('a familiar publisher and an exact quote cannot bypass a missing credibility assessment',async()=>{
 const rows=await publicResearch({links:async()=>[{url,title}],read:async()=>text},signal)([fact],{});
 const outcome={id:'f',result:'unresolved'};
 const generation={generateText:async()=>({text:JSON.stringify({verdict:'supported',citations:[{id:'W1',quote:text}]})})};
 await assessPublic([fact],rows,{outcomes:[outcome]},{generation,signal,verify:async()=>{},run:{calls:0,characters:0}},{});
 assert.equal(outcome.result,'unresolved');
 assert.equal(outcome.reason,'webAuthority');
});

test('project publishers supply new article leads and controls filter every outbound request',async()=>{
 const statement='The alpine migration survey counted 428 mountain goats.';
 const home='https://goats.example/',paper=home+'alpine-migration-survey';
 const article={title:'Alpine migration survey',url:paper};
 const links=async()=>[...['blocked.example','news.blocked.example','elsewhere.example'].map(host=>({...article,url:'https://'+host+'/alpine-migration'}))];
 const calls=[];
 const read=async url=>{
  calls.push(url);
  if(url===home)return {text:'Index',links:[article,...await links()]};
  return {text:statement,links:await links()};
 };
 const list={onlyListed:true,entries:[{domain:'goats.example'},{domain:'blocked.example',blocked:true}]};
 const rows=await publicResearch({list,read,links},signal)([{...fact,text:statement},{...fact,text:'RFC 9110 and the NASA lunar program'}],{});
 assert.deepEqual(calls,[home,paper]);
 assert.equal(rows[0].web.url,paper);
 calls.length=0;
 list.onlyListed=false;
 await publicResearch({list,read,links},signal)([{...fact,text:statement}],{});
 assert.ok(calls.every(url=>!url.includes('blocked.example')));
 assert.ok(calls.some(url=>url.includes('elsewhere.example')));
});

test('public sentences can be checked separately without disclosing private advice or verifying the whole entry',async()=>{
 const statement='RFC 9110 defines HTTP semantics for request methods and response status codes.';
 const mixed={...fact,text:statement+' The assistant suggested that the user mention client Zeta in a pitch.'};
 const report={},inputs=[];
 const options={signal,run:{calls:0,characters:0},verify:async()=>{},generation:{generateText:async req=>{
  inputs.push(req.input);
  return {text:JSON.stringify(req.jsonSchema.properties.queries?{queries:[{id:'F0',keywords:'HTTP semantics'}]}:
   {verdict:'supported',citations:[{id:'W1',basis:'primary',reason:'The original RFC defines these protocol semantics.',attribution:'',quote:statement}]})};
 }}};
 const rows=await publicResearch({options,search:async q=>{inputs.push(q);return [];},read:async()=>statement},signal)([mixed],report);
 const outcome={id:mixed.id,result:'unresolved'};
 await assessPublic([mixed],rows,{outcomes:[outcome]},options,report);
 assert.equal(report.facts,1);
 assert.deepEqual(report.mixed,[mixed.id]);
 assert.ok(inputs.includes('HTTP semantics'));
 assert.ok(!inputs.join(' ').includes('Zeta'));
 assert.equal(outcome.webPartial,true);
 assert.equal(outcome.result,'unresolved');
 assert.equal(outcome.citations,undefined);
 assert.equal(outcome.reason,'partial');
});
