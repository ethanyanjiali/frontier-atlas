import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execute} from './pipeline.mjs';

test('a consumer runs on its declared inputs, independently of order and slow siblings',async()=>{
 const gate=Promise.withResolvers(),ready=Promise.withResolvers();
 const states={};
 const done=execute({sink:['review','late'],review:['extension'],late:['source'],extension:['source'],source:[]},{
  source:()=>3,extension:({source})=>source+1,late:()=>gate.promise,
  review:ports=>{ready.resolve(ports);return ports.extension*2;},
  sink:({review,late})=>review+late
 },{onState:(id,status)=>{states[id]=status;}});
 assert.deepEqual(await ready.promise,{extension:4});
 assert.equal(states.late,'running');
 assert.equal(states.sink,undefined);
 gate.resolve(5);
 assert.equal((await done).sink,13);
});

test('invalid graphs are rejected before any source runs',async()=>{
 let started=false;
 const handlers={a:()=>{started=true;},b:()=>0,c:()=>0};
 for(const graph of [{a:[],b:['c'],c:['b']},{a:[],b:['d']},{a:[],unknown:[]}])
  await assert.rejects(execute(graph,handlers),/cycle|Unknown input|Missing operation/);
 assert.equal(started,false);
});

test('the first failure cancels sibling work and blocks publication without masking its cause',async()=>{
 const states={};
 await assert.rejects(execute({source:[],broken:[],publish:['source','broken']},{
  source:(_,signal)=>new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true})),
  broken:()=>{throw Error('bad data');},publish:()=>assert.fail('published')
 },{onState:(id,status)=>{states[id]=status;}}),/bad data/);
 assert.deepEqual(states,{source:'canceled',broken:'failed'});
});

test('a changed source reruns only transitive consumers, including newly registered steps',async()=>{
 const graph={join:['extra','search'],extra:['review'],review:['workspace','claims'],workspace:[],search:['claims'],claims:[]};
 const calls=[];
 const handlers=Object.fromEntries(Object.keys(graph).map(id=>[id,inputs=>{
  calls.push(id);
  return {id,inputs};
 }]));
 const first=await execute(graph,handlers);
 calls.length=0;
 const second=await execute(graph,handlers,{previous:first,invalidated:['workspace']});
 assert.deepEqual(calls,['workspace','review','extra','join']);
 assert.equal(second.join.inputs.search,first.search);
 assert.equal(second.review.inputs.claims,first.claims);
 assert.notEqual(second.extra.inputs.review.inputs.workspace,first.workspace);
});
