import test from 'node:test';
import assert from 'node:assert/strict';
import {animateRoads,pollView} from '../../dist/presentation/activity.js';

function fixture(){
 const win=new EventTarget(),doc=new EventTarget(),graph=new EventTarget();
 let focused=true,id=0;
 const timers=new Map();
 win.document=doc;doc.hidden=false;doc.hasFocus=()=>focused;
 win.setTimeout=(fn,ms)=>{timers.set(++id,{fn,ms});return id;};
 win.clearTimeout=key=>timers.delete(key);
 const classes=new Set();
 graph.classList={add:k=>classes.add(k),remove:k=>classes.delete(k)};
 return {win,doc,graph,timers,classes,
  focus(value){focused=value;win.dispatchEvent(new Event(value?'focus':'blur'));},
  tick(){assert.equal(timers.size,1);const [[key,timer]]=timers;timers.delete(key);timer.fn();}
 };
}
test('roads stop after idle, immediately on blur or hide, and resume only on interaction',()=>{
 const f=fixture();animateRoads(f.graph,f.win);
 assert.ok(f.classes.has('flowing'));
 f.tick();assert.equal(f.classes.size,0);
 f.graph.dispatchEvent(new Event('wheel'));assert.ok(f.classes.has('flowing'));
 f.focus(false);assert.equal(f.classes.size,0);assert.equal(f.timers.size,0);
 f.graph.dispatchEvent(new Event('wheel'));assert.equal(f.classes.size,0);
 f.focus(true);assert.equal(f.classes.size,0);
 f.graph.dispatchEvent(new Event('pointerdown'));assert.ok(f.classes.has('flowing'));
 f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(f.classes.size,0);
});
test('polling backs off, preserves active progress and stops while hidden or disposed',()=>{
 const f=fixture();let calls=0,active=true,busy=false;
 const dispose=pollView(()=>calls++,1000,{active:()=>active,busy:()=>busy},f.win);
 const delay=()=>[...f.timers.values()][0].ms;
 assert.equal(delay(),3000);
 busy=true;f.tick();assert.equal(delay(),1000);assert.equal(calls,1);
 f.focus(false);assert.equal(delay(),6000);
 f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(f.timers.size,0);
 f.doc.hidden=false;f.focus(true);assert.equal(calls,2);
 active=false;f.tick();assert.equal(calls,2);
 dispose();f.focus(false);f.focus(true);assert.equal(f.timers.size,0);assert.equal(calls,2);
});
