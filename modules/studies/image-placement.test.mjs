import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {StudyService} from './service.mjs';import {DiscussionStore} from '../discussions/store.mjs';
import {imageParagraphs,imagePlacements} from './image-placement.mjs';import {readingImages,passageImages} from '../../dist/studies/source-images.js';
import {createLlmClient} from '../llm/index.mjs';
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',key=i=>String(i).repeat(8)+'-bbbb-bbbb-bbbb-'+String(i).repeat(12);
const image=i=>({key:key(i),sha256:String(i).repeat(64),url:'/api/artifacts/'+id+'/attachment/'+key(i),placement:'unpositioned'});
const text='First paragraph 🙂.\nSecond paragraph.\nThird paragraph.\n';
async function fixture(fn){const dir=await mkdtemp(join(tmpdir(),'atlas-image-placement-'));let s;try{
 const source={title:'Article',text,sha256:'original',images:[{...image(0),placement:'cover'},image(1),image(2)]},calls=[];
 const options={file:join(dir,'study.json'),threadStore:await new DiscussionStore(join(dir,'discussions.json')).init(),readSource:async()=>structuredClone(source),readImage:async(a,k,hash)=>{assert.equal(a,id);assert.ok(source.images.some(i=>i.key===k&&i.sha256===hash));return 'data:image/png;base64,YQ==';},structureModel:createLlmClient({readConfig:async()=>({provider:'private',model:'private-vision',economyModel:'cheap-text'}),providers:{private:{requiresKey:false,defaultEffort:'low',models:async()=>[{id:'private-vision',efforts:['low','medium']},{id:'cheap-text',efforts:['low'],costTier:'economy'}],generateText:async(config,request)=>{calls.push(request);assert.equal(config.model,'private-vision');return {text:JSON.stringify({placements:[{image:0,after:1},{image:1,after:0}]})};}}}})};
 s=await new StudyService(options).init();await fn(s,options,source,calls);await s.settled();
 }finally{await s?.settled();await rm(dir,{recursive:true,force:true});}}

test('contextual image placement uses configured vision provider, preserves source/highlights and does not repeat on reopen',()=>fixture(async(s,options,source,calls)=>{
 await s.open(id);await s.annotate(id,{start:8,end:35,highlighted:true});await s.settled();const result=await s.get(id);
 assert.equal(result.imageLayout.status,'complete');assert.deepEqual(result.imageLayout.placements.map(p=>p.at),[text.indexOf('Third'),text.indexOf('Second')]);
 assert.equal(result.source.text,text);assert.deepEqual(result.source.images,source.images);assert.equal(result.annotations[0].quote,text.slice(8,35));assert.equal(calls.length,1);assert.equal(calls[0].purpose,'study.images');assert.equal(calls[0].model,'private-vision');assert.equal(calls[0].reasoningEffort,'medium');assert.equal(calls[0].images.length,2);assert.ok(!calls[0].input.includes('base64'));assert.ok(!calls[0].input.includes('original'));
 const reopened=await new StudyService(options).init();await reopened.open(id);await reopened.settled();assert.deepEqual((await reopened.get(id)).imageLayout,result.imageLayout);assert.equal(calls.length,1);
}));

test('legacy gallery upgrades from identical saved source without moving existing annotation offsets',()=>fixture(async(s,options,source)=>{
 const oldRead=options.readImage;s.imagePlacement.readImage=null;await s.open(id);await s.annotate(id,{start:0,end:5,highlighted:true});
 await s.update(id,d=>{d.source.images=d.source.images.map(({key,sha256,...i})=>i);});const before=await s.get(id);
 s.imagePlacement.readImage=oldRead;await s.open(id);await s.settled();const after=await s.get(id);
 assert.equal(after.imageLayout.status,'complete');assert.deepEqual(after.annotations,before.annotations);assert.equal(after.source.hash,before.source.hash);
 // A later capture cannot replace pinned text or use a stale result on a different snapshot.
 source.text='Different source';await s.open(id);assert.equal((await s.get(id)).source.text,text);
}));

