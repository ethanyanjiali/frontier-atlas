import test from 'node:test';
import assert from 'node:assert/strict';
import {attributes,reviewPriority} from './attributes.mjs';
import {guidance} from './retrieval.mjs';
import {recallPage} from './recall.mjs';
import {hash,rejection,signature} from './claims.mjs';

const now=Date.parse('2026-05-20T00:00Z');
const ref={key:'test',role:'user',revision:'one'};
const sourceAt='2026-05-01T00:00:00.000Z';
const fact={kind:'fact',text:'Local build',origin:'inferred',at:new Date(now).toISOString(),evidence:[{...ref,sourceAt}]};
const batch=[{text:'restart service'}];
const options=()=>({signal:new AbortController().signal,now});
const row=(id,text)=>({...fact,id,text});
test('ratings distinguish impact, support and change rate from evidence age',()=>{
 const high={...fact,importance:'high',volatility:'high'};
 assert.equal(attributes(high,now).check,'due');
 assert.equal(attributes({...high,evidence:[...high.evidence,{role:'assistant',sourceAt:'2026-05-19'}]},now).anchor,sourceAt);
 assert.equal(attributes(high,now).due,'2026-05-08T00:00:00.000Z');
 assert.equal(attributes(high,now).estimated,true);
 assert.equal(attributes({...high,volatility:'low'},now).days,90);
 assert.equal(attributes(fact,now).days,30);
 assert.equal(attributes(fact,now).estimated,false);
 assert.equal(attributes({...high,evidence:[ref]},now).check,'unknown');
 assert.equal(attributes({...high,evidence:[{...ref,sourceAt:'2099-01-01'}]},now).anchor,undefined);
 assert.equal(attributes({...high,approvedAt:new Date(now).toISOString()},now).check,'current');
 assert.equal(attributes({...high,approvedAt:new Date(now).toISOString()},now).evidence,'high');
 assert.equal(attributes({...high,evidence:[{role:'assistant'}]},now).check,'corroborate');
 for(const kind of ['decision','preference'])assert.equal(attributes({...high,kind},now).check,'correction');
 assert.equal(attributes({...high,kind:'episode'},now).check,'historical');
 assert.ok(reviewPriority(high,now)>reviewPriority(fact,now));
 assert.equal(rejection(fact),hash([signature(fact),[ref]]));
});
test('independent keyword and vector matches both reach the bounded shortlist',async()=>{
 const claims=[row('early','Reboot application'),row('exact','restart service'),...Array.from({length:80},(_,i)=>row(i,'Miscellaneous unrelated '+i))];
 const cache=new Map(),sizes=[];
 const embed=async texts=>{
  sizes.push(texts.length);
  return texts.map((t,i)=>i===0||t.startsWith('Reboot')?Float32Array.of(2,0):[0,1]);
 };
 for(let i=0;i<2;i++){
  const known=await guidance(claims,batch,{...options(),embed,cache});
  assert.deepEqual(known.slice(0,2).map(c=>c.id).sort(),['early','exact']);
  assert.ok(known.length<=24&&JSON.stringify(known).length<=10000);
 }
 assert.deepEqual(sizes,[83,1]);
});
test('cross-language model spaces and invalid vectors cannot become matches',async()=>{
 const claims=[row(1,'语句'),row(2,'Other'),row(3,'Another')];
 const embed=async texts=>texts.map(t=>t==='语句'?{space:'zh',vector:[1,0]}:t==='Other'?[NaN,0]:{space:'en',vector:[1,1]});
 const run={};
 const known=await guidance(claims,batch,{...options(),embed,run});
 assert.equal(known[0].id,3);
 assert.equal(run.embeddingFallback,true);
});
test('failed embedding falls back locally, but cancellation stops the run',async()=>{
 const run={},claims=[row(1,'restart service'),row(2,'Other')];
 const controller=new AbortController();
 const result=await guidance(claims,batch,{...options(),run,embed:async()=>{throw Error('private');}});
 assert.equal(result[0].id,1);
 assert.deepEqual(run,{embeddingBatches:1,embeddingFallback:true});
 await assert.rejects(guidance(claims,batch,{signal:controller.signal,embed:async()=>{controller.abort();return [];}}),{name:'AbortError'});
});
test('importance prioritizes recall inside a tier and due reviews only prioritize related entries',async()=>{
 const high={...row('high','restart service'),importance:'high',volatility:'high'};
 const low={...row('low','restart service today'),importance:'low',volatility:'low'};
 const reviewed={...row('manual','reviewed'),origin:'manual'};
 const rows=[high,low,reviewed];
 assert.deepEqual(recallPage({revisions:[{claims:rows}]},[]).claims.map(c=>c.text),['reviewed',high.text,low.text]);
 assert.equal((await guidance(rows,batch,options()))[0].id,'high');
});

