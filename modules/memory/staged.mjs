import {AsyncLocalStorage} from 'node:async_hooks';
import {meter} from './activity.mjs';
import {reviewDocuments} from './document-review.mjs';
import {preparePublishers} from './discovery.mjs';
import {publisherList} from './publishers.mjs';
import {publicResearch,assessPublic} from './public-research.mjs';
import {capacityError,splitEvidence,extractionPlan,readParts,fitEvidence} from './extraction.mjs';
import {execute} from './pipeline.mjs';
import {processing,operator} from './dream-graph.mjs';
import {workspaceFor} from './dream-workspace.mjs';
import {searchClaims,searchSaved} from './vector-index.mjs';
import {rankProject,rankSaved} from './ranking.mjs';
import {consolidateSaved,screenSaved,reconcileSaved,resolveConflicts,pairMembers} from './reconcile.mjs';
import {joinEvidence} from './investigation.mjs';
import {words} from './retrieval.mjs';
import {effectiveRuns,selectWork,pageSize} from './flow.mjs';
import {filterChecks,consolidate} from './operations.mjs';
import {synthesize} from './synthesis.mjs';
import {extract} from './dream.mjs';
import {signature,hash} from './claims.mjs';
import {ResponseFailure} from './failures.mjs';

// A stage gets its own view of compare/check handles. Never let a concurrent
// comparison attach an unrelated check, citation, or replacement.
async function assess(known,rows,view,context,options){
 const {generation,prior,provider,run,model,signal,verify}=options;
 const reviewing=!context.candidates.length;
 const resumed=reviewing&&options.resume?.failedNode==='assessment';
 const width=resumed?Math.ceil(pageSize/2):pageSize;
 const pending=[];
 for(let i=0;i<known.length;i+=width)pending.push({selected:known.slice(i,i+width)});
 while(pending.length){
  const {selected,repair=false}=pending.shift();
  const edits=context.edits&&new Map();
  const input=rows.filter(row=>!row.targets||selected.some(c=>row.targets.includes(c.id)));
  async function evaluate(rows,candidates=context.candidates,matches=view.matches){
   await verify();
   const assessment={...view,matches,outcomes:[]};
   await extract(generation,rows,prior,{items:[]},signal,provider,run,model,selected,undefined,{...context,candidates,assessment,edits,repair});
   return assessment.outcomes;
  }
  if(context.candidates.length){
   try{await evaluate(input);}
   catch(error){
    signal.throwIfAborted();
    if(!capacityError(error))throw error;
    // Keep each comparison with all its direct citations. Never allow a
    // candidate handle to pick up a different candidate's matches.
    const matches=new Map(context.candidates.map((c,i)=>[c,view.matches[i]]));
    await readParts(context.candidates,signal,group=>{
     const keys=new Set(group.flatMap(c=>c.evidence.map(e=>e.key)));
     const cited=input.filter(row=>row.targets||keys.has(row.key));
     if(group.length===context.candidates.length&&cited.length===input.length)throw error;
     return evaluate(cited,group,group.map(c=>matches.get(c)));
    });
   }
   continue;
  }
  let reports;
  try{reports=await readParts(input,signal,evaluate);}
  catch(error){
   signal.throwIfAborted();
   // Only recover malformed review replies. Do not rerun research or
   // convert an invalid verdict into an unresolved or successful check.
   const field=error instanceof ResponseFailure&&error.message==='format'?error.field||'checks':
    ['invalid-response','empty-response'].includes(error?.code)?'json':null;
   if(!field)throw error;
   if(selected.length===1&&repair){
    run.flow.reviewFailure=field;
    throw error;
   }
   run.flow.reviewRetries=(run.flow.reviewRetries||0)+1;
   // Halve the requested verdicts, retaining all shared chat and only
   // the file evidence for these IDs. Each child has its own M/S handles.
   const mid=Math.ceil(selected.length/2);
   if(selected.length>1)pending.unshift({selected:selected.slice(mid),repair:true});
   pending.unshift({selected:selected.slice(0,mid),repair:true});
   continue;
  }
  for(const [id,edit] of edits||[])context.edits.set(id,edit);
  if(reports.length===1){view.outcomes.push(...reports[0]);continue;}
  // Never retire or verify an entry on contradictory partial evidence.
  for(const {id} of selected){
   const answers=reports.map(report=>report.find(o=>o.id===id));
   const direct=answers.filter(o=>o.result!=='unresolved');
   const last=direct.at(-1)||answers.at(-1);
   if(answers.some(o=>o.human)||direct.some(o=>o.result!==last.result)){
    view.outcomes.push({id,result:'unresolved',reason:'insufficient',human:true});
   }else{
    view.outcomes.push({...last,obsolete:answers.every(o=>o.obsolete),recoverable:answers.every(o=>o.recoverable),
     // A partial view cannot authorize a deletion across pages.
     ...(answers.some(o=>o.compress)?{compress:false}:{})});
   }
  }
 }
}