test('bad model anchors and failed images keep gallery and permit explicit retry without exposing provider errors',()=>fixture(async(s,options,source)=>{
 let calls=0;s.imagePlacement.model={generateText:async()=>{calls++;return {text:JSON.stringify({placements:[{image:0,after:99},{image:1,after:0}]})};}};
 await s.open(id);await s.settled();assert.equal((await s.get(id)).imageLayout.status,'error');assert.deepEqual((await s.get(id)).imageLayout.placements,[]);
 await s.open(id);await s.settled();assert.equal(calls,1,'failures do not retry on every read');
 s.imagePlacement.model={generateText:async()=>{throw Error('credential-secret');}};await s.placeImages(id);await s.settled();assert.doesNotMatch(JSON.stringify((await s.get(id)).imageLayout),/credential-secret/);
 s.imagePlacement.model=options.structureModel;await s.placeImages(id);await s.settled();assert.equal((await s.get(id)).imageLayout.status,'complete');
}));

test('image jobs are bounded to four pixels per request and accept unmatched images without assigning random positions',()=>fixture(async(s,options,source)=>{
 source.images=Array.from({length:8},(_,i)=>image(i+1));let calls=0,release;const gate=new Promise(r=>release=r);
 s.imagePlacement.model={generateText:async req=>{calls++;await gate;assert.equal(req.images.length,4);return {text:JSON.stringify({placements:req.images.map((_,image)=>({image,after:image===0?-1:2}))})};}};
 await Promise.all([s.open(id),s.open(id),s.open(id)]);assert.equal(s.busy(),true);release();await s.settled();
 assert.equal(calls,2);assert.equal((await s.get(id)).imageLayout.unmatched,2);assert.equal((await s.get(id)).imageLayout.placements.length,6);
}));

test('placement validation rejects missing/duplicate/out-of-range entries and rendering preserves UTF-16 text coverage',()=>{
 const images=[image(1),image(2)],paragraphs=imageParagraphs(text);
 for(const bad of [[],[{image:0,after:0},{image:0,after:1}],[{image:0,after:0},{image:2,after:1}],[{image:0,after:0},{image:1,after:-2}]])assert.throws(()=>imagePlacements(bad,images,paragraphs));
 const placements=imagePlacements([{image:0,after:1},{image:1,after:0}],images,paragraphs),reading=readingImages({text,images},{placements});
 const split=passageImages({start:0,end:text.length,text},reading);assert.equal(split.filter(p=>!p.image).map(p=>p.text).join(''),text);assert.deepEqual(split.filter(p=>p.image).map(p=>p.image.url),[images[1].url,images[0].url]);
 for(const p of split.filter(p=>!p.image))assert.equal(text.slice(p.start,p.end),p.text);
 const cut=text.indexOf('Second');assert.equal(passageImages({start:cut,end:text.length,text:text.slice(cut)},reading).filter(p=>p.image).length,1,'boundary image is rendered only with preceding passage');
 assert.equal(readingImages({text,images:[{...image(1),url:'https://remote/image'}]},{}).length,0);
 assert.equal(readingImages({text,images}, {placements:[{url:images[0].url,at:2}]} )[0].at,undefined,'mid-word positions rejected');
});

test('a timed-out image request cannot schedule more batches or overwrite a later layout',()=>fixture(async(s,options,source)=>{
 source.images=Array.from({length:8},(_,i)=>image(i+1));let release,calls=0;const gate=new Promise(r=>release=r);s.imagePlacement.timeoutMs=10;
 s.imagePlacement.model={generateText:async()=>{calls++;await gate;return {text:JSON.stringify({placements:[0,1,2,3].map(image=>({image,after:0}))})};}};
 await s.open(id);await new Promise(r=>setTimeout(r,25));await s.settled();assert.equal((await s.get(id)).imageLayout.status,'error');assert.match((await s.get(id)).imageLayout.error,/timed out/);
 s.imagePlacement.timeoutMs=1000;s.imagePlacement.model={generateText:async request=>({text:JSON.stringify({placements:request.images.map((_,image)=>({image,after:1}))})})};await s.placeImages(id);await s.settled();const latest=(await s.get(id)).imageLayout;assert.equal(latest.status,'complete');
 release();await new Promise(r=>setTimeout(r,10));assert.equal(calls,1);assert.deepEqual((await s.get(id)).imageLayout,latest);
}));
