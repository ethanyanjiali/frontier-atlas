import {realpath} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {capture,prepareMemory,stageArchive,saveSnapshot} from './memory.mjs';
import {contextMarkdown,resolveContext} from './context.mjs';
import {session} from './store.mjs';
import {HttpError} from '../../lib/http.mjs';

// Desktop chats created outside a workspace have no directory. Only the
// project's current folder can be confirmed. Never accept a renderer path.
export async function checkDesktopFolder(directory,meta){
 if(!directory||await realpath(directory).catch(()=>null)!==directory)
  throw new HttpError('The project folder is unavailable. Reopen the current agent first.',409);
 if(!meta.cwd)return {confirmFolder:true};
 if(await realpath(meta.cwd).catch(()=>null)!==directory)
  throw new HttpError('This chat belongs to a different or unavailable folder. Choose another chat or review it in Link conversation.',409);
 return {confirmFolder:false};
}

// Called under the same per-project launch lease as Open and Start.
export async function switchAgent(service,p,input,progress=()=>{}){
 const {sessions,store,bridge}=service,terminal=sessions.terminal;
 const from=p.sessions.find(s=>s.id===p.currentSessionId);
 const {client,surface}=input;
 const capabilities=sessions.list().find(c=>c.id===client)?.capabilities;
 if(!from?.reference||!from.directory||!capabilities?.terminalLaunch)
  throw new HttpError('Choose an installed agent for an existing working folder.',409);
 if(surface!==undefined&&(!['terminal','desktop'].includes(surface)||!capabilities.desktopLaunch))
  throw new HttpError('This agent does not support that launch choice.',400);
 const same=from.client===client;
 if(same&&(!surface||surface===(from.surface||await sessions.surface?.(from)||'terminal')))
  throw new HttpError('Choose another agent or a different app.',409);
 // Codex shares a thread across its two apps. Antigravity has separate catalogs.
 if(same&&client==='codex'){progress('opening');return service.openSession(p,from,client,surface);}
 const saved=p.sessions.filter(s=>!s.detached&&s.client===client&&s.reference&&s.directory===from.directory&&
   (client!=='antigravity'||!surface||(s.surface||'terminal')===surface))
  .reverse().sort((a,b)=>(b.openedAt||b.createdAt).localeCompare(a.openedAt||a.createdAt))[0];
 if(!saved&&p.sessions.length>=100)throw new HttpError('Session history limit reached.',413);
 const desktop=(surface||saved?.surface||saved&&await sessions.surface?.(saved))==='desktop';
 let link;
 if(desktop&&client==='antigravity'&&!saved){
  const importer=sessions.desktopImporter;
  const reference=importer?.normalize(input.desktopReference||'');
  if(!reference)throw new HttpError('Choose an Antigravity desktop conversation.',409);
  const meta=await importer.inspect(reference);
  const {confirmFolder}=await checkDesktopFolder(from.directory,meta);
  if(confirmFolder&&input.confirmDesktopFolder!==true)
   throw new HttpError('This conversation has no workspace. Confirm the project folder in Switch agent.',409);
  if((await store.all()).some(project=>project.sessions.some(s=>s.client===client&&s.surface==='desktop'&&s.reference===reference)))
   throw new HttpError('Already linked. Review the conversation in Overview.',409);
  link={reference,imported:true,linkOnly:true,conversationTitle:meta.title||reference};
 }
 const prepared=desktop&&(saved||link)?{directory:from.directory}:await terminal.prepare({client,session:saved,name:p.name,directory:from.directory});
 if(!prepared)return {cancelled:true};
 if(prepared.directory!==from.directory)throw new HttpError('The working folder changed. Reopen the current agent first.',409);
 progress('saving');
 const snapshot=await capture(store.directory,p,from,sessions);
 if(snapshot.coverage!=='saved'&&input.allowPartial!==true)return {needsConfirmation:true,coverage:snapshot.coverage};
 if(service.memories?.consolidate&&input.allowStale!==true){
  progress('memory');
  await service.lifecycle.settled(p.id);
  await service.memories.settled(p.id);
  await service.writable();
  if((await store.get(p.id)).version!==p.version)throw new HttpError('Project changed. Retry the switch.',409);
  if(snapshot.data.messages.length>(p.memory?.through||0))p=await saveSnapshot(service,p,from,snapshot,{record:false});
  // A linked conversation may never have launched in this folder.
  await prepareMemory(from.directory,p,undefined,{upgrade:true});
  const projection=structuredClone(p);
  projection.sessions.find(s=>s.id===from.id).memoryFolder=true;
  service.lifecycle.enqueue(projection,'switch',{},progress);
  const synced=await service.lifecycle.settled(p.id);
  if(service.lifecycle.stopped)throw new HttpError('Atlas is closing.',409);
  if(!synced||synced==='blocked')return {needsConfirmation:true,coverage:synced==='blocked'?'notes':'memory',version:p.version};
 }
 progress('handoff');
 const catalog=await service.knowledge.catalog();
 const context=resolveContext(p,catalog);
 const recent=snapshot.data.messages.slice(-100).filter(m=>m.role==='user').map(m=>m.text.slice(0,12000)).join('\n').toLowerCase();
 const mentions=context.sources.filter(s=>s.type==='artifact'&&[s.id,s.title].some(v=>v?.length>=4&&recent.includes(v.toLowerCase()))).map(s=>s.id);
 if((await store.get(p.id)).version!==p.version)throw new HttpError('Project changed. Reload before switching.',409);
 let source={client:from.client,sessionId:from.reference};
 if(!saved&&sessions.resolve){
  try{source.sessionId=(await sessions.resolve(from)).reference;}
  catch{source=undefined;} // A missing old plugin must not prevent switching away.
 }
 progress('opening');
 const created=saved||link?null:await terminal.create(desktop?{...prepared,desktopHandoff:'.atlas/'+p.id+'/HANDOFF.md'}:prepared,p.name,source);
 const to=saved?{...saved,reference:prepared.reference||saved.reference}:{
  id:randomUUID(),client,label:p.name,url:'',directory:from.directory,createdAt:snapshot.at,
  reference:created?.reference??created,...link,launchState:'prepared',...(created?.imported?{importedFrom:from.id}:{})
 };
 if(surface||desktop)to.surface=desktop?'desktop':'terminal';
 session(to);
 if(!sessions.customProtocol?.(client)&&!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(to.reference))
  throw new HttpError('The agent returned an invalid session ID.',502);
 const staged=await stageArchive(store.directory,p,from,to,snapshot);
 let connection,restore,focused=false;
 try{
  await service.writable();
  if(!desktop)connection=await bridge.connect(p.id,to.id);
  // A driver may read its handoff before openSession returns. Do not hold
  // the store's writer queue while waiting for a native client or plugin.
  const d=structuredClone(p);
  const previous=d.sessions.find(s=>s.id===from.id);
  previous.lastExport=staged.memory.through;
  if(saved)Object.assign(d.sessions.find(s=>s.id===saved.id),to);
  else d.sessions.push(to);
  const target=d.sessions.find(s=>s.id===to.id);
  d.memory={...staged.memory,mentions};
  d.currentSessionId=to.id;
  delete d.contextRevoked;delete d.progressCheck;delete d.activityBaseline;
  const ranked=resolveContext(d,catalog);
  d.sharedContext=ranked.entries;d.lastSharedAt=snapshot.at;
  restore=await prepareMemory(from.directory,d,staged.handoff);
  target.memoryFolder=true;
  const live=await service.context(p.id);
  if(live.project.version!==p.version||live.revision!==context.revision)throw new HttpError('Context changed. Retry the switch.',409);
  const pending={...ranked,project:d,selectionLabels:live.selectionLabels};
  if(connection)bridge.tokens.get(connection.token).pending=pending;
  const markdown=connection&&contextMarkdown(d,pending,connection);
  focused=!!(!desktop&&saved&&await terminal.focus?.(target));
  const opened=desktop?await sessions.openDesktop(target):focused?await terminal.refreshContext(target,markdown):await terminal.open(prepared,target,{markdown,fresh:target.launchState==='prepared',handoff:true});
  if(!opened)throw new HttpError('Close the destination session and retry the switch.',409);
  // Focusing an older connection leaves its original instructions in the chat.
  const firstContext=opened.contextFile&&!target.contextFile;
  if(firstContext||(desktop?created:!focused))target.readOnlyContext=true;
  if(opened.contextFile)target.contextFile=opened.contextFile;
  target.launchState='opened';target.openedAt=snapshot.at;
  await service.writable();
  await service.changePrimary(p.id,p.version,(current,data)=>{
   if(link&&data.projects.some(project=>project.sessions.some(s=>s.client===client&&s.surface==='desktop'&&s.reference===link.reference)))
    throw new HttpError('Conversation already linked. Review the project.',409);
   return Object.assign(current,d);
  },to.id);
  const active=connection&&bridge.tokens.get(connection.token);
  if(active)delete active.pending;
 }catch(error){
  if(connection)bridge.tokens.delete(connection.token);
  await staged.discard().catch(()=>{});
  if(restore)await restore().catch(()=>{});
  throw error;
 }
 for(const [key,c] of bridge.tokens)if(c.projectId===p.id&&key!==connection?.token)bridge.tokens.delete(key);
 await staged.retire().catch(()=>{});
 await service.connectionNotice(p,'Switched agents. This session is paused in Atlas and its access is revoked.').catch(()=>{});

 return {opened:true,...(desktop?{desktop:true,conversationTitle:client==='antigravity'?to.conversationTitle||to.reference:undefined}:{}),sessionId:to.id,resumed:!!saved,focused,coverage:snapshot.coverage,through:staged.memory.through};
}
