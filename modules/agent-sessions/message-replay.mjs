import {createHash} from 'node:crypto';

// Readers without native offsets replay a conversation. Frame complete visible
// messages deterministically so chunk boundaries cannot change a checkpoint.
export function replayMessages(identity,{messages,partial,omittedImages,omissions},changed){
 const frame=m=>JSON.stringify([m.role,m.text])+'\n';
 const ends=[0];
 const offsets=new Map([[0,0]]);
 for(const [i,m] of messages.entries()){
  if(!['user','assistant'].includes(m.role)||typeof m.text!=='string')throw changed();
  const bytes=ends[i]+Buffer.byteLength(frame(m));
  ends.push(bytes);offsets.set(bytes,i+1);
 }
 function boundary(bytes=ends.at(-1)){
  if(!offsets.has(bytes))throw changed();
  const hash=createHash('sha256');
  for(let i=0;i<offsets.get(bytes);i++)hash.update(frame(messages[i]));
  return {identity,bytes,hash:hash.digest('hex')};
 }
 function position(point){
  if(!point||identity!==point.identity||!offsets.has(point.bytes)||boundary(point.bytes).hash!==point.hash)throw changed();
  return offsets.get(point.bytes);
 }
 function range({from,to,recent}){
  const end=position(to);
  let start=recent?end:position(from);
  // Only the untracked recent-chat preview uses a sample. Scheduled and
  // manual tracked runs both consume the entire pinned unread range.
  if(recent){
   let remaining=24000;
   while(start>0&&end-start<20){
    remaining-=JSON.stringify(messages[start-1]).length;
    if(remaining<0)break;
    start--;
   }
  }
  if(start>end)throw changed();
  if(omissions?.some(o=>o.invalid))throw changed();
  const skipped=omissions?.filter(o=>o.index>=start&&o.index<end);
  return {messages:messages.slice(start,end),partial:skipped?skipped.length>0:partial,
   omittedImages:skipped?skipped.filter(o=>o.image).length:omittedImages};
 }
 return {boundary,range};
}
