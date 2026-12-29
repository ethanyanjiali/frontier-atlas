import {randomUUID} from 'node:crypto';
import {capture,prepareMemory,stageArchive} from './memory.mjs';
import {contextMarkdown,resolveContext} from './context.mjs';
import {session} from './store.mjs';
import {HttpError} from '../../lib/http.mjs';

// Called under the same per-project launch lease as Open and Start.
export async function switchAgent(service,p,input){
 const {sessions,store,bridge}=service,terminal=sessions.terminal;
 const from=p.sessions.find(s=>s.id===p.currentSessionId);
 const client=input.client;
 if(!from?.reference||!from.directory||from.client===client||!sessions.list().some(c=>c.id===client&&c.capabilities.terminalLaunch))
  throw new HttpError('Choose a different installed agent for an existing working folder.',409);
 const saved=p.sessions.filter(s=>!s.detached&&s.client===client&&s.reference&&s.directory===from.directory)
  .reverse().sort((a,b)=>(b.openedAt||b.createdAt).localeCompare(a.openedAt||a.createdAt))[0];
 if(!saved&&p.sessions.length>=100)throw new HttpError('Session history limit reached.',413);
 const desktop=saved&&(saved.surface||await sessions.surface?.(saved))==='desktop';
 const prepared=desktop?{directory:saved.directory}:await terminal.prepare({client,session:saved,name:p.name,directory:from.directory});
 if(!prepared)return {cancelled:true};
 if(prepared.directory!==from.directory)throw new HttpError('The working folder changed. Reopen the current agent first.',409);
 const snapshot=await capture(store.directory,p,from,sessions);
 if(snapshot.coverage!=='saved'&&input.allowPartial!==true)return {needsConfirmation:true,coverage:snapshot.coverage};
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
 const created=saved?null:await terminal.create(prepared,p.name,source);
 const to=saved?{...saved,reference:prepared.reference||saved.reference}:{
  id:randomUUID(),client,label:p.name,url:'',directory:from.directory,createdAt:snapshot.at,
  reference:created?.reference??created,launchState:'prepared',...(created?.imported?{importedFrom:from.id}:{})
 };
 session(to);
 if(!sessions.customProtocol?.(client)&&!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(to.reference))
  throw new HttpError('The agent returned an invalid session ID.',502);
 const staged=await stageArchive(store.directory,p,from,to,snapshot);
 let connection,restore,committed,focused=false;
 try{
  await service.writable();
  connection=await bridge.connect(p.id,to.id);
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
  bridge.tokens.get(connection.token).pending=pending;
  const markdown=contextMarkdown(d,pending,connection);
  focused=!!(!desktop&&saved&&await terminal.focus?.(target));
  const opened=desktop?await sessions.openDesktop(target):focused?await terminal.refreshContext(target,markdown):await terminal.open(prepared,target,{markdown,fresh:target.launchState==='prepared',handoff:true});
  if(!opened)throw new HttpError('Close the destination session and retry the switch.',409);
  if(opened.contextFile)target.contextFile=opened.contextFile;
  target.launchState='opened';target.openedAt=snapshot.at;
  await service.writable();
  committed=await service.changePrimary(p.id,p.version,current=>Object.assign(current,d),to.id);
  const active=bridge.tokens.get(connection.token);
  if(desktop)bridge.tokens.delete(connection.token);
  else if(active)delete active.pending;
 }catch(error){
  if(connection)bridge.tokens.delete(connection.token);
  await staged.discard().catch(()=>{});
  if(restore)await restore().catch(()=>{});
  throw error;
 }
 for(const [key,c] of bridge.tokens)if(c.projectId===p.id&&key!==connection.token)bridge.tokens.delete(key);
 await staged.retire().catch(()=>{});
 await service.connectionNotice(p,'Switched agents. This session is paused in Atlas and its access is revoked.').catch(()=>{});
 service.lifecycle.enqueue(committed,'switch');
 return {opened:true,...(desktop?{desktop:true,conversationTitle:to.conversationTitle}:{}),sessionId:to.id,resumed:!!saved,focused,coverage:snapshot.coverage,through:staged.memory.through};
}
