import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../../dist/app.js',import.meta.url),'utf8');
test('node selection announces the new topic before requesting details',()=>{
 const events=[];const code=source.match(/^function select\(id\).*$/m)[0];
 const context={pickMode:false,byId:id=>({id,uuid:'stable',title:'New topic'}),active:()=>true,document:{dispatchEvent:event=>events.push(event)},CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}},presentation:'mind',render(){},renderDetails(){},openDetails(){}};
 vm.runInNewContext(code+";select('new');",context);
 assert.deepEqual(events.map(e=>e.type),['atlas:node-selected','atlas:node-details-request']);assert.equal(events[0].detail.id,'new');assert.equal(events[1].detail.id,'new');
});
test('dragging or panning never selects a node; a stationary click does',async()=>{
 const body=source.split("graph.addEventListener('pointerup',async e=>{")[1].split("\n});")[0];
 for(const completed of [{id:'node',moving:true,target:'parent',moved:true},{id:'node',moved:true},{id:'node',moved:false}]){
  const selected=[];const context={pointers:new Map(),drag:completed,finishDrag(){},updateDragTarget(){},byId:()=>({parent:'old'}),mutate:async()=>{},select:id=>selected.push(id),focusBranch(){}};
  const run=vm.runInNewContext('(async e=>{'+body+'})',context);await run({pointerId:1});assert.deepEqual(selected,completed.moved?[]:['node']);
 }
});
test('graph picking announces context without opening details, changing selection or navigating',()=>{
 const events=[],code=source.match(/^function select\(id\).*$/m)[0];const context={pickMode:true,selected:'original',byId:id=>({id,uuid:'stable-'+id,title:'Branch'}),active:()=>true,document:{dispatchEvent:e=>events.push(e)},CustomEvent:class{constructor(type,{detail}){Object.assign(this,{type,detail});}}};vm.runInNewContext(code+";select('chosen');",context);assert.equal(context.selected,'original');assert.equal(events.length,1);assert.equal(events[0].type,'atlas:graph-picked');assert.equal(events[0].detail.uuid,'stable-chosen');
});
