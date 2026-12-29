import {transcriptContext} from './transcript-context.mjs';
import {objectFile} from './object-file.mjs';
import {svgPreview} from './svg-preview.mjs';
import {join,dirname} from 'node:path';
import {open,readFile} from 'node:fs/promises';
import {arxivPublication} from './arxiv.mjs';
import {Worker} from 'node:worker_threads';
import {wordFormat,extractWord} from './word.mjs';
import {sourceContent} from './content.mjs';
import {summaryImage} from './summary-image.mjs';

export const MAX_CONTEXT_CHARS=48000;
async function pdfText(path,pageStart=1){return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./pdf-worker.mjs',import.meta.url),{workerData:{path,pageStart,maxBytes:256*1024*1024},resourceLimits:{maxOldGenerationSizeMb:192},execArgv:[]});
  let done=false;const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);worker.terminate();error?reject(error):resolve(value);};
  const timer=setTimeout(()=>finish(Error('pdf-timeout')),60000);timer.unref();
  worker.once('message',value=>value.error?finish(Error(value.error)):finish(null,value));worker.once('error',()=>finish(Error('pdf-unreadable')));worker.once('exit',code=>{if(!done)finish(Error('pdf-unreadable'));});
});}

export async function extractArtifact(item,path,{maxImages=4,includeImages=true,forSummary=false}={}){
 if(!Number.isInteger(maxImages)||maxImages<1||maxImages>32)throw Error('Use an image limit from 1 to 32.');
 const result=await extractSingle(item,path,{includeImages});
 if(item.mimeType==='application/pdf'){
  const publication=arxivPublication(item.source,result);
  if(publication)result.paperPublication=publication;
 }
 const attachments=(item.source?.attachments||[]).filter(a=>!a.reviewEvidence&&!a.calibreEdition);
 if(!attachments.length)return result;
 const isImage=a=>/^image\/(png|jpeg|webp)$/.test(a.mimeType);
 const documents=attachments.filter(a=>!a.mediaKey&&!isImage(a));
 const transcriptParts=forSummary&&documents.some(a=>a.transcriptOf)?[{file:item,content:result}]:null;
 const budget=Math.max(1000,Math.floor(MAX_CONTEXT_CHARS/(documents.length+1))-400);
 const pieces=['Original: '+item.filename+'\n'+(result.text||'').slice(0,budget)],images=[...(result.images||[])];
 const imageEvidence=[...(result.imageEvidence||[])];
 for(const attachment of attachments){
  if(!includeImages&&isImage(attachment))continue;
  if(isImage(attachment)&&images.length>=maxImages){imageEvidence.push({filename:attachment.filename,status:'omitted',reason:'image-count-limit'});continue;}
  const extra=await extractSingle({...attachment,source:{type:'upload'}},attachment.mimeType==='application/pdf'?objectFile(dirname(dirname(path)),attachment.key,attachment.mimeType):join(dirname(path),attachment.key));
  if(transcriptParts&&documents.includes(attachment))transcriptParts.push({file:attachment,content:extra});
  else if(!attachment.mediaKey&&!isImage(attachment))pieces.push('Attachment: '+attachment.filename+'\n'+(extra.text||'[No text extracted: '+(extra.reason||'unsupported file')+']').slice(0,budget));
  images.push(...(extra.images||[]));imageEvidence.push(...(extra.imageEvidence||[]));
 }
 const combined={...result,text:documents.length?pieces.join('\n\n').slice(0,MAX_CONTEXT_CHARS):result.text,images:images.slice(0,maxImages),imageEvidence,partial:!!documents.length||!!result.partial||imageEvidence.some(i=>i.status!=='provided')};
 if(transcriptParts){
  Object.assign(combined,transcriptContext(transcriptParts,MAX_CONTEXT_CHARS));
  combined.basis='transcript';
  combined.partial=combined.inputTruncated||imageEvidence.some(i=>i.status!=='provided')||
   transcriptParts.some(({file,content})=>content.partial||(!content.text&&!documents.some(a=>a.transcriptOf===(file.key||item.contentKey||item.id))));
 }
 if(result.reason==='raw-media-deferred'&&documents.some(a=>a.transcriptOf===(item.contentKey||item.id))){
  combined.basis='transcript';delete combined.reason;
 }
 // Chapter offsets belong to the original text, not the prefixed/combined document.
 if(documents.length){
  if(transcriptParts)delete combined.xArticle;
  else if(result.xArticle){
   const shift=('Original: '+item.filename+'\n').length;
   const {start,end,tables,bold}=result.xArticle;
   combined.xArticle={start:start+shift,end:Math.min(end,budget)+shift,
    tables:tables.filter(t=>t.at<budget).map(t=>({...t,at:t.at+shift})),
    bold:bold.filter(b=>b.end<=budget).map(b=>({start:b.start+shift,end:b.end+shift}))};
  }
  delete combined.chapters;delete combined.chapterSource;delete combined.pageRanges;}
 return combined;
}
export async function extractSingle(item,path,{pageStart=1,includeImages=true}={}){
  if(!Number.isSafeInteger(pageStart)||pageStart<1)throw Error('Use a positive PDF pageStart.');
  if(/^(audio|video)\//.test(item.mimeType))return {text:'',basis:'none',reason:'raw-media-deferred'};
  if(item.mimeType==='image/svg+xml'){if(item.size>25*1024*1024)return {text:'',basis:'none',reason:'image-too-large'};try{const {text}=svgPreview(await readFile(path,'utf8'));return {text,basis:'document',partial:true,reason:text?'':'no-readable-text'};}catch{return {text:'',basis:'none',reason:'image-unreadable'};}}
  if(wordFormat(item))return extractWord(item,path);
  if(item.mimeType==='application/epub+zip'){
    try{
      const {openBook}=await import('./epub.mjs');
      const {source}=await openBook(path,item.sha256);
      return {text:source.text,basis:'document',partial:source.partial||source.images.length>0};
    }catch{return {text:'',basis:'none',reason:'epub-unreadable'};}
  }
  if(item.mimeType==='application/pdf'){
    if(item.size>256*1024*1024)return {text:'',basis:'none',reason:'pdf-too-large'};
    try{const data=await pdfText(path,pageStart);return {...data,...(item.source?.captureMethod==='chrome-print'?{sourceCoverage:'Snapshot of loaded printable content only. Original coverage unverified.'}:{}),basis:'document',reason:data.text.trim()?'':'no-readable-text'};}catch(e){return {text:'',basis:'none',reason:e.message};}
  }
  if(/^image\/(png|jpeg|webp)$/.test(item.mimeType)){
    if(!includeImages)return {text:'',basis:'image'};
    try{return {text:'',basis:'image',images:[await summaryImage(path)],imageEvidence:[{filename:item.filename,status:'provided'}]};}
    catch(e){const reason=e.code==='image-too-large'?'image-too-large':'image-unreadable';return {text:'',basis:'image',reason,partial:true,imageEvidence:[{filename:item.filename,status:'unavailable',reason}]};}
  }
  if(!/^(text\/|application\/(json|xml|javascript))/.test(item.mimeType))return {text:'',basis:'none',reason:'unsupported-format'};
  const file=await open(path,'r');let raw;
  try{const buffer=Buffer.alloc(Math.min(item.size,2*1024*1024));const {bytesRead}=await file.read(buffer,0,buffer.length,0);raw=buffer.subarray(0,bytesRead).toString('utf8');}finally{await file.close();}
  const content=sourceContent(raw,item.mimeType,item.source?.readingPlan);
  return {...content,basis:content.basis||'text',partial:!!content.partial||['github-api','slack-api'].includes(item.source?.captureMethod)||item.size>2*1024*1024,reason:content.text.trim()?(item.size>2*1024*1024?'text-extraction-byte-limit':content.partial?'saved-source-partial':''):content.basis==='metadata-only'?'transcript-unavailable':'no-readable-text'};
}
