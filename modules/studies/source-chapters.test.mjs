import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {StudyService,creatorStructure,validateSections} from './service.mjs';
import {DiscussionStore} from '../discussions/store.mjs';
import {extractArtifact} from '../artifacts/extract.mjs';
import {youtubeTranscript} from '../artifacts/youtube-chapters.mjs';

const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
function source(){
 const parts=['Intro 👩🏽‍💻\n\n','作者的章节 e\u0301\n\n','Closing & literal &#39;.'],text=parts.join('');let start=0;
 return {title:'Publisher chapters',text,basis:'text',sha256:'same-original',contentKey:id,chapterSource:'creator-description',chapters:parts.map((p,i)=>{const c={title:['Introduction','作者的章节','Closing'][i],start,end:start+p.length};start=c.end;return c;})};
}
async function fixture(t,initial=source()){
 const directory=await mkdtemp(join(tmpdir(),'atlas-source-chapters-')),file=join(directory,'studies.json');let current=initial;const calls=[];
 const options={file,readSource:async()=>structuredClone(current),threadStore:await new DiscussionStore(join(directory,'discussions.json')).init(),structureModel:{generateText:async r=>{calls.push(r);return {text:JSON.stringify({sections:[{title:'Fallback organization',start:0}]})};}}};
 const service=await new StudyService(options).init();t.after(async()=>{await service.settled();await rm(directory,{recursive:true,force:true});});
 return {directory,file,options,service,calls,setSource:s=>{current=s;}};
}
function exact(study){validateSections(study.sections,study.blocks);assert.equal(study.blocks.map(b=>b.text).join(''),study.source.text);for(const [i,b] of study.blocks.entries()){assert.equal(b.start,i?study.blocks[i-1].end:0);assert.equal(b.text,study.source.text.slice(b.start,b.end));assert.ok(b.text.isWellFormed());}}

test('non-YouTube source adapters can supply existing sections without AI, source rewriting or annotation drift',async t=>{
 const f=await fixture(t),original=source();let s=await f.service.open(id);exact(s);assert.equal(s.structure.method,'creator-chapters');assert.deepEqual(s.sections.map(s=>s.title),original.chapters.map(c=>c.title));
 const start=original.text.indexOf('👩');await f.service.annotate(id,{start,end:start+'👩🏽‍💻'.length,highlighted:true,note:'My note'});const before=await f.service.get(id);
 await f.service.organize(id);await f.service.settled();await f.service.regroup(id);await f.service.settled();s=await f.service.get(id);exact(s);
 assert.deepEqual(s.annotations,before.annotations);assert.deepEqual(s.source,before.source);assert.equal(s.annotations[0].quote,'👩🏽‍💻');assert.equal(f.calls.length,0);
 const reopened=await new StudyService(f.options).init();assert.deepEqual((await reopened.open(id)).sections,s.sections);assert.equal(f.calls.length,0);
});

test('malformed chapter arrays fall back safely instead of failing Study or accepting broken coverage',async t=>{
 const good=source(),mutations={
  'null entry':s=>{s.chapters[0]=null;},'missing entry':s=>{s.chapters[1]=undefined;},'sparse array':s=>{delete s.chapters[1];},
  'gap':s=>{s.chapters[1].start++;},'overlap':s=>{s.chapters[1].start--;},
  'fractional boundary':s=>{s.chapters[1].start+=0.5;},'negative offset':s=>{s.chapters[0].start=-1;},
  'reversed chapters':s=>{s.chapters.reverse();},'empty chapter':s=>{s.chapters[1].end=s.chapters[1].start;},
  'missing end':s=>{delete s.chapters[2].end;},'past source':s=>{s.chapters[2].end++;},
  'blank title':s=>{s.chapters[0].title=' ';},'oversized title':s=>{s.chapters[0].title='x'.repeat(161);},
  'unknown origin':s=>{s.chapterSource='model-guessed';},'not an array':s=>{s.chapters={};},
  'split UTF-16 pair':s=>{const end=s.text.indexOf('👩')+1;s.chapters[0].end=end;s.chapters[1].start=end;},
  'split CRLF':s=>{s.text=s.text.replace('Intro','Int\r\n');s.chapters[0].end=4;s.chapters[1].start=4;}
 };
 for(const [name,mutate] of Object.entries(mutations))await t.test(name,async t=>{
  const bad=structuredClone(good);mutate(bad);assert.equal(creatorStructure(bad),null);
  const f=await fixture(t,bad),s=await f.service.open(id);assert.equal(s.structure.status,'idle');exact(s);
  await f.service.organize(id);await f.service.settled();const organized=await f.service.get(id);assert.equal(organized.structure.status,'ready');assert.notEqual(organized.structure.method,'creator-chapters');exact(organized);assert.equal(f.calls.length,1);
 });
});

