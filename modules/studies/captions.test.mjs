import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {decodeCaptionText} from '../../lib/text-entities.mjs';
import {sourceContent} from '../artifacts/content.mjs';
import {captureYouTube} from '../artifacts/youtube.mjs';
import {extractArtifact} from '../artifacts/extract.mjs';
import {DiscussionStore} from '../discussions/store.mjs';
import {StudyService,sourceBlocks,validateSections} from './service.mjs';

const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const limitError='A source paragraph exceeds the organization limit. Original content remains available.';
const hash=text=>createHash('sha256').update(text).digest('hex');
const segments=Array.from({length:1872},(_,i)=>({text:`Caption ${i}: OpenAI&#39;s inference chip &amp; its design.`,offset:i*2,duration:2}));
const snapshot={schema:'atlas.youtube.v1',metadata:{title:'Dense caption fixture'},transcript:{status:'available',segments}};

async function fixture(run){
 const dir=await mkdtemp(join(tmpdir(),'atlas-study-captions-'));
 let service;
 try{
  const raw=JSON.stringify(snapshot),file=join(dir,'captions.json');await writeFile(file,raw);
  const item={id,mimeType:'application/json',size:Buffer.byteLength(raw)},provenance={artifactId:id,contentKey:id,sha256:hash(raw)};
  const latest=async()=>({...await extractArtifact(item,file),...provenance});
  const legacy={...await latest(),text:segments.map(s=>s.text).join(' ')};delete legacy.textFormat;
  const calls=[],options={file:join(dir,'studies.json'),threadStore:await new DiscussionStore(join(dir,'discussions.json')).init(),readSource:async()=>legacy,structureModel:{generateText:async request=>{
   const input=JSON.parse(request.input);calls.push(input);
   return {text:JSON.stringify(input.blocks?{sections:input.blocks.map((b,start)=>({title:'Topic '+start,start}))}:{groups:[{title:'Overview',start:0,end:input.sections.length-1}]})};
  }}};
  service=await new StudyService(options).init();
  await run({service,options,legacy,latest,calls,file,raw});
 }finally{await service?.settled();await rm(dir,{recursive:true,force:true});}
}
async function failedStudy(service){
 await service.open(id);
 await service.update(id,s=>{s.blocks=[{id:'b0',start:0,end:s.source.text.length,text:s.source.text}];s.sections=[{title:'Original content',start:0,end:0}];s.structure={status:'error',version:2,error:limitError};});
}

test('caption entities decode as text, including double-encoded apostrophes and Unicode',()=>{
 assert.equal(decodeCaptionText('OpenAI&#39;s &amp;#39;chip&#x27; &quot;Piñata&quot; &amp; GPU &#128640;'),`OpenAI's 'chip' "Piñata" & GPU 🚀`);
 assert.equal(decodeCaptionText('&unknown; &#xD800; &#1114112; &#0;'), '&unknown; &#xD800; &#1114112; &#0;');
 assert.equal(decodeCaptionText('&lt;img onerror="bad()"&gt;'),'<img onerror="bad()">');
});

test('new captures store plain captions and retain timestamps; offline reads do not decode twice',async()=>{
 const result=await captureYouTube('https://youtu.be/aircAruvnKk',{
  capture:async()=>({stream:Readable.from([JSON.stringify({title:'Caption fixture'})])}),
  transcript:async()=>[{text:'OpenAI&amp;#39;s chip',offset:12.5,duration:2.75,lang:'en'},{text:'Literal &amp;amp;amp;',offset:15.25,duration:1}]
 });
 let raw='';for await(const chunk of result.stream)raw+=chunk;
 const saved=JSON.parse(raw);assert.equal(saved.transcript.textEncoding,'plain');
 assert.deepEqual(saved.transcript.segments[0],{text:"OpenAI's chip",offset:12.5,duration:2.75});
 assert.equal(saved.transcript.language,'en');
 assert.equal(sourceContent(raw,'application/json').text,"OpenAI's chip Literal &amp;");
});

test('offline extraction fixes legacy captions without modifying saved artifact bytes or metadata-only coverage',()=>fixture(async({latest,file,raw})=>{
 const content=await latest();assert.equal(content.basis,'transcript');assert.equal(content.textFormat,'youtube-captions-v2');
 assert.equal(content.text,decodeCaptionText(segments.map(s=>s.text).join(' ')));
 assert.equal(await readFile(file,'utf8'),raw);
 const missing=sourceContent(JSON.stringify({schema:'atlas.youtube.v1',metadata:{description:'Description only'},transcript:{status:'unavailable',segments:[]}}),'application/json');
 assert.equal(missing.basis,'metadata-only');assert.equal(missing.textFormat,undefined);
}));

