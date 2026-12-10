import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {descriptionChapters,youtubeTranscript} from '../artifacts/youtube-chapters.mjs';
import {captureYouTube} from '../artifacts/youtube.mjs';import {sourceContent} from '../artifacts/content.mjs';
import {Readable} from 'node:stream';import {StudyService,creatorStructure,validateSections} from './service.mjs';import {DiscussionStore} from '../discussions/store.mjs';
const description='Podcast notes\n00:00 - Introduction\n01:53 - Flexible Hardware\n06:07 - Performance &amp; Utilization\nFollow our channel';
const snapshot={schema:'atlas.youtube.v1',metadata:{description},transcript:{segments:[{offset:0,text:'Opening.'},{offset:100,text:'Early discussion.'},{offset:113,text:'OpenAI&#39;s chip.'},{offset:300,text:'Details.'},{offset:367,text:'Performance.'},{offset:400,text:'Closing.'}]}};
test('creator timestamps are validated without inventing chapters from unrelated timestamps',()=>{
 assert.deepEqual(descriptionChapters(description),[{title:'Introduction',startSeconds:0},{title:'Flexible Hardware',startSeconds:113},{title:'Performance & Utilization',startSeconds:367}]);
 assert.deepEqual(descriptionChapters('00:00 Start\n01:02:03 Long section\n02:00:00 End').map(c=>c.startSeconds),[0,3723,7200]);
 for(const invalid of ['01:00 One\n02:00 Two\n03:00 Three','00:00 One\n00:03 Two\n00:20 Three','00:00 One\n02:00 Two\n01:00 Three','00:00 One\n00:70 Two\n02:00 Three','00:00 One\n01:00 Two'])assert.deepEqual(descriptionChapters(invalid),[]);
});
test('new captures persist authored chapters; old captures derive identical offline section offsets',async()=>{
 const capture=await captureYouTube('https://youtu.be/aircAruvnKk',{capture:async()=>({stream:Readable.from([JSON.stringify({title:'Chapters'})])}),transcript:async()=>({videoDetails:{description},segments:snapshot.transcript.segments})});
 let raw='';for await(const c of capture.stream)raw+=c;const saved=JSON.parse(raw);
 assert.equal(saved.chapterSource,'creator-description');assert.equal(saved.chapters.length,3);
 const legacy=sourceContent(JSON.stringify(snapshot),'application/json'),fresh=sourceContent(raw,'application/json');
 assert.deepEqual(fresh.chapters,legacy.chapters);assert.equal(fresh.text,legacy.text);
 assert.deepEqual(legacy.chapters.map(c=>legacy.text.slice(c.start,c.end)),['Opening. Early discussion. ',"OpenAI's chip. Details. ",'Performance. Closing.']);
 assert.equal(legacy.chapters.map(c=>legacy.text.slice(c.start,c.end)).join(''),legacy.text);
 for(const segments of [[{offset:0,text:'Short excerpt.'}],snapshot.transcript.segments.toReversed(),[{text:'Missing times'}]])assert.equal(youtubeTranscript({...snapshot,transcript:{segments}}).chapters,undefined);
});
test('creator outlines prepare without AI and upgrade matching saved Studies without moving annotations',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-creator-chapters-')),id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';let service;
 try{
  const content={...sourceContent(JSON.stringify(snapshot),'application/json'),title:'Creator chapters',sha256:'original',contentKey:id};
  const options={file:join(dir,'studies.json'),threadStore:await new DiscussionStore(join(dir,'discussions.json')).init(),readSource:async()=>content,structureModel:{generateText:()=>assert.fail('Creator chapters require no model')}};
  service=await new StudyService(options).init();const opened=await service.open(id);assert.equal(opened.structure.method,'creator-chapters');assert.equal(opened.structure.status,'ready');
  await service.annotate(id,{start:26,end:40,highlighted:true});const before=await service.get(id);
  await service.organize(id);await service.settled();await service.regroup(id);await service.settled();
  let after=await service.get(id);assert.deepEqual(after.annotations,before.annotations);assert.deepEqual(after.source,before.source);validateSections(after.sections,after.blocks);
  assert.deepEqual(after.sections.map(s=>s.title),descriptionChapters(description).map(c=>c.title));assert.equal(after.blocks.map(b=>b.text).join(''),content.text);
  await service.update(id,s=>{delete s.source.chapters;delete s.source.chapterSource;s.structure={status:'ready',version:3};s.sections=[{title:'Old AI section',start:0,end:s.blocks.length-1}];});
  after=await service.open(id);assert.equal(after.structure.method,'creator-chapters');assert.deepEqual(after.annotations,before.annotations);assert.equal(after.source.hash,before.source.hash);
  const reopened=await new StudyService(options).init();assert.deepEqual((await reopened.open(id)).sections,after.sections);
  options.readSource=async()=>({...content,text:content.text+' changed'});const changed=await new StudyService(options).init();assert.equal((await changed.open(id)).source.text,content.text);
 }finally{await service?.settled();await rm(dir,{recursive:true,force:true});}
});
test('invalid source chapter coverage is rejected; long chapter text retains exact coverage',()=>{
 const source=sourceContent(JSON.stringify(snapshot),'application/json');
 for(const chapters of [source.chapters.slice(1),source.chapters.map(c=>({...c,end:c.end-1})),source.chapters.map(c=>({...c,title:''}))])assert.equal(creatorStructure({...source,chapters}),null);
 const text='Long caption. '.repeat(5000),chapters=[{title:'First',start:0,end:25000},{title:'Second',start:25000,end:50000},{title:'Last',start:50000,end:text.length}];const result=creatorStructure({text,chapters,chapterSource:'creator-description',basis:'transcript'});assert.equal(result.sections.length,3);assert.equal(result.blocks.map(b=>b.text).join(''),text);assert.ok(result.blocks.every(b=>b.text.length<=12000));
});
