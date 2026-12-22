import test from 'node:test';
import assert from 'node:assert/strict';
import {rankedChoices} from '../../dist/artifacts/calibre.js';
import {fixture} from '../../test/calibre-fixture.mjs';

test('Calibre ranks likely matches beyond the first page and supports accent-insensitive search',()=>{
 const books=Array.from({length:300},(_,i)=>({title:'Book '+i}));
 const result=rankedChoices([...books,{title:'Rivers & Lakes',detail:'Renée Summers'}],{title:'Reader copy',filename:'Rivers & Lakes - Renée.pdf'});
 assert.equal(result[0].title,'Rivers & Lakes');
 assert.ok(result[0].search.includes('renee summers'));
 assert.equal(result.length,301);
});
test('Show in Calibre only opens the stored book through the catalogue, ignoring caller paths',async t=>{
 const {api,opened,link}=await fixture(t);
 const {artifactId}=await link();
 await api.execute('open',{artifactId,bookId:2,url:'https://example.invalid/'});
 assert.deepEqual(opened,['calibre://show-book/_hex_-43616c69627265/1']);
 await assert.rejects(api.execute('open',{artifactId:'unknown'}),/not found/i);
 assert.equal(opened.length,1);
});

test('only selected cloud placeholders trigger a download and the path is rechecked',async()=>{
 const {selectedFormat}=await import('./calibre.mjs');
 const downloads=[];let checks=0;
 const options={inspect:async()=>({path:'/library/book.epub',info:{blocks:++checks>=3?8:0}}),download:async path=>downloads.push(path),wait:async()=>{}};
 for(let i=0;i<2;i++)assert.equal(await selectedFormat('/library','book.epub',1024,options),'/library/book.epub');
 assert.deepEqual(downloads,['/library/book.epub']);
 checks=0;
 await assert.rejects(selectedFormat('/library','book.epub',1024,{...options,inspect:async()=>({path:'/library/book.epub',info:{blocks:0}})}),/Waiting for iCloud/);
 assert.equal(downloads.length,2);
});
test('an oversized EPUB gives its actual limit and leaves the PDF usable',async t=>{
 const {truncate}=await import('node:fs/promises');
 const {bookPath,link,store}=await fixture(t);
 await truncate(bookPath,64*1024*1024+1);
 const {warnings,artifactId}=await link();
 assert.match(warnings[0],/64 MiB/);
 assert.doesNotMatch(warnings[0],/download/i);
 assert.equal((await store.get(artifactId)).mimeType,'application/pdf');
});

test('Calibre opens a placeholder catalogue and downloads only the chosen formats on link',async t=>{
 const {join,basename}=await import('node:path');
 const {lstat,realpath}=await import('node:fs/promises');
 const requested=[],local=new Set();
 const cloudFiles={
  async inspect(root,relative){
   const path=join(root,relative),info=await lstat(path);
   if(!local.has(path))info.blocks=0;
   return {path,info};
  },
  async download(path){
   requested.push(basename(path));
   // PDF finishes first. A serial implementation would time out on EPUB.
   if(path.endsWith('.epub')&&!local.has(path.replace(/\.epub$/,'.pdf')))return;
   local.add(path);
   // A fast PDF must not materialize an EPUB before its own request.
   if(path.endsWith('.pdf')&&requested.includes('test.epub'))local.add(path.replace(/\.pdf$/,'.epub'));
  },
  wait:async()=>{}
 };
 const {api,link,store,bookPath}=await fixture(t,cloudFiles);
 await api.execute('list');
 assert.deepEqual(requested,['metadata.db']);
 const {artifactId,warnings}=await link();
 assert.deepEqual(warnings,[]);
 const book=await store.get(artifactId);
 assert.equal(book.mimeType,'application/epub+zip');
 assert.equal(book.source.attachments[0].mimeType,'application/pdf');
 assert.equal((await link()).artifactId,artifactId);
 assert.deepEqual(requested.slice().sort(),['metadata.db','test.epub','test.pdf']);
 // A format evicted later is fetched on the next explicit format check.
 assert.ok(local.delete(await realpath(bookPath)));
 assert.equal((await link()).artifactId,artifactId);
 assert.equal(requested.length,4);
 assert.equal(requested.at(-1),'test.epub');
 assert.equal((await store.get(artifactId)).source.attachments.length,1);
});

test('Calibre rejects inactive branches at save time and keeps previous links',async t=>{
 const {link,nodes,store}=await fixture(t);
 nodes.push({id:'branch',parent:'water'},{id:'leaf',parent:'branch'},
  {id:'deleted',deletedAt:'2026-01-01'},{id:'orphan',parent:'missing'},{id:'cycle',parent:'cycle'});
 const {artifactId}=await link({nodeId:'leaf'});
 nodes[0].archivedAt='2026-01-01';
 for(const node of nodes)await assert.rejects(link({nodeId:node.id}),{status:409});
 assert.deepEqual((await store.get(artifactId)).nodeIds,['leaf']);
 delete nodes[0].archivedAt;
 await link({nodeId:'branch'});
 assert.deepEqual((await store.get(artifactId)).nodeIds,['leaf','branch']);
});
