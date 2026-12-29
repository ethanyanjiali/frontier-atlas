import {publisherList} from './publishers.mjs';
import {eventPorts} from './triggers.mjs';
import {edges,nodeStates,consultationRoute} from './dream-graph.mjs';
// Portable policy. Sources, scheduling, storage and presentation are host concerns.
import {active,eligible,redact} from './claims.mjs';
import {permittedMemories} from './retrieval.mjs';
import {insights} from './activity.mjs';
import {attributes,freshness,importanceRank,versionScope} from './attributes.mjs';

const day=86400000;
export const thresholds={
 early:{characters:6000},
 balanced:{characters:12000},
 patient:{characters:20000}
};
export function readiness({characters=0,threshold='balanced'}){
 const limit=thresholds[threshold];
 return {characters,limit,percent:Math.floor(100*characters/limit.characters),due:characters>=limit.characters};
}

export const ageShares=[0,10,25,50];

// Replaced runs still count toward usage, but must not affect selection
// or re-open referrals from the discarded version of a dream.
export function* effectiveRuns(data){
 const superseded=new Set();
 for(const run of data.runs||[]){
  if(run.status!=='completed'||!run.flow)continue;
  if(run.flow.replays)superseded.add(run.flow.replays);
  if(!superseded.has(run.id))yield run;
 }
}
// Rank by evidence or verification dates. Ignore undated claims and keep ties together.
export function pools(data,now){
 const review=[],byTime=[],dated=[];
 const human=active(data).filter(c=>!eligible(c)).map(c=>c.id);
 // The latest successful check wins. A flag alone is not a referral.
 const referred=new Map();
 for(const run of effectiveRuns(data)){
  const flagged=new Set(run.flow.staged?run.flow.checks:run.flow.corroboration??run.flow.review);
  for(const o of run.flow.outcomes||[])if(flagged.has(o.id)&&!referred.has(o.id))
   referred.set(o.id,run.flow.staged?!!o.human:['unresolved','contradicted'].includes(o.result));
 }
 const percent=ageShares.includes(data.olderPercent)?data.olderPercent:25;
 for(const c of permittedMemories(data)){
  if(insights(c)){
   review.push(c.id);
   if(referred.get(c.id)||c.needsOwner)human.push(c.id);
  }
  const a=attributes(c,now);
  const at=freshness(c,now,true);
  if(!Number.isFinite(at))continue;
  dated.push({id:c.id,at});
  if(a.check==='due'||c.kind==='episode'&&at<=now-90*day||
    a.check==='corroborate'&&at<=now-a.days*day)byTime.push(c.id);
 }
 dated.sort((a,b)=>a.at-b.at);
 const boundary=dated[Math.ceil(dated.length*percent/100)-1]?.at;
 // Keep tied dates together. A single burst of observations is never old
 // just because it was inserted first.
 const byRank=dated.filter(row=>row.at<=boundary&&row.at<dated.at(-1).at).map(row=>row.id);
 const older=[...new Set([...byRank,...byTime])];
 return {review,older,human,age:{percent,dated:dated.length,byTime,byRank}};
}

// A page bounds one provider request, never the number of memories in a dream.
export const pageSize=48;
export const limitKeys=['extract','merge','resolve','check','retire','saved'];
export function stepLimits(policy){
 // The former five-lead default was implicit. Retain explicit smaller/larger
 // overrides until the owner next saves their independent limits.
 return policy?.limits??([3,8].includes(policy?.leads)?{check:policy.leads,retire:policy.leads}:{});
}
export function callBound(data,limits,now){
 const n=permittedMemories(data).length;
 const {review,older}=pools(data,now);
 const max=Math.min(n,(limits.merge??n)+Math.min(review.length,limits.check??n)+Math.min(older.length,limits.retire??n));
 return Math.max(1,Math.ceil(max/pageSize));
}

export function selectWork(data,known,matched,flow,now){
 const previous=new Map();
 for(const run of effectiveRuns(data))for(const id of run.flow.checks||[]){
  if(!previous.has(id))previous.set(id,run.started);
 }
 const claims=new Map(permittedMemories(data).map(c=>[c.id,c]));
 const rank=new Map(known.map((c,i)=>[c.id,i]));
 const score=id=>importanceRank(claims.get(id))+(previous.has(id)?Math.min(2,Math.floor((now-previous.get(id))/day/7)):2);
 const pick=(pool,max)=>[...pool].sort((a,b)=>Number(matched.has(b))-Number(matched.has(a))||score(b)-score(a)||
   (rank.get(a)??Infinity)-(rank.get(b)??Infinity)).slice(0,max);
 const limits=flow.limits;
 flow.compared=known.slice(0,limits.merge).map(c=>c.id);
 flow.reconcile=flow.compared.slice(0,limits.resolve);
 flow.corroboration=pick(flow.review,limits.check);
 flow.forgetting=pick(flow.older,limits.retire);
 flow.checks=[...new Set([...flow.corroboration,...flow.forgetting])];
 const byId=new Map(known.map(c=>[c.id,c]));
 // Checks do not depend on a match in the new chat. Supply only permitted
 // fields, never the evidence, permissions or host-side claim metadata.
 const selected=[...new Set([...flow.compared,...flow.checks])].map(id=>{
  if(byId.has(id))return byId.get(id);
  const c=claims.get(id);
  return {id,kind:c.kind,text:c.text,check:attributes(c,now).check,designState:c.designState};
 });
 flow.pages=Math.max(1,Math.ceil(selected.length/pageSize));
 return selected;
}

