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
 const {time,days,date,retryUntil}=input.calendar||{};
 if(retryUntil!==undefined&&(typeof retryUntil!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(retryUntil)||retryUntil===time))
  throw new HttpError('Choose a retry deadline different from the start time.');
 const clock=retryUntil===undefined?{time}:{time,retryUntil};
 if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new HttpError('Choose a local time.');
 if(date!==undefined){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||
    new Date(date).toISOString().slice(0,10)!==date||days!==undefined)throw new HttpError('Choose a valid date.');
  return {...clock,date};
 }
 if(days!==undefined){
  if(!Array.isArray(days)||!days.length||days.length>7||days.some(d=>!Number.isInteger(d)||d<0||d>6))
   throw new HttpError('Select at least one weekday.');
  return {...clock,days:[...new Set(days)].sort()};
 }
 return clock;
}

// Calendar times use the local wall clock, including across DST. Existing
// early slots expire at 05:00. Other existing schedules keep their day boundary.
export function deadline(calendar,start){
 const end=calendar.retryUntil??(calendar.time<'05:00'?'05:00':'00:00');
 const d=new Date(start);
 if(end<calendar.time)d.setDate(d.getDate()+1);
 const [hour,minute]=end.split(':').map(Number);
 return d.setHours(hour,minute,0,0);
}
export function slot(policy,now){
 if(!policy?.calendar||!timed(policy.mode))return;
 const {time,days,date}=policy.calendar;
 const available=start=>start>policy.afterSlot&&now<deadline(policy.calendar,start);
 if(date){
  const once=new Date(date+'T'+time).getTime();
  return available(once)?once:undefined;
 }
 const [hour,minute]=time.split(':').map(Number);
 const today=new Date(now);
 // An explicit overnight window can include yesterday's selected weekday.
 for(let n=-1;n<=7;n++){
  const d=new Date(today);
  d.setDate(today.getDate()+n);
  if(days&&!days.includes(d.getDay()))continue;
  d.setHours(hour,minute,0,0);
  if(available(d.getTime()))return d.getTime();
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
