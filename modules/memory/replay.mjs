import {legacyPages} from './extraction.mjs';
// A checkpoint points into retained revisions and the host's bounded source.
// It never contains evidence text. Reopen the exact batch before every replay.
import {hash,active,revise} from './claims.mjs';
import {HttpError} from '../../lib/http.mjs';
import {batchInfo} from './flow.mjs';

const stale=()=>new HttpError('The last dream’s memory or sources changed. Run a new dream instead.',409);
const head=d=>d.revisions.at(-1)?.id??null;
const permissions=d=>hash([d.priorIds,d.revoked,d.blocked]);
export function checkpoint(data,work){
 const cursor={};
 for(const id of Object.keys(work.cursor))if(!id.startsWith('delta-'))cursor[id]=data.cursor[id]??null;
 return {base:head(data),permissions:permissions(data),range:work.options.range,page:work.page||0,
  batch:hash(work.batches[0]),cursor};
}

// Previous versions retained the source range only on new claims. Accept
// an unambiguous, chat-only, append-only commit with a matching boundary.
function legacy(data,run,local){
 const rev=data.revisions.at(-1);
 if(run.flow.checkpoint||run!==data.runs[0]||!run.items.length||!rev||rev.action!=='consolidate'||rev.actor!=='model'||
    run.retired||run.replacements||Math.abs(Date.parse(rev.at)-Date.parse(run.at))>1000)return;
 const prior=data.revisions.at(-2)?.claims||[];
 const items=rev.claims.filter(c=>run.items.includes(c.id));
 const range=items[0]?.options?.range;
 if(items.length!==run.items.length||!range?.from||range.notes||local.schedule?.continuation||
    hash(range.to)!==hash(local.schedule?.from??null)||items.some(c=>hash(c.options?.range??null)!==hash(range))||
    hash(rev.claims.filter(c=>!run.items.includes(c.id)))!==hash(prior))return;
 return {base:rev.parent,page:0,range};
}

export function previousDream(data,local,source){
 const run=data.runs?.find(r=>r.status==='completed');
 if(!run?.flow||run.mode!=='dream'||data.stage||data.pending||!source.available||local.schedule?.inFlight)return;
 let point=local.checkpoint;
 if(point?.id!==run.id)point=legacy(data,run,local);
 else if(point.head!==head(data)||point.permissions!==permissions(data))return;
 if(!point||!Object.entries(source.identity).every(([k,v])=>point.range[k]===v))return;
 if(point.range.notes&&(!source.notes||!local.schedule?.notes))return;
 const count=point.base===null?0:data.revisions.findIndex(r=>r.id===point.base)+1;
 if(!count&&point.base!==null)return;
 // Retain the live version for optimistic publication, but rank candidates
 // against the pre-run state, including its previous investigation history.
 const runs=data.runs.slice(data.runs.indexOf(run)+1);
 let replaced=run.flow.replays;
 const base={...data,revisions:data.revisions.slice(0,count),cursor:{...data.cursor},
  runs:runs.filter(r=>{
   if(r.id!==replaced)return true;
   replaced=r.flow?.replays;
   return false;
  })};
 for(const [key,value] of Object.entries(point.cursor||{})){
  if(value===null)delete base.cursor[key];else base.cursor[key]=value;
 }
 if(point.rejected)base.rejected=point.rejected;
 return {base,point,run};
}
export function pinBatch(work,{point,run},snapshot){
 let batch=work.batches[point.page];
 if(!point.range?.whole&&point.batch&&(!batch||hash(batch)!==point.batch))batch=legacyPages(work.batches.flat())[point.page];
 if(!batch||snapshot.nextBoundary)throw stale();
 if(point.batch){
  if(hash(batch)!==point.batch)throw stale();
 }else{
  const info=batchInfo(batch,snapshot.omittedImages);
  if(work.batches.length!==1||Object.keys(info).some(k=>hash(info[k]??null)!==hash(run.flow[k]??null)))throw stale();
 }
 work.page=point.page;
 work.batches=[batch];
 work.preview.calls=1;
 work.preview.changed=new Set(batch.map(row=>row.source)).size;
 work.preview.coverage=run.coverage;
 work.replays=run.id;
 work.cursor={}; // The original publication already committed its cursor.
}
// Only called in the atomic publication transaction, after all validations.
// Keep both run records and the original revisions for audit and billing.
export function restoreBase(d,base){
 revise(d,active(base),'Restore dream checkpoint','system');
 d.rejected=base.rejected;
}