// Describe the redacted batch without retaining chat text or workspace paths.
export function batchInfo(batch,omittedImages){
 const counts={},files=new Set(),messages=new Set(),dates=[];
 let characters=0;
 for(const row of batch){
  counts[row.role]=(counts[row.role]||0)+1;
  characters+=row.text.length;
  if(row.role==='workspace')files.add(row.source);
  else{
   messages.add(row.source);
   if(row.sourceAt)dates.push(row.sourceAt);
  }
 }
 dates.sort();
 return {counts,characters,messages:messages.size,...(omittedImages>0?{omittedImages}:{}),files:[...files],first:dates[0],last:dates.at(-1)};
}

export function beginFlow(data,batch,settings,now){
 const {review,older,age}=pools(data,now);
 return {phase:'retrieving',checkpoint:true,...(settings.replays?{replays:settings.replays}:{}),trigger:settings.trigger,pressure:settings.pressure,...batchInfo(batch,settings.omittedImages),partial:settings.partial,
  limits:settings.limits||{},effort:settings.effort,review,older,age,compared:[],checks:[],duplicates:[],outcomes:[]};
}

// Keep question numbering, redaction and truncation identical in the
// isolated agent request and the inspector, including missing records.
export function questionExcerpts(leads){
 const width=leads.length?Math.min(350,Math.floor(60000/leads.length)):0;
 return leads.map((c,i)=>({id:'Q'+(i+1),text:c?redact(c.text).slice(0,width):undefined}));
}

export function describeFlow(data,job,now){
 const runs=(data.runs||[]).filter(r=>r.mode==='dream');
 const live=job?.metrics?.mode==='dream'?job.metrics:null;
 const run=live||runs[0];
 let flow=run?.flow;
 if(flow?.saved?.exclusions){
  const {exclusions,...saved}=flow.saved;
  flow={...flow,saved};
 }
 const available=pools(data,now);
 available.version=data.version;
 available.publishers=publisherList(data);
 available.permitted=permittedMemories(data).map(c=>c.id);
 available.pageSize=pageSize;
 const names={};
 if(live)for(const {id,kind,text} of job.candidates||[])names[id]={kind,text};
 const ids=new Set([...available.permitted,...available.human]);
 if(flow)for(const list of [flow.synthesized,flow.questions,flow.claimIds,flow.compared,flow.checks,flow.review,flow.older,flow.retired,flow.duplicates,run.items,flow.matches?.flatMap(m=>m.ids),flow.saved?.candidates?.flatMap(p=>[p.id,p.target]),flow.saved?.pairs.flatMap(p=>[p.id,p.target]),flow.ranking?.pairs?.flatMap(p=>[p.id,p.target])])for(const id of list||[])ids.add(id);
 for(const rev of [...data.revisions].reverse()){
  if(!ids.size)break;
  for(const c of rev.claims)if(ids.delete(c.id))names[c.id]={kind:c.kind,text:c.text,versionScope:versionScope(c),replaces:c.replaces,conflict:!!c.conflict};
 }
 // Reconstruct only the short question handles and already visible excerpts.
 if(live)for(const [id,plan] of job.documentPlans||[]){
  if(names[id])names[id].proposedDocument=plan.text;
 }
 if(flow?.documentBase){
  const base=data.revisions.find(r=>r.id===flow.documentBase);
  const revised=new Set(flow.outcomes.filter(o=>o.support==='document').map(o=>o.id));
  for(const c of base?.claims||[])if(revised.has(c.id)&&names[c.id]&&names[c.id].text!==c.text)names[c.id].beforeDocument=c.text;
 }
 if(flow?.compressed?.length){
  const base=data.revisions.find(r=>r.id===flow.compressionBase);
  for(const c of base?.claims||[])if(names[c.id]&&flow.compressed.includes(c.id))names[c.id].beforeCompression=c.text;
 }
 const questions=flow?.questions&&questionExcerpts(flow.questions.map(id=>names[id]))
  .map((q,i)=>({...q,target:flow.questions[i]}));
 const history=runs.map(({id,at,model,provider,calls,characters,metered,tokens,status,duration,items,flow,embeddingBatches})=>({
  id,embeddings:embeddingBatches||0,consultations:flow?.questions?.length?1:0,
  at,model,provider,calls,characters,metered,tokens,status,duration,saved:items.length,trigger:flow?.trigger,checks:flow?.outcomes.length,effort:flow?.effort
 }));
 return {edges,available,names,history,latest:run&&{questions,consultationRoute:consultationRoute(flow),...(live?{hintRows:job.hintRows,overview:job.overview,stopping:job.controller?.signal.aborted===true,committing:job.phase==='save'}:{}),...(flow?.execution?{nodes:nodeStates(flow.execution)}:{}),ports:eventPorts(flow?.trigger),id:run.id,at:run.at,started:run.started,reason:run.reason,calls:run.calls,duration:run.duration,duplicates:run.duplicates,status:live?'running':run.status,flow,items:run.items||[],model:run.model}};
}
