import {syncAgentSummaries} from './agent-summaries.mjs';
import {repairCapture} from './repair-capture.mjs';
import {canRecover} from './capture-recovery.mjs';
import {reviseText,validateText} from './text-content.mjs';
import {objectFile} from './object-file.mjs';
import {rednotePostIdentity} from './source-date.mjs';
import {copyRecord,purgeRecord} from './record-transfer.mjs';
import {saveCapturedAttachments,removeCapturedAttachments} from './captured-attachments.mjs';
import {addSupplement,removeSupplement} from './supplements.mjs';
import {createNote,readNote,writeNote,titleNote} from './note-content.mjs';
import {suggestionJobs} from './suggestion-jobs.mjs';
import {eventDate,needsInitialDate} from './event-date.mjs';
import {readFile,writeFile,mkdir,rename,unlink} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {HttpError} from '../../lib/http.mjs';
import {captureFailure} from '../../lib/capture-errors.mjs';
import {captureArtifactUrl} from './capture.mjs';
import {artifactContext} from './context.mjs';
import {metadata,validateArtifactIndex} from './records.mjs';
export {metadata} from './records.mjs';

const evidenceKey=item=>JSON.stringify([item.sha256,item.contentKey,(item.source.attachments||[]).map(a=>a.key)]);
export const FILE_LIMIT=256*1024*1024;

function threadInfo(result){
 if(result.commentCount)return {commentCount:result.commentCount,...(result.threadSize?{threadSize:result.threadSize}:{})};
 if(result.threadSize)return {threadSize:result.threadSize};
 if(result.threadExpected)return {threadExpected:result.threadExpected};
 return {};
}

