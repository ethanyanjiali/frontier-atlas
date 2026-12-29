import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
const main=await readFile(new URL('../../desktop/main.mjs',import.meta.url),'utf8');
const source=main.slice(main.indexOf('async function restartAll('),main.indexOf('\nfunction updateWindowTitle'));
test('Settings restart closes gracefully and restores each graph route; library switches use new default',async()=>{
 for(const changed of [false,true]){
  const windows=[{id:1},{id:2}],calls=[];
  const context=vm.createContext({starting:false,wakeScheduled:()=>{context.woken=true;},windows,windowSessions:new Map(windows.map(w=>[w,{graphId:'graph-'+w.id}])),settingsStore:{read:async()=>({graphId:'new-graph'})},routeFor:w=>'/node/'+w.id,pool:{close:async options=>{assert.equal(options,undefined);calls.push('close');}},sidecars:{close:async()=>calls.push('sidecars')},startBackend:async(route,w,id)=>calls.push({route,w,id})});
  const stages=[];
  context.updateSchedules=async()=>{assert.deepEqual(calls,['close','sidecars']);stages.push('applied');};
  context.progress=stage=>stages.push(stage);
  await vm.runInContext(source+';restartAll('+changed+',updateSchedules,progress)',context);
  assert.deepEqual(stages,['closing','schedules','applied','opening']);
  assert.deepEqual(calls.slice(0,2),['close','sidecars']);assert.equal(calls.length,4);
  for(let i=0;i<2;i++){assert.equal(calls[i+2].route,changed?'/':'/node/'+(i+1));assert.equal(calls[i+2].id,changed?'new-graph':'graph-'+(i+1));assert.equal(calls[i+2].w,windows[i]);}
  assert.equal(context.starting,false);assert.equal(context.woken,true);
  context.pool.close=async()=>{throw Error('fixture close failure');};await assert.rejects(vm.runInContext('restartAll(false)',context),/fixture close failure/);assert.equal(context.starting,false);
 }
});
