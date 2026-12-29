import {editPublishers} from './publishers.mjs';
export {publicSearch} from './discovery.mjs';
export {publicReader} from './public-research.mjs';
import {capacityError,splitEvidence,extractionPolicy,extractionSize,validateExtractionTokens} from './extraction.mjs';
export {preferencePath} from './preferences.mjs';
import {resumeGeneration} from './dream-resume.mjs';
import {changedExcerpt} from './investigation.mjs';
import {stagedBatch} from './staged.mjs';
import {VectorIndex} from './vector-index.mjs';
import {begin,record,report,insights} from './activity.mjs';
import {failureMessage,failureReason,skippedMessage,ResponseFailure} from './failures.mjs';
import {Preferences} from './preferences.mjs';
import {describeFlow,beginFlow,selectWork,pageSize,ageShares} from './flow.mjs';
import {DreamScheduler} from './scheduler.mjs';
import {HttpError} from '../../lib/http.mjs';
export {attributes} from './attributes.mjs';
import {guidance,permittedMemories} from './retrieval.mjs';
import {attributes,versionScope} from './attributes.mjs';
import {recallPage} from './recall.mjs';
import {Ledger} from './store.mjs';
import {active,eligible,manual,compact,review,hash,redact} from './claims.mjs';
import {restoreBase,previousDream} from './replay.mjs';
import {plan,extract,finish} from './dream.mjs';

