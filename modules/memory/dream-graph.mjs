import {triggers} from './triggers.mjs';
// Memory owns the ports. Hosts may group ports under one visual operator.
// A consumer subscribes to the narrowest output it needs.
export const processing={
 trigger:[],fresh:['trigger'],original:[],publishers:[],prior:['trigger'],index:[],
 review:['prior'],older:['prior'],agent:['review','older'],lookup:['agent'],
 extract:['fresh'],current:['extract','original','lookup'],
 search:['prior','index','extract'],
 peers:['prior','index'],
 merge:['search','current','agent'],
 resolve:['merge','current','agent'],
 check:['review','current','agent','publishers'],retire:['older','current','agent','publishers'],
 'existing.assess':['check','retire'],
 existing:['peers','existing.assess'],
 saved:['existing','current','agent'],
 result:['merge','resolve','existing','saved']
};
// These projections consume only committed state. Hosts implement the
// publication boundary and supply the project-specific effects.
export const projections={overview:['result'],human:['result'],memory:['result'],sync:['memory'],notes:['memory']};
export const operator=id=>id.split('.')[0];
export function connections(nodes){
 const edges=new Map();
 for(const [id,inputs] of Object.entries(nodes))for(const input of inputs){
  const from=operator(input),to=operator(id);
  if(from!==to)edges.set(from+'>'+to,[from,to]);
 }
 return [...edges.values()];
}
// Either trigger can supply the start event for a run.
export const edges=connections({...processing,...projections}).flatMap(([from,to])=>
 from==='trigger'?triggers.map(port=>[port,to]):[[from,to]]);

// When the queues supplied no eligible question, the first comparison or reconciliation
// with leads can use the one consultation. Show its actual request path in
// the run view without introducing a cycle in the scheduler.
export function consultationRoute(flow){
 const source=flow?.questionSources?.[0]?.[0];
 if(source==='search')return [['search','agent'],['agent','merge']];
 if(source==='merge'||source==='existing'){
  return [[source,'agent'],['agent',source==='merge'?'resolve':'saved']];
 }
}

export function nodeStates(execution){
 // Project recorded runs from before the two searches had separate ports.
 if(execution['search.local']||execution['search.claims']||execution['search.pairs']){
  execution={...execution,search:execution['search.claims'],peers:execution['search.pairs']||execution['search.local']};
 }
 const states={};
 for(const task of Object.keys(processing)){
  if(task==='existing.assess')continue;
  const node=operator(task),status=execution[task]||'waiting';
  const rank=['done','waiting','canceled','running','failed'];
  if(!states[node]||rank.indexOf(status)>rank.indexOf(states[node]))states[node]=status;
 }
 const assessment=execution['existing.assess'];
 if(assessment&&assessment!=='done')states.check=states.retire=assessment;
 return states;
}
