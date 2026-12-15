import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {posix} from 'node:path';
import {promisify} from 'node:util';
import {load} from 'cheerio';
import yauzl from 'yauzl';
import {HttpError} from '../../lib/http.mjs';

export const EPUB='application/epub+zip';
export const epubLimit=64*1024*1024;
const unsupported=message=>new HttpError(message+' Use the PDF if available.',422);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

// Never extract archive paths to disk. Limit both the directory and actual inflated streams.
async function archive(bytes){
 if(bytes.length>epubLimit)throw unsupported('EPUB exceeds 64 MiB.');
 const zip=await promisify(yauzl.fromBuffer)(bytes,{lazyEntries:true,strictFileNames:true});
 const files=new Map();
 try{
  await new Promise((resolve,reject)=>{
   let total=0;
   zip.on('error',reject).on('end',resolve).on('entry',entry=>{
    const name=entry.fileName;
    total+=entry.uncompressedSize;
    if(zip.entryCount>5000||total>150*1024*1024||entry.uncompressedSize>24*1024*1024||entry.isEncrypted()||files.has(name)||!name||name.includes('\0')||posix.normalize(name)!==name)return reject(unsupported('Unsupported, encrypted or oversized EPUB archive.'));
    files.set(name,entry);zip.readEntry();
   });
   zip.readEntry();
  });
  let budget=180*1024*1024;
  return {files,async read(name){
   const entry=files.get(name);
   if(!entry||(budget-=entry.uncompressedSize)<0)throw unsupported('Missing or oversized EPUB content.');
   const stream=await promisify(zip.openReadStream.bind(zip))(entry);
   const chunks=[];let size=0;
   for await(const part of stream){size+=part.length;if(size>entry.uncompressedSize)throw unsupported('Invalid EPUB archive.');chunks.push(part);}
   if(size!==entry.uncompressedSize)throw unsupported('Incomplete EPUB archive.');
   return Buffer.concat(chunks);
  },close:()=>zip.close()};
 }catch(e){zip.close();throw e;}
}
function local(base,href){
 if(!href||/^[a-z][\w+.-]*:|^\/|\\/i.test(href))return '';
 try{
  const [path,anchor]=href.split('#'),name=path?posix.join(posix.dirname(base),decodeURIComponent(path)):base;
  if(name.startsWith('../')||name.startsWith('/'))return '';
  return name+(anchor?'#'+decodeURIComponent(anchor):'');
 }catch{return '';}
}
const raster=/\.(?:jpe?g|png|gif|webp)$/i;
const blocks=new Set('article aside blockquote div figure figcaption h1 h2 h3 h4 h5 h6 li p pre section tr dt dd hr'.split(' '));
// Navigation documents commonly contain the only human-readable chapter titles.
async function navTitles(pkg,items,zip){
 const labels=new Map();
 function add(path,href,title){
  const target=local(path,href).split('#')[0];
  const label=title.replace(/\s+/g,' ').trim().slice(0,160);
  if(target&&label&&!labels.has(target))labels.set(target,label);
 }
 const nav=pkg('manifest item[properties~="nav"]').first().attr('id');
 const ncx=pkg('spine').attr('toc')||pkg('manifest item[media-type="application/x-dtbncx+xml"]').first().attr('id');
 for(const id of [nav,ncx]){
  const path=items.get(id);
  if(!path||!zip.files.has(path))continue;
  const doc=load((await zip.read(path)).toString('utf8'),{xml:true});
  if(id===nav){
   const toc=doc('nav').filter((_,n)=>n.attribs['epub:type']?.split(/\s+/).includes('toc')||n.attribs.role==='doc-toc').first();
   (toc.length?toc:doc('nav').first()).find('a').each((_,a)=>add(path,a.attribs.href,doc(a).text()));
  }else{
   doc('navPoint').each((_,n)=>add(path,doc(n).children('content').attr('src'),doc(n).children('navLabel').first().text()));
  }
 }
 return labels;
}

