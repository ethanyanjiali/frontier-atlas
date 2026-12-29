import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hash,redact,claim,active} from './claims.mjs';
import {ratingPlan,rateBatch,commitRatings} from './backfill.mjs';

const model='fixture-v1';
const text='Temporary workaround expires next week. api_key=secret-value';
const rows=[{id:'message-1',text,role:'user',sourceAt:'2026-01-01T00:00:00Z'}];
function fixture(){
 const evidence=[{key:'message-1@0',revision:hash(redact(text)),role:'user'}];
 const a=claim('procedure','Temporary workaround','inferred',evidence);
 const b=claim('decision','Keep existing format','manual');
 const c={...claim('fact','Prior rating','manual'),importance:'low',volatility:'low'};
 return {version:'v1',projectId:'fixture',revisions:[{id:'before',claims:[a,b,c]}],cursor:{'message-1':'v'}};
}
const values=[{n:2,importance:'high',volatility:'low'},{n:1,importance:'medium',volatility:'high'}];
test('rates only the specified rows, retains history, approval, IDs and evidence and runs once',async()=>{
 const d=fixture(),original=structuredClone(d);
 const plan=ratingPlan(d,rows,model);
 const result=await rateBatch(plan.batches[0],async request=>{
  assert.doesNotMatch(request.input,/secret-value|message-1/);
  assert.equal(request.agentPolicy.toolAccess,'none');
  assert.equal(JSON.parse(request.input).length,2);
  return {text:JSON.stringify({ratings:values.map(v=>({...v,text:'rewrite',approvedAt:'now'}))})};
 });
 assert.equal(commitRatings(d,rows,model,{key:plan.key,results:[result]}),2);
 assert.deepEqual(d.revisions[0],original.revisions[0]);
 assert.deepEqual(d.cursor,original.cursor);
 const [a,b,c]=active(d);
 assert.deepEqual(a,{...active(original)[0],evidence:[{...active(original)[0].evidence[0],sourceAt:rows[0].sourceAt}],ratingModel:model,importance:'medium',volatility:'high'});
 assert.equal(b.text,'Keep existing format');
 assert.equal(b.volatility,'low');
 assert.equal(b.approvedAt,undefined);
 assert.deepEqual(c,active(original)[2]);
 assert.deepEqual(ratingPlan(d,rows,model).batches,[]);
});
test('fail closed on access, pending work, citation changes, stale plans and invalid labels',()=>{
 const d=fixture();
 const p=ratingPlan(d,rows,model);
 const result={key:p.key,results:[values]};
 for(const v of [[],[values[0]],[values[0],values[0]],[values[0],{...values[1],importance:9}]]){
  assert.throws(()=>commitRatings(d,rows,model,{...result,results:[v]}));
 }
 assert.throws(()=>commitRatings(d,[{...rows[0],text:'new content'}],model,result));
 assert.throws(()=>commitRatings(d,rows,'other',result));
 assert.throws(()=>commitRatings({...d,stage:{}},rows,model,result));
 assert.throws(()=>commitRatings({...d,version:'v2'},rows,model,result));
 assert.throws(()=>commitRatings({...d,priorIds:[]},rows,model,result));
 assert.equal(d.revisions.length,1);
});
test('project batches are bounded and bad model responses are never committed',async()=>{
 const d=fixture();
 d.revisions[0].claims=Array.from({length:81},(_,i)=>claim('episode','Example '+i,'manual'));
 const {batches}=ratingPlan(d,[],model);
 assert.deepEqual(batches.map(b=>b.length),[40,40,1]);
 await assert.rejects(rateBatch(batches[2],async()=>({text:'private error'})),/Invalid rating response/);
 await assert.rejects(rateBatch(batches[2],async()=>({text:'{"ratings":[]}'})),/Incomplete/);
 assert.equal(d.revisions.length,1);
});