test('a cluster of numbered updates leaves room for a distinct paraphrase and keeps exact terms',async()=>{
 const claims=[row('older','Turn the machine off and on again'),...Array.from({length:80},(_,i)=>row(i,'Daily observation '+(100+i)))];
 const embed=async texts=>texts.map(t=>t.startsWith('Turn')?[0.5,0.5]:[1,0]);
 const list=await guidance(claims,[{text:'restart 127'}],{...options(),embed});
 assert.equal(list[0].id,27);
 assert.ok(list.slice(0,4).some(c=>c.id==='older'));
 assert.equal(list.length,24);
});

test('claim queries use compatible spaces, preserve unmatched claims and reject incomplete adapter results',async()=>{
 const {searchClaims}=await import('./vector-index.mjs');
 const {signal}=new AbortController();
 const candidates=[{id:'a',text:'冬季补给'},{id:'b',text:'星星'}];
 const saved=[{id:'english',text:'winter supply'}];
 const vectors=new Map([['english',{space:'joint',values:[1,0]}]]);
 const run={flow:{}};
 const search=values=>searchClaims(candidates,saved,{encode:async()=>values},vectors,signal,run);
 const hit={space:'joint',vector:[1,0]};
 assert.equal((await search([hit,{space:'joint',vector:[0,1]}])).length,1);
 assert.deepEqual(run.flow.matches.map(m=>m.ids),[['english'],[]]);
 assert.deepEqual(run.flow.search,{queries:2,vectorQueries:2});
 await search([hit,{...hit,space:'other'}]);
 assert.deepEqual(run.flow.search,{queries:2,vectorQueries:1});
 assert.deepEqual(await search([{...hit,space:'other'},{...hit,vector:[1,0,0]}]),[]);
 assert.deepEqual(await search([hit]),[]);
 assert.deepEqual(run.flow.search,{queries:2,vectorQueries:0});
 assert.equal(run.embeddingFallback,true);
});

test('saturated similarities cannot turn the entire project into matches',async()=>{
 const {searchClaims}=await import('./vector-index.mjs');
 const saved=Array.from({length:112},(_,i)=>({id:String(i),text:i?'reservoir routing':'housing growth'}));
 const run={flow:{}},vectors=new Map(saved.map(c=>[c.id,{space:'joint',values:[.98,Math.sqrt(1-.98**2)]}]));
 const adapter={encode:async()=>[{space:'joint',vector:[1,0]}]};
 const result=await searchClaims([{id:'new',text:'housing plans'}],saved,adapter,vectors,new AbortController().signal,run);
 assert.deepEqual(result,[saved[0]]);assert.equal(run.flow.flatQueries,1);
});

test('invalid ranker handles preserve local matches and a provider switch aborts',async()=>{
 const {rankProject}=await import('./ranking.mjs');
 const claims=[{id:'one',kind:'fact',text:'one'},{id:'two',kind:'fact',text:'two'}];
 const matches=[{candidate:'new',ids:['one']}];
 const run={flow:{matches,older:[]},calls:0,characters:0};
 const result={text:JSON.stringify({matches:[{claim:'C1',related:['M3']}],pairs:[]})};
 const rank=()=>rankProject({generateText:async()=>result},async()=>'small','fixture',[{...claims[0],id:'new'}],claims,[claims[0]],run,new AbortController().signal,async()=>{});
 assert.deepEqual(await rank(),[claims[0]]);
 assert.equal(run.flow.ranking.status,'invalid');assert.deepEqual(run.flow.matches,matches);
 result.provider='different';await assert.rejects(rank());
});

