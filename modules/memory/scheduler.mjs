import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readdir} from 'node:fs/promises';
import {HttpError} from '../../lib/http.mjs';
import {schedulePollMs} from './triggers.mjs';
import {FlowSchedule} from './flow-schedule.mjs';
import {Ledger} from './store.mjs';

const minutes=60000;
async function pluggedIn(){
 if(process.platform!=='darwin')return false;
 const {stdout}=await promisify(execFile)('/usr/bin/pmset',['-g','batt'],{timeout:2000,maxBuffer:8192});
 return stdout.includes("'AC Power'");
}

// Machine-local opt-ins. Library transfer must never enable paid work elsewhere.
export class DreamScheduler {
 constructor({directory,graphId,canWrite,memory,now=Date.now,onAC=pluggedIn,defaultsDirectory}){
  this.local=new Ledger({directory,graphId,canWrite});
  Object.assign(this,{memory,now,onAC});
  // Recheck saved opt-ins on recovery, even when the next slot is minutes away.
  this.next=now();
  this.status=new Map();
  this.flow=new FlowSchedule(this,defaultsDirectory);
 }
 // Saved opt-ins only. A manual cursor tracks unread messages without
 // authorizing automatic runs. Never load project memory or scan chats here.
 async recurring(){
  const result={};
  const names=await readdir(this.local.directory).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  for(const name of names){
   if(!/^[a-f0-9-]{36}\.json$/.test(name))continue;
   const id=name.slice(0,-5);
   const {schedule}=await this.local.read(id).catch(()=>({}));
   if(!schedule)continue;
   if(!schedule.flow)result[id]='legacy';
   else if(['automatic','scheduled','delayed'].includes(schedule.mode))result[id]=schedule.mode;
  }
  return result;
 }
 async snapshot(id){
  const {schedule}=await this.local.read(id);
  return {enabled:!!schedule,status:this.status.get(id),next:schedule?.next?new Date(schedule.next).toISOString():null};
 }
 async settings(source){
  const d=await this.local.read(source.id);
  const policy=d.schedule;
  return {pressure:policy?.flow?this.flow.level(source.id,d.version):undefined,available:source.available,embedding:this.memory.embedding.id,enabled:!!policy,mode:policy?.mode,model:policy?.model,notes:!!policy?.notes,provider:policy?.provider||await this.memory.provider(),version:d.version,
   quiet:policy?.quiet||10,limit:policy?.limit||2,status:this.status.get(source.id),
   next:policy?.next?new Date(policy.next).toISOString():null};
 }
 async configure(source,input){
  const id=source.id;
  if(!input.enabled){
   await this.local.change(id,input.scheduleVersion,d=>{
    this.flow.savePosition(d);
    if(source.linked||d.schedule?.flow)d.stoppedLink=source.identity||d.schedule?.identity;
    delete d.schedule;delete d.resume;
   });
   if(this.memory.jobs.get(id)?.automatic)this.memory.jobs.get(id).controller.abort();
   this.status.delete(id);
   return;
  }
  if(input.flow===true)return this.flow.configure(source,input);
  if(!source.available||![5,10,30,60].includes(input.quiet)||![1,2,5,10].includes(input.limit))throw new HttpError('Select a supported active source, idle time and daily limit.');
  const provider=await this.memory.provider();
  if(!provider||provider==='debug-disabled'||input.provider!==provider)throw new HttpError('Check the saved provider first.',409);
  const {model}=await this.memory.target(input);
  const from=await source.boundary().catch(()=>null);
  if(!from)throw new HttpError('The current chat has no readable local boundary. Check Maintenance.',409);
  await this.local.change(id,input.scheduleVersion,d=>{
   d.schedule={from,notes:input.notes===true&&source.notes,identity:source.identity,quiet:input.quiet,limit:input.limit,provider,model:model||null,next:this.now()+input.quiet*minutes};
  });
  this.status.delete(id);
 }
 async tick(host){
  if(this.stopped||this.next>this.now()||this.pending)return;
  this.next=this.now()+schedulePollMs;
  this.pending=this.run(host).finally(()=>{this.pending=null;});
  try{await this.pending;return 'scanned';}
  catch(error){this.next=this.now();throw error;}
 }
 async run(host){
  const ids=await readdir(this.local.directory).catch(error=>{if(error.code==='ENOENT')return [];throw error;});
  for(const file of ids){
   if(!/^[a-f0-9-]{36}\.json$/.test(file))continue;
   if(this.stopped||!await this.local.canWrite())return;
   const id=file.slice(0,-5);
   if(this.memory.busy(id)||this.flow.pending.has(id))continue;
   try{this.status.set(id,await this.scan(id,host));}
   catch{this.status.set(id,'Paused. Check the session or check Maintenance.');}
  }
 }
 async scan(id,host){
  const local=await this.local.read(id),policy=local.schedule,now=this.now();
  if(!policy)return;
  if(policy.flow)return this.flow.scan(await host(id),local);
  if(policy.inFlight)return 'Previous run interrupted. Review manually before enabling again.';
  if(policy.next>now)return;
  const source=await host(id);
  if(source.projectPaused)return 'Project paused.';
  const identity=policy.identity||{session:policy.session,reference:policy.reference};
  if(!source.available||JSON.stringify(identity)!==JSON.stringify(source.identity)||await this.memory.provider()!==policy.provider)return 'Session or provider changed. Enable again to resume.';
  if(source.busy())return 'Waiting for agent activity to finish.';
  const activity=await source.activity();
  if(!activity||activity.identity!==policy.from.identity||activity.bytes<policy.from.bytes)return 'Conversation changed. Check history before enabling again.';
  if(activity.bytes===policy.from.bytes)return 'Waiting for new messages.';
  if(now-activity.modifiedAt<policy.quiet*minutes)return 'Waiting for quiet time.';
  const used=(local.calls||[]).filter(t=>now-t<1440*minutes);
  if(used.length>=policy.limit)return 'Daily limit reached.';
  if(!await this.onAC())return 'Waiting for AC power.';
  const d=await this.memory.store.read(id);
  if(d.pending||d.stage)return 'Finish the current update first.';
  const to=await source.boundary();
  if(to.bytes!==activity.bytes)return 'Conversation active.';
  const range={from:policy.from,to,notes:policy.notes,...identity};
  const evidence=source.evidence;
  // Previously enabled schedules used the economy tier. Do not silently
  // upgrade an existing paid opt-in to a more expensive model.
  const model=policy.model===undefined?(await this.memory.generation.models?.())?.economyModel:policy.model;
  const options={range,provider:policy.provider,model};
  const work=await this.memory.check(d,options,evidence);
  if(work.preview.calls>1)return 'Large update. Review usage in Maintenance before enabling again.';
  if(this.stopped||this.memory.busy(id)||work.preview.provider!==policy.provider)return;
  if(!work.preview.calls){
   await this.local.change(id,local.version,v=>{v.schedule.from=to;});
   return 'No new text.';
  }
  // Reserve usage before dispatch. An interruption must never resubmit a paid batch.
  const reserved=await this.local.change(id,local.version,v=>{
   v.calls=[...used,now];v.schedule.next=now+60*minutes;v.schedule.inFlight=true;
  });
  if(this.stopped)return;
  const guard=async()=>{
   await source.validate();
   if(this.stopped||(await this.local.read(id)).version!==reserved.version||!await this.onAC())throw Error('Deferred');
  };
  await this.memory.operate(id,{action:'run',version:d.version,key:work.preview.key,...options},evidence,guard);
  await this.memory.jobs.get(id)?.promise;
  if(this.memory.errors.has(id))return 'Update interrupted. Review manually before enabling again.';
  await this.local.change(id,reserved.version,v=>{v.schedule.from=to;delete v.schedule.inFlight;});
  await source.onSaved?.();
  return 'Processed new messages.';
 }
 async close(){this.stopped=true;this.memory.stop();await this.pending?.catch(()=>{});await Promise.allSettled([...this.flow.pending.values()]);await this.local.queue;}
}
