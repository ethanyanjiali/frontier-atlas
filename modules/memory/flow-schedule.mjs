import {randomUUID} from 'node:crypto';
import {legacyPages,validateExtractionTokens,extractionSize} from './extraction.mjs';
import {resumable} from './dream-resume.mjs';
import {execute} from './pipeline.mjs';
import {projections} from './dream-graph.mjs';
import {slot,timed,automaticTrigger,calendarRule} from './triggers.mjs';
import {synthesisPage} from './synthesis.mjs';
import {pairPage} from './reconcile.mjs';
import {smallProject} from './ranking.mjs';
import {HttpError} from '../../lib/http.mjs';
import {Ledger} from './store.mjs';
import {thresholds,readiness,batchInfo,limitKeys,stepLimits,callBound,pools,pageSize} from './flow.mjs';
import {permittedMemories} from './retrieval.mjs';
import {hash} from './claims.mjs';
import {checkpoint,previousDream,pinBatch} from './replay.mjs';
import {plan} from './dream.mjs';

const day=86400000,quiet=600000;
// Existing reservations remain valid for background work. Explicit runs
// never consult, consume, clear or extend the automatic allowance.
function automaticNext(local,now){
 const last=Math.max(...(local.calls||[]));
 return last+day>now?last+day:undefined;
}
const defaultsId='00000000-0000-0000-0000-000000000001';
const stale=()=>new HttpError('The dream or its settings changed. Check the trigger again.',409);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Optional shared settings ledger is supplied by the host. Neither user text
// nor project IDs nor consent to run are ever part of a default.
export class FlowSchedule{
 constructor(owner,defaultsDirectory){
  this.owner=owner;
  const {local,memory,now}=owner;
  Object.assign(this,{local,memory,now});
  this.defaults=new Ledger({directory:defaultsDirectory||local.directory+'/defaults',graphId:'defaults',canWrite:local.canWrite});
  this.pending=new Map();
  this.cache=new Map();
 }
 async choices(){
  const {settings,version}=await this.defaults.read(defaultsId);
  return {defaults:settings&&{...settings,limits:stepLimits(settings)},defaultsVersion:version};
 }
 async validate(input,includePolicy=false){
  if(!Object.hasOwn(thresholds,input.threshold)||typeof input.threshold!=='string')throw new HttpError('Choose a trigger.');
  const limits=stepLimits(input);
  if(typeof limits!=='object'||Array.isArray(limits)||Object.entries(limits).some(([k,n])=>!limitKeys.includes(k)||!Number.isSafeInteger(n)||n<1))
   throw new HttpError('Enter a positive whole number or leave the maximum blank.');
  const catalog=await this.memory.models();
  if(catalog.provider!==input.provider)throw stale();
  const model=input.model||catalog.defaultModel;
  const option=catalog.models.find(m=>m.id===model);
  if(!option&&(catalog.models.length||model!==catalog.defaultModel))throw stale();
  const effort=input.effort||undefined;
  if(effort&&!option?.efforts?.includes(effort))throw new HttpError('This model does not support the selected effort.');
  return {model:model||null,provider:catalog.provider,effort,threshold:input.threshold,limits,...(includePolicy?{extraction:option?.extraction||catalog.extraction}:{})};
 }
 async setDefaults(input){
  const settings=await this.validate(input);
  await this.defaults.change(defaultsId,input.defaultsVersion,d=>{d.settings=settings;});
 }
 async fileAccess(source,local){
  if(!source.workspace)return;
  const {files}=local||await this.local.read(source.id);
  const scope=await source.workspace.describe(files?.key);
  if(!scope)return;
  const provider=await this.memory.provider();
  const enabled=!!provider&&!!scope.key&&!!files?.key&&!files.disabled&&(files.key===scope.key||scope.sameFolder===true)&&files.provider===provider;
  const depth=enabled&&source.staged&&source.workspace.search?files.depth??6:0;
  // Offer access at an explicit project action. Never expand a grant from
  // background dispatch, a stale form, or a changed workspace.
  const offer=!!(source.staged&&scope.key&&provider&&!enabled&&!files?.disabled);
  return {...scope,provider,enabled,offer,depth,docs:enabled&&files.docs===true,consult:enabled&&!!source.staged&&!!source.consult&&files.key===scope.key&&files.consult!==false};
 }
 async researchChoice(source,local,provider,choice,editing=false){
  if(choice===undefined)return;
  const scope=await this.fileAccess(source,local);
  if(!source.staged||!scope?.key||(!editing&&!scope.offer)||scope.provider!==provider||choice?.key!==scope.key||choice.provider!==provider||
     typeof choice.enabled!=='boolean')throw stale();
  if(!choice.enabled)return {disabled:true};
  if(scope.enabled)return typeof choice.docs==='boolean'&&scope.docs!==choice.docs?{...local.files,docs:choice.docs}:undefined;
  const prior=local.files?.key===scope.key?local.files:undefined;
  return {key:scope.key,provider,docs:typeof choice.docs==='boolean'?choice.docs:prior?.docs??false,depth:prior?.depth??6,consult:prior?.consult!==false};
 }
 async configureBatch(source,input){
  if(this.pending.has(source.id)||this.memory.busy(source.id)||input.extractionTokens===undefined)throw stale();
  const size=validateExtractionTokens(input.extractionTokens);
  await source.validate();
  const saved=await this.local.change(source.id,input.scheduleVersion,d=>{d.extractionTokens=size;});
  return {version:saved.version,extractionTokens:size};
 }
 async configureFiles(source,input){
  const local=await this.local.read(source.id);
  if(this.pending.has(source.id)||this.memory.busy(source.id)||typeof input.enabled!=='boolean')throw stale();
  const scope=await this.fileAccess(source,local);
  if(input.enabled&&(!scope?.key||scope.key!==input.key||!scope.provider||scope.provider!==input.provider))throw stale();
  const depth=input.depth??(scope?.enabled?scope.depth:6);
  if(!Number.isInteger(depth)||depth<0||depth>20)throw new HttpError('Choose 0 to 20 investigation turns.');
  await source.validate();
  await this.local.change(source.id,input.scheduleVersion,d=>{
   if(input.enabled)d.files={key:scope.key,provider:scope.provider,depth,docs:input.docs===true,...(scope.sameFolder?{consult:false}:scope.enabled&&typeof local.files.consult==='boolean'?{consult:local.files.consult}:{})};
   else d.files={disabled:true};
   if(!input.enabled||!scope.enabled)delete d.lastHints;
  });
 }
 async configureConsult(source,input){
  const local=await this.local.read(source.id);
  const scope=await this.fileAccess(source,local);
  if(typeof input.enabled!=='boolean'||!scope?.enabled||scope.key!==input.key||scope.provider!==input.provider||
     input.enabled&&(!source.staged||!source.consult)||this.pending.has(source.id)||this.memory.busy(source.id))throw stale();
  await source.validate();
  await this.local.change(source.id,input.scheduleVersion,d=>{if(d.files.key!==scope.key||!input.enabled)delete d.lastHints;d.files.key=scope.key;d.files.consult=input.enabled;});
 }
 encoder(local){
  return this.memory.encoders.get(local.encoder||this.memory.embedding.id)||this.memory.encoders.get('keywords');
 }
 // Read only on inspector demand. Never encode text or change the selected profile.
 async indexStats(id){
  const [data,local]=await Promise.all([this.memory.store.read(id),this.local.read(id)]);
  const stats=await this.memory.index.preview(data,this.encoder(local));
  return {...stats,version:data.version,scheduleVersion:local.version};
 }
 async configureIndex(source,input){
  const id=source.id,local=await this.local.read(id);
  const adapter=this.memory.encoders.get(input.encoder==='inherit'?this.memory.embedding.id:input.encoder);
  const data=await this.memory.store.read(id);
  if(!adapter||local.version!==input.scheduleVersion||data.version!==input.version||!source.available)throw stale();
  const guard=async()=>{
   await source.validate();
   if(this.pending.has(id)||this.memory.busy(id)||!await this.memory.store.canWrite()||
    (await this.local.read(id)).version!==local.version||(await this.memory.store.read(id)).version!==data.version)throw stale();
  };
  await guard();
  const stats=await this.memory.index.preview(data,adapter);
  if(input.preview===true)return {...stats,encoder:adapter.id};
  if(input.confirm!==adapter.id)throw stale();
  if(adapter.encode){
   const result=await this.memory.index.sync(data,adapter,AbortSignal.timeout(120000),guard);
   if(result.missing)throw new HttpError('Some vectors were unavailable. Retry to resume. Search settings are unchanged.',409);
  }
  await guard();
  await this.local.change(id,local.version,d=>{d.encoder=input.encoder==='inherit'?null:input.encoder;});
  return {saved:true};
 }
 async recoverable(id,local){
  // A recorded terminal failure can leave a legacy reservation behind.
  // Only an explicit action on the same committed head may reuse it.
  if(local.schedule?.mode!=='manual'||!local.checkpoint?.id||this.pending.has(id))return false;
  const saved=await this.memory.store.read(id),[last]=saved.runs||[];
  const success=saved.runs?.findIndex(r=>r.status==='completed')??-1;
  return success>0&&last.status==='failed'&&last.flow?.trigger==='manual'&&
   ['source','provider','research','timeout','quota'].includes(last.reason)&&
   saved.runs.slice(0,success).every(r=>r.mode==='dream'&&['failed','canceled'].includes(r.status))&&
   saved.runs[success].id===local.checkpoint.id&&(saved.revisions.at(-1)?.id??null)===local.checkpoint.head;
 }
 // The cursor identifies a position in a conversation, independent of
 // the model. Hosts with verified boundaries can also detect rewrites.
 async sameConversation(source,policy){
  if(!source.available||!same(source.identity,policy.identity))return false;
  if(source.verify){
   await source.verify(policy.from);
   if(policy.continuation)await source.verify(policy.continuation.to);
   return true;
  }
  const activity=await source.activity();
  if(!activity)throw stale();
  for(const point of [policy.from,policy.continuation?.to].filter(Boolean)){
   if(point.identity!==activity.identity||point.bytes>activity.bytes)return false;
   if(source.boundaryAt&&!same(point,await source.boundaryAt(point.bytes)))return false;
  }
  return true;
 }
 // A project owns the trigger. Only the read positions depend on the
 // conversation list. Project the new range without writing on preview.
 async linkedView(source,local){
  const old=local.schedule;
  if(!source.linked||!source.available||!source.identity?.session||
    same(old?.identity,source.identity)||!old&&local.stoppedLink||
    old?.inFlight||old&&!old.flow)return local;
  const rebound=schedule=>({...local,linkedView:true,schedule,resume:undefined,lastHints:undefined});
  if(old?.identity?.group&&old.identity.group===source.identity.group)
   return rebound({...old,identity:source.identity});
  const prior={schedule:old,positions:{...local.positions}};
  this.savePosition(prior);
  const saved=prior.positions[source.identity.session];
  const previous=same(saved?.identity,source.identity)?saved:null;
  const from=source.start?source.start(prior.positions):previous?.from||await source.boundaryAt(0);
  if(!from)throw stale();
  const range={from,identity:source.identity,members:source.threads,continuation:previous?.continuation};
  // Preserve the authorized provider, policy and calendar slot. A changed
  // memory provider still needs the normal explicit confirmation.
  if(old)return rebound({...old,...range});
  const {defaults}=await this.choices();
  const provider=await this.memory.provider();
  const inherit=defaults?.provider===provider;
  const settings=inherit?defaults:{provider,threshold:'balanced',limits:{}};
  return rebound({flow:true,mode:'manual',...range,inherit,
   model:settings.model,provider,threshold:settings.threshold,limits:stepLimits(settings),effort:settings.effort,
   notes:!!source.notes});
 }
 savePosition(d){
  const s=d.schedule;
  if(!s?.flow||!s.identity?.session)return;
  d.positions??={};
  if(s.members){
   for(const identity of s.members){
    const from=s.from.parts[identity.session];
    if(from)d.positions[identity.session]={identity,from};
   }
   return;
  }
  d.positions[s.identity.session]={identity:s.identity,from:s.from,continuation:s.continuation};
 }
 async configure(source,input){
  const {defaults,defaultsVersion}=await this.choices();
  if(input.inherit&&input.defaultsVersion!==defaultsVersion)throw stale();
  const size=validateExtractionTokens(input.extractionTokens);
  const settings=await this.validate(input.inherit&&defaults?defaults:input);
  if(!source.available||input.provider!==settings.provider||!['manual','automatic','scheduled','delayed'].includes(input.mode))throw stale();
  const local=await this.linkedView(source,await this.local.read(source.id)),old=local.schedule;
  if(this.pending.has(source.id)||this.memory.busy(source.id))throw stale();
  // A saved rule is configuration, never permission to dispatch. Keep it
  // outside the active calendar until the user enables scheduling.
  let paused;
  if(input.mode==='manual'&&input.scheduleType!==undefined){
   const mode=input.scheduleType;
   if(mode!=='automatic'&&!timed(mode))throw new HttpError('Choose a schedule type.');
   paused={mode,calendar:calendarRule({mode,calendar:input.calendar})};
  }
  const calendar=calendarRule(input);
  const switching=old?.flow&&old.provider!==settings.provider;
  const eligible=old&&(!old.inFlight||await this.recoverable(source.id,local))&&same(old.identity,source.identity);
  // A stale UI must never turn a provider change into a destructive reset.
  const preserve=switching&&eligible&&await this.sameConversation(source,old);
  if(preserve){
   if(input.switchFrom!==old.provider||input.restart)throw new HttpError('Confirm the new provider to keep your unread chat.',409);
  }else if(input.switchFrom!==undefined)throw stale();
  const resume=eligible&&!input.restart&&(old.provider===settings.provider||preserve);
  if(old&&!resume&&input.restart!==true)throw new HttpError('The previous run or source changed. Restart tracking from the current chat end.',409);
  const afterSlot=resume&&same(old.calendar,calendar)?old.afterSlot:this.now();
  if(calendar?.date&&(!resume||!same(old.calendar,calendar))&&!slot({mode:input.mode,calendar,afterSlot},afterSlot))throw new HttpError('Choose a future date and time.');
  if(input.webResearch!==undefined&&typeof input.webResearch!=='boolean')throw stale();
  const files=await this.researchChoice(source,local,settings.provider,input.research,true);
  // Trigger-only edits omit Budget's source controls. Keep explicit opt-outs.
  const notes=!!source.notes&&(input.notes===undefined?(old?.notes??!!source.staged):input.notes===true);
  const from=resume?old.from:source.linked&&!input.restart?
   (source.start?source.start(local.positions||{}):local.positions?.[source.identity.session]?.from||await source.boundaryAt(0)):
   await source.boundary();
  if(!from)throw stale();
  await source.validate();
  if(await this.memory.provider()!==settings.provider||this.pending.has(source.id)||this.memory.busy(source.id))throw stale();
  await this.local.change(source.id,input.scheduleVersion,d=>{
   if(files){d.files=files;delete d.lastHints;}
   if(input.webResearch!==undefined)d.webResearch=input.webResearch;
   if(input.extractionTokens!==undefined)d.extractionTokens=size;
   if(local.linkedView)this.savePosition(d);
   delete d.stoppedLink;
   if(local.linkedView||!resume||switching&&!d.resume?.extraction||notes!==old?.notes)delete d.resume;
   d.schedule={...settings,mode:input.mode,flow:true,inherit:input.inherit===true,from,
    ...(calendar?{calendar,afterSlot}:{}),...(paused?{paused}:{}),
    ...(resume&&old.continuation?{continuation:old.continuation}:{}),
    notes,identity:source.identity,members:source.threads};
  });
  this.owner.status.delete(source.id);
 }
 async effective(policy){
  if(!policy.inherit)return policy;
  const {defaults}=await this.choices();
  if(!defaults)return policy;
  if(defaults.provider!==policy.provider)throw stale();
  return {...policy,...defaults,limits:stepLimits(defaults)};
 }
 async assess(source,local,dispatch=false,resumeTo){
  const id=source.id,p=local.schedule,now=this.now();
  if(source.projectPaused)return {reason:'Resume the project to run Dreams.'};
  if(!p?.flow)return {};
  if(p.inFlight){
   if(this.pending.has(id))return {reason:'Dream in progress.'};
   if(!dispatch||!await this.recoverable(id,local))
    return {reason:'Interrupted. Review history before restarting tracking.',restart:true};
  }
  if(!source.available||!same(source.identity,p.identity))return {reason:'Conversation changed. Restart tracking.',restart:true};
  const provider=await this.memory.provider();
  if(provider!==p.provider){
   if(!provider||provider==='debug-disabled')return {reason:'Configure a memory provider to continue tracking.'};
   if(dispatch&&!await this.sameConversation(source,p))return {reason:'Conversation changed. Restart tracking.',restart:true};
   return {reason:'Confirm the new provider to keep your unread chat.',providerChange:{from:p.provider,to:provider}};
  }
  const policy=await this.effective(p);
  const {threshold}=policy;
  const empty=readiness({threshold});
  if(source.busy())return {reason:'Waiting for project activity to finish.'};
  const activity=await source.activity(p.from);
  if(!activity||activity.identity!==p.from.identity||activity.bytes<p.from.bytes)return {reason:'Conversation changed. Restart tracking.',restart:true};
  if(p.continuation&&activity.bytes<p.continuation.to.bytes)return {reason:'Conversation changed. Restart tracking.',restart:true};
  if(activity.bytes===p.from.bytes&&activity.hash&&p.from.hash&&activity.hash!==p.from.hash)return {reason:'Conversation changed. Restart tracking.',restart:true};
  if(activity.bytes===p.from.bytes)return {pressure:empty,empty:true,reason:'Waiting for new chat.'};
  const recent=now-activity.modifiedAt<quiet;
  if(!dispatch&&recent)return {reason:'Waiting for 10 quiet minutes.',quietUntil:activity.modifiedAt+quiet};
  const tag=hash([local.version,p.identity,p.from.hash,activity.bytes,activity.modifiedAt,threshold]);
  // No provider, embedding or background transcript polling while unchanged.
  const prev=this.cache.get(id);
  if(!dispatch&&prev?.tag===tag){
   const pressure=readiness(prev);
   if(!pressure.due||p.mode==='manual')return {pressure};
  }
  const data=await this.memory.store.read(id);
  if(data.stage||data.pending)return {reason:'Finish the paused memory update first.'};
  let to=p.continuation?.to||resumeTo||await source.boundary(p.from);
  if((!p.continuation&&!resumeTo&&to.bytes!==activity.bytes)||to.bytes>activity.bytes||to.identity!==activity.identity)throw stale();
  const range={from:p.from,to,notes:!!source.notes&&p.notes,windowed:true,...p.identity};
  if(!p.continuation)range.whole=true;
  const starting=(source.threads||[p.identity]).filter(({session})=>!(source.threads?p.from.parts[session]?.bytes:p.from.bytes));
  if(starting.length){
   const archived=source.archived&&starting.some(t=>!data.prefixes?.[t.session])?await source.archived(data.cursor):{};
   for(const {session} of starting){
    const prefix=data.prefixes?.[session]||archived[session];
    if(!prefix)continue;
    if(source.threads)(range.prefixes??={})[session]=prefix;
    else range.prefix=prefix;
   }
  }
  const snapshot=await source.evidence({range});
  if(snapshot.nextBoundary){
   const next=snapshot.nextBoundary;
   if(p.continuation||next.identity!==to.identity||!Number.isSafeInteger(next.bytes)||next.bytes<=p.from.bytes||next.bytes>=to.bytes)throw stale();
   range.to=to=next;
  }
  // Plan locally. Do not discover models or send embeddings just to draw a gauge.
  if(!snapshot.rows.some(row=>row.role!=='workspace'&&row.text.trim()))return {pressure:empty,empty:!p.continuation,reason:'Waiting for new chat.'};
  const work=plan(data,snapshot,{range},policy.provider,policy.model||undefined,this.memory.embedding.id);
  const page=p.continuation?.page||0;
  // An already published prefix or an old recovery receipt must keep its
  // exact citation boundaries. New runs use one complete unread range.
  if(page||resumeTo&&!local.resume?.whole&&local.resume?.batch!==hash(work.batches[0]||[])){
   work.batches=legacyPages(work.batches.flat());
  }
  if(page&&hash(work.batches.slice(0,page))!==p.continuation.signature)
   return {reason:'A previously processed source changed. Review the range before restarting.',restart:true};
  const rows=work.batches.slice(page).flat();
  let characters=rows.reduce((n,r)=>n+r.text.length,0);
  const remaining=work.batches.length-page;
  // New chat contributes to readiness even when the next call must finish
  // a pinned range. No later evidence is appended to the approved batch.
  let queued=0;
  if((p.continuation||resumeTo)&&activity.bytes>to.bytes){
   const end=await source.boundary(to);
   if(end.identity!==to.identity||end.bytes!==activity.bytes)throw stale();
   const future={...range,from:to,to:end,notes:false};
   const later=await source.evidence({range:future});
   const additional=plan(data,later,{range:future},policy.provider,policy.model||undefined,this.memory.embedding.id);
   queued=additional.batches.length;
   characters+=additional.batches.flat().reduce((n,r)=>n+r.text.length,0);
  }
  if(remaining>1){
   work.continuation={to,page:page+1,signature:hash(work.batches.slice(0,page+1))};
   work.cursor={};
  }
  work.page=page;
  work.batches=work.batches.slice(page,page+1);
  work.preview.calls=work.batches.length;
  work.preview.changed=new Set((work.batches[0]||[]).map(r=>r.source)).size;
  work.preview.coverage='Dream batch '+(page+1)+' · '+work.preview.changed+' sources';
  this.cache.set(id,{tag,characters,threshold,version:local.version});
  const pressure=readiness({characters,threshold});
  const access=local.files&&await this.fileAccess(source,local);
  const key=hash([local.version,policy,data.version,work.preview.key,access?.enabled&&access.key]);
  const reason=!characters?'No new readable messages.':null;
  return {pressure,key,reason,policy,data,to,work,recent,access,omittedImages:snapshot.omittedImages,more:!!snapshot.nextBoundary,remaining:remaining+queued};
 }
 level(id,version){
  const pending=this.cache.get(id);
  return pending?.version===version?readiness(pending):undefined;
 }
 // Recent history is read only by explicit request. It never establishes,
 // rewinds or advances a tracking cursor, even if tracking is enabled.
 async manualPlan(source,local,unreadOnly=false){
  if(!source.available)throw new HttpError('Connect an active project conversation first.',409);
  if(source.busy()||this.pending.has(source.id)||this.memory.busy(source.id))throw new HttpError('This project is updating. Wait for it to finish and try again.',409);
  const p=local.schedule;
  if(p){
   if(!p.flow)throw new HttpError('Save a trigger or stop the earlier schedule first.',409);
   const next=await this.assess(source,local,true);
   if(next.work&&!next.reason)return next;
   if(!next.empty)throw new HttpError(next.reason||'Review the trigger settings.',409);
  }
  if(unreadOnly||source.linked&&p)throw new HttpError('The unread batch changed. Refresh Dream Flow before running.',409);
  const data=await this.memory.store.read(source.id);
  if(data.stage||data.pending)throw new HttpError('Finish the paused memory update first.',409);
  const {defaults,defaultsVersion}=await this.choices();
  const configured=p?await this.effective(p):defaults;
  const policy=await this.validate(configured||{provider:await this.memory.provider(),threshold:'balanced',limits:{}});
  if(source.threads&&!source.recent)throw new HttpError('Select a primary conversation with readable history.',409);
  const range=source.recent?await source.recent():{...source.identity,recent:true,to:await source.boundary()};
  const {to}=range;
  const snapshot=await source.evidence({range});
  const work=plan(data,snapshot,{range},policy.provider,policy.model||undefined,this.memory.embedding.id);
  if(work.batches.length!==1)throw new HttpError('No recent chat is available.',409);
  const access=local.files&&await this.fileAccess(source,local);
  const key=hash(['recent',local.version,defaultsVersion,policy,data.version,work.preview.key,access?.enabled&&access.key]);
  return {key,once:true,defaultsVersion,access,partial:!!snapshot.partial,omittedImages:snapshot.omittedImages,policy,data,to,work};
 }
 async replayPlan(source,local){
  if(!source.available)throw new HttpError('Connect an active project conversation first.',409);
  if(source.busy()||this.pending.has(source.id)||this.memory.busy(source.id))throw new HttpError('This project is updating. Wait for it to finish and try again.',409);
  const data=await this.memory.store.read(source.id);
  const previous=previousDream(data,local,source);
  if(!previous)throw new HttpError('The previous checkpoint is unavailable. Start a new dream.',409);
  const {base,point,run}=previous;
  const {defaults,defaultsVersion}=await this.choices();
  const configured=local.schedule?await this.effective(local.schedule):defaults;
  const policy=await this.validate(configured||{provider:await this.memory.provider(),threshold:'balanced',limits:{}});
  const snapshot=await source.evidence({range:point.range});
  const work=plan(base,snapshot,{range:point.range},policy.provider,policy.model||undefined,this.memory.embedding.id);
  pinBatch(work,previous,snapshot);
  const access=local.files&&await this.fileAccess(source,local);
  const key=hash(['rerun',run.id,local.version,defaultsVersion,policy,data.version,work.preview.key,access?.enabled&&access.key]);
  return {key,once:true,defaultsVersion,access,partial:snapshot.partial,omittedImages:snapshot.omittedImages,
   policy,data:base,work,point};
 }
 async previewOnce(source,rerun=false){
  const local=await this.linkedView(source,await this.local.read(source.id));
  const {key,once,partial,omittedImages,policy,work,data,access}=rerun?await this.replayPlan(source,local):await this.manualPlan(source,local);
  await source.validate();
  const {provider,model,effort}=policy;
  const eligible=permittedMemories(data).length;
  return {key,rerun,once:!!once,partial,provider,model,effort,limits:stepLimits(policy),eligible,...this.callPlan(source,data,policy,access),files:!!access?.enabled,inputs:batchInfo(work.batches[0],omittedImages)};
 }
 callPlan(source,data,policy,access){
  const n=permittedMemories(data).length;
  const ranking=!!(source.staged&&this.memory.rankingModel&&smallProject(n));
  const depth=n&&access?.enabled?access.depth:0;
  const {review,older}=source.staged?pools(data,this.now()):{review:[],older:[]};
  const pairs=source.staged?n*(n-1)/2:0,limits=stepLimits(policy);
  const branches=depth?2+Number(review.length>0)+Number(older.length>0)+Number(pairs>0)+Number(pairs>0||older.length>0):0;
  const pages=(size,limit)=>Math.ceil(Math.min(size,limit??Infinity)/pageSize);
  const assessments=source.staged?1+pages(n,limits.merge)+pages(review.length,limits.check)+pages(older.length,limits.retire):callBound(data,limits,this.now());
  const conflicts=source.staged?Math.ceil(Math.min(n,limits.resolve??Infinity)/pairPage):0;
  const baseCalls=depth*branches+2*Number(ranking)+assessments+conflicts;
  // The exact number of neighborhoods is unknown until the index is read.
  const singles=Math.min(older.length,limits.retire??Infinity); // One check per retained rule.
  // A fresh claim can pair with one saved memory, even in a one-entry project.
  const incoming=Math.min(n-singles,limits.merge??Infinity,limits.extract??Infinity);
  const groups=singles+incoming+Math.floor((n-singles-incoming)/2);
  const synthesisCalls=source.staged?2*Math.ceil(groups/synthesisPage)+pages(singles):0;
  const pairCalls=synthesisCalls+2*Math.ceil(pairs/pairPage)+Math.ceil(Math.min(pairs,limits.saved??Infinity)/pairPage);
  return {ranking,maxCalls:baseCalls+pairCalls,baseCalls,pairCalls,depth,branches};
 }
 // Invalidate an open diagram on chat activity without repeatedly reading its text.
 async watch(source){
  const {schedule,version}=await this.local.read(source.id);
  if(!schedule?.flow&&!source.linked||!source.available)return;
  const busy=source.busy()||this.pending.has(source.id);
  let activity;
  if(!busy){
   try{activity=await source.activity(schedule?.from);}catch{/* details reports unavailable sources */}
  }
  const defaults=schedule?.inherit?(await this.choices()).defaultsVersion:null;
  // A missed calendar check can expire at the deadline without any new chat.
  const nextSlot=schedule&&slot(schedule,this.now());
  return hash([version,defaults,await this.memory.provider(),source.identity,busy,activity?.identity,activity?.bytes,activity?.modifiedAt,source.threadState,nextSlot]);
 }
 async details(source,{snapshot=false}={}){
  let local=await this.local.read(source.id);
  const choices=await this.choices();
  let preview=source.projectPaused?{projectPaused:true,reason:'Resume the project to run Dreams.'}:snapshot?{checking:true,reason:'Checking unread messages…'}:{};
  try{if(!snapshot)local=await this.linkedView(source,local);}
  catch{preview.reason='The linked chat is unavailable. Check its local history and refresh.';}
  const policy=local.schedule;
  if(policy?.flow&&!preview.reason){
   try{
    const {pressure,reason,key,restart,providerChange,recent,remaining,more,work,empty,omittedImages,policy:effective,access,data}=await this.assess(source,local,true);
    const nextRun=key&&{provider:effective.provider,model:effective.model,effort:effective.effort,limits:stepLimits(effective),...this.callPlan(source,data,effective,access),files:!!access?.enabled};
    const failed=source.staged&&key&&resumable(data,work,local);
    const resume=failed?{id:failed.id,legacy:local.resume?.id!==failed.id}:undefined;
    preview={pressure,reason,key,restart,providerChange,recent,remaining,more,empty,nextRun,resume,inputs:work?.batches[0]&&batchInfo(work.batches[0],omittedImages)};
   }catch(error){
    // Preserve source-specific, owner-safe explanations. An assessment
    // failure is not evidence the tracking cursor must be reset.
    preview={reason:error instanceof HttpError?error.message:'Atlas could not check the latest conversation. Refresh to retry. Your saved position is unchanged.'};
   }
  }
  if(!snapshot&&source.available&&(!policy&&!preview.reason||preview.empty&&!source.linked)){
   if(source.busy())preview.reason='Waiting for project activity to finish.';
   else preview.canPreview=true;
  }
  if(policy?.mode==='manual'&&policy.paused)preview.paused=policy.paused;
  if(timed(policy?.mode)){
   preview.calendar=policy.calendar;
   preview.nextSlot=slot(policy,this.now());
  }
  if(policy?.mode!=='manual'&&policy?.flow)preview.automaticNext=automaticNext(local,this.now());
  const workspace=await this.fileAccess(source,local);
  return {...choices,...preview,threads:source.threadState,extractionTokens:local.extractionTokens??null,currentProvider:await this.memory.provider(),lastHints:workspace?.consult?local.lastHints:undefined,indexUsage:local.indexUsage,workspace,embedding:this.encoder(local).id,
   webAvailable:!!(source.staged&&this.memory.readPublic),webEnabled:local.webResearch!==false,
   staged:!!source.staged,canConsult:!!source.consult,encoder:local.encoder||'inherit',encoders:[...this.memory.encoders.keys()],
   inheritedEncoder:this.memory.embedding.id,indexResult:local.indexResult,version:local.version,enabled:!!policy,available:source.available,
   pending:this.pending.has(source.id),mode:policy?.mode,notes:!!policy?.notes,noteFiles:source.noteFiles,inherit:policy?.inherit,
   overview:source.overview,projection:local.projection,status:this.owner.status.get(source.id),
   settings:policy&&{provider:policy.provider,model:policy.model,effort:policy.effort,threshold:policy.threshold,limits:stepLimits(policy)}};
 }
 stopRun(id,runId){
  const job=this.memory.jobs.get(id);
  if(!this.pending.has(id)||!job||job.metrics.mode!=='dream'||!runId||job.metrics.id!==runId||job.phase==='save')throw stale();
  job.controller.abort();
  return {stopping:true};
 }
 // An attempt marker and the reservation share a single local write. Only
 // the graph writer can acknowledge it. Never release an uncertain write
 // when the project ledger has changed since the original reservation.
 async notice(source,input){
  const id=source.id,local=await this.local.read(id);
  if(!input.notice||this.pending.has(id)||this.memory.busy(id))return null;
  const data=await this.memory.store.read(id),last=data.runs?.[0];
  let n=local.dreamNotice;
  // Upgrade an existing tracked failure only when both receipts agree.
  if(!n&&last?.status==='failed'&&last.id===local.resume?.id&&last.id!==local.dismissedDream&&
     local.resume.version===data.version&&!local.schedule?.inFlight){
   n={id:last.id,run:last.id,started:last.started,status:last.status,provider:last.provider};
  }
  if(!n||n.id!==input.notice)return null;
  const interrupted=n.status==='running';
  const safe=!interrupted||n.version===data.version;
  const provider=await this.memory.provider();
  const ready=safe&&source.available&&!source.projectPaused&&!n.replay&&
   (local.schedule?.provider||n.provider)===provider&&(!local.schedule||same(local.schedule.identity,source.identity));
  const resume=!interrupted&&local.resume?.id===n.run&&local.resume?.version===data.version;
  const action=ready?(resume?'resume':'restart'):null;
  if(!input.choice)return {version:local.version,provider:ready?provider:n.provider,started:n.started,status:n.status,action,safe};
  if(input.version!==local.version)throw stale();
  if(input.choice==='dismiss'){
   await this.local.change(id,local.version,v=>{
    if(interrupted&&safe&&v.schedule)delete v.schedule.inFlight;
    v.dismissedDream=n.run||n.id;
    delete v.dreamNotice;
   });
   return {dismissed:true};
  }
  if(action!==input.choice)throw stale();
  if(interrupted&&local.schedule)delete local.schedule.inFlight;
  const {key}=await this.manualPlan(source,local,!!local.schedule);
  return this.dispatch(source,{key,unreadOnly:!!local.schedule,...(resume?{resume:n.run}:{})},local);
 }
 async dispatch(source,manual,acknowledged){
  const id=source.id;
  if(this.owner.stopped)throw stale();
  if(this.pending.has(id)||this.memory.busy(id))throw new HttpError('This project is updating. Wait for it to finish and try again.',409);
  let local=acknowledged||await this.local.read(id);
  if(!manual?.rerun)local=await this.linkedView(source,local);
  if(!manual&&automaticNext(local,this.now()))return 'Automatic dream limit reached.';
  let info=manual?.rerun===true?await this.replayPlan(source,local):manual?await this.manualPlan(source,local,manual.unreadOnly===true):await this.assess(source,local,true);
  if(manual?.resume){
   if(!source.staged||manual.rerun||info.once||!manual.key||manual.key!==info.key)throw stale();
   const failed=resumable(info.data,info.work,local);
   if(!failed||failed.id!==manual.resume)throw stale();
   if(local.resume?.id===failed.id){
    // Reopen the previous end, even if more chat now fits in this page.
    const pinned=await this.assess(source,local,true,local.resume.to);
    if(pinned.reason||!pinned.work||pinned.data.version!==info.data.version||
       hash(pinned.work.batches[0])!==local.resume.batch||!same(pinned.to,local.resume.to))throw stale();
    info={...pinned,key:info.key};
    info.work.resumeExtraction=local.resume.extraction;
   }
   info.work.resume=failed;
  }
  const {pressure,reason,data,policy,to,work,once}=info;
  const requestedSlot=!manual&&slot(policy,this.now());
  const ready=automaticTrigger(policy,pressure,this.now());
  if(!manual&&(!ready||info.recent||reason))return reason||'Waiting for the trigger.';
  if(reason||(!once&&!pressure)||manual&&manual.key!==info.key)throw new HttpError(reason||'Dream inputs changed. Refresh Dream Flow before running.',409);
  // Only unattended work is power-gated, including the checks between pages.
  const powerReady=()=>manual?true:this.owner.onAC();
  if(!await powerReady())return 'Waiting for AC power.';
  const {extraction}=await this.validate(policy,true);
  work.extractionTarget=extractionSize(extraction,local.extractionTokens);
  if(work.preview.calls!==1)throw stale();
  await source.validate();
  const unchanged=async()=>once?(await this.choices()).defaultsVersion===info.defaultsVersion:
   same(policy,await this.effective(local.schedule));
  if(this.owner.stopped||this.memory.busy(id)||!await unchanged())throw stale();
  const files=await this.researchChoice(source,local,policy.provider,manual?.research);
  const scope=files?await this.fileAccess(source,{files}):info.access;
  if(files&&!files.disabled&&(!scope?.enabled||scope.provider!==policy.provider))throw stale();
  if(scope?.enabled&&scope.provider===policy.provider){
   work.identity=source.identity;
   let workspace=source.workspace;
   if(source.staged&&workspace.snapshot){
    work.pinWorkspace=async signal=>{
     workspace=await workspace.snapshot(scope.key,signal,scope.docs);
     return ref=>workspace.reopen(ref,scope.docs);
    };
   }
   work.investigate=(checks,batch,signal)=>workspace.investigate(checks,batch,scope.key,signal,scope.docs);
   if(scope.depth){
    work.depth=scope.depth;
    work.search=(requests,signal,budget)=>workspace.search(requests,scope.key,signal,scope.docs,budget);
   }
   if(scope.consult&&source.staged&&source.consult)work.consult=source.consult;
  }
  if(source.staged&&this.memory.readPublic&&local.webResearch!==false){
   work.web={read:this.memory.readPublic,links:source.publicLinks,search:this.memory.searchPublic,project:source.publisherContext};
  }
  const now=this.now();
  // A slow source or another project's run may span the cutoff. Recheck
  // immediately before reservation, never interrupt work already dispatched.
  if(!manual&&timed(policy.mode)&&slot(policy,now)!==requestedSlot)return 'Scheduled start window closed.';
  const reserved=await this.local.change(id,local.version,v=>{
   if(files){v.files=files;delete v.lastHints;}
   if(local.linkedView){
    this.savePosition(v);
    v.schedule=local.schedule;
    delete v.resume;delete v.lastHints;delete v.stoppedLink;
   }
   if(!manual){
    v.calls=[now];
    if(timed(policy.mode))v.schedule.afterSlot=now;
   }
   delete v.dismissedDream;
   v.dreamNotice={id:randomUUID(),status:'running',started:now,version:data.version,provider:policy.provider,replay:!!work.replays};
   if(!once)v.schedule.inFlight=true;
  });
  work.checkpoint=checkpoint(data,work);
  if(info.point?.cursor)work.checkpoint.cursor=info.point.cursor;
  work.access=scope?.enabled?[scope.key,scope.docs,scope.depth]:false;
  work.staged=!!source.staged;
  if(work.staged&&source.boundaryAt&&to?.hash){
   // Do not replay chat or open working notes again just to commit a Dream.
   work.validateBoundary=async()=>{
    if(source.verify)return source.verify(to,work.options.range.from);
    const end=await source.boundaryAt(to.bytes);
    if(end?.identity!==to.identity||end.bytes!==to.bytes||end.hash!==to.hash)throw stale();
   };
  }
  work.remaining=info.remaining;work.more=info.more;
  work.encoder=this.encoder(local);
  work.flowPolicy={replays:work.replays,trigger:work.replays?'rerun':once?'once':manual?'manual':ready,partial:info.partial,omittedImages:info.omittedImages,limits:stepLimits(policy),effort:policy.effort,pressure};
  const guard=async()=>{
   await source.validate();
   if(work.pinWorkspace&&(await source.workspace.describe())?.key!==scope.key)throw stale();
   if(this.owner.stopped||!await powerReady()||(await this.local.read(id)).version!==reserved.version||
     !await unchanged())throw stale();
  };
  const done=this.perform(source,data,work,guard,reserved,to)
   .then(status=>this.owner.status.set(id,status),()=>this.owner.status.set(id,once?'Dream interrupted. Check history.':'Dream interrupted. Check history before restarting tracking.'))
   .finally(()=>this.pending.delete(id));
  this.pending.set(id,done);
  if(manual)return {started:true};
  await done;
  return this.owner.status.get(id);
 }
 async perform(source,data,work,guard,reserved,to){
  const id=source.id;
  await guard();
  let overview;
  if(source.includeStatus)work.reportStatus=value=>{overview=value;};
  await this.memory.start(id,data,work,source.evidence,guard);
  const runId=this.memory.jobs.get(id)?.metrics.id;
  await this.memory.settled(id);
  const saved=await this.memory.store.read(id);
  if(runId&&saved.runs?.[0]?.id===runId&&['canceled','failed'].includes(saved.runs[0].status)){
   if(!work.staged&&saved.runs[0].status==='failed'&&saved.runs[0].reason!=='source')throw stale();
   await this.local.change(id,reserved.version,v=>{
    const last=saved.runs[0];
    Object.assign(v.dreamNotice,{status:last.status,run:runId});
    if(!reserved.schedule?.inFlight)return;
    delete v.schedule.inFlight;
    if(work.staged&&(last.status==='failed'||last.interrupted)){
     v.resume={id:runId,version:saved.version,from:hash(v.schedule.from),to,whole:!!work.options.range.whole,batch:work.checkpoint.batch};
     if(work.extractionDraft&&saved.runs[0].reason!=='access')v.resume.extraction=work.extractionDraft;
    }else delete v.resume;
   });
   if(saved.runs[0].status==='failed')return 'Dream failed. No changes saved.';
   this.memory.errors.delete(id);
   return 'Dream stopped. No changes saved.';
  }
  if(this.memory.errors.has(id))throw stale();
  if(!runId||saved.revisions.at(-1)?.id!==work.publishedHead||saved.runs?.[0]?.id!==runId||saved.runs[0].status!=='completed')throw stale();
  const completed=await this.local.change(id,reserved.version,v=>{
   delete v.dreamNotice;
   delete v.resume;
   if(work.hintRows)v.lastHints={id:runId,rows:work.hintRows};
   else delete v.lastHints;
   v.checkpoint={...work.checkpoint,id:runId,head:saved.revisions.at(-1)?.id??null};
   if(!same(saved.rejected,data.rejected))v.checkpoint.rejected=data.rejected;
   if(!work.replays&&work.flowPolicy.trigger!=='once'){
    if(work.continuation)v.schedule.continuation=work.continuation;
    else{
     v.schedule.from=to;delete v.schedule.continuation;
    }
    delete v.schedule.inFlight;
    this.savePosition(v);
   }
   v.projection={id:runId,at:this.now(),status:'pending',overview:!!overview};
  });
  // The host writes its overview and marked note blocks against a single
  // project version. Share that transaction between the two output ports.
  let host;
  const publish=()=>host??=Promise.resolve().then(()=>source.onSaved?.(overview)).catch(()=>'blocked');
  const checkIndex=async()=>{
   if(this.owner.stopped||this.memory.busy(id)||(await this.local.read(id)).version!==completed.version||
    await this.memory.provider()!==saved.runs[0].provider)throw stale();
   await (source.validateProjection||source.validate)();
  };
  const receipts=await execute({result:[],...projections},{
   result:()=>saved,
   memory:({result})=>result.revisions.at(-1),
   human:({result})=>result.runs[0].flow?.outcomes.filter(o=>o.human),
   overview:publish,
   notes:publish,
   sync:()=>work.updateIndex?.(checkIndex)??work.indexResult
  });
  await this.local.change(id,completed.version,v=>{
   v.projection.status=receipts.notes||'skipped';
   v.indexResult=receipts.sync&&{...receipts.sync,id:runId};
   if(receipts.sync?.requests)v.indexUsage=[{id:runId,count:receipts.sync.requests},...(v.indexUsage||[])].slice(0,200);
  });
  return 'Dream completed.';
 }
 async scan(source,local){
  if(local.dreamNotice&&!this.pending.has(source.id))return 'Previous Dream stopped. Review it before running again.';
  if(source.projectPaused)return 'Project paused.';
  const policy=local.schedule;
  const when=slot(policy,this.now());
  const timeDue=timed(policy.mode)&&this.now()>=when;
  if(!timeDue&&timed(policy.mode)){
   if(when)this.owner.next=Math.min(this.owner.next,when);
   return 'Waiting for a scheduled time.';
  }
  if(local.schedule.mode!=='manual'&&automaticNext(local,this.now()))return 'Automatic dream limit reached.';
  local=await this.linkedView(source,local);
  const info=await this.assess(source,local);
  // Retry at the first host tick after quiet. A later message moves the
  // deadline on the next assessment without consuming the calendar slot.
  if(info.quietUntil&&policy.mode!=='manual')this.owner.next=Math.min(this.owner.next,info.quietUntil);
  if(timeDue&&(info.empty||policy.mode==='delayed'&&info.pressure&&!info.pressure.due)){
   await this.local.change(source.id,local.version,d=>{d.schedule.afterSlot=this.now();});
   return info.reason||'Below threshold. Waiting for the next scheduled time.';
  }
  if(info.reason)return info.reason;
  if(local.schedule.mode==='manual')return info.pressure?.due?'Ready for a manual dream.':'Manual trigger.';
  if(!automaticTrigger(policy,info.pressure,this.now()))return 'Waiting for the trigger.';
  return this.dispatch(source);
 }
}
