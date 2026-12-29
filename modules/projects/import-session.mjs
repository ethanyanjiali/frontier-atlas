import {randomUUID} from 'node:crypto';
import {basename,isAbsolute} from 'node:path';
import {realpath,stat} from 'node:fs/promises';
import {capture,stageArchive} from './memory.mjs';
import {HttpError} from '../../lib/http.mjs';
import {text} from './store.mjs';
import {checkDesktopFolder} from './switch-agent.mjs';

// A session's recorded working directory is a hint, never folder authorization.
async function suggestion(cwd){
 if(typeof cwd!=='string'||!isAbsolute(cwd)||/[\x00-\x1f]/.test(cwd))return '';
 return (await stat(cwd).catch(()=>null))?.isDirectory()?cwd:'';
}

const changed=()=>new HttpError('The session or project changed. Preview the import again.',409);
export async function preserveConversation(service,p,to){
 const from=p.sessions.find(s=>s.id===p.currentSessionId);
 if(!from?.reference||p.contextRevoked||p.formatVersion!==2)throw changed();
 const snapshot=await capture(service.store.directory,p,from,service.sessions);
 if(snapshot.coverage==='unavailable')throw new HttpError('Could not copy the previous chat. It is still linked. Retry or uncheck the copy option to keep just its link and existing archive.',409);
 return stageArchive(service.store.directory,p,from,to||from,snapshot);
}
// Only the folder returned by the native picker and the verified thread may be attached.
// A short-lived ticket binds the preview to its destination without retaining the chat.
export class SessionImport {
 constructor(service){this.service=service;this.tickets=new Map();}
 async perform(input){
  const {sessions,store}=this.service;
  await this.service.writable();
  const client=input.client===undefined?'codex':input.client;
  const adapter=this.service.adapters().find(a=>a.id===client);
  if(!adapter?.capabilities.projectImport)throw new HttpError('Project import is unavailable for this agent.',409);
  const desktop=client==='antigravity'&&input.surface==='desktop';
  const importer=desktop?sessions.desktopImporter:sessions.importers.get(client);
  if(!importer)throw new HttpError('Desktop import unavailable.',409);
  if(input.action==='search'){
   const q=text(input.q||'',240),matches=await importer.search(q);
   const ref=q&&importer.normalize(q);
   const meta=ref&&await importer.inspect(ref).catch(()=>null);
   return {sessions:matches,suggestedFolder:await suggestion(meta?.cwd)};
  }
  if(input.action==='attach')return this.attach(input,client,importer);
  if(input.action!=='preview'&&input.action!=='suggest')throw new HttpError('Invalid import action.');
  const ref=importer.normalize(text(input.reference,2000));
  if(!ref)throw new HttpError('Enter a valid '+adapter.label+' session ID.',400);
  const meta=await importer.inspect(ref).catch(error=>{if(error.code?.startsWith('AGENT_'))throw error;return null;});
  if(!meta)throw new HttpError('Could not verify this '+adapter.label+' session locally. Choose a top-level conversation saved on this device.',404);
  if(desktop&&input.action==='suggest'&&input.switchProject){
   const project=await store.get(input.switchProject);
   if(project.version!==input.version)throw changed();
   const from=project.sessions.find(s=>s.id===project.currentSessionId);
   return checkDesktopFolder(from?.directory,meta);
  }
  const suggestedFolder=await suggestion(meta.cwd);
  if(input.action==='suggest')return {suggestedFolder};
  const matches=s=>s.client===client&&importer.normalize(s.reference)===ref&&(client!=='antigravity'||(s.surface==='desktop')===desktop);
  const relink=input.relink===true;
  if(relink&&(!input.id||input.archive))throw changed();
  const projects=await store.all(),duplicate=projects.find(p=>p.sessions.some(matches));
  if(duplicate&&input.id&&duplicate.id!==input.id)throw new HttpError('This session is already attached to another project in this graph.',409);
  const p=duplicate||(input.id?await store.get(input.id):null);
  if(p&&p.formatVersion!==2)throw new HttpError('Enable project memory in the Memory tab first.',409);
  const existing=p?.sessions.find(matches);
  const codexDesktop=client==='codex'&&(input.surface==='desktop'||input.surface!=='terminal'&&meta.surface==='desktop');
  const surface=desktop||codexDesktop?'desktop':'terminal';
  const previous=p?.sessions.find(s=>s.id===p.currentSessionId);
  const copyAvailable=!!(relink&&previous?.reference&&!p.contextRevoked&&previous.id!==existing?.id);
  const saved=await suggestion(existing?.directory);
  const chosen=saved?{directory:saved}:await sessions.terminal.prepare({client,folderOnly:surface==='desktop'||!!sessions.customProtocol?.(client),name:p?.name||'the imported conversation',suggestedDirectory:suggestedFolder||await suggestion(previous?.directory)});
  if(!chosen)return {cancelled:true};
  const directory=chosen.directory,reference=ref;
  const session={...existing,id:existing?.id||randomUUID(),directory,client,reference,label:adapter.label,url:'',createdAt:existing?.createdAt||new Date().toISOString(),...(sessions.customProtocol?.(client)?{}:{launchState:'opened'}),...(!existing?{imported:true}:{})};
  if(['codex','antigravity'].includes(client))session.surface=surface;
  delete session.detached;
  if(client==='claude-code')session.pinned=true;
  if(relink)session.linkOnly=true;
  if(meta.title)session.conversationTitle=meta.title;
  if(existing&&existing.directory!==directory){
   delete session.contextFile;delete session.memoryFolder;delete session.agentInstructions;
  }
  const stamp=JSON.stringify(meta),archive=input.archive===true;
  const snapshot=archive?await capture(store.directory,p||{},session,sessions):null;
  if(archive&&snapshot.coverage==='unavailable')throw new HttpError('History is unavailable. Link without copying the chat or try again.',409);
  const original=suggestedFolder&&await realpath(suggestedFolder).catch(()=>'');
  const extractionTokens=p&&this.service.memories?.batchSetting?await this.service.memories.batchSetting(p.id):null;
  const view={client,surface,relink,copyAvailable,title:meta.title,extractionTokens,graphId:this.service.graphId,ticket:randomUUID(),reference,directory,cwd:meta.cwd,mismatch:(original||meta.cwd)!==directory,duplicate:!!duplicate,
   replacing:!!p?.currentSessionId&&p.currentSessionId!==session.id,project:p?.name||basename(directory),id:p?.id,
   canConnectNotes:['codex','antigravity'].includes(client)&&(!p||!['completed','abandoned'].includes(p.status))&&!!(session.imported||session.memoryFolder)&&!session.agentInstructions,
   archive,coverage:snapshot?.coverage,count:snapshot?snapshot.data.messages.length-(p?.memory?.through||0):0};
  for(const [key,v] of this.tickets)if(v.expires<Date.now()||this.tickets.size>=12)this.tickets.delete(key);
  this.tickets.set(view.ticket,{view,session,stamp,version:p?.version,expires:Date.now()+600000});
  return view;
 }
 async attach(input,client,importer){
  const entry=this.tickets.get(input.ticket);
  if(!entry||entry.session.client!==client||entry.expires<Date.now())throw changed();
  const {view:v,session,stamp,version}=entry;
  if((v.replacing||v.mismatch||v.archive&&v.coverage!=='saved')&&input.confirm!==true)throw new HttpError('Confirm the import warnings first.',409);
  if(client==='antigravity'&&(session.surface==='desktop')!==(input.surface==='desktop'))throw changed();
  const memoryTarget=v.relink?null:await this.service.memoryTarget(input);
  if(this.tickets.get(input.ticket)!==entry||entry.expires<Date.now())throw changed();
  const {store,sessions,launches,bridge}=this.service;
  const available=()=>{if(v.id&&launches.has(v.id))throw changed();};
  available();
  const verify=async()=>{
   if(await realpath(session.directory)!==session.directory||JSON.stringify(await importer.inspect(v.reference))!==stamp)throw changed();
   await this.service.writable();available();
  };
  await verify();
  const p=v.id?await store.get(v.id):null;
  const snapshot=v.archive?await capture(store.directory,p||{},session,sessions):null;
  if(snapshot&&(snapshot.coverage!==v.coverage||snapshot.data.messages.length!==(p?.memory?.through||0)+v.count))throw changed();
  let staged,committed=false;
  if(v.copyAvailable&&input.copyPrevious===true){
   if(p.version!==version)throw changed();
   staged=await preserveConversation(this.service,p,session);
  }
  if(this.tickets.get(input.ticket)!==entry||entry.expires<Date.now()){
   await staged?.discard();
   throw changed();
  }
  this.tickets.delete(input.ticket);
  const update=async(d,data)=>{
   await verify();
   if(p)this.service.checkConversationChange(p.id);
   const dup=data.projects.find(p=>p.sessions.some(s=>s.client===client&&importer.normalize(s.reference)===v.reference&&(client!=='antigravity'||(s.surface==='desktop')===(session.surface==='desktop'))));
   if(dup&&dup.id!==d.id)throw changed();
   if(!v.duplicate){
    if(d.sessions.length>=100)throw new HttpError('Session limit reached.',413);
    d.sessions.push(session);
   }else d.sessions[d.sessions.findIndex(s=>s.id===session.id)]=session;
   if(d.currentSessionId!==session.id||d.contextRevoked){
    d.sharedContext=null;delete d.lastSharedAt;
    d.currentSessionId=session.id;d.autoProgress=false;
    delete d.progressCheck;delete d.activityBaseline;
    // No bridge is issued until the user chooses Open or Export.
    delete d.contextRevoked;
   }
   if(snapshot&&v.count){
    staged=await stageArchive(store.directory,d,session,session,snapshot);
   }
   if(staged)d.memory={...staged.memory,mentions:d.memory?.mentions||[]};
   return d;
  };
  try{
   const result=p?await this.service.changePrimary(v.id,version,update,session.id):await store.create({name:input.name||v.project},update);
   committed=true;
   if(v.replacing){
    bridge.revoke(result.id);
    await this.service.connectionNotice(p,'This project was linked to another conversation.').catch(()=>{});
   }
   await staged?.retire().catch(()=>{});
   let noteError;
   if(v.canConnectNotes&&input.connectNotes===true){
    try{await this.service.setupNotes(result.id,{version:result.version});}
    catch{noteError='The conversation is linked. Check AGENTS.md and retry in Memory → Working notes.';}
   }
   if(!v.relink)this.service.lifecycle.enqueue(await store.get(result.id),'import',memoryTarget);
   if(v.relink&&!noteError)noteError=staged?.memory.coverage==='partial'?'Linked. Only part of the previous chat could be copied. Project memory was kept.':'Linked. Project memory was kept. Use Dream Flow → Run once for unread messages.';
   return {id:result.id,count:v.count,noteError};
  }catch(e){if(!committed)await staged?.discard().catch(()=>{});throw e;}
 }
}
