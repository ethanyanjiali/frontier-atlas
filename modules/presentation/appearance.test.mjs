import test from 'node:test';
import assert from 'node:assert/strict';
import {createAppearance} from '../../dist/presentation/appearance.js';

test('browser choice survives reopening, follows storage events, and never needs a feature API',async()=>{
 let saved='invalid',changed;const applied=[];
 const options={read:()=>saved,write:value=>saved=value,apply:value=>applied.push(value),subscribe:fn=>{changed=fn;return ()=>changed=null;}};
 const controller=createAppearance(options);assert.equal(controller.value,'system');
 await controller.set('dark');assert.equal(saved,'dark');assert.equal(applied.at(-1),'dark');
 changed('light');assert.equal(controller.value,'light');
 await assert.rejects(controller.set('blue'),/System, Light or Dark/);assert.equal(controller.value,'light');
 controller.dispose();assert.equal(changed,null);
 const reopened=createAppearance(options);assert.equal(reopened.value,'dark');reopened.dispose();
});
test('native appearance is authoritative across backend origins, and failure retains the visible choice',async()=>{
 let saved='light',nativeChange;const controller=createAppearance({read:()=>saved,write:v=>saved=v,native:{read:async()=> 'dark',subscribe:fn=>{nativeChange=fn;},write:async()=>{throw Error('disk');}}});
 await controller.ready;assert.equal(controller.value,'dark');assert.equal(saved,'dark');
 await assert.rejects(controller.set('light'),/disk/);assert.equal(controller.value,'dark');
 nativeChange('system');assert.equal(controller.value,'system');assert.equal(saved,'system');controller.dispose();
});
test('a delayed initial read cannot revert a newer choice or a disposed document',async()=>{
 let resolve;const applied=[];const controller=createAppearance({apply:v=>applied.push(v),native:{read:()=>new Promise(r=>resolve=r),write:async()=>{}}});
 await Promise.resolve();await controller.set('dark');resolve('light');await controller.ready;assert.equal(controller.value,'dark');
 let resolveNext;const next=createAppearance({apply:v=>applied.push(v),native:{read:()=>new Promise(r=>resolveNext=r)}});await Promise.resolve();next.dispose();const length=applied.length;resolveNext('dark');await next.ready;assert.equal(applied.length,length);
});
test('broadcast acknowledgments apply the native value without double writing it back to native',async()=>{
 let subscriber,calls=0;const controller=createAppearance({native:{read:async()=> 'system',subscribe:fn=>{subscriber=fn;},write:async value=>{calls++;subscriber(value);}}});await controller.ready;await controller.set('light');assert.equal(controller.value,'light');assert.equal(calls,1);controller.dispose();
});
test('unavailable browser storage does not prevent a local appearance choice',async()=>{
 const controller=createAppearance({write:()=>{throw Error('denied');}});await controller.set('dark');assert.equal(controller.value,'dark');controller.dispose();
});
