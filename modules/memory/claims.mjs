import {redact} from '../../lib/redact-memory.mjs';
export {redact};
import {randomUUID,createHash} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';

export const kinds=['decision','preference','procedure','fact','episode'];
export const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export class InvalidClaim extends HttpError {
 constructor(issue){
  super('Use a short memory without secrets or control characters.',400);
  this.issue=issue;
 }
}

export function claim(kind,text,origin,evidence=[],replaces=null){
 if(!kinds.includes(kind))throw new InvalidClaim('kind');
 if(typeof text!=='string'||!text.trim())throw new InvalidClaim('empty');
 if(text.length>1200)throw new InvalidClaim('length');
 if(redact(text)!==text)throw new InvalidClaim('sensitive');
 if(/[\x00-\x08\x0b-\x1f]/.test(text))throw new InvalidClaim('control');
 return {id:randomUUID(),kind,text:text.trim(),origin,evidence,replaces,at:new Date().toISOString()};
}
export const signature=c=>hash([c.kind,c.text.trim().replace(/\s+/g,' ').toLowerCase()]);
export const rejection=c=>hash([signature(c),c.evidence.map(({sourceAt,verifiedAt,...ref})=>ref)]);
export const active=data=>data.revisions.at(-1)?.claims||[];
// A review flag is advisory. Only unresolved conflicts block active claims.
export const eligible=c=>!c.conflict;
export function revise(data,claims,action,actor='user'){
 if(new Set(claims.map(signature)).size!==claims.length)throw new HttpError('A matching memory already exists.',409);
 if(hash(active(data))===hash(claims))return;
 data.revisions.push({id:randomUUID(),parent:data.revisions.at(-1)?.id??null,at:new Date().toISOString(),actor,action,claims});
}
// Automatic retirement is conservative. An explicit local review can also
// select redundant inferences by stable ID, bound to one ledger version.
export function compact(data,selection){
 const rows=active(data);
 const protectedIds=new Set(rows.filter(c=>c.conflict).map(c=>c.replaces));
 const retired=rows.filter(c=>{
  if(c.origin!=='inferred'||c.approvedAt||c.conflict||protectedIds.has(c.id))return false;
  if(selection)return selection.has(c.id);
  return c.importance==='low'&&['episode','procedure','fact'].includes(c.kind)&&
   c.evidence.length&&c.evidence.every(e=>e.role==='assistant'||e.role==='agent');
 });
 if(selection&&selection.size!==retired.length)throw new HttpError('Memory selection changed or contains protected entries.',409);
 if(!retired.length)return 0;
 const ids=new Set(retired.map(c=>c.id));
 // Remember identical rejected evidence, without blocking later new evidence.
 data.rejected=[...new Set([...data.rejected,...retired.map(rejection)])].slice(-4000);
 revise(data,rows.filter(c=>!ids.has(c.id)),'Condense project memory',selection?'user':'system');
 return retired.length;
}
export function review(data,input){
 const pending=data.pending;
 if(!pending||pending.id!==input.proposal||pending.base!==(data.revisions.at(-1)?.id??null))
  throw new HttpError('Review the latest suggestions first.',409);
 if(!Array.isArray(input.accept)||!input.accept.every(id=>pending.items.some(c=>c.id===id)))throw new HttpError('Invalid selection.',400);
 let claims=active(data);
 for(const c of pending.items){
  if(!input.accept.includes(c.id)){data.rejected.push(rejection(c));continue;}
  if(c.replaces&&!claims.some(old=>old.id===c.replaces))throw new HttpError('Choose only one replacement per memory.',409);
  claims=claims.filter(old=>old.id!==c.replaces).concat(c);
 }
 revise(data,claims,'review');
 data.rejected=[...new Set(data.rejected)].slice(-4000);
 delete data.pending;
}
export function manual(data,input){
 const claims=active(data);
 const revoked=new Set(data.revoked||[]);
 const saved=id=>data.revisions.findLast(r=>r.claims.some(c=>c.id===id))?.claims.find(c=>c.id===id);
 const before=claims.find(c=>c.id===input.id)||(['reinstate','forget'].includes(input.action)&&revoked.has(input.id)&&saved(input.id));
 if(input.id&&!before)throw new HttpError('Memory no longer available.',409);
 if(input.action==='approve'){
  if(!before||before.origin!=='inferred'||before.approvedAt)throw new HttpError('Choose an unapproved inference.',409);
  if(before.conflict)throw new HttpError('Edit the conflict to resolve it before approving.',409);
  const approvedAt=new Date().toISOString();
  revise(data,claims.map(c=>c===before?{...c,approvedAt}:c),'approve');
 }else if(input.action==='revoke'||input.action==='reinstate'){
  if(!before)throw new HttpError('Choose a saved entry.',400);
  if(input.action==='revoke'){
   revoked.add(before.id);
   revise(data,claims.filter(c=>c.id!==before.id),'revoke');
  }else{
   if(!revoked.delete(before.id))throw new HttpError('This entry is already active.',409);
   revise(data,[...claims,before],'reinstate');
  }
  data.revoked=[...revoked];
 }else if(input.action==='forget'){
  if(!before)throw new HttpError('Select a memory.');
  // Explicit erasure redacts this lineage from retained snapshots. A rollback cannot restore it.
  const ids=new Set([before.id]);
  for(const r of [...data.revisions].reverse())for(const c of r.claims)if(!c.conflict&&ids.has(c.id)){
   if(c.replaces)ids.add(c.replaces);
   for(const id of c.mergedFrom||[])ids.add(id);
  }
  // Restoring an older revision leaves later versions in history too.
  for(const r of data.revisions)for(const c of r.claims)if(!c.conflict&&(ids.has(c.replaces)||c.mergedFrom?.some(id=>ids.has(id))))ids.add(c.id);
  const blocked=new Set(data.blocked);
  for(const r of data.revisions){
   for(const c of r.claims)if(ids.has(c.id))blocked.add(signature(c));
   r.claims=r.claims.filter(c=>!ids.has(c.id));
  }
  data.revoked=[...revoked].filter(id=>!ids.has(id));
  data.blocked=[...blocked];
  data.revisions.push({id:randomUUID(),parent:data.revisions.at(-1)?.id??null,at:new Date().toISOString(),actor:'user',action:'forget',claims:active(data)});
  if(data.pending)data.cursor=data.pending.previous;
  delete data.pending;delete data.stage;
  return;
 }else if(input.action==='restore'){
  const r=data.revisions.find(r=>r.id===input.revision);
  if(!r)throw new HttpError('Unknown memory revision.',404);
  revise(data,r.claims.filter(c=>!revoked.has(c.id)&&!data.blocked.includes(signature(c))),'restore');
 }else if(input.action==='save'){
  const edited=claim(input.kind,input.text,'manual',[],before?.id||null);
  data.blocked=data.blocked.filter(s=>s!==signature(edited));
  const keep=claims.filter(c=>c!==before&&(!before?.conflict||c.id!==before.replaces));
  revise(data,keep.concat(edited),before?'edit':'add');
 }else throw new HttpError('Unknown memory action.');
 // Staged summaries are based on the old revision. Do not skip their evidence.
 if(data.pending)data.cursor=data.pending.previous;
 delete data.pending;delete data.stage;
}
