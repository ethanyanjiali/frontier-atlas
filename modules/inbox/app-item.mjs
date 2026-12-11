import {createHash} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';
export const APP_ITEM_LIMIT=25*1024*1024;
export const APP_JSON_LIMIT=Math.ceil(APP_ITEM_LIMIT*4/3)+65536;
const clean=(value,max,label)=>{if(typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u001f]/.test(value))throw new HttpError('Invalid '+label+'.');return value;};
export function appItem(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw new HttpError('Expected an item.');
 const mimeType=input.mimeType;if(!['text/markdown','text/plain','image/png','image/svg+xml'].includes(mimeType))throw new HttpError('Supported types: Markdown, text, PNG and SVG.',415);
 const filename=clean(input.filename,300,'filename');if(/[\\/]/.test(filename)||filename==='.'||filename==='..')throw new HttpError('Use a filename without folders.');
 const title=input.title===undefined?'':clean(input.title,300,'title');
 const kind=clean(input.kind,60,'export kind');if(!['codeviz-conversation','codeviz-comparison','codeviz-walkthrough','codeviz-diagram'].includes(kind))throw new HttpError('Unsupported export kind.');
 if(typeof input.idempotencyKey!=='string'||!/^[a-f0-9]{64}$/.test(input.idempotencyKey))throw new HttpError('Use a SHA-256 idempotency key.');
 const source=input.source;if(!source||typeof source!=='object'||Array.isArray(source)||source.app!=='codeviz'||Buffer.byteLength(JSON.stringify(source))>32768)throw new HttpError('Invalid Codeviz provenance.');
 // Preserve structured provenance without treating it as a trusted app identity.
 const provenance=JSON.parse(JSON.stringify(source));
 let bytes;if(mimeType==='image/png'){
  if(input.text!==undefined||typeof input.contentBase64!=='string'||!input.contentBase64||input.contentBase64.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(input.contentBase64))throw new HttpError('Expected base64 PNG content.');
  bytes=Buffer.from(input.contentBase64,'base64');if(bytes.toString('base64')!==input.contentBase64)throw new HttpError('Malformed base64 content.');
  if(bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw new HttpError('Invalid PNG signature.');
 }else{
  if(input.contentBase64!==undefined||typeof input.text!=='string'||!input.text.trim())throw new HttpError('Expected text content.');bytes=Buffer.from(input.text);
 }
 if(bytes.length>APP_ITEM_LIMIT)throw new HttpError('Exports are limited to 25 MB.',413);
 const id=createHash('sha256').update(source.app+'\0'+input.idempotencyKey).digest('hex');
 const digest=createHash('sha256').update(bytes).update(JSON.stringify({filename,title,kind,mimeType,source})).digest('hex');
 // Export timestamps may vary on resend; content identity is the stable contract.
 const contentHash=createHash('sha256').update(mimeType==='text/markdown'?bytes.toString('utf8').replace(/^> Exported from Codeviz:.*(?:\r?\n|$)/gm,''):bytes).digest('hex');
 const dateString=value=>typeof value==='string'&&value.length<=64&&Number.isFinite(Date.parse(value))?value:undefined;
 const documentMetadata={createdAt:dateString(input.documentMetadata?.createdAt),modifiedAt:dateString(input.documentMetadata?.modifiedAt)};
 return {eventDate:input.eventDate,documentMetadata,exportedAt:dateString(input.exportedAt),id,digest,contentHash,title,filename,kind,mimeType,bytes,source:provenance,idempotencyKey:input.idempotencyKey};
}
