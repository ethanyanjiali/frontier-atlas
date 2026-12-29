import test from 'node:test';
import assert from 'node:assert/strict';
import {mountMaintenance} from '../../desktop/ui/maintenance.js';

function panel(t,summaryMaintenance,timeout=1000){
 const old=globalThis.CSS;
 globalThis.CSS={escape:x=>x};
 t.after(()=>{if(old===undefined)delete globalThis.CSS;else globalThis.CSS=old;});
 const fields={'summary-scope':{value:'projects'},'summary-progress':{hidden:true},provider:{querySelector:()=>null}};
 const $=id=>fields[id]??={};
 const view=mountMaintenance({summaryMaintenance},$,{timeout});
 t.after(()=>view.visible(false));
 return {view,scope:$('summary-scope'),refresh:$('summary-refresh'),start:$('summary-start'),status:$('summary-status'),estimate:$('summary-estimate')};
}
const result=(scope,total)=>({preview:{scope,revision:scope,total,batches:1},graph:'Fixture',provider:'codex',writable:true});

test('scope and refresh stay usable while counting and stale results cannot replace a newer scope',async t=>{
 let finish;
 const {view,scope,refresh,start,estimate}=panel(t,({scope})=>scope==='projects'?new Promise(resolve=>{finish=resolve;}):result(scope,5));
 view.visible(true);
 assert.equal(scope.disabled,false);assert.equal(refresh.disabled,false);assert.equal(start.disabled,true);
 scope.value='graph';await scope.onchange();
 assert.equal(start.disabled,false);
 finish(result('projects',0));await new Promise(resolve=>setImmediate(resolve));
 assert.match(estimate.textContent,/^5 artifacts/);assert.equal(start.disabled,false);
});
test('a stalled count expires without allowing generation and refresh can recover',async t=>{
 let attempts=0;
 const {refresh,start,status,scope}=panel(t,()=>++attempts===1?new Promise(()=>{}):result('projects',4),10);
 await refresh.onclick();
 assert.match(status.textContent,/Retry/);assert.equal(start.disabled,true);
 assert.equal(refresh.disabled,false);assert.equal(scope.disabled,false);
 await refresh.onclick();assert.equal(start.disabled,false);assert.equal(status.textContent,'');
});
