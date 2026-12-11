import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {branchIds,dropTarget,edgePanVelocity,dragOffset} from '../../dist/graph-drag.js';
test('edge pan ramps in screen space, supports corners and stops outside the canvas',()=>{
 const viewport={width:800,height:600};assert.deepEqual(edgePanVelocity({x:400,y:300},viewport),{x:0,y:0});
 assert.deepEqual(edgePanVelocity({x:0,y:600},viewport),{x:520,y:-520});
 assert.equal(edgePanVelocity({x:32,y:300},viewport).x,260);
 assert.deepEqual(edgePanVelocity({x:801,y:300},viewport),{x:0,y:0});
 for(const scale of [.1,1,4]){const start={x:300,y:200,px:40,py:60},point={x:790,y:400},pan={x:-200,y:150},d=dragOffset(start,point,pan);assert.equal(260/scale*scale+d.dx+pan.x,point.x);assert.equal(140/scale*scale+d.dy+pan.y,point.y);}
});
test('held edge drag reveals offscreen targets and release reparents once; cancellation stops scheduled pan',async()=>{
 const source=await readFile(new URL('../../dist/app.js',import.meta.url),'utf8'),handlers={},keys={},frames=new Map(),mutations=[];
 let next=0;
 const nodes=[{id:'root',parent:null,x:0,y:0,width:80,height:50},{id:'child',parent:'root',x:400,y:300,width:80,height:50},{id:'target',parent:'root',x:900,y:300,width:80,height:50}];
 const graph={addEventListener:(k,v)=>handlers[k]=v,setPointerCapture(){},getBoundingClientRect:()=>({left:0,top:0,width:800,height:600}),classList:{add(){},remove(){}}};
 const sandbox={graph,document:{querySelector:()=>({hidden:true,textContent:''}),addEventListener:(k,v)=>keys[k]=v},window:{addEventListener:(k,v)=>keys[k]=v},requestAnimationFrame:fn=>{frames.set(++next,fn);return next;},cancelAnimationFrame:id=>frames.delete(id),branchIds,dropTarget,edgePanVelocity,dragOffset,topics:nodes,displayedNodes:nodes,byId:id=>nodes.find(n=>n.id===id),pan:{x:0,y:0},scale:1,width:800,height:600,presentation:'mind',busy:false,pickMode:false,graphLocked:false,render(){},transform(){},mutate:async(...args)=>mutations.push(args),select(){},focusBranch(){}};
 vm.createContext(sandbox);vm.runInContext(source.slice(source.indexOf('const pointers=new Map()'),source.indexOf('async function loadGraph()')),sandbox);
 const event=(x,y,id='child')=>({clientX:x,clientY:y,pointerId:1,button:0,pointerType:'mouse',preventDefault(){},target:{closest:s=>s==='.node'?{dataset:{id}}:null}});
 const tick=t=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(fn=>fn(t));};
 handlers.pointerdown(event(400,300));handlers.pointermove(event(790,300));for(let t=0;t<240;t+=16)tick(t);
 assert.ok(sandbox.pan.x< -80);assert.equal(vm.runInContext('drag.target',sandbox),'target');
 assert.equal(vm.runInContext('400+drag.dx+pan.x',sandbox),790);
 await handlers.pointerup(event(790,300));assert.equal(frames.size,0);assert.equal(mutations.length,1);assert.equal(mutations[0][1].parent,'target');
 handlers.pointerdown(event(400,300));handlers.pointermove(event(790,300));keys.keydown({key:'Escape',preventDefault(){}});assert.equal(frames.size,0);assert.equal(vm.runInContext('drag',sandbox),null);assert.equal(mutations.length,1);
 handlers.pointerdown(event(400,300));handlers.pointermove(event(790,300));keys.blur();assert.equal(frames.size,0);
 sandbox.graphLocked=true;handlers.pointerdown(event(400,300));handlers.pointermove(event(790,300));assert.equal(frames.size,0);
});
