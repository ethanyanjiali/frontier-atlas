import {EPUB,openBook,epubImage} from './epub.mjs';
import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import sharp from 'sharp';
import {join} from 'node:path';
import {HttpError} from '../../lib/http.mjs';
import {extractArtifact,extractSingle} from './extract.mjs';

// Artifact ownership stays here; Study only receives a snapshot and safe page URLs.
export function artifactStudySources({ready}){
 async function figure(id,key,hash,index){
  const store=await ready,item=await store.get(id);
  const file=key?item.source.attachments?.find(a=>a.key===key):item;
  if(file?.mimeType!==EPUB||file.sha256!==hash)throw new HttpError('Book edition unavailable.',404);
  const book=await openBook(key?join(store.directory,'objects',key):store.objectPath(id),hash);
  const image=book.source.images[index];
  if(!image)throw new HttpError('Book figure unavailable.',404);
  const bytes=await epubImage(book.bytes,image.file);
  const decoder=sharp(bytes,{limitInputPixels:25000000});
  if(!['jpeg','png','webp','gif'].includes((await decoder.metadata()).format))throw new HttpError('Unsupported book figure.',422);
  return decoder.rotate().resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).flatten({background:'white'}).jpeg({quality:90}).toBuffer();
 }
 return {
  figure,
  async readImage(id,key,sha256){
   const store=await ready,item=await store.get(id),image=item.source?.attachments?.find(a=>a.key===key&&a.mediaKey&&a.sha256===sha256);
   if(!image||!/^image\/(png|jpeg|webp)$/.test(image.mimeType))throw new HttpError('Source image changed or is no longer available.',409);
   const path=join(store.directory,'objects',image.key);if((await stat(path)).size>8*1024*1024)throw new HttpError('Source image is too large.',413);
   const original=await readFile(path);if(createHash('sha256').update(original).digest('hex')!==sha256)throw new HttpError('Source image changed or is no longer available.',409);
   const bytes=await sharp(original,{limitInputPixels:25000000}).rotate().resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).webp({quality:88}).toBuffer();
   return 'data:image/webp;base64,'+bytes.toString('base64');
  },
  async listSources(id){
   const store=await ready,item=await store.get(id);
   const linked=item.source?.calibre;
   const option=(file,key)=>({key,book:!!linked&&file.mimeType==='application/pdf',title:file.mimeType===EPUB?'EPUB · '+file.filename:file.mimeType==='application/pdf'?file.filename:'Artifact text',mimeType:file.mimeType,preferred:!!linked&&linked.preferred===file.sha256});
   return [linked||item.mimeType===EPUB?option(item,''):{key:'',title:'Artifact text'},...(item.source?.attachments||[])
    .filter(a=>[EPUB,'application/pdf'].includes(a.mimeType)&&!a.reviewEvidence)
    .map(a=>linked?option(a,a.key):{key:a.key,title:a.filename,mimeType:a.mimeType})];
  },
  async readSource(id,key=''){
   const store=await ready,item=await store.get(id);
   const file=key?(item.source?.attachments||[]).find(a=>a.key===key&&[EPUB,'application/pdf'].includes(a.mimeType)&&!a.reviewEvidence):item;
   if(!file)throw new HttpError('PDF supplement not found.',404);
   if(file.mimeType===EPUB){
    const {source}=await openBook(key?join(store.directory,'objects',key):store.objectPath(id),file.sha256);
    const images=source.images.map(({at,alt},i)=>({at,alt,url:'/api/studies/'+id+'/figure/'+(key||'original')+'/'+file.sha256+'/'+i}));
    return {...source,images,title:item.title,author:item.source.calibre?.author,filename:file.filename,artifactId:id,contentKey:key||item.contentKey||id,sourceKey:key,sha256:file.sha256,nodeIds:item.nodeIds,capturedAt:file.createdAt};
   }
   const content=key?await extractSingle(file,join(store.directory,'objects',file.key)):await extractArtifact(item,store.objectPath(id));
   const pageBase='/api/artifacts/'+id+(key?'/attachment/'+key:'')+'/page/';
   return {
    title:key?item.title+' · '+file.filename:item.title,
    ...(key?{sourceKey:key,filename:file.filename}:{}),
    pdfPages:file.mimeType==='application/pdf'?(content.pageRanges||[]).map(p=>({...p,url:pageBase+p.page+'?source='+file.sha256})):[],
    images:key?[]:(item.source?.attachments||[]).filter(a=>a.mediaKey).map(a=>({url:'/api/artifacts/'+id+'/attachment/'+a.key,alt:a.alt,placement:a.placement,key:a.key,sha256:a.sha256})),
    ...(content.xArticle?{xArticle:content.xArticle}:{}),
    text:content.text,textFormat:content.textFormat||(/^text\/(?:x-)?markdown$/i.test(file.mimeType)||/\.(?:md|markdown|mdown)$/i.test(file.filename)?'markdown':undefined),chapters:content.chapters,chapterSource:content.chapterSource,
    ...(content.sourceCoverage?{sourceCoverage:content.sourceCoverage,pagesRead:content.pagesRead,totalPages:content.pages}:{}),
    partial:!!content.partial||content.basis==='metadata-only',basis:content.basis,
    artifactId:id,contentKey:key||item.contentKey||id,sha256:file.sha256,nodeIds:item.nodeIds,
    url:file.sourceUrl||item.source?.originalUrl||'',capturedAt:key?file.createdAt:item.source?.refetchedAt||item.createdAt
   };
  }
 };
}
