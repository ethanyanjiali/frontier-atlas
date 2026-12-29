import {questionExcerpts} from './flow.mjs';
import {redact} from './claims.mjs';
import {ResponseFailure} from './failures.mjs';
import {joinEvidence,researchBranch,visibleFiles} from './investigation.mjs';

// These services are scoped to one dispatch. The first available questions
// share the permitted fork. Later leads can still use the read-only tools.
export function workspaceFor({work,prior,run,open,interruptible,verify,job}){
 const flow=run.flow;
 const allowed=new Map(prior.filter(c=>['fact','procedure','decision','episode'].includes(c.kind))
  .map(({id,kind,text})=>[id,{id,kind,text}]));
 const initialize=()=>({status:work.investigate?'unneeded':'off',files:[],branches:{},initial:0});
 let report=flow.investigation=initialize();
 flow.agent=work.consult?'unneeded':'off';
 const hints=new Map(),scans=new Map(),branches=new Map();
 let asked=false;
 const leadsFor=ids=>work.investigate?ids.map(id=>allowed.get(id)).filter(Boolean):[];
 async function consult(leads,signal,ports){
  if(!work.consult||asked||!leads.length)return;
  asked=true;
  flow.agent='running';
  await verify();
  const questions=questionExcerpts(leads);
  flow.questions=leads.map(c=>c.id);
  // Record origins before deferral changes the review lists. No question
  // text or additional project context needs to be persisted.
  const origins=Object.entries(ports).map(([name,ids])=>[name,new Set(ids)]);
  flow.questionSources=flow.questions.map(id=>origins.filter(([,ids])=>ids.has(id)).map(([name])=>name));
  let hint;
  const deadline=AbortSignal.any([signal,AbortSignal.timeout(95000)]);
  try{
   hint=await interruptible(deadline,()=>work.consult(JSON.stringify(questions),deadline));
   flow.agent='consulted';
  }catch(error){
   signal.throwIfAborted();
   flow.agent='offline';
   const code=deadline.aborted?'timeout':error?.consultFailure;
   flow.agentFailure=['timeout','auth','quota','context','fork','unsupported','unavailable','empty','size'].includes(code)?code:'unknown';
  }
  await verify();
  if(!hint)return;
  const byKey=new Map();
  for(const line of redact(hint).split('\n')){
   const match=line.match(/^(Q\d+):\s*(.+)$/);
   if(match)byKey.set(match[1],match[2].slice(0,400));
  }
  questions.forEach(({id},i)=>{
   const text=byKey.get(id)||(questions.length===1?redact(hint).slice(0,400):'');
   if(text)hints.set(leads[i].id,text);
  });
  flow.hints=hints.size;
  job.hintRows=work.hintRows=Array.from(hints,([target,text])=>({target,text}));
 }
 const prepared=[];
 function snapshot(){
  const seed=joinEvidence(prepared);
  const all=joinEvidence([seed,...[...branches].sort(([a],[b])=>a.localeCompare(b)).map(([,value])=>value)]);
  report.initial=seed.files.length;
  report.files=visibleFiles(all.files);
  report.covered=new Set(all.files.flatMap(f=>f.targets)).size;
  report.findings=[...all.research.values()].reduce((n,list)=>n+list.length,0);
  if(report.files.length)report.status='matched';
  return all;
 }
 async function scan(leads,signal){
  const cues=[...(work.baseline||[]).map(n=>({role:'baseline',text:n.text})),
   ...leads.filter(c=>hints.has(c.id)).map(c=>({role:'hint',target:c.id,text:hints.get(c.id)}))];
  const result=await work.investigate(leads,cues,signal).catch(error=>{
   signal.throwIfAborted();
   throw new ResponseFailure(error?.status===409?'access':'research');
  });
  if(result.files.some(file=>!file.targets.length||file.targets.some(id=>!leads.some(c=>c.id===id))))throw new ResponseFailure('access');
  const rows=await open(result,signal);
  await verify();
  report.scanned=(report.scanned||0)+(result.scanned||0);
  report.guide=!!(report.guide||result.guide);
  report.limited=!!(report.limited||result.limited);
  if(report.status!=='matched')report.status=result.status;
  const part={files:result.files,rows};
  prepared.push(part);
  snapshot();
  return part;
 }
 async function prepare(leads,signal){
  const missing=leads.filter(c=>!scans.has(c.id));
  if(missing.length){
   const pending=scan(missing,signal);
   for(const c of missing)scans.set(c.id,pending);
   report.requested=scans.size;
  }
  const parts=await Promise.all(new Set(leads.map(c=>scans.get(c.id))));
  const ids=new Set(leads.map(c=>c.id));
  const part=joinEvidence(parts),files=[],rows=[];
  for(const [i,file] of part.files.entries()){
   const targets=file.targets.filter(id=>ids.has(id));
   if(!targets.length)continue;
   files.push({...file,targets});rows.push({...part.rows[i],targets});
  }
  return {files,rows,research:new Map()};
 }
 async function research(branch,ids,state,options){
  const leads=leadsFor(ids);
  if(!leads.length)return joinEvidence([]);
  const origin={incoming:'search',reconciliation:'merge',saved:'existing'}[branch];
  if(origin)await consult(leads,options.signal,{[origin]:ids});
  let part=await prepare(leads,options.signal);
  // Only upstream branches can supply excerpts. Keep each destination's
  // original target permissions and rebuild its local citation handles.
  const parents={reconciliation:['incoming'],consolidation:['corroboration','forgetting'],saved:['consolidation','corroboration','forgetting']};
  const shared=new Set(),sharedKeys=new Set();
  for(const name of parents[branch]||[]){
   const upstream=branches.get(name);
   if(!upstream)continue;
   const files=[],rows=[];
   for(const [i,row] of upstream.rows.entries()){
    const targets=row.targets.filter(id=>ids.includes(id)&&upstream.research.get(id)?.some(f=>f.keys.includes(row.key)));
    if(!targets.length)continue;
    files.push({...upstream.files[i],targets});rows.push({...row,targets});
    sharedKeys.add(row.key);
    for(const id of targets)shared.add(id);
   }
   if(rows.length)part=joinEvidence([{files,rows},part]);
  }
  if(work.search){
   const local={files:part.files};
   report.depth=work.depth;
   const context={...state,research:part.research,hints};
   await researchBranch(branch,{...options,work,open,prior,leads,context,report:local,rows:part.rows,shared,sharedKeys});
   if(local.limited)report.limited=true;
  }
  branches.set(branch,part);
  snapshot();
  return part;
 }
 function reset(){
  scans.clear();branches.clear();prepared.length=0;
  // Keep the single consultation. Its hints never serve as file evidence.
  report=flow.investigation=initialize();
 }
 return {leadsFor,consult,prepare,research,snapshot,reset};
}
