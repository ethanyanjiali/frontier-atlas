import {activeTopics} from '../../dist/artifacts/active-topics.js';
import {execFile} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {copyFile,lstat,mkdir,mkdtemp,readFile,realpath,rename,rm,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {homedir,tmpdir} from 'node:os';
import {join,basename,resolve,sep} from 'node:path';
import {Readable} from 'node:stream';
import {promisify} from 'node:util';
import {HttpError,readJson,sendJson} from '../../lib/http.mjs';
import {EPUB,epubLimit,parseEpub} from './epub.mjs';

const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const unavailable=()=>new HttpError('Could not read the Calibre catalogue. Check that the selected folder contains a readable metadata.db.',422);
const picker='try\nreturn POSIX path of (choose folder with prompt "Choose the Calibre library containing metadata.db")\non error number -128\nreturn ""\nend try';
async function choose(){
 try{return (await promisify(execFile)('/usr/bin/osascript',['-e',picker],{timeout:180000})).stdout.trim();}
 catch{throw new HttpError('Could not open the macOS library chooser.',503);}
}
async function localFile(root,relative,limit){
 const path=resolve(root,relative);
 if(!path.startsWith(root+sep)||await realpath(path)!==path)throw new HttpError('Calibre must reference a file inside the library without symbolic links.',422);
 const info=await lstat(path);
 if(!info.isFile()||!info.size)throw new HttpError('The Calibre file is empty or not a regular file.',422);
 if(info.size>limit)throw new HttpError('File exceeds the '+limit/(1024*1024)+' MiB limit.',413);
 return {path,info};
}

async function requestDownload(path){
 const cloud=join(homedir(),'Library','Mobile Documents')+sep;
 if(process.platform!=='darwin'||!path.startsWith(cloud))throw new HttpError('File is not locally available. Check the storage provider and retry.',422);
 try{
  await promisify(execFile)('/usr/bin/brctl',['download',path],{timeout:5000,maxBuffer:8192});
 }catch(error){
  // The OS can keep transferring a file after the command times out.
  if(!error.killed)throw new HttpError('Could not start the iCloud download. Check iCloud Drive and your connection, then retry.',422);
 }
}

// Validate before asking iCloud for bytes and again after materialization.
// Browsing needs only the catalogue. Never hydrate the entire directory.
async function localCopy(root,relative,limit,{inspect=localFile,download=requestDownload,wait=delay}={}){
 let file=await inspect(root,relative,limit);
 if(file.info.blocks)return file;
 await download(file.path);
 for(let i=0;i<120;i++){
  await wait(500);
  file=await inspect(root,relative,limit);
  if(file.info.blocks)return file;
 }
 throw new HttpError('Waiting for iCloud. The download may still be running. Check your connection and retry.',422);
}
export async function selectedFormat(root,relative,limit,options){
 return (await localCopy(root,relative,limit,options)).path;
}
async function catalogue(root,selectedId,options){
 // SQLite can create shared-memory files even for a reader. Open only a private snapshot.
 const temp=await mkdtemp(join(tmpdir(),'atlas-catalogue-'));
 let db;
 try{
  const {path,info}=await localCopy(root,'metadata.db',256*1024*1024,options);
  const idle=async()=>{for(const suffix of ['-wal','-journal'])if((await lstat(path+suffix).catch(e=>{if(e.code!=='ENOENT')throw e;}))?.size)throw new HttpError('Close Calibre while Atlas reads its catalogue, then retry.',409);};
  await idle();
  const file=join(temp,'metadata.db');await copyFile(path,file);await idle();
  const after=await lstat(path);
  if(info.ino!==after.ino||info.mtimeMs!==after.mtimeMs||info.size!==after.size)throw new HttpError('Calibre changed during this read. Retry.',409);
  const {DatabaseSync}=await import('node:sqlite');
  db=new DatabaseSync(file,{readOnly:true,allowExtension:false});
  db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
  const libraryId=db.prepare('SELECT uuid FROM library_id').get()?.uuid;
  if(!uuid.test(libraryId))throw new HttpError('This library has no stable Calibre identity.',422);
  const books=new Map();
  const rows=db.prepare(`SELECT b.id AS number,b.uuid,b.title,b.path,d.format,d.name,
    (SELECT group_concat(a.name, ', ') FROM books_authors_link l JOIN authors a ON l.author=a.id WHERE l.book=b.id) author
    FROM books b LEFT JOIN data d ON d.book=b.id ORDER BY b.id,d.id LIMIT 100001`).all();
  if(rows.length>100000)throw new HttpError('This catalogue exceeds 100,000 format records.',413);
  for(const row of rows){
   if(!uuid.test(row.uuid))continue;
   if(!books.has(row.uuid))books.set(row.uuid,{id:row.uuid,number:row.number,title:String(row.title).slice(0,300),author:String(row.author||'').slice(0,300),formats:[]});
   if(row.format)books.get(row.uuid).formats.push({format:row.format.toUpperCase(),path:join(row.path,row.name+'.'+row.format.toLowerCase())});
  }
  const selected=books.get(selectedId);
  if(selected&&db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='comments'").get()){
   const html=db.prepare("SELECT substr(text,1,65536) AS description FROM comments WHERE book=? LIMIT 1").get(selected.number)?.description;
   if(html){
    const {load}=await import('cheerio');
    const $=load(html);
    $('script,style,noscript').remove();
    $('br,p,div,li').after(' ');
    selected.description=$('body').text().replace(/\s+/g,' ').trim().slice(0,8000);
   }
  }
  return {libraryId,books};
 }catch(e){if(e instanceof HttpError)throw e;throw unavailable();}
 finally{db?.close();await rm(temp,{recursive:true,force:true});}
}

const eligible=a=>!a.deletedAt&&!a.source.note&&a.inboxState!=='pending';
const same=(a,libraryId,id)=>a.source.calibre?.libraryId===libraryId&&a.source.calibre?.bookId===id;
const files=a=>[a,...(a.source.attachments||[])].filter(f=>!f.reviewEvidence&&[EPUB,'application/pdf'].includes(f.mimeType));
async function readFormats(root,book,options){
 // Start both downloads together, retaining EPUB preference regardless of completion order.
 const results=await Promise.all(['EPUB','PDF'].map(async format=>{
  const f=book.formats.find(x=>x.format===format);
  if(!f)return null;
  try{
   const path=await selectedFormat(root,f.path,format==='EPUB'?epubLimit:256*1024*1024,options);
   const bytes=await readFile(path);
   if(format==='EPUB')await parseEpub(bytes);
   else if(!bytes.subarray(0,1024).includes('%PDF-'))throw new HttpError('Invalid PDF.');
   return {bytes,filename:basename(path),mimeType:format==='EPUB'?EPUB:'application/pdf',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
  }catch(e){
   let reason='Could not read the saved file. Check access in Finder and retry.';
   if(e.code==='ENOENT')reason='Missing from the folder listed by Calibre. Check the book in Calibre and sync its folder.';
   else if(e instanceof HttpError)reason=e.message;
   return {warning:format+' — '+reason};
  }
 }));
 const available=results.filter(result=>result?.bytes),warnings=results.filter(result=>result?.warning).map(result=>result.warning);
 if(!available.length)throw new HttpError(warnings.join(' ')||'This book needs a readable EPUB or PDF.',422);
 return {available,warnings};
}

// Only the selected work gets immutable Atlas objects. Preserve every old format and Study key.
async function link(store,libraryId,book,available,chosen,nodeId){
 const items=await store.all(),existing=items.find(a=>same(a,libraryId,book.id));
 const matches=items.filter(a=>eligible(a)&&files(a).some(f=>available.some(v=>v.sha256===f.sha256)));
 if(!chosen&&!existing&&matches.length>1)throw new HttpError('Multiple artifacts match. Choose the existing artifact to link.',409);
 const target=existing||items.find(a=>a.id===chosen)||matches[0];
 if(chosen&&target?.id!==chosen)throw new HttpError('The selected artifact is unavailable or this book is already linked elsewhere.',409);
 if(target&&(!eligible(target)||target.source.calibre&&!existing))throw new HttpError('Choose an artifact without another Calibre link.',409);
 if(!existing&&(await store.all({deleted:true})).some(a=>same(a,libraryId,book.id)))throw new HttpError('Restore this book from Trash before linking it again.',409);
 const nodeIds=[...new Set([...(target?.nodeIds||[]),...(nodeId?[nodeId]:[])])];
 if(nodeIds.length>100)throw new HttpError('This artifact already has 100 topic links.',409);
 const staged=[],known=target?files(target):[available[0]];
 const linked={libraryId,bookId:book.id,author:book.author,preferred:available[0].sha256};
 const description=book.description||existing?.source.calibre.description;
 if(description)linked.description=description;
 if(existing&&known.some(f=>f.mimeType===EPUB&&f.sha256===existing.source.calibre.preferred)&&!available.some(f=>f.mimeType===EPUB))linked.preferred=existing.source.calibre.preferred;
 if(existing&&linked.description===existing.source.calibre.description&&nodeIds.length===existing.nodeIds.length&&linked.preferred===existing.source.calibre.preferred&&available.every(v=>known.some(f=>f.sha256===v.sha256)))return existing;
 try{
  for(const {bytes,...value} of available){
   if(known.some(f=>f.sha256===value.sha256))continue;
   const key=randomUUID();
   staged.push({...value,key,calibreEdition:true,createdAt:new Date().toISOString()});
   await writeFile(join(store.directory,'objects',key),bytes,{flag:'wx',mode:0o600});
  }
  if(!target){
   const first=available[0];
   return await store.put(Readable.from([first.bytes]),{title:book.title,kind:'book',nodeIds,autoSummary:false,autoSuggestTopics:false},{filename:first.filename,mimeType:first.mimeType,source:{type:'upload',calibre:linked,attachments:staged}});
  }
  return await store.commit(all=>{
   const a=all[target.id];
   if(!a||!eligible(a)||a.updatedAt!==target.updatedAt||a.sha256!==target.sha256)throw new HttpError('Artifact changed. Refresh and retry.',409);
   a.source.calibre=linked;a.nodeIds=nodeIds;
   if(staged.length)a.source.attachments=[...(a.source.attachments||[]),...staged];
   a.updatedAt=new Date().toISOString();return a;
  });
 }catch(e){await Promise.allSettled(staged.map(f=>rm(join(store.directory,'objects',f.key),{force:true})));throw e;}
}

async function openCalibreUrl(url){
 try{await promisify(execFile)('/usr/bin/open',[url],{timeout:10000});}
 catch{throw new HttpError('Could not open Calibre. Check that it is installed on this Mac.',503);}
}
export function calibreLibrary({configDirectory,ready,getNodes=async()=>[],chooseFolder=choose,openUrl=openCalibreUrl,cloudFiles}){
 const config=join(configDirectory,'calibre.json');
 let queue=Promise.resolve(),active=0;
 async function run(action,input={}){
  let root,expected;
  if(action==='connect'){
   const picked=await chooseFolder();if(!picked)return {cancelled:true};
   root=await realpath(picked).catch(()=>{throw unavailable();});
  }else{
   try{({root,libraryId:expected}=JSON.parse(await readFile(config,'utf8')));}catch(e){if(e.code==='ENOENT'&&action==='list')return {books:[]};throw unavailable();}
  }
  const {libraryId,books}=await catalogue(root,action==='link'?input.bookId:undefined,cloudFiles);
  if(expected&&libraryId!==expected)throw new HttpError('The library changed. Choose the Calibre folder again.',409);
  if(action==='connect'){
   await mkdir(configDirectory,{recursive:true});
   const temp=config+'.'+randomUUID();await writeFile(temp,JSON.stringify({root,libraryId}),{flag:'wx',mode:0o600});await rename(temp,config);
  }
  const store=await ready;
  if(action==='open'){
   const item=await store.get(input.artifactId),link=item.source.calibre;
   const book=link?.libraryId===libraryId&&books.get(link.bookId);
   if(!book||!Number.isSafeInteger(book.number)||book.number<1)throw new HttpError('Choose the original library for this book.',409);
   const name=Buffer.from(basename(root).replaceAll(' ','_')).toString('hex');
   await openUrl('calibre://show-book/_hex_-'+name+'/'+book.number);
   return {ok:true};
  }
  if(action==='link'){
   const book=books.get(input.bookId);
   if(input.libraryId!==libraryId||!book)throw new HttpError('Refresh the Calibre catalogue and reselect the book.',409);
   const {available,warnings}=await readFormats(root,book,cloudFiles);
   if(input.nodeId&&!activeTopics(await getNodes()).some(n=>n.id===input.nodeId))throw new HttpError('This topic is no longer available. Choose an active topic in this graph.',409);
   const item=await link(store,libraryId,book,available,input.artifactId,input.nodeId);
   return {artifactId:item.id,warnings};
  }
  const links=new Map((await store.all()).filter(a=>a.source.calibre?.libraryId===libraryId).map(a=>[a.source.calibre.bookId,a.id]));
  return {libraryId,name:basename(root),books:[...books.values()].map(({id,title,author,formats})=>({id,title,author,formats:formats.map(f=>f.format),artifactId:links.get(id)}))};
 }
 const execute=(...args)=>{active++;const job=queue.then(()=>run(...args)).finally(()=>active--);queue=job.catch(()=>{});return job;};
 return {execute,busy:()=>active>0,settled:()=>queue,async route(req,res,path){
  const m=path.match(/^\/api\/calibre\/(list|connect|link|open)$/);
  if(!m||req.method!==(m[1]==='list'?'GET':'POST'))return false;
  sendJson(res,200,await execute(m[1],req.method==='POST'?await readJson(req,2048):{}));return true;
 }};
}
