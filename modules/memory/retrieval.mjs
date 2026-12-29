import {attributes,reviewPriority} from './attributes.mjs';
import {redact,active,eligible} from './claims.mjs';

// The inspector, preview and actual retrieval must agree on access.
export const comparisonLimit=24;
export function permittedMemories(data){
 const ids=data.priorIds==null?null:new Set(data.priorIds);
 return active(data).filter(c=>eligible(c)&&(!ids||ids.has(c.id)));
}

const segmenter=new Intl.Segmenter(undefined,{granularity:'word'});
const filler=new Set(['the','this','that','and','with','from','are','was','to','is','for','of','in','on','an','at','it','这个','那个','一个','我们']);
// Adjacent content words preserve a specific action or constraint even
// when long entries share very little of their total vocabulary.
export function phrases(text){
 const result=new Set();
 let previous;
 for(const {isWordLike,segment} of segmenter.segment(text.toLowerCase())){
  if(!segment.trim())continue;
  const token=isWordLike&&segment.length>1&&!filler.has(segment)?segment:null;
  if(previous&&token&&previous!==token)result.add(previous+' '+token);
  previous=token;
 }
 return result;
}
export function words(text){
 const terms=new Set();
 for(const {isWordLike,segment} of segmenter.segment(text.toLowerCase()))
  if(isWordLike&&segment.length>1&&!filler.has(segment))terms.add(segment);
 return terms;
}
function sample(items,count){
 if(items.length<=count)return items;
 return Array.from({length:count},(_,i)=>items[Math.round(i*(items.length-1)/(count-1))]);
}
export function normalize(row){
 // A generic adapter may return raw arrays or name distinct vector spaces.
 const vector=row?.vector??row;
 if(!(Array.isArray(vector)||ArrayBuffer.isView(vector))||!vector.length||vector.length>8192||!vector.every(Number.isFinite))return null;
 const length=Math.hypot(...vector);
 return length&&Number.isFinite(length)?{space:row.space??'default',values:Array.from(vector,v=>v/length)}:null;
}
export function similarity(a,b){
 if(!a||!b||a.space!==b.space||a.values.length!==b.values.length)return 0;
 return a.values.reduce((sum,x,i)=>sum+x*b.values[i],0);
}
async function semantic(rows,batch,{embed,cache,signal,run}){
 // Keep a single job-local cache. Reserve half the new vector budget for
 // earlier claims with no lexical match. Only permitted rows enter this step.
 const missing=rows.filter(r=>!cache.has(r.claim.id));
 const best=missing.filter(r=>r.lexical>0).slice(0,96);
 const taken=new Set(best);
 const candidates=best.concat(sample(missing.filter(r=>!taken.has(r)),192-best.length));
 const passages=batch.flatMap(r=>r.text.match(/[\s\S]{1,400}/gu)||[]).filter(s=>s.trim());
 const queries=sample(passages,12);
 if(!queries.length)return;
 const texts=queries.concat(candidates.map(r=>redact(r.claim.text).slice(0,400)));
 if(run)run.embeddingBatches=(run.embeddingBatches||0)+1;
 const vectors=await embed(texts,signal);
 signal.throwIfAborted();
 if(!Array.isArray(vectors)||vectors.length!==texts.length)throw Error('Incomplete vectors.');
 const normalized=Array.from(vectors,normalize);
 const inputs=normalized.slice(0,queries.length);
 if(normalized.some(v=>!v)&&run)run.embeddingFallback=true;
 candidates.forEach((r,i)=>cache.set(r.claim.id,normalized[queries.length+i]));
 for(const r of rows){
  const v=cache.get(r.claim.id);
  r.semantic=Math.max(0,...inputs.map(q=>similarity(q,v)));
 }
}

// Fuse ranks instead of comparing raw cosine values with term counts. Ties
// share rank so boilerplate cannot swamp a one-channel paraphrase.
export function vote(rows,field){
 let last,rank;
 rows.filter(r=>r[field]>0).sort((a,b)=>b[field]-a[field]).forEach((r,i)=>{
  if(last!==r[field]){last=r[field];rank=i+1;}
  r.score+=1/(10+rank);
 });
}
export async function guidance(claims,batch,{embed,signal,now=Date.now(),cache=new Map(),run,matched,complete=false}={}){
 if(!claims.length)return [];
 const terms=words(batch.map(row=>row.text).join('\n'));
 const frequency=new Map();
 const rows=claims.slice().reverse().map(claim=>{
  const shared=[...words(claim.text)].filter(w=>terms.has(w));
  for(const word of shared)frequency.set(word,(frequency.get(word)||0)+1);
  return {claim,shared,score:0,priority:reviewPriority(claim,now)};
 });
 for(const row of rows)row.lexical=row.shared.reduce((sum,w)=>sum+1/frequency.get(w),0);
 rows.sort((a,b)=>b.lexical-a.lexical);
 vote(rows,'lexical');
 if(embed){
  signal.throwIfAborted();
  try{
   await semantic(rows,batch,{embed,signal,cache,run});
   vote(rows,'semantic');
  }catch{
   signal.throwIfAborted();
   if(run)run.embeddingFallback=true;
  }
 }
 rows.sort((a,b)=>b.score-a.score||(a.score?b.priority-a.priority:0));
 // Repeated measurements, dates and numbered status reports can fill
 // every slot. Keep the two strongest variants together for comparison.
 // Defer other variants, never merge them or discard a precise keyword hit.
 const counts=new Map(),first=[],deferred=[],context=[];
 for(const row of rows){
  if(!row.score){if(context.length<3)context.push(row);continue;}
  const template=row.claim.text.toLowerCase().replace(/\p{N}+/gu,'#').replace(/\s+/g,' ');
  const count=counts.get(template)||0;
  counts.set(template,count+1);
  if(count>=2&&!row.lexical)deferred.push(row);
  else first.push(row);
 }
 const out=[];
 let left=complete?Infinity:10000;
 for(const {claim,score} of first.concat(deferred,context)){
  // Keep a little context on short, low-signal batches without filling the
  // rest of the prompt with arbitrary recency matches.
  if(!score&&out.length>=3)break;
  const {id,kind,text,designState}=claim;
  const {check}=attributes(claim,now);
  const size=JSON.stringify({id,kind,text,check,designState}).length+1;
  if(size>left)continue;
  if(score)matched?.add(id);
  out.push({id,kind,text,check,...(designState?{designState}:{})});
  left-=size;
  if(!complete&&out.length===comparisonLimit)break;
 }
 return out;
}
