import test from 'node:test';import assert from 'node:assert/strict';import {createQuitCoordinator} from './quit.mjs';
test('repeated quit events share one check and orderly shutdown',async()=>{const events=[];const request=createQuitCoordinator({isBusy:async()=>{events.push('check');return false;},onBusy:()=>assert.fail(),stop:async()=>events.push('stop'),quit:()=>events.push('quit'),onError:()=>assert.fail()});const a=request(),b=request();assert.equal(a,b);await a;assert.deepEqual(events,['check','stop','quit']);});
test('active jobs and failed shutdown leave app running and permit retry',async()=>{let busy=true,fail=false,stops=0,quits=0,warnings=0,errors=0;const request=createQuitCoordinator({isBusy:async()=>busy,onBusy:()=>warnings++,stop:async()=>{stops++;if(fail)throw Error('fixture');},quit:()=>quits++,onError:()=>errors++});await request();assert.equal(warnings,1);assert.equal(stops,0);busy=false;fail=true;await request();assert.equal(errors,1);assert.equal(quits,0);fail=false;await request();assert.equal(quits,1);});
test('installation saves window routes and stops backends before handing quit to native updater',async()=>{
 const events=[];const request=createQuitCoordinator({isBusy:async()=>false,onBusy:()=>assert.fail(),prepareInstall:()=>events.push('save routes'),stop:()=>events.push('stop'),relaunch:()=>assert.fail('Native updater owns relaunch'),quit:options=>{assert.equal(options.install,true);events.push('native install');},onError:()=>assert.fail()});assert.equal(await request({install:true,restart:true}),true);assert.deepEqual(events,['save routes','stop','native install']);
});
test('busy work can be interrupted for quit/restart and critical transfers cannot be interrupted',async()=>{
 const events=[];let safe=true;const request=createQuitCoordinator({isBusy:async()=>true,canInterrupt:()=>safe,onBusy:async options=>{assert.equal(options.canInterrupt,safe);return 'stop';},stop:async opts=>events.push(['stop',opts.interrupt]),relaunch:()=>events.push('restart'),quit:()=>events.push('quit'),onError:()=>assert.fail()});assert.equal(await request({restart:true}),true);assert.deepEqual(events,[['stop',true],'restart','quit']);safe=false;events.length=0;assert.equal(await request(),false);assert.deepEqual(events,[]);
});
test('quit when finished drains jobs without interruption and coalesces requests',async()=>{
 let active=true,stops=0;const request=createQuitCoordinator({isBusy:async()=>active,onBusy:()=> 'wait',wait:async()=>{active=false;},stop:async({interrupt})=>{assert.equal(interrupt,false);stops++;},quit:()=>{},onError:()=>assert.fail()});const first=request();assert.equal(request(),first);assert.equal(await first,true);assert.equal(stops,1);
});

test('exit prompt names tasks across graphs and explains the cost of stopping',async()=>{
 const {quitDetail,dreamQuestion}=await import('./quit.mjs');
 const {SessionPool}=await import('./session-pool.mjs');
 const pool=new SessionPool();
 for(const name of ['AI','Life'])await pool.get(name,async()=>({name,busy:async(agentOnly,describe)=>{
  assert.equal(agentOnly,false);assert.equal(describe,true);
  return name==='AI'?[{label:'Planning'}]:[{label:'Dream',subject:'Golf\nproject',running:['existing.assess'],provider:'antigravity'}];
 }}));
 const text=quitDetail(await pool.quitWork(),true);
 assert.match(text,/AI · Planning/);
 assert.match(text,/Life · Golf project · Dream · Reviewing existing memories · antigravity/);
 assert.match(text,/unread messages/);
 assert.match(text,/quota/);
 const info={name:'Golf',action:'resume',started:1,status:'canceled',safe:true};
 const prompt=dreamQuestion('Life',info);
 assert.deepEqual(prompt.buttons,['Decide later','Dismiss','Resume']);
 assert.equal(prompt.defaultId,0);assert.equal(prompt.cancelId,0);
 assert.equal(dreamQuestion('Life',{...info,action:'restart'}).buttons.at(-1),'Start again');
 assert.equal(dreamQuestion('Life',{...info,action:null,safe:false}).buttons.length,2);
});