test('retirement checks authority, independent contradiction, recency and scope',async()=>{
 const {retentionReason}=await import('./operations.mjs');
 const now=Date.now(),base={origin:'inferred',importance:'medium',volatility:'medium',evidence:[{role:'assistant',sourceAt:new Date(now-100).toISOString()}],text:'Use the current routing.'};
 const user={authority:'user',result:'contradicted',obsolete:true,sourceAt:new Date(now).toISOString()};
 const code={...user,authority:'code',file:{path:'routes.js'}};
 for(const kind of ['decision','preference','episode','fact','procedure']){
  const c={...base,kind};
  assert.equal(retentionReason(c,user,now),null);
  assert.equal(retentionReason(c,code,now),['fact','procedure'].includes(kind)?null:'intent');
  assert.equal(retentionReason(c,{...user,sourceAt:new Date(now-200).toISOString()},now),'older');
  assert.equal(retentionReason({...c,approvedAt:'yesterday'},user,now),'protected');
  assert.equal(retentionReason(c,{...user,result:'unresolved'},now),'keep');
 }
 assert.equal(retentionReason({...base,kind:'fact',text:'v0.33.0 had this feature'},code,now),'historical');
 assert.equal(retentionReason({...base,kind:'fact'},{...code,authority:'document'},now),'weak');
});

test('economy ranking receives fallible local matches as handles without excluding other candidates',async()=>{
 const {rankProject}=await import('./ranking.mjs');
 const memories=[{id:'private-a',text:'households'},{id:'private-b',text:'homes'}];
 const run={flow:{matches:[{candidate:'q',ids:['private-b']}],older:[]},calls:0,characters:0};
 let input;
 const result=await rankProject({generateText:async request=>{
  input=JSON.parse(request.input);
  return {text:JSON.stringify({matches:[{claim:'C1',related:['M1']}],pairs:[]})};
 }},async()=>'small','fixture',[{id:'q',text:'住宅'}],memories,[memories[1]],run,new AbortController().signal,async()=>{});
 assert.deepEqual(input.claims[0].localHints,['M2']);
 assert.equal(input.memories.length,2);assert.doesNotMatch(JSON.stringify(input),/private-/);
 assert.equal(result[0].id,'private-a');
});

test('project ranking keeps local-only links per claim and shares a single comparison per memory',async()=>{
 const {rankProject}=await import('./ranking.mjs');
 const prior=['a','b','c','d'].map(id=>({id,text:id,kind:'fact'}));
 const candidates=['q','r','s'].map(id=>({id,text:id,kind:'fact'}));
 const flow={older:[],matches:[{ids:['a','b']},{ids:['b']},{ids:['d']}]};
 const matches=[{claim:'C1',related:['M2','M3','M2']},{claim:'C2',related:[]},{claim:'C3',related:['M1']}];
 const result=await rankProject({generateText:async()=>({text:JSON.stringify({matches,pairs:[]})})},
  async()=>'small','fixture',candidates,prior,[prior[0],prior[1],prior[3]],{flow,calls:0,characters:0},new AbortController().signal,async()=>{});
 assert.equal(result[0].id,'b');
 assert.deepEqual(result.map(c=>c.id).sort(),['a','b','c','d']);
 assert.deepEqual(flow.matches.map(m=>m.ids),[['b','c','a'],['b'],['a','d']]);
 assert.deepEqual(flow.matches.map(m=>m.sources),[['both','model','local'],['local'],['model','local']]);
 assert.equal(flow.ranking.union,4);
 assert.equal(flow.ranking.recovered,1);
});

test('high importance raises the evidence bar while recoverability is narrow and source-bound',async()=>{
 const {retentionReason}=await import('./operations.mjs');
 const now=Date.now();
 const original={kind:'fact',origin:'inferred',text:'The banner is blue.',importance:'high',volatility:'medium',
  evidence:[{role:'assistant',sourceAt:new Date(now-2000).toISOString()}]};
 const files=['src/banner.js','src/colors.js'].map(path=>({path,kind:'code'}));
 const outdated={result:'contradicted',obsolete:true,authority:'code',files};
 assert.equal(retentionReason(original,{...outdated,files:[files[0],files[0]]},now),'owner');
 assert.equal(retentionReason(original,{...outdated,files:[files[0],{path:'tests/colors.js',kind:'code'}]},now),'owner');
 assert.equal(retentionReason(original,outdated,now),null);
 assert.equal(retentionReason({...original,approvedAt:'then'},outdated,now),'protected');
 const recoverable={recoverable:true,result:'supported',files};
 assert.equal(retentionReason(original,recoverable,now),'keep');
 const low={...original,importance:'low'};
 assert.equal(retentionReason(low,recoverable,now),null);
 for(const other of [{evidence:[{role:'user'}]},{text:'v1.2 used a blue banner.'},{kind:'decision'},{kind:'episode'}])
  assert.equal(retentionReason({...low,...other},recoverable,now),'keep');
 assert.equal(retentionReason(low,{...recoverable,result:'unresolved'},now),'keep');
});