const stale=()=>new HttpError('The project, evidence or provider changed. Preview again.',409);
// The host owns discovery and scoped reads. Only opaque references travel
// with a citation. File text never enters the cursor or embedding input.
async function investigationRows(report,identity,source,signal,previous,flow){
 const rows=[];
 for(const file of report.files){
  signal.throwIfAborted();
  const {targets,kind,...ref}=file;
  const options={range:{...identity,file:ref}};
  // Point only to an already recorded range if reopening fails.
  if(previous&&flow)flow.failedRange=rows.length;
  let row;
  try{[row]=(await source(options)).rows;}
  catch(error){
   if(error.code==='excerpt-changed')throw changedExcerpt(file);
   throw error;
  }
  if(row?.role!=='repository'||!row.text||row.text.length>1800||redact(row.text)!==row.text)throw stale();
  const text=row.text.trim();
  const entry={key:row.id+'@0',role:row.role,text,targets,kind,options,revision:hash(text)};
  if(previous&&hash(entry)!==hash(previous[rows.length])){
   const old=previous[rows.length];
   // A changed key, scope or target is an identity failure, never a retry.
   if(old.key===entry.key&&old.revision!==entry.revision&&
    hash({...entry,text:old.text,revision:old.revision})===hash(old))
    throw changedExcerpt(file);
   throw stale();
  }
  if(previous&&flow)delete flow.failedRange;
  rows.push(entry);
 }
 return rows;
}
// A provider may ignore cancellation. Detach its result without allowing
// it to resume the assessment or hold the project's writer open.
function interruptible(signal,perform){
 signal.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(signal.reason);
  signal.addEventListener('abort',abort,{once:true});
  Promise.resolve().then(()=>{signal.throwIfAborted();return perform();})
   .then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
 });
}
export class Memory {
 constructor(options){
  this.store=new Ledger(options);
  this.runTask=options.runTask||((_,run)=>run());
  this.lastDraft=new Map();
  if(options.preferenceDirectory)this.preferences=new Preferences(options);
  this.generation=options.generation;
  this.readPublic=options.readPublic;
  this.searchPublic=options.searchPublic;
  this.rankingModel=options.rankingModel;
  // A host supplies one stable, non-secret identity and a batched encoder.
  // Do not retain the host configuration or give the encoder ledger access.
  const encoder=options.embedding;
  if(encoder&&(typeof encoder.id!=='string'||!/^[a-zA-Z0-9._:-]{1,100}$/.test(encoder.id||'')||
     (encoder.id!=='keywords'&&typeof encoder.encode!=='function')))throw TypeError('Invalid embedding adapter.');
  this.embedding=encoder&&encoder.id!=='keywords'?{id:encoder.id,encode:encoder.encode.bind(encoder)}:{id:'keywords'};
  this.encoders=new Map([...(options.embeddingProviders||[]),encoder,{id:'keywords'}].filter(Boolean).map(a=>[a.id,a]));
  if(options.scheduleDirectory)this.index=new VectorIndex(options.scheduleDirectory);
  this.provider=options.provider;
  this.now=options.now||Date.now;
  if(options.scheduleDirectory)this.scheduler=new DreamScheduler({...options,directory:options.scheduleDirectory,memory:this});
  this.jobs=new Map();
  this.errors=new Map();
 }
 async compact(id,version,ids){
  const data=await this.store.read(id);
  if(data.version!==version||this.jobs.has(id)||data.pending||data.stage)throw stale();
  const selection=new Set(ids);
  const count=compact(data,selection);
  if(count){
   const changed=await this.store.change(id,version,d=>{compact(d,selection);});
   await this.index?.purge(changed);
  }
  return count;
 }
 async dream(id,source){
  const data=await this.store.read(id);
  const report=describeFlow(data,this.jobs.get(id),this.now());
  const draft=this.lastDraft.get(id);
  // Last-run drafts live in memory only and expire on the next revision.
  if(draft&&draft.version===data.version&&draft.id===report.latest?.id){
   for(const c of draft.claims)report.names[c.id]??=c;
   report.latest.overview=draft.overview;
   if(source&&draft.hints&&this.scheduler){
    const access=await this.scheduler.flow.fileAccess(source);
    if(access?.consult&&access.key===draft.hints.root&&access.provider===draft.hints.provider)
     report.latest.hintRows=draft.hints.rows;
    else delete draft.hints;
   }
  }else if(draft)this.lastDraft.delete(id);
  if(source&&this.scheduler&&report.latest&&!this.jobs.has(id)){
   const previous=previousDream(data,await this.scheduler.local.read(id),source);
   if(previous)report.rerun={id:previous.run.id,at:previous.run.at};
  }
  return report;
 }
 async summary(id){
  const result=report(await this.store.read(id),this.now());
  const schedule=await this.scheduler?.snapshot(id).catch(()=>null);
  return {...result,running:this.jobs.has(id),schedule};
 }
 async unshare({id,text,scope,confirm}){
  if(!this.preferences)throw new HttpError('Sharing unavailable.',409);
  await this.preferences.change({action:'unshare',id,text,scope,confirm});
 }
 async shared(){return this.preferences?.list()||[];}
 present(c){
  const designLabel=c.kind==='decision'?({planned:'Planned',reported:'Implementation reported',retired:'Retired'})[c.designState]||'Design intent':null;
  return {...c,versionScope:versionScope(c),...(designLabel?{designLabel}:{}),attributes:attributes(c,this.now())};
 }
 async view(id){
  const d=await this.store.read(id);
  const job=this.jobs.get(id);
  const latest=d.runs?.[0];
  // Early failed rebuilds did not persist the cause or source choices.
  // Offer a fresh preview without assuming permission to read native chat.
  const legacy=latest?.mode==='rebuild'&&latest.status==='failed'&&!latest.reason&&!d.lifecycle&&!d.last&&!d.revisions.length&&!d.stage;
  const retry=job?undefined:d.retry??d.stage?.retry??(legacy?{rebuild:true}:undefined);
  const interrupted=latest?.mode===d.lifecycle?.event&&['failed','canceled'].includes(d.lifecycle?.status);
  const error=this.errors.get(id)||(retry||interrupted?failureMessage(latest):undefined);
  const shared=await this.preferences?.list().catch(()=>null);
  const claims=active(d).map(c=>this.present(c));
  // Derive the same flags as the Agents overview without altering stored claims or recall.
  const reviewReasons=Object.fromEntries(claims.map(c=>[c.id,insights(c)]).filter(([,reason])=>reason));
  return {extractionTokens:await this.batchSetting(id,d),shared,hidden:d.hidden||[],version:d.version,claims,reviewReasons,history:d.revisions.map(({id,at,action,claims})=>({id,at,action,count:claims.length})).reverse(),
   pending:d.pending&&{id:d.pending.id,items:d.pending.items,at:d.pending.at},last:d.last,skippedMessage:skippedMessage(d.last?.skipped),
   lifecycle:d.lifecycle,staged:d.stage?.done||0,job:job&&{id:job.metrics.id,provider:job.metrics.provider,model:job.model,mode:job.metrics.mode,
    done:job.done,total:job.total,stopping:job.controller.signal.aborted},error,retry};
 }
 async recall(id,options){
  const d=await this.store.read(id);
  const shared=await this.preferences?.list().catch(()=>[])||[];
  return recallPage(d,shared,options);
 }
 async batchSetting(id,data){
  return (this.scheduler?await this.scheduler.local.read(id):data||await this.store.read(id)).extractionTokens??null;
 }
 async models(){
  const provider=await this.provider();
  if(!provider||provider==='debug-disabled')throw new HttpError('Configure an Atlas provider before updating memory.',422);
  const catalog=await this.generation?.models?.();
  if(catalog?.provider&&catalog.provider!==provider)throw stale();
  const models=(catalog?.models||[]).map(({id,label,efforts,contextWindow})=>({id,label:label||id,extraction:extractionPolicy(contextWindow),...(efforts?.length?{efforts}:{})}));
  return {provider,models,extraction:extractionPolicy(),...(catalog?.defaultEffort?{defaultEffort:catalog.defaultEffort}:{}),defaultModel:catalog?.defaultModel||'',...(this.embedding.encode?{embedding:this.embedding.id}:{})};
 }
 async target({model,provider:expected,extractionTokens}={},includePolicy=false){
  const {provider,models,defaultModel}=await this.models();
  if(expected&&expected!==provider)throw stale();
  if(model&&!(model===defaultModel&&!models.length)&&!models.some(m=>m.id===model))throw new HttpError('The memory model is unavailable. Choose a model and preview again.',409);
  const selected=model||defaultModel||undefined;
  return {provider,model:selected,
   ...(extractionTokens!==undefined?{extractionTokens:validateExtractionTokens(extractionTokens)}:{}),
   ...(includePolicy?{policy:models.find(m=>m.id===selected)?.extraction||extractionPolicy()}: {})};
 }
 async check(data,options,source,through){
  const {provider,model,policy}=await this.target(options,true);
  const requested=options.extractionTokens===undefined?await this.batchSetting(data.projectId,data):options.extractionTokens;
  // A tracked range is one publication. Only its Extraction node paginates.
  const target=options.range?undefined:extractionSize(policy,requested);
  const snapshot=await source({...options,through});
  return {...plan(data,snapshot,options,provider,model,this.embedding.id,target),extractionTokens:requested,through:snapshot.through};
 }
 progress(id){
  const job=this.jobs.get(id);
  return job?{done:job.done,total:job.total,stopping:job.controller.signal.aborted}:null;
 }
 async settled(id){await this.jobs.get(id)?.promise;}
 // Host events use the same evidence, checkpoints and policy as a manual
 // preview. Only the host supplies the trigger and a live authorization guard.
 async consolidate(id,{event,native,source,validate,target={}}){
  await validate();
  const original=await this.store.read(id);
  if(original.pending||this.jobs.has(id))throw stale();
  const saveSize=event==='import'&&target.extractionTokens!==undefined;
  if(saveSize){
   validateExtractionTokens(target.extractionTokens);
   if(this.scheduler){
    const local=await this.scheduler.local.read(id);
    await this.scheduler.local.change(id,local.version,d=>{d.extractionTokens=target.extractionTokens;});
   }
  }
  const data=await this.store.change(id,original.version,d=>{
   if(saveSize&&!this.scheduler)d.extractionTokens=target.extractionTokens;
   delete d.retry;
   d.lifecycle={event,status:'running',at:new Date(this.now()).toISOString()};
  });
  this.errors.delete(id);
  try{
   const work=await this.check(data,{native,...target},source);
   await validate();
   if(!work.preview.calls&&!work.preview.finalize){
    await this.store.change(id,data.version,d=>{
     d.lifecycle={event,status:work.preview.sources?'unchanged':'empty',coverage:work.preview.coverage,at:new Date(this.now()).toISOString()};
    });
    return;
   }
   await this.start(id,data,work,source,undefined,validate,event);
   await this.settled(id);
  }catch(error){
   await this.store.change(id,data.version,d=>{d.lifecycle.status='failed';}).catch(()=>{});
   throw error;
  }
 }
 async operate(id,input,source,guard,validate){
  if(input.range&&!guard)throw new HttpError('Unsupported memory request.',400);
  if(input.action==='cancel'){
   this.jobs.get(id)?.controller.abort();
   return this.view(id);
  }
  if(this.jobs.has(id))throw new HttpError('A memory update is in progress.',409);
  const data=await this.store.read(id);
  if(input.version!==data.version)throw stale();
  if(input.action==='dream-publishers'){
   await validate?.();
   await this.store.change(id,data.version,d=>editPublishers(d,input));
   return {saved:true};
  }
  if(this.preferences&&['share','unshare'].includes(input.action)){
   if(input.action==='share'&&!active(data).some(c=>c.kind==='preference'&&!c.conflict&&c.id===input.claim))throw stale();
   await this.preferences.change(input);
   return this.view(id);
  }
  if(input.action==='override'&&this.preferences){
   if(!(await this.preferences.list()).some(p=>p.id===input.id))throw stale();
   await this.store.change(id,data.version,d=>{
    const hidden=new Set(d.hidden||[]);
    if(input.hide===true)hidden.add(input.id);else hidden.delete(input.id);
    d.hidden=[...hidden];
   });
   return this.view(id);
  }
  if(input.action==='older-policy'){
   if(!ageShares.includes(input.percent))throw new HttpError('Choose a supported age percentile.',400);
   await validate?.();
   await this.store.change(id,data.version,d=>{d.olderPercent=input.percent;});
   return {saved:true};
  }
  if(input.action==='prior'){
   if(data.stage||data.pending)throw new HttpError('Finish or discard the earlier update before changing access.',409);
   const allowed=new Set(active(data).filter(eligible).map(c=>c.id));
   if(input.ids!==null&&(!Array.isArray(input.ids)||!input.ids.every(id=>allowed.has(id))))throw stale();
   const changed=await this.store.change(id,data.version,d=>{d.priorIds=input.ids===null?null:[...new Set(input.ids)];});
   await this.index?.purge(changed);
   return this.view(id);
  }
  if(input.action==='evidence'){
   const pending=data.pending;
   const item=pending?.items.find(c=>c.id===input.id)||active(data).find(c=>c.id===input.id);
   if(!item?.evidence.length||!(item.options||pending?.options))throw stale();
   const snapshots=new Map();
   const citations=[];
   for(const {key,revision,role,options,length,web,quote,verifiedAt} of item.evidence){
    if(role==='web'){
     citations.push({key:web.publisher,role,text:quote,url:web.url,basis:web.basis,reason:web.reason,verifiedAt});
     continue;
    }
    const scope=options||item.options||pending.options;
    const handle=JSON.stringify(scope);
    if(!snapshots.has(handle)){
     const snapshot=await source(scope);
     snapshots.set(handle,new Map(snapshot.rows.map(row=>[row.id,row])));
    }
    const rows=snapshots.get(handle);
    const [name,offset]=key.split('@');
    const row=rows.get(name);
    const text=redact(row?.text||'').trim();
    if(!row||row.role!==role||hash(text)!==revision)throw new HttpError('This source has changed or is unavailable. Rebuild to review the latest text.',409);
    citations.push({key,role,text:text.slice(Number(offset),Number(offset)+(length??12000))});
   }
   return citations;
  }
  if(input.action==='history'){
   const r=data.revisions.find(r=>r.id===input.revision);
   if(!r)throw new HttpError('Unknown revision.',404);
   return {...r,claims:r.claims.map(c=>this.present(c))};
  }
  if(['preview','run'].includes(input.action)){
   if(data.pending)throw new HttpError('Review the current suggestions before updating.',409);
   const work=await this.check(data,input,source,input.resume===true?data.stage?.through:undefined);
   // Bind consent to the reuse shown in the preview. A fresh rebuild
   // and a handoff to the same destination must never be interchangeable.
   const approval=work.preview.handoff?hash([work.preview.key,data.stage.key,work.preview.done,'resume']):work.preview.key;
   if(input.action==='preview')return {...work.preview,key:approval};
   if(input.key!==approval||(!work.preview.calls&&!work.preview.finalize)||this.jobs.has(id))throw stale();
   return this.start(id,data,work,source,guard,validate);
  }
  // Recheck inputs before accepting a proposal. Discard remains possible offline.
  if(input.action==='review'&&input.accept?.length&&data.pending){
   const pending=data.pending;
   const check=await this.check(data,pending.options,source);
   if(pending.key!==check.legacyKey&&pending.key!==check.preview.key)throw stale();
  }
  if(input.action==='approve'&&data.pending)throw new HttpError('Finish the pending review first.',409);
  if(data.stage&&['approve','revoke','reinstate'].includes(input.action))throw new HttpError('Finish or clear the paused update first.',409);
  const changed=await this.store.change(id,input.version,async d=>{
   delete d.retry;
   if(input.action==='review'&&input.accept?.length)await validate?.();
   if(input.action==='review')review(d,input);
   else if(input.action==='discard'){
    if(d.pending)d.cursor=d.pending.previous;
    delete d.pending;delete d.stage;
   }else manual(d,input);
  });
  await this.index?.purge(changed);
  this.errors.delete(id);
  return this.view(id);
 }
 async start(id,data,work,source,guard,validate,event){
   await validate?.();
   if(!await this.store.canWrite())throw new HttpError('This graph is read-only.',423);
   if(this.jobs.has(id))throw stale();
   const job={model:work.preview.model,automatic:!!guard,guard:guard||validate,done:work.preview.done,total:work.preview.done+work.batches.length,controller:new AbortController()};
   if(!job.automatic){
    const {rebuild,native,git,repository,first,last}=work.options;
    job.retry={rebuild,native,git,repository,first,last,...(work.extractionTokens!=null?{extractionTokens:work.extractionTokens}:{}),...(job.model?{model:job.model,provider:work.preview.provider}:{})};
   }
   this.errors.delete(id);
   if(work.staged){
    const prior=this.lastDraft.get(id);
    const scope=hash([work.access,!!work.consult,work.encoder?.id,work.checkpoint,work.preview.provider,work.preview.model,work.flowPolicy.effort]);
    job.resumeScope=scope;
    job.responses=work.resume&&prior?.id===work.resume.id&&prior?.version===data.version&&prior.scope===scope?
     prior.responses||new Map():new Map();
   }
   this.lastDraft.delete(id);
   this.jobs.set(id,job);
   job.metrics=begin(work.preview,job.automatic,work.options.rebuild,this.now());
   if(event)job.metrics.mode=event;
   job.promise=this.runTask({role:'consolidation',label:work.flowPolicy?'Dream':work.options.rebuild?'Rebuild memory':
    ['enable','import'].includes(event)?'Build memory':event==='switch'?'Prepare agent handoff':'Update memory',
    progress:()=>({provider:job.metrics.provider,model:job.model,done:job.done,total:job.total,
     ...(job.metrics.flow?{running:Object.keys(job.metrics.flow.execution||{}).filter(k=>job.metrics.flow.execution[k]==='running')}:{})}),
    subject:id,controller:job.controller,canStop:()=>job.phase!=='save'},()=>this.run(id,data,work,job,source)).catch(async error=>{
    const status=job.controller.signal.aborted?'canceled':'failed';
    const run={...job.metrics,status,done:job.done,total:job.total};
    if(status==='canceled'&&job.shutdown&&work.flowPolicy)run.interrupted=true;
    if(status==='failed')run.reason=failureReason(error,job.phase);
    const changed=await this.store.change(id,job.version||data.version,d=>{
     record(d,run,status,this.now());
     // Retrying an entirely rejected run must reconsider the same sources.
     if(run.reason==='entry'&&d.stage?.key===work.preview.key&&!d.stage.items.length)delete d.stage;
     if(!work.flowPolicy)delete d.retry;
     if(event)d.lifecycle.status=status;
     if(job.retry)d.retry=job.retry;
    }).catch(()=>{});
    if(changed&&status==='failed')this.keepDraft(id,job,changed,work.access,true);
    this.errors.set(id,failureMessage(run));
   }).finally(()=>this.jobs.delete(id));
   return {started:true};
 }
 keepDraft(id,job,data,access,failed=false){
  // A failed dream has no committed hint snapshot. Keep its redacted hints
  // under the same short lifetime and current workspace grant as the draft.
  const hints=access&&job.hintRows?.length?{root:access[0],provider:job.metrics.provider,rows:job.hintRows}:undefined;
  const responses=failed&&job.responses?.size?job.responses:undefined;
  if(!job.candidates&&!hints&&!responses)return;
  this.lastDraft.set(id,{id:job.metrics.id,version:data.version,hints,responses,scope:job.resumeScope,claims:(job.candidates||[]).map(({id,kind,text})=>({id,kind,text})),
   overview:job.overview});
 }
 async run(id,data,work,job,source){
  const {key,provider}=work.preview;
  const {signal}=job.controller;
  const generation={generateText:request=>interruptible(request.signal||signal,()=>this.generation.generateText(request))};
  const cache=new Map();
  const adapter=work.encoder||this.embedding;
  job.metrics.embedding=adapter.id;
  let fileRows,refreshWorkspace;
  let fileSource=source;
  if(work.pinWorkspace){
   job.phase='source';
   await job.guard();
   const reopen=await work.pinWorkspace(signal);
   fileSource=async({range})=>({rows:[await reopen(range.file)]});
   await job.guard();
  }
  let stage=work.resumedStage||{key,done:0,items:[]};
  let consumed=work.consumed||0;
  if(stage.skipped)job.metrics.skipped={...stage.skipped};
  portions:for(let n=0;n<work.batches.length;n++){
   const batch=work.batches[n];
   job.phase='access';
   signal.throwIfAborted();
   if(!await this.store.canWrite()||provider!==await this.provider()||(await this.store.read(id)).version!==data.version)throw stale();
   await job.guard?.();
   const prior=permittedMemories(data);
   const flow=work.flowPolicy&&(job.metrics.flow=beginFlow(data,batch,work.flowPolicy,this.now()));
   const matched=new Set();
   let known;
   const verify=async()=>{
    signal.throwIfAborted();
    try{await job.guard?.();}
    catch{signal.throwIfAborted();throw new ResponseFailure('access');}
    if(!await this.store.canWrite()||provider!==await this.provider()||(await this.store.read(id)).version!==data.version)throw stale();
   };
   let items=stage.items;
   if(flow&&work.staged){
    job.phase='provider';
    const open=async(report,abort)=>{
     try{return await investigationRows(report,work.identity,fileSource,abort);}
     catch(error){abort.throwIfAborted();if(error instanceof ResponseFailure)throw error;throw new ResponseFailure('source');}
    };
    if(work.resume)flow.resumedFrom=work.resume.id;
    ({items,fileRows,refreshWorkspace}=await stagedBatch({work,job,batch,prior,data,provider,stage,adapter,signal,open,interruptible,
     generation:resumeGeneration(generation,job),verify,index:this.index,rankingModel:this.rankingModel,now:this.now()}));
   }else{
    // Non-staged adapters and foreground builds retain the original protocol.
    known=await guidance([...prior,...stage.items.filter(eligible)],batch,{
     embed:this.embedding.encode,cache,signal,now:this.now(),run:job.metrics,matched,complete:!!flow
    });
    if(this.embedding.encode&&known.length)await verify();
    signal.throwIfAborted();
    let input=batch;
    if(flow){
     known=selectWork(data,known,matched,flow,this.now());
     flow.investigation={status:'off',files:[]};
     if(work.investigate){
      const targets=new Set([...flow.checks,...flow.reconcile.filter(id=>matched.has(id))]);
      const leads=known.filter(c=>targets.has(c.id)&&['fact','procedure','decision'].includes(c.kind)&&!versionScope(c));
      const report=leads.length?await work.investigate(leads,batch,signal):{status:'unneeded',files:[]};
      if(report.files.some(file=>!file.targets.length||file.targets.some(id=>!leads.some(c=>c.id===id))))throw stale();
      fileRows=await investigationRows(report,work.identity,source,signal);
      await verify();
      input=batch.concat(fileRows);
      flow.investigation={...report,requested:leads.length,covered:new Set(report.files.flatMap(x=>x.targets)).size,files:report.files.map(({path,start,end,targets})=>({path,start,end,targets}))};
      work.report=report;
     }
     flow.phase='analyzing';
    }
    job.phase='provider';
    for(let page=0;page<(flow?.pages??1);page++){
     if(page)await verify();
     if(flow)flow.page=page+1;
     const selected=flow?known.slice(page*pageSize,(page+1)*pageSize):known;
     const rows=flow?input.filter(row=>!row.targets||selected.some(c=>row.targets.includes(c.id))):input;
     try{
      items=await extract(generation,rows,prior,{...stage,items},signal,provider,job.metrics,job.model,selected,page?undefined:work.reportStatus);
     }catch(error){
      signal.throwIfAborted();
      if(flow||job.automatic||batch.length<2||!capacityError(error))throw error;
      // Only the rejected part is split. Successful parts are checkpointed
      // with their exact boundaries so a restart cannot skip evidence.
      work.batches.splice(n,1,...splitEvidence(batch));
      job.total=work.preview.done+work.batches.length;
      n--;
      continue portions;
     }
    }
   }
   if(flow){flow.extracted??=items.length;flow.phase='validating';}
   job.phase='access';
   await job.guard?.();
   // A single unusable batch must not discard the rest of a long chat.
   // If every proposal failed, leave the cursor unchanged for an explicit retry.
   if(n+1===work.batches.length&&Object.keys(job.metrics.skipped||{}).some(k=>k!=='speculation'&&k!=='routine')&&!items.length&&!job.metrics.duplicates)
    throw new ResponseFailure('entry');
   if(!flow)consumed+=batch.reduce((sum,row)=>sum+row.text.length,0);
   stage={key,done:stage.done+1,items,...(!flow?{provider,scopeKey:work.scopeKey,consumed,remainingParts:work.batches.slice(n+1).map(b=>b.length)}:{}),
    skipped:job.metrics.skipped,through:work.through,retry:job.retry};
   // Scheduled requests have one batch. Publish it atomically only after
   // revalidation, including all check results. Never strand a partial stage.
   if(flow){job.done=stage.done;continue;}
   job.phase='save';
   data=await this.store.change(id,data.version,d=>{signal.throwIfAborted();delete d.retry;d.stage=stage;});
   job.version=data.version;job.done=stage.done;
  }
  for(;;){
   job.phase='source';
   if(work.validateBoundary){
    await work.validateBoundary();
    if(provider!==await this.provider())throw stale();
   }else if((await this.check(data,{...work.options,provider,model:job.model,extractionTokens:work.extractionTokens},source,work.through)).preview.key!==key)throw stale();
   // A pinned view is immutable. Its excerpts were validated when read.
   if(!fileRows?.length||work.pinWorkspace)break;
   if(fileRows.length!==work.report.files.length)throw stale();
   try{
    await investigationRows(work.report,work.identity,fileSource,signal,fileRows,job.metrics.flow);
    break;
   }catch(error){
    signal.throwIfAborted();
    if(error.code!=='excerpt-changed')throw error;
    if(!refreshWorkspace||job.metrics.flow?.retryRange){
     if(job.metrics.flow)job.metrics.flow.fileChanged=true;
     throw error;
    }
    // One retry, same chat boundary. No draft is published until every
    // range in the replacement assessment has passed validation.
    job.phase='provider';
    const refreshed=await refreshWorkspace(error.range);
    refreshWorkspace=null;
    fileRows=refreshed.fileRows;
    stage.items=refreshed.items;
   }
  }
  job.phase='access';
  await job.guard?.();
  job.phase='save';
  const saved=await this.store.change(id,data.version,d=>{
   signal.throwIfAborted();
   if(work.replays)restoreBase(d,data);
   if(work.flowPolicy)d.stage=stage;
   finish(d,work,this.now(),job.metrics);
   work.publishedHead=d.revisions.at(-1)?.id;
   delete d.lifecycle;delete d.retry;
  });
  this.keepDraft(id,job,saved);
  // Purge revoked vectors immediately. Building the new generation is
  // independent of host projections and must never delay the checkpoint.
  if(this.index)try{
   await this.index.purge(saved);
   if(work.staged&&adapter.encode&&job.metrics.embeddingFallback&&!job.metrics.flow.index){
    work.indexResult={failed:true};
   }else if(work.staged&&adapter.encode){
    work.updateIndex=async guard=>{
     const verify=async()=>{
      signal.throwIfAborted();
      await guard();
      if(!await this.store.canWrite()||(await this.store.read(id)).version!==saved.version)throw stale();
     };
     const stats={};
     try{
      const {vectors,...summary}=await this.index.sync(saved,adapter,signal,verify,stats);
      return {...summary,requests:stats.embeddingBatches||0};
     }catch{return {failed:true,requests:stats.embeddingBatches||0};}
    };
   }
  }catch{work.indexResult={failed:true};}
 }
 busy(id){return id===undefined?this.jobs.size>0:this.jobs.has(id);}
 stop(){for(const job of this.jobs.values())if(!job.controller.signal.aborted){job.shutdown=true;job.controller.abort();}}
 async close(){this.stop();await this.scheduler?.close();await Promise.allSettled([...this.jobs.values()].map(j=>j.promise));await this.store.queue;}
}
