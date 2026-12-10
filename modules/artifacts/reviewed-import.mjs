import {writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {randomUUID,createHash} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';
// Public composition adapter: review owns drafts; ArtifactStore owns committed sources.
export async function saveReviewedImport(store,{importId,title,text,attachments}){
 if(!/^[0-9a-f-]{36}$/.test(importId)||typeof text!=='string'||!text.trim()||Buffer.byteLength(text)>2*1024*1024||!Array.isArray(attachments)||attachments.length>22)throw new HttpError('Invalid reviewed import.');
 const prior=(await store.all({includeInbox:true})).find(a=>a.source.importReviewId===importId);if(prior)return prior;
 const saved=[];try{for(const file of attachments){if(!Buffer.isBuffer(file.bytes)||!file.bytes.length||file.bytes.length>128*1024*1024||typeof file.filename!=='string'||!['application/pdf','application/json','image/png','image/jpeg','image/webp','image/heic','image/heif','audio/wav','audio/mpeg','audio/mp4','audio/ogg','audio/webm'].includes(file.mimeType))throw new HttpError('Invalid reviewed source attachment.');
 const key=randomUUID();await writeFile(join(store.directory,'objects',key),file.bytes,{flag:'wx',mode:0o600});saved.push({key,filename:file.filename,mimeType:file.mimeType,size:file.bytes.length,sha256:createHash('sha256').update(file.bytes).digest('hex'),reviewEvidence:true});}
 return await store.put(Readable.from([Buffer.from(text)]),{title:title||undefined,autoTitle:!title,autoSummary:true,nodeIds:[]},{filename:'reviewed-text.txt',mimeType:'text/plain',source:{type:'upload',captureMethod:'reviewed-import',importReviewId:importId,attachments:saved,coverage:'User-reviewed OCR or transcript. Original media and raw extraction are attached; uncertain readings may remain.'}});
 }catch(e){await Promise.all(saved.map(f=>unlink(join(store.directory,'objects',f.key)).catch(()=>{})));throw e;}
}
