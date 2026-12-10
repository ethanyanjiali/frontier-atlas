import {cleanupText,importText} from './cleanup.mjs';
import {mkdir,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';
import {normalizeImage,extractionImage,combinePdf,audioMime} from './media.mjs';
import {uploadLimit} from './limits.mjs';
const sourcePath=f=>f.id+(f.kind==='image'?(f.compact?'.jpg':'.png'):'');
const idPattern=/^[0-9a-f-]{36}$/;
export function validateGlossary(entries){
 if(!Array.isArray(entries)||entries.length>500)throw new HttpError('Use up to 500 glossary terms.');
 return entries.map(e=>{if(!e||typeof e.term!=='string'||!e.term.trim()||e.term.length>100||typeof e.aliases!=='string'||e.aliases.length>300||typeof e.meaning!=='string'||e.meaning.length>400)throw new HttpError('Each glossary entry needs a term, aliases and meaning within the field limits.');return {term:e.term.trim(),aliases:e.aliases.trim(),meaning:e.meaning.trim()};});
}
export class ImportReview {
 constructor({directory,extractImage,transcribe,correct,clean,generateTitle,saveArtifact,canWrite=async()=>true}){Object.assign(this,{directory,extractImage,transcribe,correct,clean,generateTitle,saveArtifact,canWrite});this.queue=Promise.resolve();this.jobs=new Map();this.pending=new Set();this.closed=false;}
 async init(){await mkdir(this.directory,{recursive:true});try{this.data=JSON.parse(await readFile(join(this.directory,'drafts.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;this.data={schema:1,glossary:[],drafts:{}};}if(this.data.schema!==1||!this.data.drafts)throw Error('Invalid import review store.');for(const d of Object.values(this.data.drafts))if(d.status==='working'){d.status='review';d.error='Processing was interrupted. Extract again to resume unfinished pages.';}await this.persist(this.data);return this;}
 async persist(data){const path=join(this.directory,randomUUID()+'.tmp');await writeFile(path,JSON.stringify(data),{mode:0o600});await rename(path,join(this.directory,'drafts.json'));}
 change(fn){const job=this.queue.then(async()=>{const next=structuredClone(this.data),result=fn(next);await this.persist(next);this.data=next;return structuredClone(result);});this.queue=job.catch(()=>{});return job;}
 async writable(){if(this.closed)throw new HttpError('Import review is closing.',503);if(!await this.canWrite())throw new HttpError('This graph is read-only.',423);}
 busy(){return this.jobs.size>0||this.pending.size>0;}
 track(operation){if(this.closed)return Promise.reject(new HttpError('Import review is closing.',503));const job=operation();this.pending.add(job);job.then(()=>this.pending.delete(job),()=>this.pending.delete(job));return job;}
 add(...args){return this.track(()=>this.#add(...args));}
 run(...args){return this.track(()=>this.#run(...args));}
 approve(...args){return this.track(()=>this.#approve(...args));}
 discard(...args){return this.track(()=>this.#discard(...args));}
 async list(){await this.queue;return {glossary:structuredClone(this.data.glossary),audioAvailable:await this.transcribe.available(),drafts:Object.values(this.data.drafts).filter(d=>!d.artifactId).map(({id,title,status,updatedAt})=>({id,title,status,updatedAt}))};}
 async get(id){await this.queue;if(!idPattern.test(id)||!this.data.drafts[id])throw new HttpError('Import draft not found.',404);return structuredClone(this.data.drafts[id]);}
 async mutable(id){await this.writable();const d=await this.get(id);if(this.jobs.has(id)||d.artifactId)throw new HttpError('This draft is processing or already saved.',409);return d;}
 async glossary(entries){await this.writable();const value=validateGlossary(entries);return this.change(s=>(s.glossary=value));}
 async create(){await this.writable();return this.change(s=>{const id=randomUUID();return s.drafts[id]={id,title:'',files:[],status:'review',updatedAt:new Date().toISOString()};});}
 async #add(id,bytes,name,mime){const d=await this.mutable(id);if(d.files.length>=20)throw new HttpError('Use up to 20 images per import.');const image=/^image\//.test(mime),limit=uploadLimit(mime);if(!bytes.length||bytes.length>limit.bytes)throw new HttpError(limit.message,413);
 if(d.files.length&&(d.files[0].kind!==(image?'image':'audio')||!image))throw new HttpError('Use images together, or one audio clip per import.');
 // Budget stored bytes, not the original camera upload. Full-resolution originals are temporary extraction evidence until approval.
 const fileId=randomUUID(),stored=image?await normalizeImage(bytes):bytes,type=image?'image/jpeg':audioMime(bytes);
 if(d.files.reduce((n,f)=>n+f.size,0)+stored.length>64*1024*1024)throw new HttpError('Compressed import exceeds 64 MB. Use fewer pages.',413);
 await writeFile(join(this.directory,fileId),bytes,{flag:'wx',mode:0o600});
 if(image)await writeFile(join(this.directory,fileId+'.jpg'),stored,{flag:'wx',mode:0o600});
 try{return await this.change(s=>{const current=s.drafts[id];if(!current||current.artifactId||this.jobs.has(id))throw new HttpError('Draft changed; retry the upload.',409);if(current.files.length>=20||current.files.reduce((n,f)=>n+f.size,0)+stored.length>64*1024*1024)throw new HttpError('Import size limit reached.',413);if(current.files.length&&(current.files[0].kind!==(image?'image':'audio')||!image))throw new HttpError('Use images together, or one audio clip per import.');delete current.cleanup;delete current.cleanedText;current.files.push({id:fileId,name:String(name||'Source').slice(0,200),kind:image?'image':'audio',mimeType:type,originalMimeType:image?mime:type,size:stored.length,inputSize:bytes.length,...(image?{compact:true,sourceMimeType:mime}:{}),rawText:'',text:'',changes:[]});current.updatedAt=new Date().toISOString();return current;});}catch(e){await rm(join(this.directory,fileId),{force:true});await rm(join(this.directory,fileId+'.jpg'),{force:true});throw e;}

 }
 async removeFile(id,fileId){await this.mutable(id);let removed;const result=await this.change(s=>{const d=s.drafts[id];if(!d||d.artifactId||this.jobs.has(id))throw new HttpError('Draft is processing or already saved.',409);removed=d.files.find(f=>f.id===fileId);if(!removed)throw new HttpError('Page not found.',404);d.files=d.files.filter(f=>f.id!==fileId);delete d.cleanup;delete d.cleanedText;d.error='';d.updatedAt=new Date().toISOString();return d;});this.pdfPreview=null;await Promise.all([...new Set([removed.id,sourcePath(removed)])].map(name=>rm(join(this.directory,name),{force:true})));return result;}
 async edit(id,input){await this.mutable(id);return this.change(s=>{const d=s.drafts[id];if(!d||d.artifactId||this.jobs.has(id))throw new HttpError('Draft is processing or already saved.',409);if(typeof input.title==='string'){if(input.title.length>200)throw new HttpError('Title is too long.');if(input.title!==d.title){d.titleSource='manual';delete d.titleError;}d.title=input.title;}
 if(input.reviewText!==undefined){if(typeof input.reviewText!=='string'||!input.reviewText.trim()||Buffer.byteLength(input.reviewText)>2*1024*1024)throw new HttpError('Enter combined text within 2 MB.');d.cleanedText={sourceText:importText(d),text:input.reviewText};delete d.cleanup;return d;}
 if(input.cleanupAction){if(input.cleanupAction==='discard'){delete d.cleanup;return d;}if(input.cleanupAction!=='apply'||!d.cleanup||d.cleanup.sourceText!==importText(d))throw new HttpError('Text changed. Run cleanup again.',409);d.cleanedText={sourceText:d.cleanup.sourceText,text:d.cleanup.text};delete d.cleanup;d.updatedAt=new Date().toISOString();return d;}
 if(input.order||input.fileId){delete d.cleanup;delete d.cleanedText;}
 if(input.order){if(!Array.isArray(input.order)||input.order.length!==d.files.length||new Set(input.order).size!==d.files.length||input.order.some(id=>!d.files.some(f=>f.id===id)))throw new HttpError('Invalid page order.');d.files=input.order.map(id=>d.files.find(f=>f.id===id));}
 if(input.fileId){const f=d.files.find(f=>f.id===input.fileId);if(!f||typeof input.text!=='string'||input.text.length>100000)throw new HttpError('Invalid reviewed text.');f.text=input.text;f.changes=(f.changes||[]).filter(c=>input.text.includes(c.before));}
 d.updatedAt=new Date().toISOString();return d;});}
 async #run(id,{mode='extract',fileId}={}){const d=await this.mutable(id);if(!['extract','correct','cleanup'].includes(mode))throw new HttpError('Invalid processing mode.');if(!d.files.length)throw new HttpError('Add source files first.');if(fileId&&!d.files.some(f=>f.id===fileId))throw new HttpError('Page not found.');
 if(mode==='cleanup'&&d.files.some(f=>!f.text.trim()))throw new HttpError('Extract text for all pages first.');

 const glossary=structuredClone(this.data.glossary);if(mode==='correct'&&!glossary.length)throw new HttpError('Add glossary terms first.');
 // Reserve synchronously before awaiting persistence so duplicate clicks cannot start two jobs.
 if(this.jobs.has(id))throw new HttpError('This draft is processing.',409);this.jobs.set(id,true);try{await this.change(s=>{s.drafts[id].status='working';s.drafts[id].error='';if(mode==='extract'){delete s.drafts[id].cleanup;delete s.drafts[id].cleanedText;}});}catch(e){this.jobs.delete(id);throw e;}
 const job=(async()=>{try{if(mode==='cleanup'){await this.change(s=>{s.drafts[id].progress='Cleaning combined document with glossary…';});const sourceText=importText(d),input=d.cleanedText?.sourceText===sourceText?d.cleanedText.text:sourceText;if(Buffer.byteLength(input)>240000)throw new HttpError('This document is too long for one cleanup pass.',413);const result=this.clean?await this.clean(input,glossary):cleanupText(input);await this.change(s=>{s.drafts[id].cleanup={sourceText,...result};});return;}for(const f of d.files){if(fileId&&f.id!==fileId)continue;if(mode==='extract'&&f.rawText&&!fileId)continue;
 await this.change(s=>{s.drafts[id].progress=(mode==='extract'?'Extracting ':'Checking glossary: ')+f.name;});
 if(mode==='correct'){const changes=await this.correct(f.text,glossary);await this.change(s=>{s.drafts[id].files.find(x=>x.id===f.id).changes=changes;});}
 else{const bytes=await readFile(join(this.directory,f.compact?f.id:sourcePath(f)));const extraction=f.compact?await extractionImage(bytes):{bytes,mimeType:f.mimeType};const result=f.kind==='image'?await this.extractImage(extraction.bytes,extraction.mimeType,glossary):await this.transcribe.extract(bytes,f.mimeType,f.name,glossary);if(!result.text?.trim()||result.text.length>100000)throw new HttpError('Extraction exceeds the page review limit or is empty.',422);
 await this.change(s=>{const current=s.drafts[id].files.find(x=>x.id===f.id);Object.assign(current,{rawText:result.text,text:result.text,segments:result.segments||[],provider:result.provider,model:result.model,changes:[],glossaryUsed:glossary});});}
 }}catch(e){await this.change(s=>{const operation=mode==='cleanup'?'Cleanup':'Extraction';const code=['provider-timeout','subscription-limit','codex-unavailable','codex-failed'].includes(e.code)?e.code:'provider-error';s.drafts[id].errorCode=code;s.drafts[id].errorOperation=mode;s.drafts[id].error=e instanceof HttpError?e.message:code==='provider-timeout'?operation+' timed out. Your draft is unchanged; retry this step.':code==='subscription-limit'?operation+' reached the provider usage limit. Your draft is saved; retry later.':code==='codex-unavailable'?operation+' could not start Codex. Check the provider in Settings.':operation+' failed with the model provider. Your draft and extracted pages are saved. Check provider sign-in, then retry.';});}finally{if(mode==='extract')await this.ensureTitle(id);await this.change(s=>{s.drafts[id].status='review';s.drafts[id].progress='';s.drafts[id].updatedAt=new Date().toISOString();});this.jobs.delete(id);}})();this.jobs.set(id,job);return this.get(id);
 }
 async previewPdf(id){const d=await this.get(id);if(!d.files.length||d.files.some(f=>f.kind!=='image')||d.artifactId)throw new HttpError('PDF preview requires an unsaved image import.',400);const key=d.files.map(f=>sourcePath(f)).join('|');if(this.pdfPreview?.key!==key){const promise=Promise.all(d.files.map(f=>readFile(join(this.directory,sourcePath(f))))).then(combinePdf);this.pdfPreview={key,promise};promise.catch(()=>{if(this.pdfPreview?.key===key)this.pdfPreview=null;});}return this.pdfPreview.promise;}
 async file(id,fileId,original=false){const d=await this.get(id),f=d.files.find(f=>f.id===fileId);if(!f)throw new HttpError('Source file not found.',404);return {bytes:await readFile(join(this.directory,original?f.id:sourcePath(f))),mimeType:original?f.originalMimeType:f.mimeType};}
 async #approve(id){await this.writable();const existing=await this.get(id);if(existing.artifactId)return {id:existing.artifactId};const d=await this.mutable(id);if(!d.files.length||d.files.some(f=>!f.text.trim()))throw new HttpError('Review or enter text for every source before saving.');if(this.jobs.has(id))throw new HttpError('This draft is processing.',409);this.jobs.set(id,true);
 try{const attachments=[];if(d.files[0].kind==='image')attachments.push({filename:'scanned-document.pdf',mimeType:'application/pdf',bytes:await combinePdf(await Promise.all(d.files.map(f=>readFile(join(this.directory,sourcePath(f))))))});
 for(const f of d.files.filter(f=>!f.compact))attachments.push({filename:f.name,mimeType:f.originalMimeType,bytes:await readFile(join(this.directory,f.id))});
 attachments.push({filename:'extraction-record.json',mimeType:'application/json',bytes:Buffer.from(JSON.stringify(d.files.map(({id,name,rawText,text,segments,provider,model,glossaryUsed,compact,inputSize,size})=>({id,name,rawText,text,segments,provider,model,glossaryUsed,compact,inputSize,size})),null,2))});
 if(d.cleanedText)attachments.push({filename:'cleanup-record.json',mimeType:'application/json',bytes:Buffer.from(JSON.stringify(d.cleanedText))});
 const artifact=await this.saveArtifact({importId:id,title:d.title,text:d.cleanedText?.sourceText===importText(d)?d.cleanedText.text:importText(d),attachments});await this.change(s=>{s.drafts[id].artifactId=artifact.id;});
 // The verified artifact now owns these images inside its PDF; avoid another permanent copy.
 await Promise.all(d.files.filter(f=>f.compact).flatMap(f=>[f.id,sourcePath(f)]).map(name=>rm(join(this.directory,name),{force:true}).catch(()=>{})));return artifact;
 }finally{this.jobs.delete(id);}}
 async ensureTitle(id){
  const d=await this.get(id),text=d.files.map(f=>f.rawText||'').filter(Boolean).join('\n\n');
  if(!this.generateTitle||d.title.trim()||d.titleSource==='manual'||!text.trim())return;
  try{
   await this.change(s=>{s.drafts[id].progress='Generating title…';delete s.drafts[id].titleError;});
   const title=await this.generateTitle(text);
   if(typeof title!=='string'||!title.trim()||title.length>200)throw Error('Invalid title');
   await this.change(s=>{const current=s.drafts[id];if(!current.title.trim()&&current.titleSource!=='manual'){current.title=title.trim();current.titleSource='generated';delete current.titleError;}});
  }catch{await this.change(s=>{s.drafts[id].titleError='Could not generate a title. Use Extract text to retry.';});}
 }
 async #discard(id){
  await this.mutable(id);if(this.jobs.has(id))throw new HttpError('Draft is processing.',409);this.jobs.set(id,true);
  try{
   const files=await this.change(s=>{const d=s.drafts[id];if(!d||d.artifactId)throw new HttpError('Draft changed or already saved.',409);delete s.drafts[id];return d.files;});
   this.pdfPreview=null;
   await Promise.all([...new Set(files.flatMap(f=>[f.id,...(f.kind==='image'?[sourcePath(f)]:[])]))].map(name=>rm(join(this.directory,name),{force:true})));
  }finally{this.jobs.delete(id);}
 }
 async close(){this.closed=true;await Promise.allSettled([...this.pending]);await Promise.allSettled([...this.jobs.values()].filter(x=>x?.then));await this.queue;}
}
