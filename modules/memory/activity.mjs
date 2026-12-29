// Keep metadata and claim IDs, never another copy of evidence or memory text.
import {attributes} from './attributes.mjs';
import {randomUUID} from 'node:crypto';
import {active} from './claims.mjs';
import {failureMessage,skippedMessage} from './failures.mjs';

export function begin(preview,automatic,rebuild,now){
 return {id:randomUUID(),mode:automatic?'dream':rebuild?'rebuild':'update',started:now,provider:preview.provider,model:preview.model,
  coverage:preview.coverage,sources:preview.changed,reused:preview.done,calls:0,characters:0,tokens:0,metered:0,duplicates:0};
}
export function meter(run,result){
 const usage=result.usage||{};
 const input=usage.input_tokens??usage.prompt_tokens??usage.inputTokens;
 const output=usage.output_tokens??usage.completion_tokens??usage.outputTokens;
 const tokens=usage.total_tokens??usage.totalTokens??(Number.isSafeInteger(input)&&Number.isSafeInteger(output)?input+output:null);
 if(Number.isSafeInteger(tokens)&&tokens>=0){run.tokens+=tokens;run.metered++;}
 if(result.model)run.model=String(result.model).slice(0,120);
}
export function record(d,run,status,now,items=[]){
 const at=new Date(now).toISOString();
 const row={...run,status,at,duration:Math.max(0,now-run.started),items:items.map(c=>c.id),
  replacements:items.filter(c=>c.replaces&&!c.conflict).length,conflicts:items.filter(c=>c.conflict).length};
 d.runs=[row,...(d.runs||[])].slice(0,200);
}
export function insights(c){
 if(c.conflict)return 'Conflicts with a saved entry';
 if(c.origin!=='inferred'||c.approvedAt)return '';
 if(c.needsOwner)return 'A project choice needs your judgment';
 if(c.evidence.every(e=>e.role==='assistant'))return 'Only supported by assistant messages';
 if(c.kind==='fact'&&c.evidence.every(e=>['assistant','agent','project'].includes(e.role)))return c.evidence.every(e=>e.role==='project')?'Only supported by the project goal':'No independent confirmation';
 if(c.kind==='preference'&&!c.evidence.some(e=>e.role==='user'))return 'Preference inferred without a direct user message';
 // A predecessor records history. Direct evidence settles the replacement.
 if(c.replaces&&!c.evidence.some(e=>e.role==='user'||['repository','web'].includes(e.role)&&e.verifiedAt))return 'Replaced earlier guidance';
 return '';
}
export function report(d,now=Date.now()){
 const current=active(d);
 const byId=new Map();
 for(const r of d.revisions)for(const c of r.claims)byId.set(c.id,c);
 const revoked=new Set(d.revoked||[]);
 const ids=new Set(current.map(c=>c.id));
 const summary=c=>({id:c.id,attributes:attributes(c,now),kind:c.kind,text:c.text,origin:c.origin,at:c.at,reason:insights(c),approvedAt:c.approvedAt,conflict:!!c.conflict,
  cited:c.evidence.length>0&&!!c.options,previous:byId.get(c.replaces)?.text,revoked:revoked.has(c.id)});
 const entries=[...current,...[...revoked].map(id=>byId.get(id)).filter(Boolean)];
 const describe=id=>{
  const c=byId.get(id);
  return c?{id,attributes:attributes(c,now),text:c.text,kind:c.kind,previous:byId.get(c.replaces)?.text,
   status:revoked.has(id)?'Revoked':!ids.has(id)?'Superseded':c.conflict?'Conflict':'Active'}:{status:'Forgotten'};
 };
 const runs=(d.runs||[]).map(r=>({...r,failure:failureMessage(r),skippedMessage:skippedMessage(r.skipped),items:r.items.map(describe),
  mergedItems:r.status==='completed'?(r.flow?.synthesized||[]).map(describe):[]}));
 return {version:d.version,priorIds:d.priorIds??null,hidden:d.hidden||[],entries:entries.map(summary),runs};
}
