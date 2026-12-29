import {redact} from './claims.mjs';
import {retentionReason} from './operations.mjs';

export function cutSchema(sources){
 return {type:'array',items:{type:'object',additionalProperties:false,required:['quote','reason','sources'],properties:{
  quote:{type:'string'},reason:{type:'string',enum:['example','repetition','obsolete']},
  sources:{type:'array',items:{type:'string',enum:[...sources.keys()]}}
 }}};
}

export const cutRules=' For assessAge IDs choose compress only when direct evidence identifies a durable rule and justifies removing a specific part. In cuts give each exact, unique quote to omit, its reason, and the source keys supporting that distinction. Example means incidental history illustrating an independently evidenced lesson. Repetition duplicates a supported point. Obsolete requires affirmative evidence that this specific detail was superseded. Silence, missing proof and age do not suffice. Never cut a consequential caveat, exception, rationale, historical record, disputed claim, or qualification of intent, scope or certainty. For facts preserve the source, setup, baseline, result, units and limits that explain why the finding matters. A study or test result is not an incidental example when it establishes the finding. Use keep when unsure. No similar entry is required. Assess support for the complete original separately. For a supported rule with an unverifiable incidental example, use unresolved for the original and cite the evidence in cuts. Return cuts: [] unless compressing.';

// Only direct evidence scoped to this memory can justify an omission.
// Keep text transient. The run stores offsets into its pinned revision.
export function groundedCuts(original,cuts,sources,now){
 if(!Array.isArray(cuts)||!cuts.length)return;
 const ranges=[],evidence=new Map();
 for(const cut of cuts){
  if(!cut||!['example','repetition','obsolete'].includes(cut.reason)||
    typeof cut.quote!=='string'||!cut.quote.trim()||!Array.isArray(cut.sources)||!cut.sources.length)return;
  const start=original.text.indexOf(cut.quote),end=start+cut.quote.length;
  if(start<0||start!==original.text.lastIndexOf(cut.quote)||ranges.some(r=>start<r.end&&end>r.start))return;
  const refs=[...new Set(cut.sources)],rows=refs.map(key=>sources.get(key));
  if(!rows.every(row=>row?.role==='user'||row?.role==='repository'&&row.targets?.includes(original.id)&&
    (original.kind==='procedure'||row.kind==='code'&&['decision','fact'].includes(original.kind))))return;
  if(cut.reason==='obsolete'){
   // Dropping a superseded instruction requires the same authority as
   // retiring it. A code change alone cannot rescind a user decision.
   const user=rows.filter(r=>r.role==='user').sort((a,b)=>Date.parse(b.sourceAt)-Date.parse(a.sourceAt))[0];
   const files=rows.filter(r=>r.role==='repository').map(r=>({...r.options.range.file,kind:r.kind}));
   if(retentionReason(original,{result:'contradicted',obsolete:true,authority:user?'user':files[0].kind,
     files,sourceAt:user?.sourceAt},now)!==null)return;
  }
  for(const [i,row] of rows.entries())evidence.set(refs[i],row);
  ranges.push({start,end,reason:cut.reason,refs});
 }
 const entries=[...evidence];
 return {
  input:{cuts:ranges.map(({start,end,reason,refs})=>({quote:redact(original.text.slice(start,end)),reason,refs})),
   evidence:entries.map(([key,{role,text,sourceAt,kind}])=>({key,role,kind,sourceAt,text:redact(text)}))},
  ranges:ranges.map(({start,end,reason,refs})=>({start,end,reason,sources:refs.map(key=>{
   const row=evidence.get(key);
   if(row.role==='user')return {role:'user',sourceAt:row.sourceAt};
   const {path,start,end}=row.options.range.file;
   return {role:'repository',path,start,end};
  })}))
 };
}