test('chapter enrichment rejects replaced source identities and keeps existing notes and archived discussions',async t=>{
 for(const reason of ['checksum','content key','missing checksum','text'])await t.test(reason,async t=>{
  const base=source(),old={...base};delete old.chapters;delete old.chapterSource;const f=await fixture(t,old);await f.service.open(id);
  await f.service.annotate(id,{start:0,end:5,highlighted:true,note:'Preserve this'});const a=(await f.service.get(id)).annotations[0],thread=await f.service.threadFor(id,a.id);await f.options.threadStore.archive(thread.id);
  const diskBefore=JSON.parse(await readFile(f.file,'utf8')).studies[id],latest=source();
  if(reason==='checksum')latest.sha256='replacement';if(reason==='content key')latest.contentKey='replacement';if(reason==='missing checksum')delete latest.sha256;if(reason==='text')latest.text+='New text';f.setSource(latest);
  await f.service.open(id);const diskAfter=JSON.parse(await readFile(f.file,'utf8')).studies[id];assert.deepEqual(diskAfter,diskBefore);assert.equal(f.calls.length,0);
 });
});

test('an in-flight organization is not overwritten by newly available creator chapters; next open enriches it safely',async t=>{
 const old=source();delete old.chapters;delete old.chapterSource;const f=await fixture(t,old);let entered,release;const running=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 f.service.structureModel={generateText:async()=>{entered();await gate;return {text:JSON.stringify({sections:[{title:'AI outline',start:0}]})};}};
 await f.service.open(id);await f.service.organize(id);await running;f.setSource(source());
 try{const during=await f.service.open(id);assert.equal(during.structure.status,'running');assert.equal(during.source.chapters,undefined);await f.service.annotate(id,{start:0,end:5,note:'While waiting'});}finally{release();}
 await f.service.settled();const before=await f.service.get(id),after=await f.service.open(id);assert.equal(after.structure.method,'creator-chapters');assert.deepEqual(after.annotations,before.annotations);assert.equal(after.source.hash,before.source.hash);exact(after);
});

test('caption mappings tolerate missing exact timestamp matches but reject missing, invalid or duplicate chapter boundaries',()=>{
 const description='00:00 Intro\n00:10 Second\n00:20 Last',segments=[{offset:0,text:'开场 🚀'},{offset:9,text:'Before boundary'},{offset:11,text:'After boundary'},{offset:21,text:'结束'}];
 const snapshot={metadata:{description},transcript:{segments}},mapped=youtubeTranscript(snapshot);assert.deepEqual(mapped.chapters.map(c=>mapped.text.slice(c.start,c.end)),['开场 🚀 Before boundary ','After boundary ','结束']);
 for(const invalid of [segments.map(s=>({...s,offset:0})),segments.map(s=>({...s,offset:NaN})),segments.map(s=>({...s,offset:-1})),segments.toReversed(),segments.slice(0,3)]){const actual=youtubeTranscript({...snapshot,transcript:{segments:invalid}});assert.equal(actual.chapters,undefined);assert.equal(actual.text,invalid.map(s=>s.text).join(' '));}
});

test('combining supplemental text invalidates primary chapter offsets; media-only attachments preserve them',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-chapter-attachments-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const raw=JSON.stringify({schema:'atlas.youtube.v1',metadata:{description:'00:00 Intro\n00:10 Second\n00:20 Last'},transcript:{textEncoding:'plain',segments:[{offset:0,text:'Opening'},{offset:10,text:'Middle'},{offset:20,text:'Closing'}]}});
 const primary=join(directory,'primary');await writeFile(primary,raw);await writeFile(join(directory,'extra'),'Additional transcript');const {default:sharp}=await import('sharp');await writeFile(join(directory,'image'),await sharp({create:{width:12,height:8,channels:3,background:'white'}}).png().toBuffer());
 const item={id,title:'Chapters',filename:'youtube.json',mimeType:'application/json',size:Buffer.byteLength(raw),sha256:createHash('sha256').update(raw).digest('hex')};
 const plain=await extractArtifact(item,primary);assert.equal(plain.chapters.length,3);
 const combined=await extractArtifact({...item,source:{attachments:[{key:'extra',filename:'transcript.txt',mimeType:'text/plain',size:21}]}},primary);
 assert.match(combined.text,/Additional transcript/);assert.equal(combined.chapters,undefined);assert.equal(combined.chapterSource,undefined);assert.equal(creatorStructure(combined),null);
 const withImage=await extractArtifact({...item,source:{attachments:[{key:'image',mediaKey:'img1',filename:'image.png',mimeType:'image/png',size:3}]}},primary);
 assert.deepEqual(withImage.chapters,plain.chapters);assert.equal(withImage.text,plain.text);assert.equal(withImage.images.length,1);assert.equal(await readFile(primary,'utf8'),raw);
});
