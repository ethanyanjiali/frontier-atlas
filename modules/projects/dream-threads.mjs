import {createHash} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const equal=(a,b)=>a?.identity===b?.identity&&a?.bytes===b?.bytes&&a?.hash===b?.hash;
const changed=()=>new HttpError('A linked conversation changed. Check Conversations in Overview. Unread positions are unchanged.',409);

// One project checkpoint contains independent native boundaries. Bytes are
// summed only for readiness checks, never used to seek into another thread.
export function threadGroup(threads,primaryId){
 const group=digest(threads.map(t=>t.identity));
 const point=parts=>({identity:group,parts,bytes:Object.values(parts).reduce((n,v)=>n+v.bytes,0),hash:digest(parts)});
 const start=positions=>{
  const parts={};
  for(const {identity} of threads){
   const saved=positions[identity.session];
   if(saved&&digest(saved.identity)===digest(identity)&&saved.from)parts[identity.session]=saved.from;
  }
  return point(parts);
 };
 const state=threads.map(t=>{
  t.status={id:t.identity.session,paused:t.session.id!==primaryId,client:t.session.client,surface:t.session.surface,hint:t.session.reference.slice(0,8)};
  return t.status;
 });
 async function collect(from,metadata){
  const parts={};
  let modifiedAt=0,online=0;
  for(const [i,t] of threads.entries()){
   const id=t.identity.session,prior=from?.parts?.[id];
   const status=state[i];
   // A paused link contributes at most its verified switch-time prefix.
   // Missing legacy checkpoints wait for reactivation, never impersonate
   // a zero-length chat or discard a committed read position.
   if(status.paused){
    const end=t.session.dreamEnd;
    if(end&&end.bytes>(prior?.bytes||0)&&(!prior||prior.identity===end.identity)){
     parts[id]=end;
     online++;
    }else if(prior)parts[id]=prior;
    continue;
   }
   let end;
   try{end=await (metadata?t.activity():t.boundary());}catch{/* Retry inaccessible history next time. */}
   status.offline=!end;
   if(!end){
    if(prior)parts[id]=prior;
    continue;
   }
   online++;
   if(prior&&(prior.identity!==end.identity||prior.bytes>end.bytes||
      prior.bytes===end.bytes&&end.hash&&end.hash!==prior.hash))throw changed();
   modifiedAt=Math.max(modifiedAt,end.modifiedAt||0);
   if(!metadata||end.bytes||prior)parts[id]=end;
  }
  if(!online)throw new HttpError('No linked conversation is readable. Check the local histories in Overview.',409);
  return metadata?{...point(parts),modifiedAt,hash:undefined}:point(parts);
 }
 async function verify(to,from){
  if(to.identity!==group||to.hash!==digest(to.parts))throw changed();
  for(const t of threads){
   const id=t.identity.session,end=to.parts[id];
   if(!end||equal(end,from?.parts?.[id])||t.status.paused&&!from)continue;
   if(!equal(await t.boundaryAt(end.bytes),end))throw changed();
  }
 }
 return {group,state,start,activity:from=>collect(from,true),boundary:from=>collect(from,false),verify,
  boundaryAt:async bytes=>{if(bytes!==0)throw changed();return start({});}};
}

// Reopen only the named ranges, using the reader bound to each session.
// A single chronological batch lets later corrections cross agent boundaries.
export async function threadEvidence(range,threads,read){
 const rows=[];
 let partial=false,omittedImages=0;
 for(const [id,to] of Object.entries(range.to.parts)){
  const before=range.from?.parts?.[id];
  if(equal(before,to)||!to.bytes)continue;
  const t=threads.find(t=>t.identity.session===id);
  if(!t)throw changed();
  const from=before||await t.boundaryAt(0);
  const part={...t.identity,from,to,whole:true,windowed:true};
  if(!from.bytes&&range.prefixes?.[id])part.prefix=range.prefixes[id];
  const result=await read(part,t.reader);
  if(result.nextBoundary)throw changed();
  if(t.status)t.status.messages=result.rows.length;
  omittedImages+=result.omittedImages||0;
  partial||=!!result.partial;
  // Keep each native conversation in order even if timestamps are
  // missing or a client clock moves backwards.
  let time=0;
  for(const row of result.rows){
   time=Math.max(time,Date.parse(row.sourceAt)||0);
   rows.push({time,row:{...row,id:'delta-'+id+'-'+row.id.slice(6)}});
  }
 }
 rows.sort((a,b)=>a.time-b.time);
 return {rows:rows.map(entry=>entry.row),partial,omittedImages};
}