test('oversized paragraphs and speaker turns preserve whitespace and UTF-16 offsets in bounded blocks',()=>{
 for(const source of [segments.map(s=>s.text).join(' '),'Speaker A: '+'One long thought. '.repeat(5000),'x'+'漢🚀'.repeat(30000),'a'.repeat(1999)+'\r\n'+'b'.repeat(13000),' '.repeat(65000)]){
  const blocks=sourceBlocks(source,{basis:'transcript'});
  assert.ok(blocks.length>1);assert.equal(blocks.map(b=>b.text).join(''),source);
  assert.ok(blocks.every(b=>b.text.length<=12000&&b.text.isWellFormed()));
  assert.equal(blocks.at(-1).end,source.length);
  for(const [i,b] of blocks.entries()){assert.equal(b.start,i?blocks[i-1].end:0);assert.equal(b.text,source.slice(b.start,b.end));assert.ok(!b.text.endsWith('\r'));}
 }
 const ordinary='Speaker A: One thought.\n\nMore of the same turn.\n\nSpeaker B: Reply.';
 assert.equal(sourceBlocks(ordinary,{basis:'transcript'}).length,2);
});

test('a long single-paragraph caption capture organizes in bounded requests with no loss or anchor drift',()=>fixture(async({service,latest,calls,options})=>{
 service.readSource=latest;
 const before=await service.open(id);assert.ok(before.source.text.length>60000);
 await service.annotate(id,{start:100,end:130,highlighted:true});const annotation=(await service.get(id)).annotations[0];
 await service.organize(id);await service.settled();const after=await service.get(id);
 assert.equal(after.structure.status,'ready');assert.equal(after.structure.error,undefined);
 assert.deepEqual(after.source,before.source);assert.deepEqual(after.annotations,[annotation]);
 assert.equal(after.blocks.map(b=>b.text).join(''),before.source.text);validateSections(after.sections,after.blocks);
 const batches=calls.filter(c=>c.blocks);assert.ok(batches.length>1);
 assert.ok(batches.every(c=>c.blocks.reduce((sum,b)=>sum+b.text.length,0)<=12000));
 assert.equal(batches.flatMap(c=>c.blocks.map(b=>b.text)).join(''),before.source.text);
 const reopened=await new StudyService(options).init();assert.deepEqual((await reopened.get(id)).source,after.source);
}));

test('opening the failed unannotated legacy Study repairs captions from unchanged original bytes and resumes preparation',()=>fixture(async({service,options,latest,file,raw})=>{
 await failedStudy(service);const before=await service.get(id);
 const reopened=await new StudyService({...options,readSource:latest}).init();
 const repaired=await reopened.open(id);assert.equal(repaired.structure.status,'idle');
 assert.equal(repaired.source.text,decodeCaptionText(before.source.text));assert.equal(repaired.source.hash,hash(repaired.source.text));
 assert.equal(repaired.source.sha256,before.source.sha256);assert.equal(repaired.createdAt,before.createdAt);
 assert.equal(repaired.blocks.map(b=>b.text).join(''),repaired.source.text);
 assert.deepEqual(repaired.sections,[{title:'Original content',start:0,end:repaired.blocks.length-1}]);
 await reopened.organize(id);await reopened.settled();assert.equal((await reopened.get(id)).structure.status,'ready');
 assert.equal(await readFile(file,'utf8'),raw);
 reopened.readSource=async()=>({...await latest(),text:'A later source update'});
 assert.deepEqual((await reopened.open(id)).source,repaired.source);
}));

test('legacy repair rejects changed/missing source identity, unrelated text, and unrelated failures',async t=>{
 for(const scenario of ['new hash','new key','missing hash','new text','other error'])await t.test(scenario,()=>fixture(async({service,latest})=>{
  await failedStudy(service);
  if(scenario==='missing hash')await service.update(id,s=>{delete s.source.sha256;});
  if(scenario==='other error')await service.update(id,s=>{s.structure.error='Provider unavailable';});
  const before=await service.get(id);
  service.readSource=async()=>{const source=await latest();if(scenario==='new hash')source.sha256='different';if(scenario==='new key')source.contentKey='replacement';if(scenario==='new text')source.text+=' Newly added transcript.';return source;};
  assert.deepEqual(await service.open(id),before);
 }));
});

test('repair never moves existing, archived, or concurrently created annotation anchors',async t=>{
 for(const scenario of ['highlight','archived discussion','concurrent note'])await t.test(scenario,()=>fixture(async({service,latest,options})=>{
  await failedStudy(service);
  const source=(await service.get(id)).source;
  const annotate=async()=>{await service.annotate(id,{start:200,end:230,...(scenario==='highlight'?{highlighted:true}:{note:'My note'})});};
  if(scenario!=='concurrent note')await annotate();
  if(scenario==='archived discussion'){const a=(await service.get(id)).annotations[0],thread=await service.threadFor(id,a.id);await options.threadStore.archive(thread.id);assert.equal((await service.get(id)).annotations.length,0);}
  service.readSource=async()=>{if(scenario==='concurrent note')await annotate();return latest();};
  assert.deepEqual((await service.open(id)).source,source);
  // Explicit retry can still unblock the old snapshot without rewriting its anchors.
  await service.organize(id);await service.settled();const after=await service.get(id);
  assert.equal(after.structure.status,'ready');assert.deepEqual(after.source,source);
  const disk=JSON.parse(await readFile(options.file,'utf8')).studies[id];assert.equal(disk.annotations[0].quote,source.text.slice(200,230));
 }));
});
