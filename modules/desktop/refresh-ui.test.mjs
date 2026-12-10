import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
const code=(await readFile(new URL('../../dist/desktop-settings.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'');const mountPlanning=()=>({open(){}});const mountProjects=()=>({open(){}});const mountDashboard=()=>({open(){}});
test('loading and reloading UI never requests restart; only explicit Refresh checks shell changes',async()=>{
 let restarts=0,refreshes=0,shellAction='restart';const buttons=[];
 const api={developerStatus:async()=>({enabled:true,shellAction,sourceRoot:'/source'}),requestRestart:async()=>restarts++,refresh:async()=>refreshes++};
 const document={getElementById:()=>null,addEventListener(){},createElement:()=>({style:{},setAttribute(){},remove(){}}),querySelector:()=>({append:b=>buttons.push(b),prepend:b=>buttons.unshift(b)}),body:{append(){}}};
 const load=async()=>{vm.runInNewContext(code,{mountProjects,mountDashboard,mountPlanning,window:{atlasDesktop:api,alert:assert.fail},document,setTimeout});await new Promise(resolve=>setImmediate(resolve));};
 await load();await load();assert.equal(restarts,0);assert.equal(refreshes,0);const refreshButtons=buttons.filter(b=>b.title?.startsWith('Refresh app'));
 await refreshButtons[0].onclick();assert.equal(restarts,1);assert.equal(refreshes,0);
 shellAction='none';await refreshButtons[1].onclick();assert.equal(refreshes,1);assert.equal(restarts,1);
 shellAction='rebuild';await refreshButtons[0].onclick();assert.equal(refreshes,2);assert.equal(restarts,1);
 // Old installed shells expose only restartRequired: never trap users in restart.
 api.developerStatus=async()=>({enabled:true,restartRequired:true});await refreshButtons[0].onclick();assert.equal(refreshes,3);assert.equal(restarts,1);
});

test('native rebuild status does not cover the visualizer with a persistent notice',async()=>{
 const notices=[];const document={getElementById:()=>null,addEventListener(){},createElement:()=>({style:{},setAttribute(){}}),querySelector:()=>({append(){},prepend(){}}),body:{append:n=>notices.push(n)}};
 vm.runInNewContext(code,{mountProjects,mountDashboard,mountPlanning,window:{atlasDesktop:{developerStatus:async()=>({enabled:true,shellAction:'rebuild'})}},document,setTimeout});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(notices.length,0);
});