test('keyword matches survive opposing vectors, and semantic neighbors need no shared words',async()=>{
 const {searchSaved}=await import('./vector-index.mjs');
 const claims=[row('z','Require winter campaign tests.'),row('a','Never require winter campaign tests.'),row('n','必须验证过冬。')];
 const vectors=new Map([['z',[1,0]],['a',[-1,0]],['n',[1,0]]].map(([k,values])=>[k,{space:'same',values}]));
 const pairs=await searchSaved(claims,vectors,options().signal);
 assert.equal(pairs.size,2);
 assert.ok(pairs.get('a|z').lexical);
 assert.equal(pairs.get('a|z').vector,false);
 assert.ok(pairs.get('n|z').vector);
 assert.equal(pairs.get('n|z').lexical,false);
 vectors.get('n').space='incompatible';
 assert.equal((await searchSaved(claims,vectors,options().signal)).size,1);
});

test('weak shared terms rank near-tied vector pairs without dropping paraphrases',async()=>{
 const {searchSaved}=await import('./vector-index.mjs');
 const claims=['harvest','harvest','storage'].map((term,i)=>
  row(String(i),term+' '+Array.from({length:16},(_,j)=>'distinct'+i+'token'+j).join(' ')));
 const vectors=new Map([1,.91,.915].map((x,i)=>[String(i),{space:'same',values:[x,Math.sqrt(1-x*x)]}]));
 for(const input of [claims,[...claims].reverse()]){
  const pairs=await searchSaved(input,vectors,options().signal);
  const related=pairs.get('0|1'),other=pairs.get('0|2');
  assert.equal(related.lexical,false);
  assert.ok(related.vector&&other.vector);
  assert.ok(related.score>other.score);
 }
 assert.equal((await searchSaved(claims,new Map(),options().signal)).size,0);
});

test('saved vector matches suppress weak one-way neighbors while preserving keywords and the strongest match',async()=>{
 const {searchSaved}=await import('./vector-index.mjs');
 const angles=[0,.01,.02,.03,.04,.05,.06,.07,.11,.12,.13,.14,.15,.6,.7,.8,.9,1,1.1,1.2,1.3,1.4,1.5,1.6,1.7,2,3];
 const claims=angles.map((_,i)=>row(String(i),i===0||i===9?'Shared radius rule':'distinct'+i));
 const vectors=new Map(angles.map((a,i)=>[String(i),{space:'same',values:[Math.cos(a),Math.sin(a)]}]));
 const pairs=await searchSaved(claims,vectors,options().signal);
 assert.ok(pairs.get('0|9')?.lexical);
 assert.ok(pairs.get('1|2')?.vector);
 assert.equal(pairs.has('1|9'),false);
 assert.equal(pairs.has('1|8'),false);
 assert.deepEqual([...pairs.keys()].sort(),[...(await searchSaved([...claims].reverse(),vectors,options().signal)).keys()].sort());
});

test('a rare purchase phrase links opposing long rules even with no vectors',async()=>{
 const {searchSaved}=await import('./vector-index.mjs');
 const claims=Array.from({length:32},(_,i)=>row(String(i),'different'+i));
 claims[0].text='买手须先去粮仓采购再由商贩入户，市场有独立库存与品质要求，住宅先吃旧粮，路口和街牌影响配送，并新增经营战役。';
 claims[1].text='经验：验收供粮要逐段检查整条链路，并单独测试集市只向粮仓采购时居民能否吃到本地收成，关注磨坊生产是否能够正常衔接。';
 claims[2].text='Separate housing rules require a water supply across the town at all times during winter and summer.';
 claims[3].text='Enable housing rules only for buildings in a specific commercial district when trade is active.';
 const pairs=await searchSaved(claims,new Map(),options().signal);
 assert.ok(pairs.get('0|1')?.lexical);
 assert.ok(pairs.get('2|3')?.lexical);
 assert.equal(pairs.get('0|1').vector,false);
});
