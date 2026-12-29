// Stored labels describe a claim. Evidence and the reason to check it are
// always derived from the current revision. No inferred probability of truth.
export const levels=['low','medium','high'];
const defaults={
 decision:['high','low'],preference:['medium','low'],procedure:['medium','medium'],
 fact:['medium','medium'],episode:['low','low']
};
const intervals={high:7,medium:30,low:90};
const day=86400000;
export function ratings(change){
 const {importance,volatility}=change;
 if(levels.includes(importance)&&levels.includes(volatility))return {importance,volatility};
}
function support(c){
 if(c.approvedAt)return ['high','You confirmed this entry.'];
 if(c.origin==='manual')return ['high','You wrote or edited this entry.'];
 const roles=new Set((c.evidence||[]).map(e=>e.role));
 if(roles.has('user')){
  const direct=['preference','decision'].includes(c.kind);
  return [direct?'high':'medium','Cites a user message. Check the wording for context.'];
 }
 if(c.kind==='decision'&&c.evidence?.some(e=>e.role==='repository'&&e.verifiedAt))return ['medium','Verified against implementation code. User approval is separate.'];
 if(roles.has('web'))return ['medium','Checked against a cited public source.'];
 if(roles.has('repository')||roles.has('workspace'))return ['medium','Cites a project document or working note.'];
 if(roles.size===1&&roles.has('project'))return ['low','Only the project goal is cited.'];
 if(roles.size&&[...roles].every(r=>r==='assistant'||r==='agent'))return ['low','Only assistant statements are cited.'];
 return ['low','No direct user or document evidence is cited.'];
}
// Relative ranking can include historical assistant evidence. For the
// volatility deadline only direct evidence or a verification can renew it.
export function freshness(c,now,includeIndirect=false){
 const dates=c.approvedAt?[c.approvedAt]:c.origin==='manual'?[c.at]:(c.evidence||[])
  .filter(e=>includeIndirect||!['assistant','agent','project'].includes(e.role))
  .flatMap(e=>[e.sourceAt,e.verifiedAt]);
 return Math.max(...dates.map(t=>Date.parse(t)).filter(t=>Number.isFinite(t)&&t<=now));
}
export function attributes(c,now=Date.now()){
 const model=ratings(c);
 const [importance,volatility]=Object.hasOwn(defaults,c.kind)?defaults[c.kind]:['medium','medium'];
 const [evidence,reason]=support(c);
 const result={...(model||{importance,volatility}),estimated:!!model,evidence,reason};
 if(c.kind==='episode')return {...result,check:'historical'};
 if(c.kind==='preference'||c.kind==='decision')return {...result,check:'correction'};
 const days=intervals[result.volatility];
 // Import and last access are never evidence dates.
 const at=freshness(c,now);
 const timing=Number.isFinite(at)?{anchor:new Date(at).toISOString(),due:new Date(at+days*day).toISOString()}:{};
 const check=evidence==='low'?'corroborate':!timing.due?'unknown':at+days*day<=now?'due':'current';
 return {...result,...timing,days,check};
}

export function importanceRank(c){
 const label=ratings(c)?.importance||defaults[c.kind]?.[0]||'medium';
 return levels.indexOf(label);
}
// Only a tie-breaker among related candidates. Age or low support cannot
// authorize a replacement, add an owner permission or start another call.
export function reviewPriority(c,now){
 const a=attributes(c,now);
 const needsCheck=['corroborate','due'].includes(a.check);
 return (needsCheck?3:0)+levels.indexOf(a.importance);
}

// A release cited in a fact or episode scopes the observation. It is not
// evidence of this project's installed version, or of a later contradiction.
export function versionScope(c){
 if(!['fact','episode'].includes(c.kind))return;
 const versions=new Set();
 for(const match of c.text.matchAll(/(?:^|[^a-z0-9])(?:v(?:ersion)?\s*|版本\s*)(\d+\.\d+(?:\.\d+)?)(?!\d|\.\d)/gi)){
  versions.add(match[1]);
 }
 if(versions.size===1)return 'v'+[...versions][0];
}

export const importanceGuide=`Importance measures the cost to a competent successor of missing this guidance. Consider breadth, consequences, recurrence and how readily the project can supply it again. Reserve high for defining project direction, serious risk or costly cross-cutting mistakes. Medium is the normal rating for a useful feature decision, recurring workflow or local safeguard. Low applies to narrow, easily recovered details. A request, a user citation, a successful release or an impressive number alone never makes a claim high. Rate the reusable lesson separately from the drama of the incident. Do not use a quota.`;
