// Design experiment E6, version 1. Synthetic candidates only. No Atlas imports,
// index reads, model calls or writes. Run node --test scripts/memory-freshness-experiment.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

// Only owners can turn an authoritative, scope-matched change into a correction.
// A match from lexical or vector retrieval has no such authority.
function outcome(c){
 if(c.feedback==='wrong')return 'reject';
 if(c.feedback==='outdated')return 'retire';
 if(c.kind==='episode')return 'historical';
 if(c.confirmedCorrection&&c.sameScope)return c.protected?'conflict':'supersede';
 if(c.explicitEndPassed)return 'retire';
 if(c.independentConfirmation)return 'refresh';
 if(c.materialConflict&&c.important)return 'conflict';
 if(c.kind==='preference'||c.kind==='decision')return 'keep';
 if(!c.supported)return 'withhold';
 return 'keep';
}

// The input is a bounded union of due IDs, changed references and near-term
// requests, already filtered by the host. Never walk the project to get it.
function shortlist(candidates,limit=5){
 const byId=new Map();
 for(const c of candidates){
  if(c.private||c.inactive||!['procedure','fact'].includes(c.kind))continue;
  if(c.backoff&&!c.changed)continue;
  const interval=c.volatile?7:90;
  const overdue=c.daysSinceCheck>=interval;
  if(!c.changed&&!overdue&&!c.requestedUnverified)continue;
  const tier=c.requestedUnverified?3:c.changed?2:1;
  const score=[tier,Number(!!c.important),Math.min((c.daysSinceCheck??0)/interval,10)];
  const old=byId.get(c.id);
  if(!old||compare(score,old.score)<0)byId.set(c.id,{id:c.id,score});
 }
 return [...byId.values()].sort((a,b)=>compare(a.score,b.score)||a.id.localeCompare(b.id)).slice(0,limit).map(c=>c.id);
}
function compare(a,b){
 for(let i=0;i<a.length;i++)if(a[i]!==b[i])return b[i]-a[i];
 return 0;
}

test('old volatile guidance gets attention without expiring stable knowledge',()=>{
 const old={kind:'fact',daysSinceCheck:60};
 const candidates=[
  {...old,id:'style',kind:'preference',daysSinceCheck:900},
  {...old,id:'meeting',kind:'episode',daysSinceCheck:900},
  {...old,id:'objective'},
  {...old,id:'price',volatile:true},
  {...old,id:'stale setup',kind:'procedure',daysSinceCheck:100},
  {...old,id:'old release',volatile:true,important:true},
  {...old,id:'blocked',private:true,changed:true},
  {...old,id:'retry later',volatile:true,backoff:true},
  {...old,id:'new script',kind:'procedure',changed:true},
  {...old,id:'new script',kind:'procedure',volatile:true},
  {...old,id:'agent needs this',requestedUnverified:true}
 ];
 assert.deepEqual(shortlist(candidates),['agent needs this','new script','old release','price','stale setup']);
 assert.deepEqual(shortlist(candidates.reverse(),2),['agent needs this','new script']);
 assert.equal(outcome({...old,volatile:true,supported:true}),'keep');
});

test('a similar statement can be a correction, an exception or unsupported advice',()=>{
 const prior={kind:'decision',cosine:0.98,sameScope:true};
 assert.equal(outcome(prior),'keep');
 assert.equal(outcome({...prior,confirmedCorrection:true}),'supersede');
 assert.equal(outcome({...prior,confirmedCorrection:true,sameScope:false}),'keep');
 assert.equal(outcome({...prior,confirmedCorrection:true,protected:true}),'conflict');
 assert.equal(outcome({kind:'fact',cosine:0.98,supported:false}),'withhold');
});

test('wrong, historical and unverified have different consequences',()=>{
 assert.equal(outcome({kind:'fact',feedback:'wrong'}),'reject');
 assert.equal(outcome({kind:'procedure',feedback:'outdated'}),'retire');
 assert.equal(outcome({kind:'episode',daysSinceCheck:900}),'historical');
 assert.equal(outcome({kind:'procedure',supported:false,independentConfirmation:true}),'refresh');
 assert.equal(outcome({kind:'fact',explicitEndPassed:true}),'retire');
 assert.equal(outcome({kind:'preference',daysSinceCheck:900}),'keep');
});
