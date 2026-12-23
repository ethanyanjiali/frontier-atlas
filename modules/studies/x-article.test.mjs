import {DiscussionStore} from '../discussions/store.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {artifactStudySources} from '../artifacts/study-source.mjs';
import {sourceContent} from '../artifacts/content.mjs';
import {StudyService} from './service.mjs';
import {articlePassages,renderSourceMarkdown} from '../../dist/studies/source-markdown.js';

const table='| A | B |\n| --- | --- |\n| 中文 | <script> |';
const article={title:'Title',plain_text:'开头\n第二段\n \n**Middle**\n \nLast',
 entities:{code:[{content:table},{content:table}]},
 richtext:{richtext_tags:[{from_index:3,to_index:6,richtext_types:['Bold']}]}};
const raw=value=>JSON.stringify({schema:'atlas.x.v1',data:{article:value}});
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
test('X Article adds layout to a matching saved Study without changing anchors',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-x-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const path=join(directory,id),data=raw(article);
 await writeFile(path,data);
 const item={id,title:'Fixture',filename:'post.json',mimeType:'application/json',size:Buffer.byteLength(data),sha256:'fixture',source:{}};
 const adapter=artifactStudySources({ready:Promise.resolve({directory,get:async()=>item,objectPath:()=>path})});
 const latest=await adapter.readSource(id);
 const legacy={...latest};delete legacy.xArticle;
 const service=await new StudyService({threadStore:await new DiscussionStore(join(directory,'threads.json')).init(),file:join(directory,'study.json'),readSource:async()=>legacy}).init();
 await service.openSnapshot(id);
 const start=legacy.text.indexOf('Last');
 await service.annotate(id,{start,end:start+4,highlighted:true});
 const before=await service.get(id);
 service.readSource=async()=>({...latest,sha256:'changed'});
 assert.equal((await service.openSnapshot(id)).source.xArticle,undefined);
 service.readSource=async()=>latest;
 const after=await service.openSnapshot(id);
 assert.deepEqual(after.annotations,before.annotations);
 assert.equal(after.source.hash,before.source.hash);
 assert.deepEqual(after.blocks,before.blocks);
 const html=after.blocks.flatMap(b=>articlePassages(b.text,b.start,after.source.xArticle)).map(b=>renderSourceMarkdown(b,after.annotations)).join('');
 assert.equal(html.match(/<table /g).length,2);
 assert.match(html,/开头.*<\/p>.*<p .*<strong>第二段<\/strong>/);
 assert.match(html,/<strong>.*Middle.*<\/strong>/);
 assert.match(html,/&lt;script&gt;/);
 assert.doesNotMatch(html,/<script>|<td[^>]*><span class="source-block"/);
 assert.match(html,new RegExp('data-start="'+start+'"'));
});
test('X article never guesses table positions with missing slots',()=>{
 const value=sourceContent(raw({...article,plain_text:'a\n \nb'}),'application/json');
 assert.deepEqual(value.xArticle.tables,[]);
});
test('inline X article tables keep selectable original cell offsets',()=>{
 const {text,xArticle}=sourceContent(raw({plain_text:'Intro\n'+table+'\nAfter'}),'application/json');
 const html=articlePassages(text,0,xArticle).map(b=>renderSourceMarkdown(b)).join('');
 assert.match(html,/<table /);
 assert.ok(html.includes('data-start="'+text.indexOf('中文')+'"'));
});
