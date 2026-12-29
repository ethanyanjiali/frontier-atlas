import {HttpError} from '../../lib/http.mjs';

// Manual is always available. A project chooses one automatic policy.
export const schedulePollMs=5*60_000;
export const triggers=['trigger','schedule'];
export const timed=mode=>['scheduled','delayed'].includes(mode);
export function eventPorts(event){
 return event==='automatic'||timed(event)?['schedule']:['trigger'];
}
export function calendarRule(input){
 if(!timed(input.mode))return;
 const {time,days,date}=input.calendar||{};
 if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new HttpError('Choose a local time.');
 if(date!==undefined){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||
    new Date(date).toISOString().slice(0,10)!==date||days!==undefined)throw new HttpError('Choose a valid date.');
  return {time,date};
 }
 if(days!==undefined){
  if(!Array.isArray(days)||!days.length||days.length>7||days.some(d=>!Number.isInteger(d)||d<0||d>6))
   throw new HttpError('Select at least one weekday.');
  return {time,days:[...new Set(days)].sort()};
 }
 return {time};
}

// Use local calendar arithmetic across DST. A sleeping Mac can catch up
// later on the selected day, never e.g. on Monday for a weekend rule.
export function slot(policy,now){
 if(!policy?.calendar||!timed(policy.mode))return;
 const {time,days,date}=policy.calendar;
 const [hour,minute]=time.split(':').map(Number);
 const today=new Date(now);
 today.setHours(0,0,0,0);
 const after=Math.max(policy.afterSlot,today.getTime()-1);
 if(date){
  const once=new Date(date+'T'+time).getTime();
  return once>after?once:undefined;
 }
 for(let n=0;n<=7;n++){
  const d=new Date(today);
  d.setDate(today.getDate()+n);
  if(days&&!days.includes(d.getDay()))continue;
  d.setHours(hour,minute,0,0);
  if(d.getTime()>after)return d.getTime();
 }
}
export function automaticTrigger(policy,pressure,now){
 if(!policy||!pressure?.characters)return;
 if(now>=slot(policy,now)){
  if(policy.mode==='delayed')return pressure.due?'delayed':undefined;
  return 'scheduled';
 }
 if(pressure.due&&policy.mode==='automatic')return 'automatic';
}
