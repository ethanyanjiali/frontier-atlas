import {suggestionFailure} from './suggestion-jobs.mjs';
import {pdfView} from './pdf-view.mjs';
import {objectFile} from './object-file.mjs';
import {svgPreview} from './svg-preview.mjs';
import {join} from 'node:path';
import {pdfPageRenderer} from './pdf-pages.mjs';
import {customCapture} from './custom-capture.mjs';
import {dedicatedCapture} from './capture.mjs';
import {browserUploadSource,browserCaptureCapabilities} from './browser-source.mjs';
import {createReadStream} from 'node:fs';
import {stat,readFile} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {HttpError,readJson,sendJson} from '../../lib/http.mjs';
import {wordFormat,extractWord} from './word.mjs';
import {sourceContent} from './content.mjs';

const previewable=new Set(['application/pdf','image/png','image/jpeg','image/gif','image/webp','image/avif','audio/mpeg','audio/mp4','audio/wav','audio/ogg','video/mp4','video/webm','audio/webm']);
export function artifactRoutes({ready,resolveStore=null,getNodes,titleStatus=async()=>({configured:false}),pluginSupports=async()=>false,suggestLinks,podcast=null,transcription=null,openCodeviz=null,renderPdfPage=pdfPageRenderer()}){return async(req,res,path)=>{
  if(!path.startsWith('/api/artifacts'))return false;
  if(path==='/api/artifacts/media-transcripts'&&req.method==='GET'){sendJson(res,200,{jobs:transcription?.jobs?.()||[]});return true;}
  let store;try{store=await ready;}catch{throw new HttpError('The artifact store is unavailable. Check its saved index; the graph is still available.',503);}
  async function validateLinks(input){
    if(input.nodeIds===undefined&&input.addNodeIds===undefined)return;
    input={...input,nodeIds:input.nodeIds??input.addNodeIds};
    if(!Array.isArray(input.nodeIds))throw new HttpError('Node links must be a list.');
    if(!input.nodeIds.length)return;
    const nodes=await getNodes(),ids=new Set(nodes.map(n=>n.id));
    if(input.nodeIds.some(id=>!ids.has(id)))throw new HttpError('One of the linked nodes no longer exists.');
  }
  if(path==='/api/artifacts/browser-capture'&&req.method==='GET'){sendJson(res,200,browserCaptureCapabilities);return true;}
  if(path==='/api/artifacts/browser-capture/custom'&&req.method==='POST'){sendJson(res,201,{artifact:await customCapture(store,await readJson(req,46*1024*1024))});return true;}
  if(path==='/api/artifacts/browser-capture/url'&&req.method==='POST'){
    const input=await readJson(req);const duplicate=await store.findByUrl(input.url);if(duplicate){sendJson(res,409,{duplicate:true,artifactId:duplicate.id,error:'This source is already saved.'});return true;}if(typeof input.url!=='string'||input.url.length>8192)throw new HttpError('Enter a valid URL.');
    if(!await pluginSupports(input.url)&&(input.readerOnly===true||!await dedicatedCapture(input.url))){sendJson(res,200,{supported:false});return true;}
    sendJson(res,201,{supported:true,artifact:await store.url({url:input.url,autoTitle:true,autoSummary:true,nodeIds:[]},{readerOnly:input.readerOnly===true})});return true;
  }
  if(path==='/api/artifacts/trash'&&req.method==='GET'){sendJson(res,200,{artifacts:(await store.all({deleted:true})).filter(a=>!a.source.note)});return true;}
  if(path==='/api/artifacts'&&req.method==='GET'){sendJson(res,200,{artifacts:(await store.all()).filter(a=>!a.source.note)});return true;}
  if(path==='/api/artifacts/title-status'&&req.method==='GET'){sendJson(res,200,await titleStatus());return true;}
  if(path==='/api/artifacts'&&req.method==='POST'){
    const input=await readJson(req,2*1024*1024);await validateLinks(input);
    if(input.mode==='url'){const duplicate=await store.findByUrl(input.url);if(duplicate){sendJson(res,409,{duplicate:true,artifactId:duplicate.id,error:'This source is already saved.'});return true;}}
    const item=input.mode==='url'?await store.url(input):input.mode==='text'?await store.text(input):null;
    if(!item)throw new HttpError('Choose a URL, text, or file upload.');
    sendJson(res,201,{artifact:item});return true;
  }
  if(path==='/api/artifacts/upload'&&req.method==='POST'){
    let input;try{input=JSON.parse(decodeURIComponent(req.headers['x-artifact-metadata']||''));}catch{throw new HttpError('Upload metadata is missing or invalid.');}
    if(!input||typeof input!=='object'||Array.isArray(input))throw new HttpError('Invalid upload metadata.');
    await validateLinks(input);
    if(input.capture?.url){const duplicate=await store.findByUrl(input.capture.url);if(duplicate){req.resume?.();sendJson(res,409,{duplicate:true,artifactId:duplicate.id,error:'This source is already saved.'});return true;}}
    const source=browserUploadSource(input);
    const publishedAt=source.documentMetadata?.publishedAt;
    const item=await store.put(req,input,{filename:input.filename||'uploaded-file',mimeType:input.mimeType||'application/octet-stream',source,
      ...(publishedAt?{sourceEventDate:{value:publishedAt,basis:'publication',evidence:'Publisher metadata captured by Chrome'}}:{}),...(input.capture?{limit:browserCaptureCapabilities.maxBytes}:{})});
    sendJson(res,201,{artifact:item});return true;
  }
  const requestedId=path.match(/^\/api\/artifacts\/([0-9a-f-]{36})(?:\/|$)/)?.[1];
  if(requestedId&&resolveStore)store=await resolveStore(requestedId,store);
  const pageMatch=path.match(/^\/api\/artifacts\/([0-9a-f-]{36})(?:\/attachment\/([0-9a-f-]{36}))?\/page\/([0-9]+)$/);
  if(pageMatch&&req.method==='GET'){
    const artifact=await store.get(pageMatch[1]),key=pageMatch[2],item=key?artifact.source?.attachments?.find(a=>a.key===key&&!a.reviewEvidence):artifact,page=Number(pageMatch[3]),hash=new URL(req.url,'http://local').searchParams.get('source');
    if(!item||item.mimeType!=='application/pdf'||!Number.isInteger(page)||page<1||page>200)throw new HttpError('PDF page not found.',404);
    if(hash!==item.sha256)throw new HttpError('The saved PDF changed. Reopen Study from the updated artifact.',409);
    const textLayer=new URL(req.url,'http://local').searchParams.get('layer')==='text';
    let bytes;try{bytes=await renderPdfPage(key?objectFile(store.directory,key,'application/pdf'):store.objectPath(item.id),hash,page,textLayer?'text':'image',Number(new URL(req.url,'http://local').searchParams.get('width'))||1400);}catch{throw new HttpError('PDF page could not be rendered. Open the saved PDF to read this page.',422);}
    res.writeHead(200,{'Content-Type':textLayer?'application/json; charset=utf-8':'image/png','Cache-Control':'private, max-age=3600','Content-Length':bytes.length});res.end(bytes);return true;
  }
  const match=path.match(/^\/api\/artifacts\/([0-9a-f-]{36})(?:\/(codeviz|content|download|text|preview|analyze|suggestions|repair-capture|refetch|x-thread|estimate-date|pdf|restore|supplements|podcast-supplements|media-transcript|attachment)(?:\/([0-9a-f-]{36}))?)?$/);
  if(!match)return false;
  const [,id,action,attachmentKey]=match;
  if(action==='media-transcript'){
   if(!transcription||!attachmentKey)throw new HttpError('Media transcription is unavailable.',503);
   if(!['GET','POST'].includes(req.method))throw new HttpError('Unsupported method.',405);
   const result=await transcription(store,id,attachmentKey,req.method==='POST'?await readJson(req):null);
   sendJson(res,result.job?202:200,result);return true;
  }
  if(action==='text'&&!attachmentKey&&req.method==='PUT'){
    sendJson(res,200,{artifact:await store.reviseText(id,await readJson(req,2*1024*1024))});return true;
  }
  if(action==='supplements'&&attachmentKey&&req.method==='DELETE'){sendJson(res,200,{artifact:await store.removeSupplement(id,attachmentKey)});return true;}
  if(action==='podcast-supplements'&&req.method==='POST'){if(!podcast)throw new HttpError('Transcript lookup is unavailable.',503);const input=await readJson(req);if(input.token!==undefined){if(typeof input.token!=='string')throw new HttpError('Invalid transcript selection.');sendJson(res,200,{artifact:await podcast.attach(store,id,input.token)});}else sendJson(res,200,await podcast.find(store,id));return true;}
  if(action==='supplements'&&req.method==='POST'){let input;try{input=JSON.parse(decodeURIComponent(req.headers['x-artifact-metadata']||''));}catch{throw new HttpError('Invalid supplemental file metadata.');}sendJson(res,201,{artifact:await store.addSupplement(id,req,input||{})});return true;}
  if(!action&&req.method==='DELETE'){sendJson(res,200,{artifact:await store.remove(id)});return true;}
  if(action==='restore'&&req.method==='POST'){sendJson(res,200,{artifact:await store.restore(id)});return true;}
  if(action==='suggestions'&&req.method==='POST'){if(!suggestLinks)throw new HttpError('Topic suggestions are unavailable.',503);const input=await readJson(req);if(input.excludeNodeIds!==undefined&&(!Array.isArray(input.excludeNodeIds)||input.excludeNodeIds.length>5000||input.excludeNodeIds.some(id=>typeof id!=='string')))throw new HttpError('Invalid excluded topic IDs.');try{if(input.initial===true){const cached=await store.suggestionTasks?.result(id);if(cached?.status==='ready'){sendJson(res,200,{...cached,suggestions:cached.suggestions.filter(s=>!(input.excludeNodeIds||[]).includes(s.id))});return true;}if(cached?.status==='error')throw new HttpError(cached.reason,503);}const item=await store.get(id),result=await store.suggestionTasks.run(item,input,suggestLinks);await store.suggestionTasks?.remember(item,result);sendJson(res,200,result);}catch(error){if(error instanceof HttpError)throw error;throw new HttpError(suggestionFailure(error),503);}return true;}
  if(action==='estimate-date'&&req.method==='POST'){sendJson(res,200,{artifact:await store.estimateDate(id)});return true;}
  if(action==='repair-capture'&&!attachmentKey&&req.method==='POST'){sendJson(res,200,{artifact:await store.repairCapture(id)});return true;}
  if(['refetch','x-thread'].includes(action)&&!attachmentKey&&req.method==='POST'){sendJson(res,202,{artifact:await store.refetch(id,{thread:action==='x-thread'})});return true;}
  if(action==='pdf'&&req.method==='POST'){sendJson(res,202,{artifact:await store.createPdf(id)});return true;}
  if(action==='analyze'&&req.method==='POST'){sendJson(res,202,{artifact:await store.analyze(id)});return true;}
  if(!action&&req.method==='PATCH'){const input=await readJson(req);await validateLinks(input);sendJson(res,200,{artifact:await store.update(id,input)});return true;}
  if(action==='codeviz'&&req.method==='POST'){const item=await store.get(id);if(!openCodeviz||typeof item.source?.codeviz_url!=='string')throw new HttpError('No Codeviz source link is available.',404);await openCodeviz(item.source.codeviz_url);sendJson(res,200,{opened:true});return true;}
  if(req.method!=='GET')return false;
  let item=await store.get(id);
  if(!action){sendJson(res,200,{artifact:item});return true;}
  if(['content','pdf','attachment'].includes(action)&&new URL(req.url||path,'http://localhost').searchParams.get('viewer')==='1'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; frame-src 'self'; base-uri 'none'",'X-Content-Type-Options':'nosniff'});
    res.end(pdfView({id,title:item.title,src:path}));return true;
  }
  let file=store.objectPath(id);
  if(action==='attachment'){const attachment=item.source.attachments?.find(a=>a.key===attachmentKey);if(!attachment)throw new HttpError('Attachment not found.',404);file=objectFile(store.directory,attachment.key,attachment.mimeType);item={...item,...attachment};}
  if(action==='pdf'){if(item.pdf?.status!=='ready')throw new HttpError('Reading PDF is not ready.',404);file=objectFile(store.directory,item.pdf.key,'application/pdf');item={...item,mimeType:'application/pdf',filename:'reading-copy.pdf'};}
  if(action==='preview'){
    if(wordFormat(item)){const result=await extractWord(item,file);if(result.reason)throw new HttpError('This document could not be previewed. Download the saved original.',415);sendJson(res,200,{text:result.text,format:'text',limited:!!result.partial});return true;}
    if(item.size>2*1024*1024||!(/^(text\/|application\/(json|xml|javascript))/.test(item.mimeType)))throw new HttpError('Use the downloaded original to view this artifact.',415);
    let text=await readFile(file,'utf8');
    const html=item.mimeType==='text/html';
    if(html||['x-oembed','x-api','youtube'].includes(item.source.captureMethod))text=sourceContent(text,item.mimeType,item.source?.readingPlan).text;
    sendJson(res,200,{text,format:html?'html-text':'text',limited:html});return true;
  }
  if(action==='content'&&item.mimeType==='image/svg+xml'&&!new URL(req.url,'http://localhost').searchParams.has('download')){if(item.size>25*1024*1024)throw new HttpError('SVG preview exceeds 25 MB.',413);let svg;try{svg=svgPreview(await readFile(file,'utf8')).svg;}catch{throw new HttpError('This SVG cannot be previewed. Download the original.',415);}res.writeHead(200,{'Content-Type':'image/svg+xml','Content-Security-Policy':"sandbox; default-src 'none'; style-src 'none'",'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});res.end(svg);return true;}
  let size;try{const info=await stat(file);if(!info.isFile())throw Object.assign(Error('Not a file'),{code:'ENOENT'});size=info.size;}catch(error){
    if(!['ENOENT','EACCES','EPERM'].includes(error.code))throw error;
    const message=error.code==='ENOENT'?'The saved PDF file is missing or has not downloaded from iCloud yet. Make the artifact folder available offline, then retry. If it is still missing, restore the original file from a backup.':'Atlas cannot read the saved PDF. Check the artifact folder’s permissions and iCloud availability, then retry.';
    if(item.mimeType==='application/pdf'&&['content','pdf','attachment'].includes(action)&&!new URL(req.url,'http://localhost').searchParams.has('download')){res.writeHead(error.code==='ENOENT'?404:403,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"sandbox; default-src 'none'; style-src 'unsafe-inline'",'X-Content-Type-Options':'nosniff'});res.end('<!doctype html><html><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>PDF preview unavailable</title><style>body{font:15px/1.6 system-ui;padding:24px;max-width:38em}h1{font-size:20px}</style><h1>PDF preview unavailable</h1><p>'+message+'</p><p>Your artifact metadata and notes are unchanged.</p></html>');return true;}
    throw new HttpError(item.mimeType==='application/pdf'?message:'The saved file is unavailable. Check that it has downloaded from iCloud and that Atlas can read it.',error.code==='ENOENT'?404:403);
  }let start=0,end=size-1,status=200;
  if(req.headers.range&&size){
    const range=req.headers.range.match(/^bytes=(\d*)-(\d*)$/);
    if(!range){res.writeHead(416,{'Content-Range':`bytes */${size}`});res.end();return true;}
    if(!range[1]){const suffix=Number(range[2]);start=Math.max(0,size-suffix);}else start=Number(range[1]);
    if(range[2]&&range[1])end=Math.min(end,Number(range[2]));
    if(start>end||start>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`});res.end();return true;}status=206;
  }
  const inline=['content','pdf','attachment'].includes(action)&&previewable.has(item.mimeType)&&!new URL(req.url,'http://localhost').searchParams.has('download');
  const headers={'Content-Type':inline?item.mimeType:'application/octet-stream','Content-Length':size?end-start+1:0,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`${inline?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(item.filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}`};
  if(status===206)headers['Content-Range']=`bytes ${start}-${end}/${size}`;
  if(!inline)headers['Content-Security-Policy']="sandbox; default-src 'none'";
  res.writeHead(status,headers);
  if(!size){res.end();return true;}
  // A range-capable PDF reader cancels its initial probe after seeing headers.
  try{await pipeline(createReadStream(file,{start,end}),res);}
  catch(error){if(!inline||item.mimeType!=='application/pdf'||!req.aborted||error.code!=='ERR_STREAM_PREMATURE_CLOSE')throw error;}
  return true;
};}