export async function parseEpub(bytes){
 let zip;
 try{
  zip=await archive(bytes);
  const xml=async name=>load((await zip.read(name)).toString('utf8'),{xml:true});
  const container=await xml('META-INF/container.xml');
  const opf=container('rootfile').first().attr('full-path'),pkg=await xml(opf);
  const items=new Map(pkg('manifest item').toArray().map(el=>[el.attribs.id,local(opf,el.attribs.href)]));
  const spine=pkg('spine itemref').toArray().map(el=>items.get(el.attribs.idref));
  if(!spine.length||spine.length>1000)throw unsupported('No supported EPUB reading order.');
  if(zip.files.has('META-INF/encryption.xml')){
   const enc=await xml('META-INF/encryption.xml');
   const refs=enc('*').toArray().filter(e=>e.name.endsWith('CipherReference'));
   if(!refs.length||refs.some(e=>!/[.](?:otf|ttf|woff2?)$/i.test(e.attribs.URI||'')))throw unsupported('Protected EPUB content cannot be read.');
  }
  const labels=await navTitles(pkg,items,zip);
  let text='',missingImages=0;
  const chapters=[],images=[],links=[],targets=new Map(),warnings=[];
  const paragraph=()=>{if(text&&!text.endsWith('\n\n'))text+=text.endsWith('\n')?'\n':'\n\n';};
  for(const path of spine){
   if(!path||!zip.files.has(path))throw unsupported('An EPUB chapter is missing.');
   const html=new TextDecoder('utf-8',{fatal:true}).decode(await zip.read(path));
   if(!html.trim()||html.includes('\u0000')||/encoding=["'](?!utf-?8)/i.test(html.slice(0,100)))throw unsupported('Unsupported EPUB text encoding.');
   const $=load(html);
   $('script,style,iframe,object,embed,template,noscript,[hidden]').remove();
   const start=text.length;
   targets.set(path,start);
   const title=labels.get(path)||($('h1,h2,h3').first().text().trim()||$('title').first().text().trim()||'Section '+(chapters.length+1)).replace(/\s+/g,' ').slice(0,160);
   function visit(node,depth=0){
    if(depth>150||text.length>2000000||images.length>1000||links.length>15000||targets.size>50000)throw unsupported('This book exceeds the Study reading limits.');
    if(node.type==='text'){
     let part=node.data.replace(/[\t\r\n ]+/g,' ');
     if(!text||text.endsWith(' ')||text.endsWith('\n'))part=part.replace(/^ /,'');
     text+=part;return;
    }
    if(node.type!=='tag')return;
    const tag=node.name,attrs=node.attribs;
    if(blocks.has(tag))paragraph();
    if(tag==='br')text+='\n';
    if(tag==='td'||tag==='th')text+='\t';
    const at=text.length;
    if(attrs.id||attrs.name)targets.set(path+'#'+(attrs.id||attrs.name),at);
    if(tag==='img'||tag==='image'){
     const file=local(path,attrs.src||attrs.href||attrs['xlink:href']);
     if(file&&raster.test(file)&&zip.files.has(file)){
      paragraph();
      images.push({at:text.length,alt:(attrs.alt||'').slice(0,400),file});
     }else missingImages++;
     return;
    }
    for(const child of node.children||[])visit(child,depth+1);
    if(tag==='a'&&attrs.href&&text.length>at){
     const href=local(path,attrs.href);
     if(href)links.push({start:at,end:text.length,href});
    }
    if(blocks.has(tag))paragraph();
   }
   visit($('body')[0]);
   paragraph();
   if(text.length>start)chapters.push({start,end:text.length,title,path});
  }
  if(!text.trim()||text.length>2000000)throw unsupported('No readable EPUB text or more than two million characters.');
  if(missingImages)warnings.push(missingImages+' unsupported or missing figures.');
  const internalLinks=links.filter(l=>targets.has(l.href)&&targets.get(l.href)<text.length).map(l=>({start:l.start,end:l.end,target:targets.get(l.href)}));
  if(internalLinks.length<links.length)warnings.push('Some internal references could not be resolved.');
  const language=pkg('metadata').children().filter((_,n)=>n.name.split(':').pop()==='language').first().text().trim();
  return {text,chapters,images,internalLinks,warnings,language:/^[a-z]{2,3}(-[a-z0-9]+)*$/i.test(language)?language:'und',chapterSource:'epub-spine',basis:'epub',partial:!!warnings.length};
 }catch(e){if(e instanceof HttpError)throw e;throw unsupported('This EPUB is incomplete or unsupported.');}
 finally{zip?.close();}
}

export async function savedEpub(path,hash){
 if((await stat(path)).size>epubLimit)throw unsupported('EPUB exceeds 64 MiB.');
 const bytes=await readFile(path);
 if(sha(bytes)!==hash)throw new HttpError('The saved EPUB changed. Relink the correct edition.',409);
 return bytes;
}
export async function epubImage(bytes,file){
 if(!raster.test(file))throw unsupported('Unsupported figure.');
 const zip=await archive(bytes);
 try{return await zip.read(file);}finally{zip.close();}
}

// Cache only one verified book for repeated local figure requests.
let cached;
export async function openBook(path,hash){
 if(cached?.path===path&&cached.hash===hash)return cached.job;
 const job=savedEpub(path,hash).then(async bytes=>({bytes,source:await parseEpub(bytes)}));
 cached={path,hash,job};
 try{return await job;}catch(e){if(cached?.job===job)cached=null;throw e;}
}
