import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import sharp from 'sharp';import {getDocumentProxy} from 'unpdf';
import {ImportReview} from './service.mjs';import {importTitleGenerator} from './extraction.mjs';
import {createLlmClient} from '../llm/index.mjs';
import {collectDropFiles} from '../../dist/import-review/drop-files.js';
import {importReviewRoutes} from './routes.mjs';import {request,response} from '../../test/http-fixture.mjs';
const image=(width=100)=>sharp({create:{width,height:60,channels:3,background:'#eeeeee'}}).png().toBuffer();
const finish=s=>Promise.all([...s.jobs.values()]);
async function fixture(t,overrides={}){const directory=await mkdtemp(join(tmpdir(),'atlas-import-title-'));let n=0;const options={directory,extractImage:async()=>({text:'Page '+(++n)}),transcribe:{available:async()=>true,extract:async()=>({text:'Audio transcript'})},correct:async()=>[],saveArtifact:async()=>({id:'saved'}),...overrides};const s=await new ImportReview(options).init();t.after(async()=>{await s.close();await rm(directory,{recursive:true,force:true});});return {s,options,calls:()=>n};}

test('first extraction titles the complete batch through the configured private provider, once across retries/restarts',async t=>{
 const requests=[];const llm=createLlmClient({readConfig:async()=>({provider:'private',model:'main',economyModel:'small'}),providers:{private:{requiresKey:false,generateText:async(config,r)=>{requests.push(r);assert.equal(config.model,'small');return {text:'{"title":"GPU Interconnects"}'};}}}});
 const {s,options}=await fixture(t,{generateTitle:importTitleGenerator(llm)}),d=await s.create();
 for(const name of ['page1.png','page2.png'])await s.add(d.id,await image(),name,'image/png');
 await s.edit(d.id,{title:''});await s.run(d.id);await finish(s);
 const value=await s.get(d.id);assert.equal(value.title,'GPU Interconnects');assert.equal(value.titleSource,'generated');assert.equal(value.artifactId,undefined);assert.equal((await s.list()).drafts[0].title,value.title);
 assert.equal(requests.length,1);assert.equal(requests[0].purpose,'import.title');assert.equal(requests[0].input,'Page 1\n\nPage 2');assert.equal(requests[0].images,undefined);
 await s.run(d.id,{fileId:value.files[0].id});await finish(s);assert.equal(requests.length,1);
 const reopened=await new ImportReview(options).init();await reopened.run(d.id);await finish(reopened);assert.equal((await reopened.get(d.id)).title,value.title);assert.equal(requests.length,1);await reopened.close();
});
test('manual names and explicit clearing survive extraction without generating a replacement',async t=>{
 let titles=0;const {s}=await fixture(t,{generateTitle:async()=>{titles++;return 'Automatic';}}),d=await s.create();await s.add(d.id,await image(),'photo.png','image/png');await s.edit(d.id,{title:'My title'});await s.run(d.id);await finish(s);assert.equal((await s.get(d.id)).title,'My title');assert.equal(titles,0);
 await s.edit(d.id,{title:''});await s.run(d.id,{fileId:(await s.get(d.id)).files[0].id});await finish(s);assert.equal((await s.get(d.id)).title,'');assert.equal(titles,0);
});
test('audio drafts are named from transcript; title failure preserves text and retries without retranscribing',async t=>{
 let titles=0,audio=0;const {s}=await fixture(t,{transcribe:{available:async()=>true,extract:async()=>{audio++;return {text:'Team interview notes'};}},generateTitle:async text=>{assert.equal(text,'Team interview notes');if(++titles===1)throw Error('secret');return 'Team interview';}}),d=await s.create();await s.add(d.id,Buffer.from('RIFF0000WAVEdata'),'clip.wav','audio/wav');await s.run(d.id);await finish(s);
 let value=await s.get(d.id);assert.equal(value.status,'review');assert.equal(value.files[0].text,'Team interview notes');assert.match(value.titleError,/generate a title/);assert.doesNotMatch(value.titleError,/secret/);
 await s.run(d.id);await finish(s);value=await s.get(d.id);assert.equal(value.title,'Team interview');assert.equal(value.titleError,undefined);assert.equal(audio,1);assert.equal(titles,2);
});
test('partial extraction can name a draft but empty failed extraction never requests a title',async t=>{
 let pages=0,titles=0;const {s}=await fixture(t,{extractImage:async()=>{if(++pages!==1)throw Error('failed');return {text:'Opening page'};},generateTitle:async text=>{titles++;assert.equal(text,'Opening page');return 'Opening topic';}}),d=await s.create();for(const name of ['one.png','two.png'])await s.add(d.id,await image(),name,'image/png');await s.run(d.id);await finish(s);assert.equal((await s.get(d.id)).title,'Opening topic');assert.ok((await s.get(d.id)).error);
 const empty=await s.create();await s.add(empty.id,await image(),'bad.png','image/png');await s.run(empty.id);await finish(s);assert.equal((await s.get(empty.id)).title,'');assert.equal(titles,1);
});
test('invalid title output is bounded and cannot replace source text',async()=>{
 for(const value of [null,{}, {title:''},{title:'x'.repeat(201)}])await assert.rejects(importTitleGenerator({generateText:async()=>({text:JSON.stringify(value)})})('Source'),/generate a title/);
 let sent;const result=await importTitleGenerator({generateText:async r=>{sent=r;return {text:'{"title":" 清晰的标题 "}'};}})('a'.repeat(30000));assert.equal(result,'清晰的标题');assert.equal(sent.input.length,24000);
});
test('discard route removes only the selected draft and its copies; restart, saved and read-only guards hold',async t=>{
 let locked=false;const {s,options}=await fixture(t,{canWrite:async()=>!locked}),a=await s.create(),b=await s.create();for(const d of [a,b])await s.add(d.id,await image(),'photo.png','image/png');await s.run(a.id);await finish(s);const old=await s.get(a.id),sibling=await s.get(b.id);await s.previewPdf(a.id);
 locked=true;await assert.rejects(s.discard(a.id),/read-only/);locked=false;
 const routes=importReviewRoutes({ready:s}),res=response();await routes(request('DELETE','/api/import-review/'+a.id),res,'/api/import-review/'+a.id);assert.equal(res.status,200);assert.deepEqual(res.json(),{ok:true});await assert.rejects(s.get(a.id),/not found/);assert.deepEqual(await s.get(b.id),sibling);for(const f of old.files){await assert.rejects(readFile(join(options.directory,f.id)),{code:'ENOENT'});await assert.rejects(readFile(join(options.directory,f.id+'.jpg')),{code:'ENOENT'});}
 const reopened=await new ImportReview(options).init();assert.deepEqual((await reopened.list()).drafts.map(d=>d.id),[b.id]);await reopened.run(b.id);await finish(reopened);await reopened.approve(b.id);await assert.rejects(reopened.discard(b.id),/already saved/);await reopened.close();
});
test('failed discard persistence retains every page and draft',async t=>{
 const {s,options}=await fixture(t),d=await s.create();await s.add(d.id,await image(),'page.png','image/png');const before=await s.get(d.id),files=await readdir(options.directory),persist=s.persist;s.persist=async()=>{throw Error('disk full');};await assert.rejects(s.discard(d.id),/disk full/);assert.deepEqual(await s.get(d.id),before);assert.deepEqual(await readdir(options.directory),files);assert.equal(s.busy(),false);s.persist=persist;
});
test('scrambled screenshot batch yields ordered preview and saved PDF, while manual order remains authoritative',async t=>{
 let saved;const {s}=await fixture(t,{saveArtifact:async value=>{saved=value;return {id:'saved'};}}),d=await s.create();const selected=[{name:'IMG_6851.JPG',width:130},{name:'IMG_6849.JPG',width:110},{name:'IMG_6850.JPG',width:120}];
 for(const f of await collectDropFiles({files:selected}))await s.add(d.id,await image(f.width),f.name,'image/png');
 const pages=async bytes=>{const doc=await getDocumentProxy(new Uint8Array(bytes));try{const widths=[];for(let i=1;i<=doc.numPages;i++)widths.push((await doc.getPage(i)).view[2]);return widths;}finally{await doc.cleanup?.();}};
 assert.deepEqual(await pages(await s.previewPdf(d.id)),[110,120,130]);await s.run(d.id);await finish(s);
 const files=(await s.get(d.id)).files;await s.edit(d.id,{order:files.map(f=>f.id).reverse()});assert.deepEqual(await pages(await s.previewPdf(d.id)),[130,120,110]);await s.approve(d.id);assert.deepEqual(await pages(saved.attachments[0].bytes),[130,120,110]);assert.equal(saved.text,'Page 3\n\nPage 2\n\nPage 1');
});
