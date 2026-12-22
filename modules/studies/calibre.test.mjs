import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,rm,rename,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {fixture,epub} from '../../test/calibre-fixture.mjs';
import {parseEpub} from '../artifacts/epub.mjs';
import {studyKey} from './identity.mjs';
test('link by PDF hash, keep graph and PDF Study, reopen EPUB notes and conversation',async t=>{
 const {root,store,pdf,study,link,bookPath}=await fixture(t);
 const before=await readFile(join(root,'metadata.db'));
 const item=await store.put(Readable.from([pdf]),{title:'River & lake',nodeIds:['river']},{filename:'original.pdf',mimeType:'application/pdf'});
 const service=await study();
 await service.open(item.id);await service.annotate(item.id,{start:0,end:3,highlighted:true});
 const original=await service.get(item.id);
 assert.equal((await link()).artifactId,item.id);
 assert.equal((await link()).artifactId,item.id);
 assert.deepEqual((await store.get(item.id)).nodeIds,['river']);
 await assert.rejects(link({nodeId:'missing'}),/topic/);
 await link({nodeId:'water'});await link({nodeId:'water'});
 assert.deepEqual((await store.get(item.id)).nodeIds,['river','water']);
 const sources=await service.listSources(item.id);
 assert.equal(sources.length,2);
 const id=studyKey(item.id,sources.find(f=>f.preferred).key);
 const book=await service.open(id);
 assert.deepEqual(book.sections.map(x=>x.title),['Start','Notes']);
 assert.equal(book.blocks.map(b=>b.text).join(''),book.source.text);
 assert.equal(book.source.images.length,1);
 assert.ok(!book.source.text.includes('secret'));
 assert.ok(book.source.text.slice(book.source.internalLinks[0].target).startsWith('Exact passage'));
 const start=book.source.text.indexOf('Flow');
 const a=(await service.annotate(id,{start,end:start+4,highlighted:true,note:'My personal note'})).annotations[0];
 for(const text of ['Private question','Private follow-up']){await service.ask(id,a.id,{text});await service.settled();}
 const reopened=await study(),s=await reopened.get(id);
 assert.equal(s.annotations[0].messages.length,4);assert.equal(s.annotations[0].quote,'Flow');
 assert.equal(s.annotations[0].insertions[0].text,'My personal note');
 assert.equal((await reopened.excerpts(item.id)).length,2);
 assert.deepEqual(await reopened.get(item.id),JSON.parse(JSON.stringify(original)));
 assert.deepEqual(await readFile(store.objectPath(item.id)),pdf);
 assert.deepEqual(await readFile(join(root,'metadata.db')),before);
 await writeFile(bookPath,await epub('<p>Changed.</p>'));await link();
 assert.notEqual(studyKey(item.id,(await reopened.listSources(item.id)).find(f=>f.preferred).key),id);
 assert.equal((await reopened.open(id)).annotations.length,1);
});

test('new artifact prefers EPUB',async t=>{
 const {study,store,link}=await fixture(t),{artifactId:id}=await link(),service=await study();
 assert.equal((await store.get(id)).mimeType,'application/epub+zip');
 const s=await service.open(id);
 assert.equal(s.source.basis,'epub');
});

test('missing, corrupt and symlinked EPUBs fall back to PDF without importing outside files',async t=>{
 const {root,store,bookPath,link}=await fixture(t);
 await rename(bookPath,join(root,'other.epub'));
 const first=await link();
 assert.match(first.warnings[0],/Missing from/);
 await symlink(join(root,'other.epub'),bookPath);
 assert.match((await link()).warnings[0],/symbolic links/);
 await rm(bookPath);await writeFile(bookPath,'garbage');
 assert.match((await link()).warnings[0],/unsupported/);
 assert.equal((await store.all()).length,1);
 assert.equal((await store.get(first.artifactId)).mimeType,'application/pdf');
});

test('EPUB navigation labels override opaque filenames, including fragment targets',async()=>{
 assert.equal((await parseEpub(await epub())).chapters[0].title,'Start');
 assert.equal((await parseEpub(await epub('',true))).chapters[0].title,'Book One');
});

test('explicit choice resolves duplicate PDFs',async t=>{
 const {store,pdf,link}=await fixture(t);
 const upload=title=>store.put(Readable.from([pdf]),{title},{mimeType:'application/pdf',filename:'doc.pdf'});
 const first=await upload('One'),second=await upload('Two');
 await assert.rejects(link(),/Multiple artifacts/);
 assert.equal((await link({artifactId:second.id})).artifactId,second.id);
 assert.equal((await store.get(first.id)).source.calibre,undefined);
});

test('long multi-chapter projection preserves offsets and does not execute or fetch publisher content',async()=>{
 const text='Stable text &amp; Unicode 🏞. '.repeat(34);
 const extra=Array.from({length:550},(_,i)=>'<p>'+text+(i<305?'<a href="#n">note</a>':'')+'</p>'+(i<57?'<img src="fig.png"/>':'')).join('')+'<img src="https://example.invalid/missing.jpg"/>';
 const source=await parseEpub(await epub(extra));
 assert.ok(source.text.length>400000);assert.equal(source.internalLinks.length,306);assert.equal(source.images.length,58);
 assert.ok(source.warnings.some(w=>w.includes('missing figures')));
 assert.equal(source.chapters.at(-1).end,source.text.length);
 assert.equal(source.chapters[1].start,source.chapters[0].end);
 assert.ok(source.internalLinks.every(r=>source.text.slice(r.target).startsWith('Exact passage')));
});

test('Calibre description and supplements need no automatic summary',async t=>{
 const {store,link}=await fixture(t);
 const {artifactId:id}=await link();
 const item=await store.get(id);
 assert.equal(item.source.calibre.description,'River & lake');
 assert.equal(item.summaryGeneration,undefined);
 store.scheduleTitle=()=>assert.fail('book summary was scheduled');
 const added=await store.addSupplement(id,Readable.from([Buffer.from('note')]),{filename:'note.txt'});
 const removed=await store.removeSupplement(id,added.source.attachments.find(a=>a.supplemental).key);
 assert.equal(removed.summaryGeneration,undefined);
 assert.equal(removed.source.calibre.description,'River & lake');
});

test('book navigation uses exact boundaries and unchanged polls omit the snapshot',async t=>{
 const {bookSections,bookPageAt}=await import('../../dist/studies/outline.js');
 const {study,link}=await fixture(t),{artifactId:id}=await link(),service=await study();
 const s=await service.open(id),pages=bookSections(s);
 assert.equal(pages.length,2);
 const start=s.source.chapters[1].start;
 assert.equal(bookPageAt(s,pages,start-1),0);
 assert.equal(bookPageAt(s,pages,start),1);
 assert.equal(await service.get(id,s.updatedAt),null);
 await service.annotate(id,{start,end:start+2,highlighted:true});
 const updated=await service.get(id,s.updatedAt);
 assert.equal(updated.annotations[0].start,start);
 assert.equal(await service.get(id,updated.updatedAt),null);
 const pdf=(await service.listSources(id)).find(o=>o.mimeType==='application/pdf');
 assert.equal(pdf.book,true);
 const blocks=Array.from({length:50},(_,i)=>({start:i*1000,end:(i+1)*1000}));
 const chunks=bookSections({structure:{status:'idle'},source:{},blocks});
 assert.deepEqual(chunks.map(c=>c.start),[0,12,24,36,48]);
 assert.equal(chunks.at(-1).end,49);
});