export async function stagedBatch(params){
 const {data,stage,prior,work,job,provider,generation:base,index,adapter,rankingModel,verify,signal,now}=params;
 // Resume with the original fragment boundaries, even after a settings change.
 const previous=work.resume?.flow.extraction;
 const target=previous?previous.target:work.extractionTarget;
 const batch=fitEvidence(params.batch,target);
 const run=job.metrics,flow=run.flow;
 const execution=flow.execution={};
 const timings=flow.timings={},activeStep=new AsyncLocalStorage();
 const generation={async generateText(request){
  const stats=activeStep.getStore();
  const response=await base.generateText(request);
  if(stats)meter(stats,response);
  return response;
 }};
 if(work.remaining)flow.queue={remaining:work.remaining,more:!!work.more};
 flow.staged=true;flow.page=1;flow.encoder=adapter.id;
 const state={notes:work.baseline||[]},edits=new Map();
 flow.baseline=state.notes.map(n=>n.source);
 // Both queues are projections of the pinned revision, independent of
 // today's search results. Caps prioritize importance and time since check.
 const checks=selectWork(data,[],new Set(),flow,now);
 work.corrections=new Map();
 work.documentPlans=job.documentPlans=new Map();
 // Compare local evidence before spending another model turn on past events.
 const last=new Map(),waiting=new Set(),history=new Set(),seeds=new Map();
 for(const r of effectiveRuns(data))for(const o of r.flow.outcomes||[])if(!last.has(o.id))last.set(o.id,o);
 for(const c of checks)if(last.get(c.id)?.reason==='history')history.add(c.id);
 const workspace=workspaceFor({...params,run});
 const options=scope=>({signal:scope,run,generation,provider,model:job.model,prior,
  resume:work.resume?.flow,
  verify:async()=>{scope.throwIfAborted();await verify();scope.throwIfAborted();}});
 function progress(id,status){
  execution[id]=status;
  if(status==='failed')flow.failedNode=id==='existing.assess'?'assessment':operator(id);
  // Older readers understand one phase. New readers use the task states.
  if(status==='running')flow.phase=({extract:'extracting',search:'searching',peers:'searching',lookup:'investigating',merge:'researching',
   check:'researching',retire:'researching',resolve:'researching',existing:'consolidatingSaved',saved:'reconcilingSaved',result:'validating'})[operator(id)]||flow.phase;
 }
 async function review(ids,current,part,scope,web){
  const view={...flow,checks:ids,corroboration:flow.corroboration.filter(k=>ids.includes(k)),
   forgetting:flow.forgetting.filter(k=>ids.includes(k)),compared:[],reconcile:[],outcomes:[]};
  const rows=batch.concat(part.rows);
  const candidates=checks.filter(c=>ids.includes(c.id));
  const facts=prior.filter(c=>!history.has(c.id)&&ids.includes(c.id)&&c.kind==='fact'&&c.origin==='inferred'&&!c.approvedAt&&!c.conflict&&!c.needsOwner);
  const report={ids:facts.map(c=>c.id),sources:[]};
  let references=[];
  if(web&&facts.length){
   (flow.publicResearch??=[]).push(report);
   try{references=await web(facts,report);}
   catch{scope.throwIfAborted();report.unavailable=1;}
  }
  const known=filterChecks(data,candidates,view,rows.concat(state.notes,references),
   ['document-review-2',provider,job.model,flow.encoder,work.access,flow.agent,flow.effort,web?[flow.publishers.domains,flow.publishers.onlyListed,!!work.web.search]:false]);
  if(report.unavailable||report.searchFailures)for(const id of report.ids)delete view.signatures[id];
  await assess(known,rows,view,{candidates:[],state:current.state,research:part.research,edits,now,votes:[]},options(scope));
  if(references.length)await assessPublic(facts,references,view,options(scope),report);
  await reviewDocuments(facts,part.rows,view,options(scope),work.documentPlans);
  return view;
 }
 // Reuse this run's targeted evidence for the exact retained rule. No
 // second investigation, additional sources or independent publication.
 async function checkShorter(plans,evidence,scope){
  const candidates=plans.filter(({compression:o,verified})=>verified&&o);
  if(!candidates.length)return;
  const known=candidates.map(({members:[c],proposed})=>({...c,text:proposed.text}));
  const ids=known.map(c=>c.id);
  const view={...flow,checks:ids,corroboration:ids,forgetting:[],compared:[],reconcile:[],outcomes:[],signatures:{}};
  flow.synthesis.rechecking=ids.length;
  await assess(known,batch.concat(evidence.rows),view,{candidates:[],state,research:evidence.research,votes:[],recheck:true},options(scope));
  for(const group of candidates)group.recheck=view.outcomes.find(o=>o.id===group.compression.id);
  delete flow.synthesis.rechecking;
 }
 const overlap=flow.corroboration.some(id=>flow.forgetting.includes(id));
 function reviewer(branch,input){
  return async (ports,scope)=>{
   const ids=ports[input].filter(id=>!waiting.has(id)),current=ports.current;
   const part=await workspace.research(branch,ids,{...current,history},options(scope));
   // One shared verdict for overlapping evidence. Disjoint queues can
   // finish independently even if one investigator takes several turns.
   const verdicts=overlap?null:await review(ids,current,part,scope,ports.publishers);
   if(verdicts)flow.outcomes.push(...verdicts.outcomes);
   return {part,verdicts,current,publishers:ports.publishers};
  };
 }
 const handlers={
  trigger:()=>work.flowPolicy,
  fresh:()=>batch,
  original:()=>state.notes,
  publishers:async (_,scope)=>{
   const list=structuredClone(publisherList(data));
   const {state,links}=await preparePublishers(work.web,list,options(scope));
   flow.publishers=state;
   return work.web?publicResearch({...work.web,list,links,options:options(scope)},scope):null;
  },
  prior:()=>prior,
  review:()=>flow.corroboration,
  older:()=>flow.forgetting,
  agent:async (ports,scope)=>{
   const leads=workspace.leadsFor([...new Set([...ports.review,...ports.older])]);
   await workspace.consult(leads.filter(c=>!history.has(c.id)),scope,ports);
   return {...workspace,leads};
  },
  lookup:async({agent},scope)=>{
   const initial=await agent.prepare(agent.leads,scope);
   waiting.clear();seeds.clear();
   if(!flow.partial&&!flow.omittedImages&&!flow.investigation.limited){
    const terms=history.size?batch.map(row=>words(row.text)):[];
    for(const c of checks){
     const rows=initial.rows.filter(r=>r.targets.includes(c.id));
     const key=hash([c.kind,c.text,work.access,work.depth,rows.map(r=>[r.key,r.revision,hash(r.text)])]);
     seeds.set(c.id,key);
     if(!flow.replays&&history.has(c.id)&&last.get(c.id).historySeed===key&&!flow.forgetting.includes(c.id)){
      const tokens=[...words(c.text)];
      if(!terms.some(set=>tokens.filter(w=>set.has(w)).length>=Math.min(2,tokens.length)))waiting.add(c.id);
     }
    }
   }
   return initial;
  },
  index:async (_,scope)=>{
   if(!adapter.encode||!prior.length)return new Map();
   const check=options(scope).verify;
   try{
    const {vectors,...stats}=await index.sync(data,adapter,scope,check,run);
    flow.index=stats;
    if(stats.missing)run.embeddingFallback=true;
    return vectors;
   }catch{await check();run.embeddingFallback=true;return new Map();}
  },
  extract:async ({fresh},scope)=>{
   // A provider may need smaller requests. Keep this one operation and
   // join its chronological, independently cited outputs before search.
   const receipt=draft=>hash([work.preview.key,work.flowPolicy.effort,flow.limits.extract,draft]);
   const portable=draft=>hash([work.extractionKey,flow.limits.extract,draft]);
   const recovered=work.resumeExtraction;
   const previousReceipt=work.resume?.flow.extraction;
   if(recovered&&(previousReceipt?.receipt===receipt(recovered)||
      work.extractionKey&&previousReceipt?.scopeReceipt===portable(recovered))){
    scope.throwIfAborted();
    const {claims,overview,skipped,duplicates}=recovered;
    job.candidates=claims;
    if(overview){
     state.delta=job.overview=overview;
     work.reportStatus?.(overview);
    }
    run.skipped=skipped;run.duplicates=duplicates;
    flow.extraction={...work.resume.flow.extraction,restored:true};
    flow.claimIds=claims.map(c=>c.id);
    flow.extracted=claims.length;
    flow.statusAt=overview?.asOf;flow.hasStatus=!!overview;
    work.extractionDraft=recovered;
    return claims;
   }
   const parts=extractionPlan(fresh,previous?.parts?previous:undefined,target);
   let candidates=stage.items;
   const progress=flow.extraction={done:0,total:parts.length,target};
   if(parts.length>1)progress.parts=parts.map(p=>p.length);
   for(let n=0;n<parts.length;){
    const rows=parts[n];
    try{
     candidates=await extract(generation,rows,prior,{items:candidates},scope,provider,run,job.model,[],value=>{
      if(value){
       state.delta=job.overview=value;
       work.reportStatus?.(value);
      }
     });
     progress.done=++n;
    }catch(error){
     scope.throwIfAborted();
     if(!capacityError(error)||rows.length<2)throw error;
     parts.splice(n,1,...splitEvidence(rows));
     progress.total=parts.length;
     progress.parts=parts.map(p=>p.length);
    }
    await options(scope).verify();
   }
   // Keep only validated, derived claims and status. Bind their digest to
   // the exact input, model and policy before any downstream decisions.
   work.extractionDraft=structuredClone({claims:candidates,overview:job.overview,skipped:run.skipped,duplicates:run.duplicates});
   progress.receipt=receipt(work.extractionDraft);
   if(work.extractionKey)progress.scopeReceipt=portable(work.extractionDraft);
   job.candidates=candidates;
   flow.claimIds=candidates.map(c=>c.id);
   flow.extracted=candidates.length;
   flow.statusAt=state.delta?.asOf;flow.hasStatus=!!state.delta;
   return candidates;
  },
  current:({extract:candidates,original})=>({candidates,state:{...state,notes:original},corrections:work.corrections}),
  search:async ({extract:candidates,index,prior},scope)=>{
   const check=options(scope).verify;
   const local=await searchClaims(candidates,prior,adapter,index,scope,run);
   await check();
   const ranked=await rankProject(generation,rankingModel,provider,candidates,prior,local,run,scope,check);
   await check();
   flow.fallback=!!run.embeddingFallback;
   flow.embeddingRequests=run.embeddingBatches||0;
   return {candidates,ranked};
  },
  peers:async ({prior,index},scope)=>{
   const opts=options(scope);
   const local=await searchSaved(prior,index,scope);
   await rankSaved(opts,rankingModel);
   await screenSaved(data,prior,local,opts);
   // Classification annotates pairs. Retain the original search output for a workspace retry.
   return structuredClone(flow.saved);
  },
  merge:async ({search:{ranked,candidates},current,agent},scope)=>{
   const known=ranked.slice(0,flow.limits.merge).map(({id,kind,text,designState})=>({id,kind,text,designState}));
   flow.compared=known.map(c=>c.id);
   flow.reconcile=[];
   flow.incomingConflicts=[];
   const exact=new Map(prior.map(c=>[signature(c),c.id]));
   const votes=candidates.flatMap(c=>{
    const target=exact.get(signature(c));
    return target?[{id:c.id,action:'duplicate',target}]:[];
   });
   flow.exactDuplicates=votes.map(v=>v.id);
   const pending=candidates.map((c,i)=>({c,match:flow.matches[i]})).filter(({c})=>!exact.has(signature(c)));
   const ids=new Set(pending.flatMap(({match})=>match.ids));
   const comparisons=known.filter(c=>ids.has(c.id));
   const context={...current,candidates:pending.map(({c})=>c)};
   const part=await agent.research('incoming',comparisons.map(c=>c.id),current,options(scope));
   const view={...flow,matches:pending.map(({match})=>match),checks:[],corroboration:[],forgetting:[]};
   await assess(comparisons,batch.concat(part.rows),view,{...context,votes,research:part.research},options(scope));
   const plans=consolidate(candidates,prior,votes);
   const direct=[],disputed=[];
   for(const [i,candidate] of candidates.entries()){
    const m=flow.matches[i],{action,target,relation,links}=plans[i];
    if(votes.some(v=>v.id===candidate.id&&v.invalidLink)){
     m.action='review';m.invalidLink=true;
     direct.push({...candidate,conflict:true});
     continue;
    }
    const conflicts=[...new Set(votes.filter(v=>v.id===candidate.id&&v.action==='conflict').map(v=>v.target))];
    if(conflicts.length){
     m.conflicts=conflicts;
     m.action='conflict';
     disputed.push({...candidate});
     for(const target of conflicts)flow.incomingConflicts.push({id:candidate.id,target});
     continue;
    }
    Object.assign(m,{action,target,relation});
    if(links)m.links=links;
    if(action==='duplicate'){
     flow.duplicates.push(target);run.duplicates++;continue;
    }
    direct.push({...candidate,...(action==='review'?{conflict:true}:{})});
   }
   const selected=flow.incomingConflicts.slice(0,flow.limits.resolve);
   flow.reconcile=[...new Set(selected.map(p=>p.target))];
   return {direct,merges:flow.matches.filter(m=>m.action==='merge').flatMap(m=>m.links||[m]),disputed,selected};
  },
  resolve:async ({merge:{disputed,selected},current,agent},scope)=>{
   if(!disputed.length)return [];
   const part=await agent.research('reconciliation',flow.reconcile,current,options(scope));
   await resolveConflicts([...prior,...disputed],batch.concat(part.rows),
    {...current,research:part.research},options(scope),selected,'reconciliation');
   for(const c of disputed){
    const match=flow.matches.find(m=>m.candidate===c.id);
    const pairs=flow.incomingConflicts.filter(p=>p.id===c.id);
    const unresolved=pairs.filter(p=>p.result!=='compatible');
    if(!unresolved.length){match.action='add';continue;}
    const [pair]=unresolved,source=work.corrections.get(pair);
    const old=prior.find(p=>p.id===pair.target);
    match.target=pair.target;
    // Only a direct correction of one compatible, unprotected inference
    // may replace it. Never let a file match decide the user's intent.
    if(unresolved.length===1&&pair.winner===c.id&&source?.role==='user'&&
       c.evidence.some(e=>e.role==='user'&&e.key===source.key)&&old?.kind===c.kind&&
       old.origin==='inferred'&&!old.approvedAt&&!old.conflict&&!old.needsOwner){
     c.replaces=pair.target;match.action='replace';
    }else{
     c.conflict=true;match.action='review';
     if(unresolved.length===1)c.replaces=pair.target;
    }
   }
   return disputed;
  },
  check:reviewer('corroboration','review'),
  retire:reviewer('forgetting','older'),
  'existing.assess':async ({check,retire},scope)=>{
   const results=overlap?[await review(flow.checks.filter(id=>!waiting.has(id)),check.current,joinEvidence([check.part,retire.part]),scope,check.publishers)]
    :[check.verdicts,retire.verdicts];
   flow.deferred=[...waiting,...results.flatMap(r=>r.deferred)];
   for(const key of ['checks','corroboration','forgetting'])flow[key]=flow[key].filter(id=>!flow.deferred.includes(id));
   flow.outcomes=results.flatMap(r=>r.outcomes);
   for(const o of flow.outcomes)if(o.reason==='history'&&o.signature&&seeds.has(o.id))o.historySeed=seeds.get(o.id);
   return {evidence:joinEvidence([check.part,retire.part]),current:check.current};
  },
  existing:async (ports,scope)=>{
   const {evidence,current}=ports['existing.assess'];
   // Use both reviewers' findings. Investigate saved comparisons outside
   // those queues together, with the same read-only capability.
   const reviewed=new Set([...flow.corroboration,...flow.forgetting]);
   const leads=new Set();
   for(const {id,target} of ports.peers.candidates){
    if(!reviewed.has(id)||!reviewed.has(target)){leads.add(id);leads.add(target);}
   }
   const compression=new Map();
   for(const o of flow.outcomes)if(o.compress){
    leads.add(o.id);
    compression.set(o.id,edits.get(o.id).input);
   }
   const part=await workspace.research('consolidation',[...leads],{...current,compression},options(scope));
   await consolidateSaved(data,prior,{...options(scope),evidence:joinEvidence([evidence,part])});
   return {comparisons:flow.saved.candidates.filter(p=>p.relation!=='conflict'),disputed:pairMembers(flow),edits};
  },
  saved:async ({existing,current,agent},scope)=>{
   if(!existing.disputed.length)return;
   const part=await agent.research('saved',existing.disputed,current,options(scope));
   await reconcileSaved(prior,batch.concat(part.rows),{...current,research:part.research},options(scope));
  },
  result:async ({merge,existing,resolve:disputed},scope)=>{
   const items=[...merge.direct,...disputed];
   for(const c of items)if(c.replaces&&flow.outcomes.some(o=>o.id===c.replaces&&(o.human||o.result==='supported'))){
    c.conflict=true;
    flow.matches.find(m=>m.candidate===c.id).action='review';
   }
   const evidence=workspace.snapshot();
   // Combine both producers' proposals once. Reconciliation supplies
   // decisions only for disputed pairs and never gates a merge proposal.
   const proposals=[...existing.comparisons,...merge.merges];
   work.merges=await synthesize(prior,items,{...options(scope),edits:existing.edits,proposals,evidence,sourceOptions:work.options});
   await checkShorter(work.merges,evidence,scope);
   work.report={files:evidence.files};
   return {items,fileRows:evidence.rows};
  }
 };
 for(const [id,handler] of Object.entries(handlers)){
  handlers[id]=(...args)=>{
   const stats=timings[operator(id)]??={ms:0,tokens:0,metered:0};
   return activeStep.run(stats,async()=>{
    const start=performance.now();
    try{return await handler(...args);}
    finally{stats.ms+=Math.round(performance.now()-start);delete stats.model;}
   });
  };
 }
 const completed=Object.create(null);
 async function evaluate(previous){
  try{
   return await execute(processing,handlers,{signal,onState:progress,onComplete:(id,value)=>{completed[id]=value;},previous,invalidated:['lookup']});
  }catch(error){
   if(error.code==='excerpt-changed'&&flow.retryRange){
    flow.fileChanged=true;
    flow.changedRange=error.range;
   }
   if(signal.aborted||error instanceof ResponseFailure)throw error;
   if(error?.status===409)throw new ResponseFailure('access');
   if(flow.failedNode==='lookup')throw new ResponseFailure('research');
   throw error;
  }
 }
 async function refreshWorkspace(range){
  await options(signal).verify();
  flow.retryRange=range;
  delete flow.failedRange;
  delete flow.failedNode;
  workspace.reset();
  work.corrections.clear();
  work.documentPlans.clear();
  run.duplicates-=flow.duplicates.length;
  for(const match of flow.matches||[]){delete match.action;delete match.target;delete match.relation;delete match.links;delete match.conflicts;delete match.evidenceAdded;delete match.held;delete match.joined;}
  const review=completed.review||flow.corroboration,older=completed.older||flow.forgetting;
  Object.assign(flow,{saved:completed.peers,duplicates:[],outcomes:[],deferred:[],
   corroboration:review,forgetting:older,checks:[...new Set([...review,...older])]});
  return (await evaluate({...completed})).result;
 }
 try{
  const outputs=await evaluate();
  return {...outputs.result,refreshWorkspace};
 }catch(error){
  signal.throwIfAborted();
  if(error.code!=='excerpt-changed'||!error.range)throw error;
  // An overlapping range can drift between two investigators well
  // before publication. Use the same retry budget as final validation.
  return refreshWorkspace(error.range);
 }
}
