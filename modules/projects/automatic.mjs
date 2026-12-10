import {projectStatus} from './state.mjs';
export const CHECK_INTERVAL=3*24*60*60*1000,RETRY_INTERVAL=24*60*60*1000,ACTIVITY_BYTES=32*1024,ACTIVITY_COOLDOWN=60*60*1000,QUIET_INTERVAL=5*60*1000;
const time=v=>Number.isFinite(Date.parse(v))?Date.parse(v):0;
const sessionOf=p=>p.sessions.find(s=>s.id===p.currentSessionId);
const eligible=p=>projectStatus(p)==='active'&&p.autoProgress!==false&&p.progressCheck?.status!=='running'&&!!(sessionOf(p)?.reference||sessionOf(p)?.url);
const checkedAt=(p,s)=>p.currentState?.sessionId===s.id?p.currentState.checkedAt:p.progress.filter(e=>e.sessionId===s.id).at(-1)?.at||s.createdAt;
export const validActivity=a=>!!a&&Number.isSafeInteger(a.bytes)&&a.bytes>=0&&Number.isFinite(a.modifiedAt)&&typeof a.identity==='string'&&a.identity.length<=160;
export const sameActivityFile=(base,a,s)=>base?.sessionId===s.id&&base.identity===a.identity&&a.bytes>=base.bytes;
export function dueForCheck(project,now,activity=null){
 if(!eligible(project))return false;
 const session=sessionOf(project);
 const check=project.progressCheck;
 const continued=validActivity(activity)&&sameActivityFile(project.activityBaseline,activity,session)&&typeof activity.nativeSessionId==='string'&&activity.nativeSessionId!==project.currentState?.evidence?.sessionId&&activity.bytes-project.activityBaseline.bytes>=ACTIVITY_BYTES&&now-activity.modifiedAt>=QUIET_INTERVAL;
 if(check?.status==='error'&&now-time(check.finishedAt||check.startedAt)<RETRY_INTERVAL)return false;
 if(continued)return true;
 const since=now-time(checkedAt(project,session));if(since>=CHECK_INTERVAL)return true;
 const base=project.activityBaseline;
 return validActivity(activity)&&sameActivityFile(base,activity,session)&&activity.bytes-base.bytes>=ACTIVITY_BYTES&&since>=ACTIVITY_COOLDOWN&&now-activity.modifiedAt>=QUIET_INTERVAL;
}
export class AutomaticProgress{
 constructor({store,checks,canWrite,now=Date.now}){Object.assign(this,{store,checks,canWrite,now});this.pending=null;this.stopped=false;}
 start(){if(this.timer)return;this.stopped=false;this.timer=setInterval(()=>{void this.tick().catch(()=>{});},60000);this.timer.unref?.();void this.tick().catch(()=>{});}
 tick(){if(this.pending)return this.pending;this.pending=this.run().finally(()=>{this.pending=null;});return this.pending;}
 async run(){if(this.stopped||!await this.canWrite())return;for(const p of await this.store.all()){
  if(this.stopped||!eligible(p)||!await this.canWrite())continue;
  const session=sessionOf(p);if(!this.checks.sessions?.supports(session.client))continue;
  let activity=null;try{activity=await this.checks.sessions.activity?.(session)||null;}catch{}if(!validActivity(activity))activity=null;
  try{
   if(dueForCheck(p,this.now(),activity)){await this.checks.start(p.id,{automatic:true});continue;}
   if(activity&&!sameActivityFile(p.activityBaseline,activity,session)&&await this.canWrite())await this.store.change(p.id,p.version,d=>{d.activityBaseline={...activity,sessionId:session.id};});
  }catch(error){if([409,423,429].includes(error.status)||!await this.canWrite())continue;await this.store.change(p.id,undefined,d=>{if(d.currentSessionId===session.id&&eligible(d))d.progressCheck={status:'error',sessionId:session.id,automatic:true,error:error.message.slice(0,400),finishedAt:new Date(this.now()).toISOString()};});}
 }}
 async close(){this.stopped=true;clearInterval(this.timer);await this.pending;}
}
