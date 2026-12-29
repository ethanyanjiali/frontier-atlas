import test from 'node:test';
import assert from 'node:assert/strict';
import {agentsRoutes,memoryOverview} from './index.mjs';

function fixture(){
 const changes=[];
 const host={
  scopes:async()=>[{id:'a',name:'First',hidden:'private'},{id:'b',name:'Second'}],
  summary:async id=>{if(id==='b')throw Error('sensitive');return {entries:[],runs:[],hidden:[]};},
  shared:async()=>[{id:'preferred',text:'Reuse controls',scope:'graph'}],canWrite:async()=>true,
  change:async(...args)=>{changes.push(args);return [];},unshare:async args=>changes.push(args)
 };
 const request=async body=>{
  const req={method:body?'POST':'GET',async *[Symbol.asyncIterator](){yield JSON.stringify(body);}};
  let result;
  await agentsRoutes(host)(req,{writeHead:()=>{},end:value=>{result=JSON.parse(value);}},'/api/agents/memory');
  return result;
 };
 return {host,changes,request};
}
test('reads only allowed scopes, distinguishes unavailable projects and never opens a provider',async()=>{
 const {host,request,changes}=fixture();
 const view=await request();
 assert.equal(view.projects.length,2);
 assert.deepEqual(view.projects[1],{id:'b',name:'Second',unavailable:true});
 assert.doesNotMatch(JSON.stringify(view),/private|sensitive/);
 assert.equal(view.preferences[0].id,'preferred');
 host.shared=async()=>{throw Error('offline');};
 assert.equal((await memoryOverview(host)).preferences,null);
 assert.deepEqual(changes,[]);
});
test('the Agents interface accepts scoped controls, rejects cross-graph IDs, launches and hidden range requests',async()=>{
 const {host,changes,request}=fixture();
 for(const action of ['run','schedule','launch','save','share'])await assert.rejects(request({project:'a',action,id:'x'}),/Unknown/);
 await assert.rejects(request({project:'elsewhere',action:'revoke',id:'x'}),/Unknown/);
 await request({project:'a',action:'override',id:'pref',version:'v1',hide:true,range:{from:0}});
 assert.deepEqual(changes,[['a',{action:'override',id:'pref',version:'v1',hide:true}]]);
 host.canWrite=async()=>false;
 await assert.rejects(request({action:'unshare',confirm:true}),/read-only/);
 assert.equal(changes.length,1);
});

import {agentTasks} from './index.mjs';
test('live tasks are local, redacted, identity-bound and stop a grouped operation only before publication',async()=>{
 const tasks=agentTasks(),other=agentTasks();
 const api=async ids=>{
  const req={method:ids?'POST':'GET',async *[Symbol.asyncIterator](){yield JSON.stringify({ids});}};
  let result;
  await agentsRoutes({tasks})(req,{writeHead(){},end(value){result=JSON.parse(value);}},'/api/agents/tasks');
  return result;
 };
 const client=tasks.wrap({generateText:({signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))});
 const run=()=>client.generateText({purpose:'artifact.research-date',input:'secret',instructions:'secret'});
 const owner=new AbortController();
 const a=tasks.run({role:'consolidation',label:'Test Dream',controller:owner},()=>Promise.all([run(),run()]));
 const b=run();
 const view=await api();
 assert.equal(view.tasks.length,2);assert.equal(other.list().length,0);
 assert.equal(JSON.stringify(view).includes('secret'),false);
 assert.deepEqual(view.tasks[0].steps,['Research source date']);
 const [dream,dates]=view.tasks;
 assert.equal((await api([dream.id])).stopped,1);await assert.rejects(a,/Stopped/);
 assert.equal(owner.signal.aborted,true);
 assert.equal((await api([dream.id])).stopped,0);
 assert.equal(tasks.list().length,1);
 assert.equal((await api([dates.id])).stopped,1);await assert.rejects(b,/Stopped/);
 await tasks.run({label:'Saving',canStop:()=>false},async()=>assert.equal(tasks.stop(tasks.list()[0].id),false));
 assert.deepEqual(tasks.list(),[]);
});

test('Agents fills free read slots while one project and shared preferences are still loading',async()=>{
 const {host}=fixture();
 const owners=Array.from({length:8},(_,i)=>({id:String(i),name:'Project '+i}));
 const gate=Promise.withResolvers();
 let active=0,peak=0;
 const started=[];
 const overview=memoryOverview({...host,scopes:async()=>owners,shared:()=>gate.promise,summary:async id=>{
  started.push(id);
  peak=Math.max(peak,++active);
  if(id==='0')await gate.promise;
  else await Promise.resolve();
  active--;
  return {entries:[],runs:[]};
 }});
 await new Promise(resolve=>setImmediate(resolve));
 const early=started.length;
 gate.resolve([]);
 const view=await overview;
 assert.equal(peak,4);
 assert.equal(early,owners.length);
 assert.deepEqual(view.projects.map(p=>p.id),owners.map(p=>p.id));
});
