import {hash,signature} from './claims.mjs';
import {attributes,freshness,versionScope} from './attributes.mjs';
import {words} from './retrieval.mjs';
import {effectiveRuns,pageSize} from './flow.mjs';

// Both instances operate on immutable rows. Multiple disagreeing votes for
// the same change go to review instead of depending on page completion order.
export function consolidate(inputs,prior,votes){
 const originals=new Map(prior.map(c=>[c.id,c]));
 return inputs.map(c=>{
  const choices=votes.filter(v=>v.id===c.id);
  const unique=new Set(choices.map(v=>[v.action,v.target].join('/')));
  const v=choices[0];
  const existing=originals.has(c.id);
  const base={id:c.id,revision:signature(c),evidence:c.evidence.map(e=>e.revision)};
  if(unique.size>1){
   // Different targets can all supply parts of one rule. Inconsistent
   // assessments of the same pair cannot be resolved by vote order.
   const links=new Map();
   for(const {target,action:relation} of choices){
    if(existing||!originals.has(target)||!['duplicate','complementary'].includes(relation)||
       links.has(target)&&links.get(target).relation!==relation)return {...base,action:'review'};
    links.set(target,{candidate:c.id,target,relation});
   }
   return {...base,action:'merge',links:[...links.values()]};
  }
  if(!v)return {...base,action:existing?'keep':'add'};
  const target=originals.get(v.target);
  if(target&&target.id!==c.id&&!existing&&
     (v.action==='complementary'||v.action==='duplicate'&&c.kind!==target.kind)){
   return {...base,action:'merge',relation:v.action,target:target.id};
  }
  if(target&&target.id!==c.id&&c.kind===target.kind){
   if(v.action==='duplicate')return {...base,action:'duplicate',target:target.id};
   if(v.action==='replace'&&!existing&&c.evidence.some(e=>e.role==='user'))return {...base,action:'replace',target:target.id};
  }
  return {...base,action:existing?v.action:'review'};
 });
}

export function filterChecks(data,known,flow,rows,policy){
 const past=new Map();
 for(const r of effectiveRuns(data))for(const o of r.flow.outcomes||[]){
  if(!past.has(o.id))past.set(o.id,o);
 }
 const prior=new Map(data.revisions.at(-1)?.claims.map(c=>[c.id,c]));
 const compare=new Set(flow.compared);
 const relevant=rows.map(row=>({row,terms:words(row.text)}));
 flow.signatures={};flow.deferred=[];
 for(const id of flow.checks){
  const c=prior.get(id);
  const terms=words(c.text);
  const signals=relevant.filter(({row,terms:other})=>{
   if(row.targets)return row.targets.includes(id);
   return [...terms].filter(t=>other.has(t)).length>=Math.min(2,terms.size);
  }).map(({row})=>[row.role,row.revision||hash(row.text)]);
  const purpose=[flow.corroboration.includes(id),flow.forgetting.includes(id)];
  const branches=Object.values(flow.investigation.branches||{}).filter(b=>b.ids.includes(id));
  const key=hash([branches.length?12:11,c,policy,purpose,signals,flow.investigation.status,flow.investigation.guide]);
  const complete=branches.every(b=>b.status==='done')&&!flow.partial&&!flow.omittedImages&&!flow.investigation.limited&&!flow.investigation.rounds?.some(r=>r.failed)&&!['offline','unavailable'].includes(flow.agent);
  if(complete)flow.signatures[id]=key;
  const last=past.get(id);
  if(complete&&!flow.replays&&!compare.has(id)&&last?.result==='unresolved'&&last.signature===key)flow.deferred.push(id);
 }
 for(const key of ['checks','corroboration','forgetting'])flow[key]=flow[key].filter(id=>!flow.deferred.includes(id));
 const selected=known.filter(c=>compare.has(c.id)||flow.checks.includes(c.id));
 flow.pages=Math.ceil(selected.length/pageSize);
 return selected;
}

// A rule expressed entirely as observable behavior can be checked against
// its implementation. This is separate from user approval and retirement.
export function implementationProof(original,check,cited){
 if(original.kind!=='decision'||check.result!=='supported'||check.implementedRule!==true||
    original.needsOwner||original.conflict||check.usefulness==='owner'||
    ['planned','retired'].includes(original.designState)||!cited.length)return false;
 return cited.every(row=>row.role==='repository'&&row.kind==='code'&&row.targets?.includes(original.id))&&
  cited.some(row=>isImplementation(row.options.range.file.path));
}
const isImplementation=path=>!/(?:^|[./_-])(?:tests?|specs?|fixtures?|mocks?|__tests__|__mocks__)(?:[./_-]|$)/i.test(path);

// A retirement needs both a usefulness decision and independent evidence.
// The outcome already passed the exact source / per-target citation gate.
export function retentionReason(c,outcome,now){
 if(c.origin!=='inferred'||c.approvedAt||c.conflict)return 'protected';
 if(outcome.human)return 'owner';
 const high=attributes(c,now).importance==='high';
 const files=outcome.files||[outcome.file].filter(Boolean);
 const implementations=new Set(files.filter(file=>(file.kind||outcome.authority)==='code'&&
  isImplementation(file.path)).map(file=>file.path));
 const historical=versionScope(c)||/(?:\bv\d+\.\d+|\d+\.\d+\.\d+|版本\s*\d+)/i.test(c.text);
 // Narrow, reproducible implementation details can leave active recall
 // without treating them as false. Do not lose user guidance or lessons.
 if(outcome.recoverable&&outcome.result==='supported'&&c.importance==='low'&&!historical&&
    ['fact','procedure'].includes(c.kind)&&implementations.size&&!c.evidence.some(e=>e.role==='user'))return null;
 if(outcome.result!=='contradicted'||!outcome.obsolete)return 'keep';
 if(outcome.authority==='user'){
  const when=Date.parse(outcome.sourceAt);
  if(!Number.isFinite(when)||when>now||when<=freshness(c,now,true))return 'older';
  return null;
 }
 if(!['procedure','fact'].includes(c.kind))return 'intent';
 if(historical)return 'historical';
 if(!implementations.size&&!(c.kind==='procedure'&&outcome.authority==='guide'))return 'weak';
 if(high&&implementations.size<2)return 'owner';
 return null;
}
