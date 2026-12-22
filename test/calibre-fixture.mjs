import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import {zipSync} from 'fflate';
import {calibreLibrary} from '../modules/artifacts/calibre.mjs';
import {ArtifactStore} from '../modules/artifacts/store.mjs';
import {artifactStudySources} from '../modules/artifacts/study-source.mjs';
import {DiscussionStore} from '../modules/discussions/store.mjs';
import {StudyService} from '../modules/studies/service.mjs';
import assert from 'node:assert/strict';

export async function epub(extra='',useNav=false){
 const image=await sharp({create:{width:4,height:3,channels:3,background:'#555'}}).png().toBuffer();
 return Buffer.from(zipSync({
  'META-INF/container.xml':Buffer.from('<container><rootfile full-path="O/book.opf"/></container>'),
  'O/book.opf':Buffer.from('<package><manifest><item id="ncx" href="toc.ncx"/><item id="nav" href="nav.xhtml" properties="nav"/><item id="two" href="b.xhtml"/><item id="one" href="a.xhtml"/></manifest><spine toc="ncx"><itemref idref="one"/><itemref idref="two"/></spine></package>'),
  'O/toc.ncx':Buffer.from('<ncx><navMap><navPoint><navLabel><text>Start</text></navLabel><content src="a.xhtml#chapter1"/></navPoint></navMap></ncx>'),
  'O/nav.xhtml':Buffer.from(useNav?'<nav epub:type="toc"><a href="a.xhtml">Book One</a></nav>':'<html/>'),
  'O/a.xhtml':Buffer.from('<html><head><title>c8Y</title></head><body><p>Flow moves &amp; changes. A repeat.</p><img src="fig.png"/><script>secret()</script><p>Look <a href="b.xhtml#n">here</a>.</p></body></html>'),
  'O/fig.png':image,
  'O/b.xhtml':Buffer.from('<html><body><h2>Notes</h2><p id="n">Exact passage α. A repeat.</p>'+extra+'</body></html>')
 }));
}
export async function fixture(t,cloudFiles){
 const dir=await mkdtemp(join(tmpdir(),'atlas-calibre-test-'));t.after(()=>rm(dir,{force:true,recursive:true}));
 const root=join(dir,'Calibre'),libraryId=randomUUID(),bookId=randomUUID();
 await mkdir(join(root,'work'),{recursive:true});
 const db=new DatabaseSync(join(root,'metadata.db'));
 db.exec("CREATE TABLE library_id(uuid);CREATE TABLE books(id,uuid,title,path);CREATE TABLE authors(id,name);CREATE TABLE books_authors_link(book,author);CREATE TABLE data(id,book,format,name);INSERT INTO authors VALUES(1,'Example Author');INSERT INTO books_authors_link VALUES(1,1);INSERT INTO data VALUES(1,1,'EPUB','test'),(2,1,'PDF','test'),(3,1,'KFX','test');");
 db.prepare('INSERT INTO library_id VALUES(?)').run(libraryId);
 db.exec("CREATE TABLE comments(book INTEGER,text TEXT); INSERT INTO comments VALUES(1,'<p>River &amp; lake</p><script>ignored()</script>')");
 db.prepare("INSERT INTO books VALUES(1,?,'River & lake','work')").run(bookId);db.close();
 const doc=new PDFDocument(),chunks=[];doc.text('The earlier PDF passage here.');doc.end();
 for await(const b of doc)chunks.push(b);
 const pdf=Buffer.concat(chunks),bookPath=join(root,'work','test.epub');
 await writeFile(join(root,'work','test.pdf'),pdf);await writeFile(bookPath,await epub());
 const store=await new ArtifactStore(join(dir,'artifacts')).init();
 const opened=[];
 const nodes=[{id:'water',title:'Water'}];
 const api=calibreLibrary({cloudFiles,openUrl:async url=>opened.push(url),ready:store,configDirectory:dir,getNodes:async()=>nodes,chooseFolder:async()=>root});
 const threadStore=await new DiscussionStore(join(dir,'discussions.json')).init();
 const study=()=>new StudyService({threadStore,file:join(dir,'studies.json'),...artifactStudySources({ready:store}),
  conversation:{generateText:async()=>({text:JSON.stringify({text:'Private answer',html:'',title:'Context',height:400}),model:'stub'})}
 }).init();
 const catalogue=await api.execute('connect');
 assert.equal(catalogue.books[0].author,'Example Author');
 assert.deepEqual(catalogue.books[0].formats,['EPUB','PDF','KFX']);
 return {root,store,api,opened,nodes,bookPath,study,pdf,link:(input={})=>api.execute('link',{libraryId,bookId,...input})};
}
