import {active,eligible,hash} from './claims.mjs';
import {words} from './retrieval.mjs';
import {insights} from './activity.mjs';
import {importanceRank,versionScope} from './attributes.mjs';
import {HttpError} from '../../lib/http.mjs';

// Spread each priority tier across the history. Start with its endpoints,
// then take midpoints of the remaining ranges in breadth-first order.
function spread(rows){
 if(rows.length<3)return rows.reverse();
 const order=[rows.at(-1),rows[0]],ranges=[[1,rows.length-2]];
 for(const [start,end] of ranges){
  const mid=Math.floor((start+end)/2);
  order.push(rows[mid]);
  if(mid<end)ranges.push([mid+1,end]);
  if(mid>start)ranges.push([start,mid-1]);
 }
 return order;
}
function ranked(rows){
 const reviewed=[],guidance=[],other=[];
 for(const c of rows){
  if(c.approvedAt||c.origin==='manual')reviewed.push(c);
  else if(['decision','preference'].includes(c.kind))guidance.push(c);
  else other.push(c);
 }
 // Preserve the history spread for equally important entries.
 const prioritized=group=>spread(group).sort((a,b)=>importanceRank(b)-importanceRank(a));
 const result=prioritized(reviewed),choices=prioritized(guidance),details=prioritized(other);
 for(let i=0;i<choices.length||i/2<details.length;i+=2){
  result.push(...choices.slice(i,i+2),...details.slice(i/2,i/2+1));
 }
 return result;
}
export function recallPage(data,shared,{q='',task='',offset=0}={}){
 if(!Number.isSafeInteger(offset)||offset<0)throw new HttpError('Invalid memory offset.',400);
 const terms=q.trim().toLowerCase().split(/\s+/);
 const matches=c=>{
  const text=c.text.toLowerCase();
  return terms.every(term=>text.includes(term));
 };
 const rows=ranked(active(data).filter(c=>eligible(c)&&c.designState!=='retired'&&matches(c)))
  .map(c=>{
   const {kind,text,at,origin,approvedAt}=c;
   const dates=(c.evidence||[]).map(e=>Date.parse(e.sourceAt)).filter(Number.isFinite);
   const version=versionScope(c);
   const reason=c.evidence?.length?insights(c):'';
   return {kind,text,at,origin,...(version?{versionScope:version,verifyCurrent:true}:{}),...(approvedAt?{approvedAt}:{}),
    ...(kind==='decision'?{designState:c.designState||'intent'}:{}),
    ...(reason?{needsReview:reason}:{}),
    ...(dates.length?{evidenceAt:new Date(Math.max(...dates)).toISOString()}:{})};
  });
 const seen=new Set(rows.map(c=>c.text));
 for(const entry of shared){
  if(data.hidden?.includes(entry.id)||!matches(entry)||seen.has(entry.text))continue;
  seen.add(entry.text);
  rows.push({kind:'preference',scope:entry.scope,text:entry.text});
 }
 // Task mode is local and optional. Exact q searches retain their AND semantics.
 let ordered=rows;
 if(task.trim()){
  const terms=words(task.slice(0,400));
  const scored=rows.map(c=>{
   const shared=[...words(c.text)].filter(term=>terms.has(term));
   return {c,shared};
  });
  const counts=new Map();
  for(const {shared} of scored)for(const word of shared)counts.set(word,(counts.get(word)||0)+1);
  for(const row of scored)row.score=row.shared.reduce((n,word)=>n+1/counts.get(word),0);
  ordered=scored.filter(row=>row.score).sort((a,b)=>b.score-a.score).map(row=>row.c);
 }
 const claims=[];
 let left=6000;
 for(const row of ordered.slice(offset)){
  const cost=Math.max(row.text.length+100,JSON.stringify(row).length+1);
  if(cost>left)break;
  claims.push(row);left-=cost;
 }
 const nextOffset=offset+claims.length,more=nextOffset<ordered.length;
 return {revision:hash([data.version,shared]),claims,more,...(more?{nextOffset}:{})};
}
