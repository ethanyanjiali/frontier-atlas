import {ProjectMemory} from './memory-lifecycle.mjs';
import {dreamSource} from './dream-source.mjs';
import {currentFormat,projectFormat,projectStatus} from './state.mjs';
import {SessionImport,preserveConversation} from './import-session.mjs';
import {switchAgent} from './switch-agent.mjs';
import {linkedThreads,archive,prepareMemory,connectNotes,readMemory,memoryEvidence,syncNotes,saveChat} from './memory.mjs';
import {FinalAnalyses} from './final-analysis.mjs';
import {DreamClock} from './automatic.mjs';
import {planningProjectSources} from './planning-sources.mjs';
import {closureEntry,closureStatuses,outputIds,outputReferences} from './closure.mjs';
import {agentAdapters} from './adapters.mjs';
import {randomUUID} from 'node:crypto';
import {ProjectStore,scope,text,statuses,session} from './store.mjs';
import {resolveContext,sourcePage,contextMarkdown,scopedIds} from './context.mjs';
import {ProjectBridge} from './bridge.mjs';
import {HttpError} from '../../lib/http.mjs';
export class Projects{
 constructor({directory,graphId,knowledge,generation,sessions,memories,automatic=false,onDreamHealth,canWrite=async()=>true}){Object.assign(this,{graphId,knowledge,canWrite,automatic,sessions,memories});this.lifecycle=new ProjectMemory(this);this.importSession=new SessionImport(this);this.launches=new Map();this.handoffs=new Map();this.store=new ProjectStore(directory);this.analyses=new FinalAnalyses({store:this.store,knowledge,generation,canWrite});this.planning=planningProjectSources({store:this.store,graphId});this.bridge=new ProjectBridge(this);this.auto=new DreamClock({canWrite,report:onDreamHealth,onIdle:()=>this.memories?.scheduler?.tick(async id=>dreamSource(this,await this.store.get(id)))});}
 async openIndex(wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  const load=()=>this.store.init({canWrite:this.canWrite});
  try{return await load();}
  catch(error){
   if(!this.automatic||!['EBUSY','EAGAIN'].includes(error.code))throw error;
   await wait(1000);
   return load();
  }
 }
 async init(){this.indexReady=this.openIndex();await this.indexReady;
  // The clock only needs the project index. A slow artifact catalog or an
  // unavailable terminal must not block automatic work on other projects.
  if(this.automatic)this.auto.start();
  await this.restoreConnections().catch(()=>console.warn('Could not restore project connections. Open agent to retry.'));
  return this;}
 async restoreConnections(){
  if(!this.sessions?.terminal?.refreshContext||!await this.canWrite())return;
  let catalog;
  for(const p of await this.store.all()){
   const session=p.sessions.find(s=>s.id===p.currentSessionId);
   if(![1,currentFormat].includes(p.formatVersion)||p.contextRevoked||!session?.contextFile)continue;
   try{
    catalog??=this.knowledge.catalog();
    await this.renewConnection(p.id,{project:p,...resolveContext(p,await catalog)});
   }catch{console.warn('Could not restore a project connection; Show/Open agent can retry.');}
  }
 }
 async renewConnection(id,restored){
  const context=restored??await this.context(id),p=context.project,session=p.sessions.find(s=>s.id===p.currentSessionId);
  if(p.contextRevoked||session?.surface==='desktop'||!session?.contextFile||!this.sessions?.terminal?.refreshContext)return false;
  const connection=await this.bridge.connect(id,session.id);
  try{
   // Startup restores the saved file only. Finding a live continuation is for explicit session operations.
   const result=await this.sessions.terminal.refreshContext(restored?{...session,pinned:true}:session,contextMarkdown(p,context,connection));if(!result){this.bridge.tokens.delete(connection.token);return false;}this.bridge.activate(connection.token);return true;}
  catch(error){this.bridge.tokens.delete(connection.token);throw error;}
 }
 async connectionNotice(p,message){
  const session=p.sessions.find(s=>s.id===p.currentSessionId);
  if(session?.contextFile&&this.sessions?.terminal?.refreshContext)await this.sessions.terminal.refreshContext(session,'# Atlas project connection\n\n'+message+'\n\nRe-read this same CONTEXT.md path after reopening the original project in Atlas. Do not ask for a new handoff or use an old port/token. This file is connection metadata, not project output.\n');
 }
 async writable(){if(!await this.canWrite())throw new HttpError('This graph is read-only.',423);}
 adapters(){
  return (this.sessions?.list?.()||agentAdapters).map(a=>{
   const {progressCheck,progressReports,...capabilities}=a.capabilities;
   return {...a,capabilities:{...capabilities,projectImport:!!this.sessions?.importers?.has(a.id)}};
  });
 }
 async list(){return {graphId:this.graphId,handoffs:this.handoffStatus(),adapters:this.adapters(),canWrite:await this.canWrite(),projects:await this.store.all()};}
 async create(input){await this.writable();return this.store.create(input);}
 async schedules(){
  const saved=await this.memories?.scheduler?.recurring?.()||{};
  const result={};
  for(const p of await this.store.all())if(saved[p.id])result[p.id]=saved[p.id];
  return result;
 }
 async memoryModels(){
  if(!this.memories?.models)throw new HttpError('Project memory is unavailable.',409);
  return this.memories.models();
 }
 async memoryTarget({model,provider,extractionTokens}){
  if(!model&&!provider&&extractionTokens===undefined)return {};
  if(!this.memories?.target)throw new HttpError('Project memory is unavailable.',409);
  return this.memories.target({model,provider,extractionTokens});
 }
 async upgradeMemory(id,{version,model,provider}){
  await this.writable();
  const target=await this.memoryTarget({model,provider});
  const available=()=>{
   if(this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);
  };
  available();
  if(!Number.isSafeInteger(version))throw new HttpError('Reload the project before upgrading.',409);
  let restore;
  try{
   await this.store.change(id,version,async p=>{
    available();
    if(projectFormat(p)!==1)throw new HttpError('This project is not in the legacy format.',409);
    const connected=p.sessions.find(s=>s.id===p.currentSessionId);
    // Closed projects may no longer have a checkout. Defer workspace setup until launch.
    if(!closureStatuses.includes(p.status)&&connected?.directory){
     restore=await prepareMemory(connected.directory,p,null,{upgrade:true});
     connected.memoryFolder=true;
    }
    p.formatVersion=currentFormat;
   });
  }catch(error){
   if(restore)await restore().catch(()=>{});
   if(error.status)throw error;
   throw new HttpError('Could not create project memory. Check the working folder and its permissions.',409);
  }
  this.lifecycle.enqueue(await this.store.get(id),'enable',target);
  return {formatVersion:currentFormat};
 }
 async setupNotes(id,{version}){
  await this.writable();
  if(!Number.isSafeInteger(version))throw new HttpError('Reload the project before connecting working notes.',409);
  const validate=async()=>{
   await this.writable();
   if(this.launches.has(id)||this.lifecycle.tasks.has(id)||this.memories?.busy?.(id))
    throw new HttpError('Wait for the current project operation to finish.',409);
  };
  const next=await this.store.change(id,version,async p=>{
   const session=p.sessions.find(s=>s.id===p.currentSessionId);
   if(p.formatVersion!==2||closureStatuses.includes(p.status)||p.contextRevoked||!['codex','antigravity'].includes(session?.client)||
      !session.reference||!session.directory||!(session.imported||session.memoryFolder))
    throw new HttpError('Choose an active Codex or Antigravity project with a verified working folder.',409);
   try{await connectNotes(session.directory,p,validate);}
   catch(error){
    if(error.status)throw error;
    throw new HttpError('Could not connect working notes. Check the folder and AGENTS.md permissions.',409);
   }
   session.memoryFolder=true;
   session.agentInstructions=true;
   return p;
  });
  await this.lifecycle.sync(id,next);
  return {version:next.version,notesWarning:this.lifecycle.warnings.has(id)};
 }
 async memory(id,query,notes=false){
  const p=await this.store.get(id);
  if(p.formatVersion!==currentFormat)throw new HttpError('Project memory requires format v2.',409);
  return readMemory(this.store.directory,p,query,notes);
 }
 evidence(id,options,reader){return memoryEvidence(this,id,options,reader);}
 async memoryScopes(){
  return (await this.store.all()).filter(p=>p.formatVersion===2).map(({id,name})=>({id,name}));
 }
 async longTerm(id,input){
  const p=await this.store.get(id);
  if(!this.memories||p.formatVersion!==2)throw new HttpError('Project memory is unavailable.',409);
  if(!input){
   const result=await this.memories.view(id);
   result.preparing=this.lifecycle.tasks.get(id)?.event;
   result.notesWarning=this.lifecycle.warnings.has(id);
   if(this.lifecycle.failed.has(id))result.error='Memory could not finish. Check your provider and access, then retry in Maintenance.';
   if(this.memories.scheduler)result.schedule=await this.memories.scheduler.settings(dreamSource(this,p)).catch(()=>null);
   return result;
  }
  const flow=this.memories.scheduler?.flow;
  if(flow&&input.action==='dream-notice'){
   const result=await flow.notice(dreamSource(this,p),input);
   return result?{...result,name:p.name}:{};
  }
  if(flow&&input.action==='dream-index-stats')return flow.indexStats(id);
  if(flow&&input.action==='dream-view'){
   const source=dreamSource(this,p,{preview:true});
   // Only the complete view can authorize a run. A slow chat reader must
   // not prevent inspecting the last report or stopping a running Dream.
   const snapshot=input.snapshot===true;
   const watching=!snapshot&&!this.memories.busy(id);
   const token=watching?flow.watch(source):undefined;
   if(input.watch&&input.watch===await token)return {unchanged:true};
   const [report,settings,watch]=await Promise.all([this.memories.dream(id,source),flow.details(source,{snapshot}),token]);
   return {...report,settings:{...settings,surface:p.sessions.find(s=>s.id===p.currentSessionId)?.surface,client:source.identity?.client||'codex',sessionHint:source.identity?.reference?.slice(0,8)},watch};
  }
  if(input.action!=='history')await this.writable();
  if(flow&&input.action==='dream-defaults'){await flow.setDefaults(input);return {saved:true};}
  if(flow&&input.action==='dream-index')return flow.configureIndex(dreamSource(this,p),input);
  if(flow&&input.action==='dream-consult'){await flow.configureConsult(dreamSource(this,p),input);return {saved:true};}
  if(flow&&input.action==='dream-batch')return flow.configureBatch(dreamSource(this,p),input);
  if(flow&&input.action==='dream-files'){await flow.configureFiles(dreamSource(this,p),input);return {saved:true};}
  if(flow&&input.action==='dream-preview')return flow.previewOnce(dreamSource(this,p),input.rerun===true);
  if(flow&&input.action==='dream-stop')return flow.stopRun(id,input.runId);
  if(flow&&input.action==='dream-now')return flow.dispatch(dreamSource(this,p),input);
  if(['archive-preview','archive-chat'].includes(input.action))return saveChat(this,p,input);
  if(['sync-preview','sync'].includes(input.action)){
   const result=await syncNotes(this,p,input);
   if(input.action==='sync'||!result.changes.length)this.lifecycle.warnings.delete(id);
   return result;
  }
  if(input.action==='schedule'&&this.memories.scheduler){
   await this.memories.scheduler.configure(dreamSource(this,p),input);
   return this.longTerm(id);
  }
  const validate=async()=>{
   const current=await this.store.get(id);
   if(current.version!==p.version)throw new HttpError('Project changed. Check access and preview again.',409);
  };
  const result=await this.memories.operate(id,input,options=>this.evidence(id,options),undefined,validate);
  if(input.action==='run'){
   this.lifecycle.failed.delete(id);
   void this.memories.settled(id).then(()=>this.lifecycle.sync(id)).catch(()=>this.lifecycle.warnings.add(id));
  }
  if(['save','approve','forget','revoke','reinstate','restore','review'].includes(input.action))
   await this.lifecycle.sync(id).catch(()=>this.lifecycle.warnings.add(id));
  return result;
 }
 async preview(id){const c=await this.context(id);return {filename:'CONTEXT.md',revision:c.revision,markdown:contextMarkdown(c.project,c),credentialsIncluded:false};}
 async scopedArtifactIds(items){
  await this.indexReady;
  const projects=await this.store.all();
  if(!projects.length||items?.length===0)return new Set();
  const catalog=items&&this.knowledge.scopeCatalog?await this.knowledge.scopeCatalog(items):await this.knowledge.catalog();
  return scopedIds(projects,catalog);
 }
 async context(id){const p=await this.store.get(id),catalog=await this.knowledge.catalog();const labels=Object.fromEntries([...catalog.nodes.map(s=>['node:'+s.id,s.title]),...catalog.artifacts.map(s=>['artifact:'+s.id,s.title])]);return {project:p,selectionLabels:Object.fromEntries([...p.scope,...p.excluded].map(s=>[s.type+':'+s.id,labels[s.type+':'+s.id]||'Unavailable source'])),...resolveContext(p,catalog)};}
 async discover(q='',type=''){const c=await this.knowledge.catalog();return sourcePage({sources:[...c.nodes.map(n=>({...n,type:'node'})),...c.artifacts.map(a=>({...a,type:'artifact'}))].filter(s=>!type||s.type===type),revision:null},{q,limit:50});}
 async update(id,input){await this.writable();if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before saving.',409);
 const patch={};for(const field of ['name','objective'])if(input[field]!==undefined){patch[field]=text(input[field],field==='name'?160:12000);if(field==='name'&&!patch[field])throw new HttpError('Give the project a name.');}
 if(input.status!==undefined){if(!statuses.includes(input.status))throw new HttpError('Invalid project status.');patch.status=input.status;}
 for(const key of ['scope','excluded'])if(input[key]!==undefined)patch[key]=scope(input[key]);
 const closing=closureStatuses.includes(patch.status);
 if(!closing&&(input.artifactIds!==undefined||input.note!==undefined))throw new HttpError('Output artifacts belong to a project closure.');
 const ids=closing?outputIds(input.artifactIds):[];
 const entry=closing?closureEntry(patch.status,text(input.note??'',12000),ids,ids.length?await this.knowledge.catalog():{artifacts:[]}):null;
 const saved=await this.store.change(id,input.version,p=>{
  if(patch.status==='paused'){
   if(projectStatus(p)!=='active')throw new HttpError('Only active projects can be paused.',409);
   if(this.launches.has(id)||this.lifecycle.tasks.has(id)||this.memories?.busy?.(id)||this.memories?.scheduler?.flow?.pending.has(id))
    throw new HttpError('Wait for the current memory update or agent operation to finish before pausing.',409);
   p.pausedAt=new Date().toISOString();
   p.startedAt??=p.createdAt;
  }else if(patch.status){
   if(projectStatus(p)==='paused'&&!closing&&patch.status!=='active')throw new HttpError('Resume this project before changing its status.',409);
   delete p.pausedAt;
  }
  if(entry){if(closureStatuses.includes(p.status))throw new HttpError('This project is already closed. Reopen it before closing again.',409);if(p.progress.length>=5000)throw new HttpError('Progress history limit reached.',413);p.progress.push(entry);}Object.assign(p,patch);return p;});
 if(entry){
  this.analyses.start(saved);
  if(saved.status==='completed')this.lifecycle.enqueue(saved,'completion');
 }
 return saved;}
 async addOutputs(id,input){
  await this.writable();
  if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before saving.',409);
  const ids=outputIds(input.artifactIds);
  if(!ids.length)throw new HttpError('Choose at least one output artifact.');
  const additions=outputReferences(ids,await this.knowledge.catalog());
  const saved=await this.store.change(id,input.version,p=>{
   const entry=p.progress.findLast(e=>e.kind==='closure');
   if(p.status!=='completed'||entry?.outcome!=='completed')throw new HttpError('Select a completed project with a completion entry.',409);
   const existing=new Set(entry.artifacts.map(a=>a.id));
   if(ids.some(id=>existing.has(id)))throw new HttpError('An artifact is already attached to this completion.',409);
   if(existing.size+ids.length>50)throw new HttpError('A project completion can have up to 50 artifacts.');
   entry.artifacts.push(...additions);
   return p;
  });
  this.analyses.start(saved);return saved;
 }
 async closeProject(id,input){if(!closureStatuses.includes(input.status))throw new HttpError('Choose Complete or Abandon.');return this.update(id,{version:input.version,status:input.status,note:input.note,artifactIds:input.artifactIds});}
 // Capture the outgoing end outside the writer queue. A switch never
 // acknowledges unread evidence. Only a successful Dream moves its cursor.
 async changePrimary(id,version,update,nextId){
  const previous=await this.store.get(id);
  if(previous.version!==version)throw new HttpError('Project changed. Reload before switching.',409);
  const outgoing=previous.sessions.find(s=>s.id===previous.currentSessionId);
  let end=null;
  if(outgoing?.reference&&outgoing.id!==nextId&&!previous.contextRevoked&&previous.formatVersion===2){
   try{
    const [thread]=linkedThreads(this.sessions,{sessions:[outgoing]});
    const point=await thread?.boundary();
    if(point&&Number.isSafeInteger(point.bytes)&&point.bytes>=0&&typeof point.identity==='string'&&typeof point.hash==='string')
     end={identity:point.identity,bytes:point.bytes,hash:point.hash};
   }catch{/* The paused conversation can catch up when made primary again. */}
   await this.writable();
  }
  return this.store.change(id,version,async(p,data)=>{
   const result=await update(p,data);
   if(outgoing&&p.currentSessionId!==outgoing.id){
    const old=p.sessions.find(s=>s.id===outgoing.id);
    if(old&&!old.detached){if(end)old.dreamEnd=end;else delete old.dreamEnd;}
   }
   const primary=p.sessions.find(s=>s.id===p.currentSessionId);
   if(primary)delete primary.dreamEnd;
   return result;
  });
 }
 async addSession(id,input){await this.writable();if(this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);const value=session(input);if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before saving.',409);const updated=await this.changePrimary(id,input.version,p=>{if(p.sessions.length>=100)throw new HttpError('Session limit reached.',413);const s={...value,id:randomUUID(),createdAt:new Date().toISOString()};p.sessions.push(s);p.currentSessionId=s.id;delete p.contextRevoked;delete p.progressCheck;delete p.activityBaseline;return p;});this.bridge.revoke(id);return updated;}
 async changeSession(id,input){
  await this.writable();
  const available=()=>{
   if(this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);
  };
  available();
  const previous=await this.store.get(id);
  if(input.version!==previous.version)throw new HttpError('Project changed. Reload before switching sessions.',409);
  const current=previous.sessions.find(s=>s.id===previous.currentSessionId);
  if(current?.client!=='claude-code'||!(current.reference||current.url))throw new HttpError('Connect Claude Code before changing its session.',409);
  const reference=text(input.reference??'',200).toLowerCase();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(reference))throw new HttpError('Paste the full Claude Code session ID, including the hyphens.');
  if(current.pinned&&current.reference===reference)throw new HttpError('This session is already connected.');
  // Keep the old record for conversation history. Never inherit its handoff path.
  const next=session({client:current.client,label:current.label,directory:current.directory,reference,pinned:true});
  const activity=await this.sessions?.activity?.(next,{refresh:true});
  if(!activity?.bytes)throw new HttpError('Could not find a unique saved Claude Code session with that ID on this Mac. Check the ID and try again.',422);
  await this.writable();
  const updated=await this.changePrimary(id,input.version,p=>{
   available();
   const saved=p.sessions.find(s=>s.client===next.client&&s.reference===reference);
   if(saved){
    saved.pinned=true;delete saved.detached;p.currentSessionId=saved.id;
   }else{
    if(p.sessions.length>=100)throw new HttpError('Session limit reached.',413);
    p.currentSessionId=randomUUID();
    p.sessions.push({...next,id:p.currentSessionId,createdAt:new Date().toISOString()});
   }
   delete p.contextRevoked;
   delete p.progressCheck;
   delete p.activityBaseline;
   p.sharedContext=null;
   delete p.lastSharedAt;
   return p;
  });
  this.bridge.revoke(id);
  // Retire only the saved path, even when automatic continuation resolution is ambiguous.
  current.pinned=true;
  try{await this.connectionNotice(previous,'This project switched to a different Claude Code session.');}
  catch{console.warn('The previous project token was revoked but its offline notice could not be written.');}
  return updated;
 }
 checkConversationChange(id){
  if(this.launches.has(id)||this.lifecycle.tasks.has(id)||this.memories?.busy?.(id)||this.memories?.scheduler?.flow.pending.has(id))
   throw new HttpError('Wait for project activity to finish before changing conversations.',409);
 }
 async selectSession(id,input){
  await this.writable();
  this.checkConversationChange(id);
  if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before saving.',409);
  const previous=await this.store.get(id);
  const updated=await this.changePrimary(id,input.version,p=>{
   this.checkConversationChange(id);
   const target=p.sessions.find(s=>s.id===input.sessionId);
   if(!target)throw new HttpError('Session not found.',404);
   delete target.detached;
   p.currentSessionId=target.id;
   delete p.contextRevoked;delete p.progressCheck;delete p.activityBaseline;
   p.sharedContext=null;delete p.lastSharedAt;
   return p;
  },input.sessionId);
  this.bridge.revoke(id);
  if(previous.currentSessionId!==input.sessionId)
   await this.connectionNotice(previous,'Another conversation is now primary.').catch(()=>{});
  return updated;
 }
 async progress(id,input,sessionId=null){await this.writable();const note=text(input.text,12000);if(!note)throw new HttpError('Write a progress note.');const revision=text(input.contextRevision||'',80);return this.store.change(id,undefined,p=>{if(sessionId)throw new HttpError('Agent connections are read-only.',403);if(closureStatuses.includes(p.status))throw new HttpError('Reopen the project before adding progress.',409);if(p.progress.length>=5000)throw new HttpError('Progress history limit reached.',413);p.progress.push({id:randomUUID(),at:new Date().toISOString(),text:note,sessionId:null,actor:'user',contextRevision:revision});return p;});}
 async addBranches(id,input){await this.writable();if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before saving.',409);if(!Array.isArray(input.ids))throw new HttpError('Choose branches from the graph.');const branches=scope(input.ids.map(id=>({type:'node',id,descendants:true})));if(!branches.length)throw new HttpError('Choose at least one branch.');const catalog=await this.knowledge.catalog(),nodes=new Map(catalog.nodes.map(n=>[n.id,n]));for(const b of branches)if(!nodes.has(b.id))throw new HttpError('A selected branch is no longer available.',409);return this.store.change(id,input.version,p=>{for(const b of branches){let cursor=b.id;const seen=new Set();while(cursor&&!seen.has(cursor)){seen.add(cursor);if(p.excluded.some(e=>e.type==='node'&&e.id===cursor))throw new HttpError('This branch is excluded. Remove its exclusion first.',409);cursor=nodes.get(cursor)?.parentId;}const existing=p.scope.find(s=>s.type==='node'&&s.id===b.id);if(existing)existing.descendants=true;else p.scope.push(b);}scope(p.scope);return p;});}
 async source(id,ref){if(!['node','artifact'].includes(ref.type)||typeof ref.id!=='string')throw new HttpError('Invalid source.',400);const c=await this.context(id);if(!c.sources.some(s=>s.type===ref.type&&s.id===ref.id))throw new HttpError('Source is outside this project context.',403);return ref.key?this.knowledge.file(ref):this.knowledge.read(ref);}
 async handoff(id){await this.writable();const c=await this.context(id),sessionId=c.project.currentSessionId;if(!sessionId)throw new HttpError('Link an agent session first.');const connection=await this.bridge.connect(id,sessionId);try{await this.store.change(id,c.project.version,p=>{delete p.contextRevoked;p.sharedContext=c.entries;p.lastSharedAt=new Date().toISOString();});}catch(error){this.bridge.tokens.delete(connection.token);throw error;}this.bridge.activate(connection.token);return {markdown:contextMarkdown(c.project,c,connection),expiresAt:connection.expiresAt};}
 async revoke(id){await this.writable();if(this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);const p=await this.store.change(id,undefined,p=>{p.contextRevoked=true;return p;});this.bridge.revoke(id);await this.connectionNotice(p,'Context access was revoked. Reconnect explicitly in Atlas to grant access again.');return {revoked:true};}
 async disconnect(id,input){
  await this.writable();if(this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);
  if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before disconnecting.',409);
  const previous=await this.store.get(id);
  if(previous.version!==input.version)throw new HttpError('Project changed. Reload before disconnecting.',409);
  const target=input.sessionId??previous.currentSessionId;
  if(input.sessionId!==undefined&&!previous.sessions.some(s=>s.id===target&&!s.detached))
   throw new HttpError('Conversation is no longer linked.',409);
  if(target!==previous.currentSessionId){
   return this.store.change(id,input.version,d=>{
    if(this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);
    d.sessions.find(s=>s.id===target).detached=true;
    return d;
   });
  }
  const staged=input.copyPrevious===true?await preserveConversation(this,previous):null;
  let p;
  try{
   p=await this.store.change(id,input.version,d=>{
    if(this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);
    if(staged)d.memory={...staged.memory,mentions:d.memory?.mentions||[]};
    const current=d.sessions.find(s=>s.id===target);
    if(current)current.detached=true;
    const next=input.sessionId&&d.sessions.findLast(s=>!s.detached&&s.reference);
    if(next){d.currentSessionId=next.id;delete next.dreamEnd;delete d.contextRevoked;}
    else{d.contextRevoked=true;delete d.currentSessionId;}
    delete d.progressCheck;delete d.activityBaseline;d.sharedContext=null;delete d.lastSharedAt;return d;});
  }catch(e){await staged?.discard().catch(()=>{});throw e;}
  await staged?.retire().catch(()=>{});
  this.bridge.revoke(id);await this.connectionNotice(previous,'This agent was disconnected. Reconnect explicitly in Atlas to grant access again.');return p;
 }
 async conversationStats(id){
  const p=await this.store.get(id),threads=[];
  let saved;
  for(const session of p.sessions){
   if(session.detached||!(session.reference||session.url))continue;
   let stats;
   if(!p.contextRevoked&&session.id===p.currentSessionId){
    try{stats=await this.sessions?.localStats?.(session);}catch{/* Preserve the last good readings. */}
   }
   if(session.stats&&!session.stats.saved){
    if(!stats||stats.partial&&!session.stats.partial)stats=session.stats;
    else if(!stats.title&&session.stats.title)stats={...stats,title:session.stats.title};
   }
   if(!stats&&session.stats?.archiveKey===p.memory?.key)stats=session.stats;
   if(!stats&&p.memory?.key){
    if(!saved){
     saved=new Map();
     const copy=await archive(this.store.directory,p).catch(()=>null);
     for(const m of copy?.messages||[]){
      const row=saved.get(m.session)||{saved:true,archiveKey:p.memory.key,total:0,users:0};
      row.total++;
      if(m.role==='user')row.users++;
      if(m.role==='transcript')row.transcript=true;
      if(m.sourceAt&&(!row.lastAt||m.sourceAt>row.lastAt))row.lastAt=m.sourceAt;
      saved.set(m.session,row);
     }
    }
    stats=saved.get(session.id);
   }
   if(stats)threads.push({id:session.id,...stats});
  }
  const updates=new Map();
  for(const {id:sessionId,...stats} of threads){
   const old=p.sessions.find(s=>s.id===sessionId).stats;
   if(JSON.stringify(old)!==JSON.stringify(stats))updates.set(sessionId,stats);
  }
  if(updates.size&&!p.contextRevoked&&p.formatVersion===currentFormat&&await this.canWrite()){
   // A display-only cache shares the atomic writer but cannot change the
   // project's version, last edit time, grants, or Dream checkpoints.
   await this.store.change(null,null,async(_,data)=>{
    const current=data.projects.find(row=>row.id===id);
    if(current?.version!==p.version||!await this.canWrite())throw new Error('Stale conversation statistics');
    for(const s of current.sessions)if(updates.has(s.id)&&!s.detached)s.stats=updates.get(s.id);
   }).catch(()=>{/* A cache failure never blocks the Overview. */});
  }
  return {version:p.version,threads};
 }
 async agentStatus(id){
  const p=await this.store.get(id),connected=p.sessions.find(s=>s.id===p.currentSessionId),result={sessionId:connected?.id||null,running:null};
  if(!(connected?.reference||connected?.url)||!this.sessions?.terminal?.isRunning||!await this.canWrite())return result;
  if((connected.surface||await this.sessions.surface?.(connected))==='desktop')return {...result,surface:'desktop'};
  try{if(this.sessions.resolve)result.reference=(await this.sessions.resolve(connected)).reference;const running=await this.sessions.terminal.isRunning(connected);if(typeof running==='boolean')result.running=running;}catch{}
  return result;
 }
 handoffStatus(){
  return Object.fromEntries([...this.handoffs].map(([id,state])=>[id,{
   ...state,...(state.phase==='memory'?this.memories?.progress?.(id):null)
  }]));
 }
 async launch(id,input){
  if(input.dismissHandoff){
   await this.writable();
   if(!this.launches.has(id)&&this.handoffs.get(id)?.key===input.dismissHandoff)this.handoffs.delete(id);
   return {};
  }
  if(!input.switchAgent||input.background!==true)return this.executeLaunch(id,input);
  await this.writable();
  const p=await this.store.get(id);
  if(p.version!==input.version||this.launches.has(id))throw new HttpError('Check the current project before switching.',409);
  const state={client:input.client,surface:input.surface,allowPartial:input.allowPartial===true,confirmDesktopFolder:input.confirmDesktopFolder===true,desktopReference:input.desktopReference,phase:'preparing',version:p.version};
  state.key=randomUUID();
  this.handoffs.set(id,state);
  void this.executeLaunch(id,input,phase=>{state.phase=phase;}).then(result=>{
   Object.assign(state,result,{phase:result.needsConfirmation?'confirm':result.opened?'opened':'cancelled'});
  },error=>{state.phase='failed';state.error=error.message;});
  return {background:true,handoff:{...state}};
 }
 async executeLaunch(id,input,progress){if(this.launches.has(id))throw new HttpError('The agent is already opening.',409);const job=this.launchJob(id,input,progress);this.launches.set(id,job);try{return await job;}catch(error){throw error.status?error:new HttpError(error.message||'Could not open the agent.',502);}finally{this.launches.delete(id);}}
 async launchJob(id,input,progress){
  await this.writable();
  const terminal=this.sessions?.terminal;if(!terminal)throw new HttpError('Terminal launch is unavailable. Refresh Atlas to load this feature.',503);
  let p=await this.store.get(id);if(!Number.isSafeInteger(input.version)||input.version!==p.version)throw new HttpError('Project changed. Reload before opening the agent.',409);
  if(![1,currentFormat].includes(p.formatVersion))throw new HttpError('This project requires a newer version of Atlas.',409);
  const usesMemory=p.formatVersion===currentFormat;
  if(input.switchAgent===true&&!usesMemory)throw new HttpError('Enable project memory in the Memory tab before switching agents.',409);
  if(input.switchAgent===true)return switchAgent(this,p,input,progress);
  let connected=p.sessions.find(s=>s.id===p.currentSessionId);const client=connected?.reference||connected?.url?connected.client:input.client||connected?.client||'codex';
  if(input.surface!==undefined){
   if(!['desktop','terminal'].includes(input.surface))throw new HttpError('Choose Terminal or the desktop app.',400);
   if(connected?.reference||connected?.url)throw new HttpError('Use Switch agent to change how a linked conversation opens.',409);
   if(input.surface==='desktop'){
    const adapter=this.adapters().find(a=>a.id===client);
    if(!usesMemory||!adapter?.capabilities.desktopLaunch||!['codex','antigravity'].includes(client))
     throw new HttpError('Desktop start is unavailable for this project or agent.',400);
    if(client==='antigravity'){
     if(!adapter.capabilities.projectImport||!this.sessions.startAntigravityDesktop||!this.sessions.desktopImporter)
      throw new HttpError('Antigravity desktop linking is unavailable.',503);
     // The desktop app owns creation. Only a confirmed picker selection
     // can supply the project session ID and working directory.
     const opened=await this.sessions.startAntigravityDesktop();
     if(!opened?.opened)throw new HttpError('Could not open Antigravity desktop.',502);
     return {opened:true,desktop:true,needsLink:true};
    }
    if(!this.sessions.openDesktop||!terminal.workspaceMemory)throw new HttpError('Codex desktop launch is unavailable.',503);
    return this.openSession(p,connected,client,'desktop');
   }
  }
  return this.openSession(p,connected,client);
 }
 async openDesktopSession(p,connected,switching=false){
  const id=p.id;
  const starting=connected.launchState==='prepared'&&connected.client==='codex'&&connected.surface==='desktop'&&!switching;
  if(starting){
   await prepareMemory(connected.directory,p);
   connected.memoryFolder=true;
   await this.lifecycle.sync(id,p);
  }
  const opened=await this.sessions.openDesktop(connected);
  if(!opened?.opened)throw new HttpError('Could not open the desktop app.',409);
  if(starting){
   await this.store.change(id,p.version,d=>{
    const s=d.sessions.find(s=>s.id===connected.id);
    Object.assign(s,{launchState:'opened',openedAt:new Date().toISOString(),memoryFolder:true,readOnlyContext:true});
    delete d.contextRevoked;
   });
   return {...opened,desktop:true,sessionId:connected.id};
  }
  if(switching){
   await this.store.change(id,p.version,d=>{d.sessions.find(s=>s.id===connected.id).surface='desktop';});
   this.bridge.revoke(id);
  }
  return {...opened,...(switching?{desktop:true,resumed:true,sameThread:true}:{}),sessionId:connected.id};
 }
 async openSession(p,connected,client,surface){
  const id=p.id,usesMemory=p.formatVersion===currentFormat,terminal=this.sessions.terminal;
  const firstDesktop=surface==='desktop'&&!connected?.reference&&!connected?.url;
  if(surface&&!firstDesktop)connected={...connected,surface};
  if(connected?.reference&&(connected.surface||await this.sessions.surface?.(connected))==='desktop'){
   return this.openDesktopSession(p,connected,!!surface);
  }
  if((connected?.reference||connected?.url)&&await terminal.focus?.(connected)){
   const active=[...this.bridge.tokens.values()].some(c=>c.projectId===id&&c.sessionId===connected.id&&c.expires>Date.now());
   // A backend restart expires the bridge, even if the external agent stayed open.
   // Refresh its original connection file without injecting input into the agent.
   if(!active&&terminal.refreshContext){
    await this.writable();const context=await this.context(id),connection=await this.bridge.connect(id,connected.id);
    try{const renewed=await terminal.refreshContext(connected,contextMarkdown(context.project,context,connection));if(renewed){await this.store.change(id,context.project.version,d=>{delete d.contextRevoked;if(renewed.contextFile){const s=d.sessions.find(s=>s.id===connected.id);if(!s.contextFile)s.readOnlyContext=true;s.contextFile=renewed.contextFile;}d.sharedContext=context.entries;d.lastSharedAt=new Date().toISOString();});this.bridge.activate(connection.token);}else this.bridge.tokens.delete(connection.token);}
    catch(error){this.bridge.tokens.delete(connection.token);throw error;}
   }
   // A crash after Terminal dispatch can leave a prepared record while its
   // native agent is already running. Never bootstrap it again on a later resume.
   if(connected.launchState==='prepared')await this.store.change(id,undefined,d=>{const s=d.sessions.find(s=>s.id===connected.id);s.launchState='opened';s.openedAt=new Date().toISOString();});
   if(surface)await this.store.change(id,undefined,d=>{d.sessions.find(s=>s.id===connected.id).surface=surface;});
   return {opened:true,focused:true,...(surface?{sameThread:true}:{}),sessionId:connected.id};
  }
  const prepared=await terminal.prepare({client,session:connected,name:p.name});if(!prepared)return {cancelled:true};
  await this.writable();
  if(!surface||firstDesktop)p=await this.store.change(id,p.version,async d=>{
   const existing=d.sessions.find(s=>s.id===d.currentSessionId);
   if(existing&&(existing.reference||existing.url)){existing.reference=prepared.reference;existing.directory=prepared.directory;return d;}
   if(!existing&&d.sessions.length>=100)throw new HttpError('Session history limit reached.',413);
   const reference=await terminal.create(firstDesktop?{...prepared,desktopHandoff:'.atlas/'+id+'/BRIEF.md'}:prepared,d.name);
   if(!this.sessions.customProtocol?.(client)&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reference))throw new HttpError('The agent returned an invalid session ID.',502);
   const value={id:existing?.id||randomUUID(),client,label:d.name,reference,url:'',directory:prepared.directory,launchState:'prepared',createdAt:new Date().toISOString()};
   if(firstDesktop)value.surface='desktop';
   if(existing)Object.assign(existing,value);else d.sessions.push(value);d.currentSessionId=value.id;return d;
  });
  if(!surface||firstDesktop)connected=p.sessions.find(s=>s.id===p.currentSessionId);
  if(firstDesktop)return this.openDesktopSession(p,connected);
  if(usesMemory&&terminal.workspaceMemory){
   await prepareMemory(prepared.directory,p);
   // Project import can finish before the workspace exists. Populate the
   // prepared checkout before the terminal reads it, without starting AI.
   connected.memoryFolder=true;
   await this.lifecycle.sync(id,p);
  }
  const context=await this.context(id),connection=await this.bridge.connect(id,connected.id);
  try{
   const opened=await terminal.open(prepared,connected,{markdown:contextMarkdown(context.project,context,connection),fresh:connected.launchState==='prepared',handoff:connected.imported===true&&!connected.contextFile,memory:usesMemory});
   if(this.sessions.customProtocol?.(client)&&opened?.opened!==true)throw new HttpError('Project agent terminal launch was not confirmed.',409);
   await this.store.change(id,surface?p.version:undefined,d=>{const s=d.sessions.find(s=>s.id===connected.id);if(surface)s.surface=surface;if(connected.launchState==='prepared'||!connected.contextFile)s.readOnlyContext=true;delete d.contextRevoked;if(usesMemory&&terminal.workspaceMemory)s.memoryFolder=true;s.launchState='opened';s.openedAt=new Date().toISOString();if(opened?.contextFile)s.contextFile=opened.contextFile;d.sharedContext=context.entries;d.lastSharedAt=s.openedAt;});
   this.bridge.activate(connection.token);
  }catch(error){this.bridge.tokens.delete(connection.token);throw error;}
  return {opened:true,...(surface?{resumed:true,sameThread:true}:{}),sessionId:connected.id};
 }
 async busy(){return this.lifecycle.tasks.size>0||this.memories?.busy()||this.analyses.jobs.size>0||this.launches.size>0;}
 async close(){this.memories?.stop();await this.lifecycle.close();await this.auto.close();await this.memories?.close();await Promise.allSettled([...this.launches.values()]);await this.analyses.settled();await this.bridge.close();for(const p of await this.store.all())if(!p.contextRevoked)try{await this.connectionNotice(p,'Atlas is offline. Live context is unavailable until Atlas reopens. Continue with local files and working notes. No progress report is required.');}catch{}await this.sessions?.terminal?.close();await this.store.queue;}
}
