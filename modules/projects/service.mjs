import {FinalAnalyses} from './final-analysis.mjs';
import {AutomaticProgress} from './automatic.mjs';
import {planningProjectSources} from './planning-sources.mjs';
import {closureEntry,closureStatuses,outputIds,outputReferences} from './closure.mjs';
import {ProgressChecks} from './progress.mjs';
import {agentAdapters} from './adapters.mjs';
import {randomUUID} from 'node:crypto';
import {ProjectStore,scope,text,statuses,session} from './store.mjs';
import {resolveContext,sourcePage,contextMarkdown} from './context.mjs';
import {ProjectBridge} from './bridge.mjs';
import {HttpError} from '../../lib/http.mjs';
export class Projects{
 constructor({directory,graphId,knowledge,generation,sessions,automatic=false,now=Date.now,canWrite=async()=>true}){Object.assign(this,{graphId,knowledge,canWrite,automatic,sessions});this.launches=new Map();this.store=new ProjectStore(directory);this.analyses=new FinalAnalyses({store:this.store,knowledge,generation,canWrite});this.planning=planningProjectSources({store:this.store,graphId});this.bridge=new ProjectBridge(this);this.checks=new ProgressChecks({store:this.store,generation,sessions,canWrite,now});this.auto=new AutomaticProgress({store:this.store,checks:this.checks,canWrite,now});}
 async init(){await this.store.init();for(const p of await this.store.all())if(p.progressCheck?.status==='running')await this.store.change(p.id,undefined,d=>{d.progressCheck={...d.progressCheck,status:'error',error:'Atlas restarted before the check finished. Try again.',finishedAt:new Date().toISOString()};});await this.restoreConnections();if(this.automatic)this.auto.start();return this;}
 async restoreConnections(){
  if(!this.sessions?.terminal?.refreshContext||!await this.canWrite())return;
  for(const p of await this.store.all()){
   const session=p.sessions.find(s=>s.id===p.currentSessionId);
   if(p.contextRevoked||!session?.contextFile)continue;
   try{await this.renewConnection(p.id);}catch{console.warn('Could not restore a project connection; Show/Open agent can retry.');}
  }
 }
 async renewConnection(id){
  const context=await this.context(id),p=context.project,session=p.sessions.find(s=>s.id===p.currentSessionId);
  if(p.contextRevoked||!session?.contextFile||!this.sessions?.terminal?.refreshContext)return false;
  const connection=await this.bridge.connect(id,session.id);
  try{const result=await this.sessions.terminal.refreshContext(session,contextMarkdown(p,context,connection));if(!result){this.bridge.tokens.delete(connection.token);return false;}this.bridge.activate(connection.token);return true;}
  catch(error){this.bridge.tokens.delete(connection.token);throw error;}
 }
 async connectionNotice(p,message){
  const session=p.sessions.find(s=>s.id===p.currentSessionId);
  if(session?.contextFile&&this.sessions?.terminal?.refreshContext)await this.sessions.terminal.refreshContext(session,'# Atlas project connection\n\n'+message+'\n\nRe-read this same CONTEXT.md path after reopening the original project in Atlas. Do not ask for a new handoff or use an old port/token. This file is connection metadata, not project output.\n');
 }
 async writable(){if(!await this.canWrite())throw new HttpError('This graph is read-only.',423);}
 async list(){return {graphId:this.graphId,adapters:this.sessions?.list?.()||agentAdapters,canWrite:await this.canWrite(),projects:await this.store.all()};}
 async create(input){await this.writable();return this.store.create(input);}
 async preview(id){const c=await this.context(id);return {filename:'CONTEXT.md',revision:c.revision,markdown:contextMarkdown(c.project,c),credentialsIncluded:false};}
 async context(id){const p=await this.store.get(id),catalog=await this.knowledge.catalog();const labels=Object.fromEntries([...catalog.nodes.map(s=>['node:'+s.id,s.title]),...catalog.artifacts.map(s=>['artifact:'+s.id,s.title])]);return {project:p,selectionLabels:Object.fromEntries([...p.scope,...p.excluded].map(s=>[s.type+':'+s.id,labels[s.type+':'+s.id]||'Unavailable source'])),...resolveContext(p,catalog)};}
 async discover(q='',type=''){const c=await this.knowledge.catalog();return sourcePage({sources:[...c.nodes.map(n=>({...n,type:'node'})),...c.artifacts.map(a=>({...a,type:'artifact'}))].filter(s=>!type||s.type===type),revision:null},{q,limit:50});}
 async update(id,input){await this.writable();if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before saving.',409);
 const patch={};for(const field of ['name','objective'])if(input[field]!==undefined){patch[field]=text(input[field],field==='name'?160:12000);if(field==='name'&&!patch[field])throw new HttpError('Give the project a name.');}
 if(input.status!==undefined){if(!statuses.includes(input.status))throw new HttpError('Invalid project status.');patch.status=input.status;}
 if(input.autoProgress!==undefined){if(typeof input.autoProgress!=='boolean')throw new HttpError('Invalid automatic check setting.');patch.autoProgress=input.autoProgress;}
 for(const key of ['scope','excluded'])if(input[key]!==undefined)patch[key]=scope(input[key]);
 const closing=closureStatuses.includes(patch.status);
 if(!closing&&(input.artifactIds!==undefined||input.note!==undefined))throw new HttpError('Output artifacts belong to a project closure.');
 const ids=closing?outputIds(input.artifactIds):[];
 const entry=closing?closureEntry(patch.status,text(input.note??'',12000),ids,ids.length?await this.knowledge.catalog():{artifacts:[]}):null;
 const saved=await this.store.change(id,input.version,p=>{if(entry){if(closureStatuses.includes(p.status))throw new HttpError('This project is already closed. Reopen it before closing again.',409);if(p.progress.length>=5000)throw new HttpError('Progress history limit reached.',413);p.progress.push(entry);}Object.assign(p,patch);return p;});
 if(entry)this.analyses.start(saved);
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
 async addSession(id,input){await this.writable();if(this.checks.jobs.has(id)||this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);const value=session(input);if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before saving.',409);const updated=await this.store.change(id,input.version,p=>{if(p.sessions.length>=100)throw new HttpError('Session limit reached.',413);const s={...value,id:randomUUID(),createdAt:new Date().toISOString()};p.sessions.push(s);p.currentSessionId=s.id;delete p.contextRevoked;delete p.progressCheck;delete p.activityBaseline;return p;});this.bridge.revoke(id);return updated;}
 async changeSession(id,input){
  await this.writable();
  const available=()=>{
   if(this.checks.jobs.has(id)||this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);
  };
  available();
  const previous=await this.store.get(id);
  if(input.version!==previous.version)throw new HttpError('Project changed. Reload before switching sessions.',409);
  const current=previous.sessions.find(s=>s.id===previous.currentSessionId);
  if(current?.client!=='claude-code'||!(current.reference||current.url))throw new HttpError('Connect Claude Code before changing its session.',409);
  const reference=text(input.reference??'',200).toLowerCase();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(reference))throw new HttpError('Paste the full Claude Code session ID, including the hyphens.');
  if(current.pinned&&current.reference===reference)throw new HttpError('This session is already connected.');
  // Keep the old record for checkpoint attribution. Never inherit its handoff path.
  const next=session({client:current.client,label:current.label,directory:current.directory,reference,pinned:true});
  const activity=await this.sessions?.activity?.(next,{refresh:true});
  if(!activity?.bytes)throw new HttpError('Could not find a unique saved Claude Code session with that ID on this Mac. Check the ID and try again.',422);
  await this.writable();
  const updated=await this.store.change(id,input.version,p=>{
   available();
   if(p.sessions.length>=100)throw new HttpError('Session limit reached.',413);
   p.currentSessionId=randomUUID();
   p.sessions.push({...next,id:p.currentSessionId,createdAt:new Date().toISOString()});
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
 async selectSession(id,input){await this.writable();if(this.checks.jobs.has(id)||this.launches.has(id))throw new HttpError('Wait for the progress check to finish.',409);if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before saving.',409);const updated=await this.store.change(id,input.version,p=>{if(!p.sessions.some(s=>s.id===input.sessionId))throw new HttpError('Session not found.',404);p.currentSessionId=input.sessionId;delete p.contextRevoked;delete p.progressCheck;delete p.activityBaseline;return p;});this.bridge.revoke(id);return updated;}
 async progress(id,input,sessionId=null){await this.writable();const note=text(input.text,12000);if(!note)throw new HttpError('Write a progress note.');const revision=text(input.contextRevision||'',80);return this.store.change(id,undefined,p=>{if(sessionId&&p.currentSessionId!==sessionId)throw new HttpError('Session no longer linked.',403);if(closureStatuses.includes(p.status))throw new HttpError('Reopen the project before adding progress.',409);if(p.progress.length>=5000)throw new HttpError('Progress history limit reached.',413);p.progress.push({id:randomUUID(),at:new Date().toISOString(),text:note,sessionId,actor:sessionId?'agent':'user',contextRevision:revision});return p;});}
 async addBranches(id,input){await this.writable();if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before saving.',409);if(!Array.isArray(input.ids))throw new HttpError('Choose branches from the graph.');const branches=scope(input.ids.map(id=>({type:'node',id,descendants:true})));if(!branches.length)throw new HttpError('Choose at least one branch.');const catalog=await this.knowledge.catalog(),nodes=new Map(catalog.nodes.map(n=>[n.id,n]));for(const b of branches)if(!nodes.has(b.id))throw new HttpError('A selected branch is no longer available.',409);return this.store.change(id,input.version,p=>{for(const b of branches){let cursor=b.id;const seen=new Set();while(cursor&&!seen.has(cursor)){seen.add(cursor);if(p.excluded.some(e=>e.type==='node'&&e.id===cursor))throw new HttpError('This branch is excluded. Remove its exclusion first.',409);cursor=nodes.get(cursor)?.parentId;}const existing=p.scope.find(s=>s.type==='node'&&s.id===b.id);if(existing)existing.descendants=true;else p.scope.push(b);}scope(p.scope);return p;});}
 async source(id,ref){if(!['node','artifact'].includes(ref.type)||typeof ref.id!=='string')throw new HttpError('Invalid source.',400);const c=await this.context(id);if(!c.sources.some(s=>s.type===ref.type&&s.id===ref.id))throw new HttpError('Source is outside this project context.',403);return ref.key?this.knowledge.file(ref):this.knowledge.read(ref);}
 async handoff(id){await this.writable();const c=await this.context(id),sessionId=c.project.currentSessionId;if(!sessionId)throw new HttpError('Link an agent session first.');const connection=await this.bridge.connect(id,sessionId);try{await this.store.change(id,c.project.version,p=>{delete p.contextRevoked;p.sharedContext=c.entries;p.lastSharedAt=new Date().toISOString();});}catch(error){this.bridge.tokens.delete(connection.token);throw error;}this.bridge.activate(connection.token);return {markdown:contextMarkdown(c.project,c,connection),expiresAt:connection.expiresAt};}
 async revoke(id){await this.writable();if(this.checks.jobs.has(id)||this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);const p=await this.store.change(id,undefined,p=>{p.contextRevoked=true;return p;});this.bridge.revoke(id);await this.connectionNotice(p,'Context access was revoked. Reconnect explicitly in Atlas to grant access again.');return {revoked:true};}
 async disconnect(id,input){
  await this.writable();if(this.checks.jobs.has(id)||this.launches.has(id))throw new HttpError('Wait for the agent operation to finish.',409);
  if(!Number.isSafeInteger(input.version))throw new HttpError('Reload the project before disconnecting.',409);
  const previous=await this.store.get(id);
  const p=await this.store.change(id,input.version,d=>{d.contextRevoked=true;delete d.currentSessionId;delete d.progressCheck;delete d.activityBaseline;d.sharedContext=null;delete d.lastSharedAt;return d;});
  this.bridge.revoke(id);await this.connectionNotice(previous,'This agent was disconnected. Reconnect explicitly in Atlas to grant access again.');return p;
 }
 async agentStatus(id){
  const p=await this.store.get(id),connected=p.sessions.find(s=>s.id===p.currentSessionId),result={sessionId:connected?.id||null,running:null};
  if(!(connected?.reference||connected?.url)||!this.sessions?.terminal?.isRunning||!await this.canWrite())return result;
  try{if(this.sessions.resolve)result.reference=(await this.sessions.resolve(connected)).reference;const running=await this.sessions.terminal.isRunning(connected);if(typeof running==='boolean')result.running=running;}catch{}
  return result;
 }
 async launch(id,input){if(this.launches.has(id))throw new HttpError('The agent is already opening.',409);const job=this.launchJob(id,input);this.launches.set(id,job);try{return await job;}catch(error){throw error.status?error:new HttpError(error.message||'Could not open the agent in Terminal.',502);}finally{this.launches.delete(id);}}
 async launchJob(id,input){
  await this.writable();if(this.checks.jobs.has(id))throw new HttpError('Wait for the progress check to finish.',409);
  const terminal=this.sessions?.terminal;if(!terminal)throw new HttpError('Terminal launch is unavailable. Refresh Atlas to load this feature.',503);
  let p=await this.store.get(id);if(!Number.isSafeInteger(input.version)||input.version!==p.version)throw new HttpError('Project changed. Reload before opening the agent.',409);
  let connected=p.sessions.find(s=>s.id===p.currentSessionId);const client=connected?.reference||connected?.url?connected.client:input.client||connected?.client||'codex';
  if((connected?.reference||connected?.url)&&await terminal.focus?.(connected)){
   const active=[...this.bridge.tokens.values()].some(c=>c.projectId===id&&c.sessionId===connected.id&&c.expires>Date.now());
   // A backend restart expires the bridge, even if the external agent stayed open.
   // Refresh its original connection file without injecting input into the agent.
   if(!active&&terminal.refreshContext){
    await this.writable();const context=await this.context(id),connection=await this.bridge.connect(id,connected.id);
    try{const renewed=await terminal.refreshContext(connected,contextMarkdown(context.project,context,connection));if(renewed){await this.store.change(id,context.project.version,d=>{delete d.contextRevoked;if(renewed.contextFile)d.sessions.find(s=>s.id===connected.id).contextFile=renewed.contextFile;d.sharedContext=context.entries;d.lastSharedAt=new Date().toISOString();});this.bridge.activate(connection.token);}else this.bridge.tokens.delete(connection.token);}
    catch(error){this.bridge.tokens.delete(connection.token);throw error;}
   }
   // A crash after Terminal dispatch can leave a prepared record while its
   // native agent is already running. Never bootstrap it again on a later resume.
   if(connected.launchState==='prepared')await this.store.change(id,undefined,d=>{const s=d.sessions.find(s=>s.id===connected.id);s.launchState='opened';s.openedAt=new Date().toISOString();});
   return {opened:true,focused:true,sessionId:connected.id};
  }
  const prepared=await terminal.prepare({client,session:connected,name:p.name});if(!prepared)return {cancelled:true};
  await this.writable();
  p=await this.store.change(id,p.version,async d=>{
   const existing=d.sessions.find(s=>s.id===d.currentSessionId);
   if(existing&&(existing.reference||existing.url)){existing.reference=prepared.reference;existing.directory=prepared.directory;return d;}
   if(!existing&&d.sessions.length>=100)throw new HttpError('Session history limit reached.',413);
   const reference=await terminal.create(prepared,d.name);
   if(!this.sessions.customProtocol?.(client)&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reference))throw new HttpError('The agent returned an invalid session ID.',502);
   const value={id:existing?.id||randomUUID(),client,label:d.name,reference,url:'',directory:prepared.directory,launchState:'prepared',createdAt:new Date().toISOString()};
   if(existing)Object.assign(existing,value);else d.sessions.push(value);d.currentSessionId=value.id;return d;
  });
  connected=p.sessions.find(s=>s.id===p.currentSessionId);
  const context=await this.context(id),connection=await this.bridge.connect(id,connected.id);
  try{
   const opened=await terminal.open(prepared,connected,{markdown:contextMarkdown(context.project,context,connection),fresh:connected.launchState==='prepared'});
   await this.store.change(id,undefined,d=>{const s=d.sessions.find(s=>s.id===connected.id);delete d.contextRevoked;s.launchState='opened';s.openedAt=new Date().toISOString();if(opened?.contextFile)s.contextFile=opened.contextFile;d.sharedContext=context.entries;d.lastSharedAt=s.openedAt;});
   this.bridge.activate(connection.token);
  }catch(error){this.bridge.tokens.delete(connection.token);throw error;}
  return {opened:true,sessionId:connected.id};
 }
 async busy(){return this.analyses.jobs.size>0||this.launches.size>0||this.checks.busy();}
 async close(){await this.auto.close();await Promise.allSettled([...this.launches.values()]);await this.checks.close();await this.analyses.settled();await this.bridge.close();for(const p of await this.store.all())if(!p.contextRevoked)try{await this.connectionNotice(p,'Atlas is offline. Its local context and progress endpoints are unavailable until Atlas reopens. Existing project work and files can continue independently. Unsynced progress must be submitted after reconnection.');}catch{}await this.sessions?.terminal?.close();await this.store.queue;}
}