export class ArtifactStore {
  constructor(directory,{capture=captureArtifactUrl,titles=null,makePdf=null,recover=null,suggestLinks=null}={}){this.directory=directory;this.capture=capture;this.titles=titles;this.makePdf=makePdf;this.recover=recover;this.pdfJobs=new Set();this.dateJobs=new Set();this.queue=Promise.resolve();this.jobs=new Set();this.activeJobs=new Set();this.data=null;this.suggestionTasks=suggestionJobs({suggest:suggestLinks,get:id=>this.get(id),commit:change=>this.commit(change),objectPath:id=>this.objectPath(id),jobs:this.jobs});this.suggestLinks=suggestLinks;}
  has(id){return !!this.data?.artifacts[id];}
  async inspect(id){await this.queue;return structuredClone(this.data.artifacts[id]);}
  copyFrom(source,id,transform){return copyRecord(source,this,id,transform);}
  purge(id){return purgeRecord(this,id);}
  async init({resume=true}={}){
    await mkdir(join(this.directory,'objects'),{recursive:true});
    try{this.data=JSON.parse(await readFile(join(this.directory,'index.json'),'utf8'));}
    catch(e){if(e.code!=='ENOENT')throw e;this.data={schema:1,revision:0,artifacts:{}};await this.persist(this.data);}
    validateArtifactIndex(this.data);
    if(!resume)return this;
    let patched=syncAgentSummaries(this.data.artifacts)>0;
    // Retry failures from the former 20 MiB cap once, without blocking startup on models.
    for(const item of Object.values(this.data.artifacts))if(this.titles&&!item.deletedAt&&!item.source.calibre&&item.mimeType==='application/pdf'&&item.size<=FILE_LIMIT&&item.summaryGeneration?.reason==='pdf-too-large'&&!item.pdfExtractionRecoveryVersion){
      item.pdfExtractionRecoveryVersion=1;item.summaryGeneration={status:'pending'};
      if(item.titleGeneration?.method!=='manual')item.titleGeneration={status:'pending',method:'source'};
      if(this.suggestLinks&&!item.topicSuggestions?.suggestions?.length)item.topicSuggestions={status:'pending'};
      patched=true;
    }
    const pending=Object.values(this.data.artifacts).filter(item=>item.titleGeneration?.status==='pending'||item.summaryGeneration?.status==='pending');
    for(const item of pending)if(!item.summaryGeneration){item.summaryGeneration={status:'pending'};patched=true;}
    if(patched)await this.persist(this.data);
    // Resume pending summaries only. A missing or coarse date is never a startup job.
    for(const item of pending)this.scheduleTitle(item);
    for(const item of Object.values(this.data.artifacts))if(item.pdf?.status==='pending'&&this.makePdf)this.schedulePdf(item);
    for(const item of Object.values(this.data.artifacts))if(item.topicSuggestions?.status==='pending')this.suggestionTasks.schedule(item);
    return this;
  }
  async persist(data){
    const temp=join(this.directory,randomUUID()+'.tmp');
    await writeFile(temp,JSON.stringify(data,null,2)+'\n',{mode:0o600});
    await rename(temp,join(this.directory,'index.json'));
  }
  processing(item){return [...(this.activeJobs.has(item.id)||item.summaryGeneration?.status==='pending'||item.titleGeneration?.status==='pending'?['summary']:[]),...(this.dateJobs.has(item.id)?['date']:[]),...(this.suggestionTasks.isPending(item.id)||item.topicSuggestions?.status==='pending'?['topics']:[])];}
  present(item){const processing=this.processing(item);return {...structuredClone(item),...(processing.length?{processing}:{})};}
  async agentArtifacts(){
    await this.queue;
    return Object.values(this.data.artifacts).filter(a=>!a.deletedAt&&a.inboxState!=='pending')
      .map(a=>({id:a.id,name:a.title||a.filename})).reverse();
  }
  async all({deleted=false,includeInbox=false}={}){await this.queue;return structuredClone(Object.values(this.data.artifacts).filter(item=>!!item.deletedAt===deleted&&(deleted||includeInbox||item.inboxState!=='pending')).sort((a,b)=>(b.textEditedAt||b.createdAt).localeCompare(a.textEditedAt||a.createdAt)).map(item=>this.present(item)));}
  async get(id){await this.queue;const item=this.data.artifacts[id];if(!item||item.deletedAt)throw new HttpError('Artifact not found.',404);return this.present(item);}
  remove(id){return this.commit(items=>{const item=items[id];if(!item)throw new HttpError('Artifact not found.',404);item.deletedAt??=new Date().toISOString();return item;});}
  async restore(id){const item=await this.commit(items=>{const item=items[id];if(!item)throw new HttpError('Artifact not found.',404);delete item.deletedAt;return item;});if(item.titleGeneration?.status==='pending'||item.summaryGeneration?.status==='pending')this.scheduleTitle(item);if(item.pdf?.status==='pending'&&this.makePdf)this.schedulePdf(item);return item;}
  keepInbox(id){return this.commit(items=>{const item=items[id];if(!item||item.deletedAt)throw new HttpError('Pending artifact is unavailable.',404);if(item.inboxState==='pending'){item.inboxState='kept';item.keptAt=new Date().toISOString();}return item;});}
  discardInbox(id){return this.commit(items=>{const item=items[id];if(!item)throw new HttpError('Artifact not found.',404);if(item.inboxState==='pending'){item.deletedAt??=new Date().toISOString();item.inboxState='discarded';}return item;});}
  async migrateInbox(receipts){
    await this.queue;
    const eligible=receipts.filter(r=>r.status==='review'&&r.artifactId&&r.intakeId).filter(r=>{const a=this.data.artifacts[r.artifactId];return a&&!a.deletedAt&&!a.inboxState&&a.source.intakeIds?.includes(r.intakeId)&&a.createdAt>=r.at&&!a.nodeIds.length;});
    if(!eligible.length)return;
    await this.commit(items=>{for(const r of eligible){const a=items[r.artifactId];if(!a.inboxState&&!a.deletedAt&&!a.nodeIds.length)a.inboxState='pending';}return null;});
  }
  objectPath(id){if(!/^[0-9a-f-]{36}$/.test(id))throw new HttpError('Invalid artifact ID.',404);return objectFile(this.directory,this.data?.artifacts[id]?.contentKey||id,this.data?.artifacts[id]?.mimeType);}
  commit(change){
    const operation=this.queue.then(async()=>{const next=structuredClone(this.data),item=change(next.artifacts);syncAgentSummaries(next.artifacts,this.data.artifacts);next.revision++;await this.persist(next);this.data=next;return structuredClone(item);});
    this.queue=operation.catch(()=>{});return operation;
  }
  scheduleTitle(item){
    if(item.deletedAt||item.source?.note)return;
    if(this.activeJobs.has(item.id))return;this.activeJobs.add(item.id);
    const job=Promise.resolve().then(async()=>{
      const includeDate=needsInitialDate(item);
      let generated;
      try{generated=this.titles?await this.titles.generate(item,this.objectPath(item.id),{includeDate}):{title:item.title,titleGeneration:{status:'fallback',method:'source',reason:'not-configured'},summaryGeneration:{status:'error',reason:'not-configured'}};}
      catch(error){
        const stopped=error?.code==='agent-stopped';
        if(stopped&&item.summaryGeneration?.status!=='pending'&&item.titleGeneration?.status!=='pending')return;
        const reason=stopped?'stopped':'provider-unavailable';
        generated={title:item.title,titleGeneration:{status:'fallback',method:'source',reason},summaryGeneration:{status:'error',reason}};
      }
      await this.commit(items=>{
        const current=items[item.id];
        if(!current||current.deletedAt||evidenceKey(current)!==evidenceKey(item))return current;
        if(current?.titleGeneration?.status==='pending'&&current.title===item.title){current.title=generated.title;current.titleGeneration=generated.titleGeneration;}
        if(current?.summaryGeneration?.status==='pending'){
          if(generated.summary!==undefined){
            current.summary=generated.summary;
            if(generated.shortSummary)current.shortSummary=generated.shortSummary;
            else delete current.shortSummary;
          }
          current.summaryGeneration=generated.summaryGeneration||{status:'unavailable',reason:'no-summary-returned'};
        }
        if(includeDate&&!current.eventDate&&!current.eventDateManual&&generated.summaryGeneration?.reason!=='stopped'){if(generated.eventDate!==undefined)current.eventDate=generated.eventDate;current.eventDateGeneration={status:generated.eventDate===undefined?'failed':'ready',model:generated.summaryGeneration?.model,researchVersion:this.titles?.dateResearchVersion||0};}
        if(current)current.updatedAt=new Date().toISOString();
        return current;
      });
    }).catch(()=>{}).finally(()=>{this.jobs.delete(job);this.activeJobs.delete(item.id);const current=this.data.artifacts[item.id];if(current&&!current.deletedAt&&current.summaryGeneration?.status==='pending'&&evidenceKey(current)!==evidenceKey(item))this.scheduleTitle(current);});
    this.jobs.add(job);
  }
  isBusy(){return this.jobs.size>0;}
  async settled(){while(this.jobs.size)await Promise.allSettled([...this.jobs]);}
  async put(stream,input,{mimeType='application/octet-stream',filename='artifact',source={type:'upload'},limit=FILE_LIMIT,stageInbox=false,sourceEventDate,attachments=[]}={}){
    if(source.type==='upload'&&!/^audio\//.test(mimeType)&&/\.(mp3|wav|m4a|flac|aac|ogg|opus|aiff?|caf|amr)$/i.test(filename))mimeType='audio/'+filename.split('.').pop().toLowerCase();
    if(/^video\//.test(mimeType)||(!/^audio\//.test(mimeType)&&/\.(?:mp4|mov|mkv|webm|avi)$/i.test(filename))||(source.type!=='upload'&&/^audio\//.test(mimeType))){if(stream.method)stream.resume();else stream.destroy?.();throw new HttpError('Add videos as supplemental files. For audio, upload a local file.',415);}
    const fields=metadata(input,String(filename).slice(0,300)),id=randomUUID(),path=this.objectPath(id),temp=path+'.tmp';
    let captured=[];let size=0;const hash=createHash('sha256');
    const count=new Transform({transform(chunk,encoding,callback){size+=chunk.length;if(size>limit)return callback(new HttpError(`Artifact exceeds the ${Math.floor(limit/1024/1024)} MB capture limit.`,413));hash.update(chunk);callback(null,chunk);}});
    try{
      await pipeline(stream,count,createWriteStream(temp,{flags:'wx',mode:0o600}));
      await rename(temp,path);
      captured=await saveCapturedAttachments(this.directory,attachments);if(captured.length)source={...source,attachments:[...(source.attachments||[]),...captured]};
      const now=new Date().toISOString(),item={id,...fields,filename:String(filename).slice(0,300),mimeType:String(mimeType).split(';')[0].toLowerCase(),size,sha256:hash.digest('hex'),source,createdAt:now,updatedAt:now};
      if(sourceEventDate!==undefined)try{const date=eventDate(sourceEventDate);if(date)item.eventDate={...date,method:'source',estimated:false};}catch{}
      if(this.recover&&canRecover(item)){
        try{item.source={...source,readingPlan:await this.recover(await readFile(path,'utf8'))};}
        catch{item.source={...source,readingPlan:{status:'unavailable'}};}
      }
      if(stageInbox)item.inboxState='pending';
      const automatic=input.autoTitle===true&&!input.title?.trim();
      if(automatic){item.title=(await artifactContext(item,path)).fallback;item.titleGeneration={status:'pending',method:'source'};}
      const enrich=automatic||input.autoSummary===true||(!!this.titles&&input.autoSummary!==false);
      if(!automatic&&input.title)item.titleGeneration={status:'ready',method:'manual'};
      if(enrich)item.summaryGeneration={status:'pending'};
      if(this.makePdf&&mimeType==='text/html'&&source.type==='url')item.pdf={status:'pending'};
      if(this.suggestLinks&&input.autoSuggestTopics!==false)item.topicSuggestions={status:'pending'};
      const saved=await this.commit(items=>{items[id]=item;return item;});
      if(enrich)this.scheduleTitle(item);
      if(item.topicSuggestions)this.suggestionTasks.schedule(saved);
      if(item.pdf?.status==='pending')this.schedulePdf(saved);
      return saved;
    }catch(e){await removeCapturedAttachments(this.directory,captured);await unlink(temp).catch(()=>{});await unlink(path).catch(()=>{});throw e;}
  }
  addSupplement(id,stream,input,options){return addSupplement(this,id,stream,input,undefined,options);}
  removeSupplement(id,key){return removeSupplement(this,id,key);}
  createNote(input){return createNote(this,input);}
  readNote(id,version){return readNote(this,id,version);}
  writeNote(id,input){return writeNote(this,id,input);}
  titleNote(id,input){return titleNote(this,id,input);}
  reviseText(id,input){return reviseText(this,id,input);}
  async text(input){
    validateText(input.text);
    if(input.format==='markdown'){
      const own=input.authoredByUser===true;
      return this.put(Readable.from([Buffer.from(input.text)]),{...input,kind:'note'},{
        mimeType:'text/markdown',filename:'note.md',source:{type:'text',format:'markdown',editableText:true},
        ...(own?{sourceEventDate:new Date().toISOString()}:{})
      });
    }
    metadata(input,'Untitled note');
    return this.put(Readable.from([Buffer.from(input.text)]),{...input,kind:input.kind||'note'},{mimeType:'text/plain',filename:'note.txt',source:{type:'text'}});
  }
  async findByUrl(input){
    const key=value=>{try{const u=new URL(value);u.hash='';return u.href;}catch{return null;}};
    const target=key(input);if(!target)return null;
    return (await this.all()).find(item=>key(item.source.originalUrl)===target)||null;
  }
  async url(input,{intakeId,stageInbox=false,readerOnly=false}={}){
    if(intakeId!==undefined){if(typeof intakeId!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(intakeId))throw new HttpError('Invalid intake ID.');await this.queue;const prior=Object.values(this.data.artifacts).find(a=>a.source.intakeIds?.includes(intakeId));if(prior){if((prior.source.intakeUrls?.[intakeId]||prior.source.originalUrl)!==input.url)throw new HttpError('Intake ID was reused for another URL.');return structuredClone(prior);}}
    if(typeof input.url!=='string'||input.url.length>8192)throw new HttpError('Enter a valid URL.');
    metadata(input,'Captured URL');
    if(input.autoTitle===true){
      const key=value=>{try{const url=new URL(value);url.hash='';const post=['x.com','www.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(url.hostname)&&url.pathname.match(/\/(?:[^/]+\/status|i\/web\/status)\/(\d+)/);return post?'x-post:'+post[1]:url.href;}catch{return value;}};
      const existing=(await this.all({includeInbox:true})).find(item=>item.source.type==='url'&&key(item.source.originalUrl)===key(input.url));
      if(existing){
        const retry=(existing.titleGeneration?.status==='fallback'||!existing.summaryGeneration||existing.summaryGeneration.status==='error')&&!!this.titles;
        const linked=await this.commit(items=>{
          const item=items[existing.id];
          if(!stageInbox&&item.inboxState==='pending'){item.inboxState='kept';item.keptAt=new Date().toISOString();}
          if(intakeId){item.source.intakeIds=[...new Set([...(item.source.intakeIds||[]),intakeId])];item.source.intakeUrls={...item.source.intakeUrls,[intakeId]:input.url};}
          Object.assign(item,metadata({...item,nodeIds:[...new Set([...item.nodeIds,...(input.nodeIds||[])])],tags:[...new Set([...item.tags,...(input.tags||[])])]}));
          if(retry){if(item.titleGeneration?.status==='fallback')item.titleGeneration={status:'pending',method:'source'};item.summaryGeneration={status:'pending'};}
          item.updatedAt=new Date().toISOString();return item;
        });
        if(retry&&linked.summaryGeneration?.status==='pending')this.scheduleTitle(linked);
        return linked;
      }
    }
    let result;try{result=await this.capture(input.url,{readerOnly});}catch(e){throw captureFailure(e);}
    return this.put(result.stream,{...input,...(!input.kind&&result.captureMethod?{kind:['x-oembed','x-api'].includes(result.captureMethod)?'online post':result.captureMethod==='youtube'?'video reference':'document'}:{})},{mimeType:result.mimeType,filename:result.filename,source:{type:'url',originalUrl:result.originalUrl,finalUrl:result.finalUrl,...threadInfo(result),...(intakeId?{intakeIds:[intakeId],intakeUrls:{[intakeId]:input.url}}:{}),...(result.captureMethod?{captureMethod:result.captureMethod}:{}),...(result.sourceMetadata?{documentMetadata:result.sourceMetadata}:{}),...(result.coverage?{coverage:result.coverage}:{})},limit:100*1024*1024,stageInbox,attachments:result.attachments});
  }
  repairCapture(id){
    const job=repairCapture(this,id);
    this.jobs.add(job);job.finally(()=>this.jobs.delete(job)).catch(()=>{});return job;
  }
  async createPdf(id){
    const item=await this.get(id);if(item.mimeType==='application/pdf'||item.pdf?.status==='ready')return item;
    if(!this.makePdf)throw new HttpError('PDF capture is unavailable.',503);
    if(item.mimeType!=='text/html'||item.source.type!=='url')throw new HttpError('Reading PDFs require a saved article URL.');
    const pending=await this.commit(items=>{const current=items[id];if(current.pdf?.status!=='ready')current.pdf={status:'pending'};return current;});
    if(pending.pdf.status==='pending')this.schedulePdf(pending);return pending;
  }
  schedulePdf(item){
    if(item.deletedAt||item.source?.note)return;
    if(this.pdfJobs.has(item.id))return;this.pdfJobs.add(item.id);
    const job=Promise.resolve().then(async()=>{let path;
      try{const result=await this.makePdf(item,this.objectPath(item.id)),bytes=result.bytes;if(!Buffer.isBuffer(bytes)||bytes.length>40*1024*1024||bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Invalid reading PDF.');
        const key=randomUUID();path=join(this.directory,'objects',key);await writeFile(path,bytes,{mode:0o600,flag:'wx'});
        const {bytes:_,...info}=result;await this.commit(items=>{const current=items[item.id];if(current.sha256!==item.sha256)throw Error('Source changed during PDF capture; retry.');current.pdf={...info,status:'ready',key,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),createdAt:new Date().toISOString()};return current;});
      }catch(error){if(path)await unlink(path).catch(()=>{});await this.commit(items=>{items[item.id].pdf={status:'error',reason:String(error.message).slice(0,240)};return items[item.id];});}
    }).finally(()=>{this.pdfJobs.delete(item.id);this.jobs.delete(job);});this.jobs.add(job);
  }
  refetchX(id){return this.refetch(id,{requireX:true});}
  refetch(id,options={}){
    const job=this.refetchSource(id,options);this.jobs.add(job);job.finally(()=>this.jobs.delete(job)).catch(()=>{});return job;
  }
  async refetchSource(id,{requireX=false,thread=false}={}){
    const original=await this.get(id);
    if(original.source?.note||!/^https?:\/\//i.test(original.source?.originalUrl||''))throw new HttpError('This artifact has no source URL to refetch.');
    const savedThreadSize=(thread||original.source.commentCount)?original.source.threadSize:undefined;
    thread=thread||!!original.source.threadSize||!!original.source.commentCount;
    if((thread||requireX)&&!['x-oembed','x-api'].includes(original.source.captureMethod))throw new HttpError('This action supports saved X posts only.');
    if(this.activeJobs.has(id)||this.dateJobs.has(id)||this.pdfJobs.has(id))throw new HttpError('Wait for current analysis or PDF capture to finish.',409);
    let result;try{result=await this.capture(original.source.originalUrl,{thread,savedThreadSize,readerOnly:original.source.captureMethod==='provider-plugin'});}catch(error){throw captureFailure(error);}
    if(original.source.commentCount&&!(result.commentCount>=original.source.commentCount)){result.stream.destroy();throw new HttpError('Fewer replies available. Saved copy unchanged.',409);}
    if(thread&&(original.source.threadSize||!result.commentCount)&&!(result.threadSize>=(original.source.threadSize||2))){result.stream.destroy();throw new HttpError('Could not verify the full thread. Saved copy unchanged.',409);}
    if((requireX||original.source.captureMethod==='x-api')&&result.captureMethod!=='x-api'){result.stream.destroy();throw new HttpError('Configure X_BEARER_TOKEN before fetching full content.');}
    const chunks=[];let size=0;for await(const chunk of result.stream){const bytes=Buffer.from(chunk);size+=bytes.length;if(size>100*1024*1024)throw new HttpError('Source response too large.');chunks.push(bytes);}
    if(!size)throw new HttpError('Source returned empty content. Previous capture retained.');
    const body=Buffer.concat(chunks),contentKey=randomUUID(),path=join(this.directory,'objects',contentKey);
    await writeFile(path,body,{flag:'wx',mode:0o600});
    let readingPlan;
    if(this.recover&&canRecover({mimeType:result.mimeType,size,source:{type:'url',captureMethod:result.captureMethod}})){
      try{readingPlan=await this.recover(body.toString('utf8'));}catch{readingPlan={status:'unavailable'};}
    }
    let captured=[],item;try{captured=await saveCapturedAttachments(this.directory,result.attachments);item=await this.commit(items=>{const current=items[id];if(!current||current.deletedAt||(current.contentKey||id)!==(original.contentKey||id)||current.sha256!==original.sha256||this.activeJobs.has(id)||this.dateJobs.has(id)||this.pdfJobs.has(id))throw new HttpError('Artifact changed; retry.',409);
      current.contentHistory=[...(current.contentHistory||[]),{key:current.contentKey||id,size:current.size,sha256:current.sha256,source:current.source,mimeType:current.mimeType,filename:current.filename,pdf:current.pdf}];
      const source={...current.source};
      delete source.threadExpected;
      Object.assign(current,{contentKey,size,sha256:createHash('sha256').update(body).digest('hex'),mimeType:result.mimeType,filename:result.filename,source:{...source,readingPlan,type:'url',finalUrl:result.finalUrl||original.source.originalUrl,captureMethod:result.captureMethod,documentMetadata:result.sourceMetadata,coverage:result.coverage,...threadInfo(result),refetchedAt:new Date().toISOString()},summaryGeneration:{status:'pending'},updatedAt:new Date().toISOString()});
      current.source.attachments=[...(current.source.attachments||[]).filter(a=>a.supplemental||a.calibreEdition),...captured];delete current.pdf;delete current.summary;
      if(this.makePdf&&current.mimeType==='text/html')current.pdf={status:'pending'};
      if(!current.eventDateManual&&current.eventDate?.method!=='manual'){delete current.eventDate;current.eventDateGeneration={status:'pending'};}
      return current;
    });}catch(error){await removeCapturedAttachments(this.directory,captured);await unlink(path).catch(()=>{});throw error;}
    if(item.pdf?.status==='pending')this.schedulePdf(item);
    this.scheduleTitle(item);return item;
  }
  estimateDate(id){
    const job=this.estimateSourceDate(id);this.jobs.add(job);job.finally(()=>this.jobs.delete(job)).catch(()=>{});return job;
  }
  async estimateSourceDate(id){
    const original=await this.get(id);
    if(original.eventDate)throw new HttpError('This artifact already has an event date.',409);
    if(this.dateJobs.has(id))throw new HttpError('Date estimation is already running.',409);
    if(!this.titles?.estimateDate)throw new HttpError('Date estimation requires a configured model provider.',503);
    this.dateJobs.add(id);
    try{
      const post=rednotePostIdentity(original.source?.originalUrl);
      const relatedCaptures=post?(await this.all()).filter(a=>a.id!==id&&rednotePostIdentity(a.source?.originalUrl)===post).slice(0,3).map(item=>({item,path:this.objectPath(item.id)})):[];
      const found=await this.titles.estimateDate(original,this.objectPath(id),{relatedCaptures});
      const date=found?{...eventDate(found),...(found.sourceUrl?{sourceUrl:found.sourceUrl}:{}),method:found.method||'llm'}:null;
      return await this.commit(items=>{
        const current=items[id];if(relatedCaptures.some(({item})=>!items[item.id]||items[item.id].deletedAt||evidenceKey(items[item.id])!==evidenceKey(item)))throw new HttpError('Source evidence changed during estimation; retry.',409);if(!current||current.deletedAt||current.sha256!==original.sha256||(current.contentKey||id)!==(original.contentKey||id)||current.eventDate?.method==='manual'||current.eventDateManual!==original.eventDateManual)throw new HttpError('Artifact changed during estimation; retry.',409);
        if(current.eventDate)return current;
        if(date){current.eventDate=date;current.eventDateManual=false;}
        current.eventDateGeneration={status:'ready',found:!!date,generatedAt:new Date().toISOString(),researchVersion:this.titles.dateResearchVersion||0};
        current.updatedAt=new Date().toISOString();return current;
      });
    }finally{this.dateJobs.delete(id);}
  }
  async analyze(id){
    const current=await this.get(id);if(this.activeJobs.has(id))return current;
    const retryTopics=!!this.suggestLinks&&(!current.topicSuggestions?.suggestions?.length||current.topicSuggestions?.status==='error');
    const item=await this.commit(items=>{const record=items[id];record.summaryGeneration={status:'pending'};if(record.titleGeneration?.method!=='manual')record.titleGeneration={status:'pending',method:'source'};if(retryTopics)record.topicSuggestions={status:'pending'};return record;});
    this.scheduleTitle(item);if(retryTopics)this.suggestionTasks.schedule(item);return item;
  }
  update(id,input){return this.commit(items=>{const item=items[id];if(!item||item.deletedAt)throw new HttpError('Artifact not found.',404);if(input.addNodeIds!==undefined||input.removeNodeIds!==undefined){const add=metadata({nodeIds:input.addNodeIds||[]}).nodeIds,remove=new Set(metadata({nodeIds:input.removeNodeIds||[]}).nodeIds);input={...input,nodeIds:[...new Set([...item.nodeIds,...add])].filter(id=>!remove.has(id))};}const renamed=input.title!==undefined&&input.title!==item.title;Object.assign(item,metadata({...item,...input}));if(input.eventDate!==undefined){item.eventDate=eventDate(input.eventDate,{manual:true});item.eventDateManual=true;}if(input.summary!==undefined){if(typeof input.summary!=='string'||input.summary.length>20000)throw new HttpError('Use a summary of at most 20000 characters.');if(input.summary!==item.summary)delete item.shortSummary;item.summary=input.summary;item.summaryGeneration={status:'ready',method:'manual',basis:'edited'};}if(renamed)item.titleGeneration={status:'ready',method:'manual'};item.updatedAt=new Date().toISOString();return item;});}
}
