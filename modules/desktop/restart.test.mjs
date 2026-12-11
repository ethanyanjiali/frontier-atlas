import test from 'node:test';import assert from 'node:assert/strict';
import {createRestartPrompt,restartSession,restoredWindows} from './restart.mjs';import {createQuitCoordinator} from './quit.mjs';
test('restart requires confirmation, coalesces prompts and checks work again before stopping',async()=>{
 let busy=false,approved=false,confirms=0,notices=0;const events=[];
 const requestQuit=createQuitCoordinator({isBusy:async()=>busy,onBusy:()=>notices++,stop:async()=>events.push('stop'),relaunch:()=>events.push('relaunch'),quit:()=>events.push('quit'),onError:()=>assert.fail()});
 const request=createRestartPrompt({isBusy:async()=>busy,notifyBusy:()=>notices++,confirm:async()=>{confirms++;return approved;},requestQuit});
 const a=request(),b=request();assert.equal(a,b);assert.deepEqual(await a,{restarted:false});assert.equal(confirms,1);assert.deepEqual(events,[]);
 busy=true;await request();assert.equal(confirms,1);assert.equal(notices,1);
 busy=false;approved=true;assert.deepEqual(await request(),{restarted:true});assert.deepEqual(events,['stop','relaunch','quit']);
 events.length=0;
 const race=createRestartPrompt({isBusy:async()=>false,notifyBusy:()=>assert.fail(),confirm:async()=>{busy=true;return true;},requestQuit});assert.deepEqual(await race(),{restarted:false});assert.deepEqual(events,[]);
});
test('failed shutdown never schedules a relaunch; regular quit never relaunches',async()=>{
 const events=[];let fail=true;const request=createQuitCoordinator({isBusy:async()=>false,onBusy:()=>assert.fail(),stop:async()=>{if(fail)throw Error('stop failed');},relaunch:()=>events.push('relaunch'),quit:()=>events.push('quit'),onError:()=>events.push('error')});
 assert.equal(await request({restart:true}),false);assert.deepEqual(events,['error']);fail=false;await request();assert.deepEqual(events,['error','quit']);
});
test('restart restores only valid graph windows in the same library, retaining exact local routes',()=>{
 const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
 const saved=restartSession('/library',[{graphId:id,route:'/workspace?item=node:n&thread=t'},{graphId:other,route:'/artifact/a'},{graphId:id,route:'https://example.com'},null,{graphId:id,route:'//evil.example'}]);
 assert.equal(saved.windows.length,2);assert.deepEqual(restoredWindows(saved,'/another',[id]),[]);assert.deepEqual(restoredWindows(saved,'/library',[id]),[saved.windows[0]]);
});
test('busy restart delegates the stop/wait choice to the quit coordinator',async()=>{let options;const request=createRestartPrompt({allowBusy:true,isBusy:async()=>true,notifyBusy:()=>assert.fail(),confirm:async()=>true,requestQuit:async value=>{options=value;return true;}});assert.deepEqual(await request(),{restarted:true});assert.deepEqual(options,{restart:true});});
