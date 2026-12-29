// Only successful user operations enqueue work. Never scan projects at startup
// or replay an interrupted model request on another machine.
import {syncNotes} from './memory.mjs';
import {isClosed} from './state.mjs';

export class ProjectMemory {
 constructor(service){
  this.service=service;
  this.tasks=new Map();
  this.warnings=new Set();
  this.failed=new Set();
  this.stopped=false;
 }
 enqueue(p,event,target={},progress=()=>{}){
  if(this.stopped||!this.service.memories?.consolidate||p.formatVersion!==2)return;
  const previous=this.tasks.get(p.id);
  const task={event,session:p.currentSessionId,controller:new AbortController()};
  this.tasks.set(p.id,task);
  this.failed.delete(p.id);
  // A newer lifecycle event has the latest cumulative evidence. Never overlap
  // two requests for the same project, including an in-flight scheduled run.
  task.done=Promise.resolve(previous?.done).then(async()=>{
   await this.service.memories.settled(p.id);
   if(this.tasks.get(p.id)!==task||this.stopped)return;
   const validate=async()=>{
    task.controller.signal.throwIfAborted();
    await this.service.writable();
    const current=await this.service.store.get(p.id);
    if(this.stopped||this.tasks.get(p.id)!==task||current.formatVersion!==2||
       current.currentSessionId!==task.session||current.sessions.some(s=>s.detached&&!p.sessions.find(old=>old.id===s.id)?.detached)||!!current.contextRevoked!==!!p.contextRevoked||
       current.sessions.find(s=>s.id===task.session)?.reference!==connected?.reference||current.status!==p.status)throw Error('Project changed');
   };
   const connected=p.sessions.find(s=>s.id===task.session);
   // A switch has already archived the outgoing session. Never read the
   // destination session on behalf of the departing agent.
   const native=event!=='switch'&&!!connected?.reference&&!p.contextRevoked;
   await this.service.memories.consolidate(p.id,{event,native,validate,target,
    source:async options=>{await validate();return this.service.evidence(p.id,options);}});
   await validate();
   progress('notes');
   return this.sync(p.id,event==='switch'?p:undefined);
  }).catch(()=>{
   if(!this.stopped&&this.tasks.get(p.id)===task)this.failed.add(p.id);
  }).finally(()=>{if(this.tasks.get(p.id)===task)this.tasks.delete(p.id);});
 }
 async sync(id,prepared){
  const service=this.service;
  if(!service.memories?.view)return;
  const p=prepared||await service.store.get(id);
  const session=p.sessions.find(s=>s.id===p.currentSessionId);
  if(isClosed(p)||!session?.memoryFolder||p.contextRevoked||this.stopped)return;
  try{
   const memory=await service.memories.view(id);
   if(memory.job||memory.pending||memory.error)return;
   const version=memory.version;
   const preview=await syncNotes(service,p,{action:'sync-preview',version});
   if(preview.changes.length)await syncNotes(service,p,{action:'sync',version,key:preview.key});
   this.warnings.delete(id);
   return preview.changes.length?'updated':'unchanged';
  }catch{
   this.warnings.add(id);
   return 'blocked';
  }
 }
 async settled(id){return this.tasks.get(id)?.done;}
 async close(){
  this.stopped=true;
  for(const task of this.tasks.values())task.controller.abort();
  await Promise.allSettled([...this.tasks.values()].map(t=>t.done));
 }
}
