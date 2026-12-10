import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../../desktop/main.mjs',import.meta.url),'utf8');
// Execute the native controller with isolated injected shell/storage doubles.
const code=source.slice(source.indexOf('async function deleteCurrentGraph(')).replace("const {atlasPaths}=await import('../lib/storage-paths.mjs');",'');
function setup(response,{locked=false,busyValue=false}={}){
 const calls=[],runtime={graphId:'a',key:'a'},owner={isDestroyed:()=>false,loadURL:async()=>calls.push('open')},windowSessions=new Map([[owner,runtime]]);
 const ctx={busy:async()=>busyValue,settingsStore:{read:async()=>({library:{path:'/fixture'}}),updateGraph:async()=>calls.push('settings')},windowSessions,listGraphs:async()=>({graphs:[{id:'a',name:'Delete me'},{id:'b',name:'Keep me'}]}),atlasPaths:async()=>({workspace:'/fixture/state'}),readFile:async()=>JSON.stringify({value:{'atlas:graph-read-only':String(locked)}}),dialog:{showMessageBox:async(_owner,options)=>{calls.push('confirm');assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);assert.match(options.message,/Delete me/);return{response};}},changingGraphs:new Set(),windows:new Set([owner]),lastRoutes:new Map(),loadSettings:async()=>calls.push('leave'),pool:{remove:async()=>calls.push('stop')},deleteGraph:async()=>{calls.push('delete');return{cleanupPending:[]};},runtimeFor:async()=>({origin:'http://fixture'}),starting:false,transferJobs:0};
 vm.createContext(ctx);vm.runInContext(code,ctx);return {calls,run:()=>ctx.deleteCurrentGraph(owner)};
}
test('native deletion requires explicit confirmation and Cancel never stops or removes data',async()=>{const f=setup(0);await f.run();assert.deepEqual(f.calls,['confirm']);});
test('native deletion navigates away and stops writer before removing data',async()=>{const f=setup(1);await f.run();assert.deepEqual(f.calls,['confirm','leave','stop','delete','settings','open']);});
test('busy and read-only graphs cannot be deleted',async()=>{for(const options of [{locked:true},{busyValue:true}]){const f=setup(1,options);await assert.rejects(f.run());assert.deepEqual(f.calls,[]);}});
