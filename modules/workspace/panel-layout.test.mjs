import test from 'node:test';
import assert from 'node:assert/strict';
import {mountPanelLayout} from '../../dist/panel-layout.js';

const select=events=>events.dispatchEvent(new CustomEvent('atlas:node-selected',{detail:{id:'node'}}));
function fixture(matches=false){
  const events=new EventTarget();events.querySelector=()=>null;events.body={dataset:{}};
  const mobile=new EventTarget();mobile.matches=matches;
  const button=()=>({attributes:{},setAttribute(key,value){this.attributes[key]=value;},getAttribute(key){return this.attributes[key];}});
  const workspace={dataset:{}},graphButton=button(),detailsButton=button();
  const control=mountPanelLayout({workspace,graphButton,detailsButton,mobile,events});
  return {events,mobile,workspace,graphButton,detailsButton,control};
}
test('node selection reopens collapsed details, including selecting the same node again',()=>{
  const f=fixture();select(f.events);
  for(let repeat=0;repeat<2;repeat++){
    f.graphButton.onclick();assert.equal(f.workspace.dataset.panel,'graph');
    select(f.events);
    assert.equal(f.workspace.dataset.panel,'split');
    assert.equal(f.graphButton.attributes['aria-pressed'],'false');
  }
});
test('selection preserves expanded details and mobile presentation remains split',()=>{
  const f=fixture();select(f.events);f.detailsButton.onclick();
  select(f.events);
  assert.equal(f.workspace.dataset.panel,'details');
  f.mobile.matches=true;f.mobile.dispatchEvent(new Event('change'));
  assert.equal(f.workspace.dataset.panel,'split');
  f.control.set('graph');select(f.events);
  assert.equal(f.workspace.dataset.panel,'split');
});

test('dismiss details fills desktop with graph and selection reopens it; mobile stays split',()=>{
 for(const expanded of [false,true]){const f=fixture();select(f.events);if(expanded)f.detailsButton.onclick();f.events.dispatchEvent(new Event('atlas:details-dismiss'));assert.equal(f.workspace.dataset.panel,'graph');select(f.events);assert.equal(f.workspace.dataset.panel,'split');}
 const f=fixture(true);f.events.dispatchEvent(new Event('atlas:details-dismiss'));assert.equal(f.workspace.dataset.panel,'split');
});

test('no selection hides details on startup, clearing and Escape; selection reopens them',()=>{
 for(const matches of [false,true]){
  const f=fixture(matches);assert.equal(f.workspace.dataset.empty,'true');assert.equal(f.graphButton.disabled,true);if(!matches)assert.equal(f.workspace.dataset.panel,'graph');
  f.graphButton.onclick();f.events.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));assert.equal(f.workspace.dataset.empty,'true');
  select(f.events);assert.equal(f.workspace.dataset.empty,'false');assert.equal(f.graphButton.disabled,false);assert.equal(f.workspace.dataset.panel,'split');
  f.events.dispatchEvent(new CustomEvent('atlas:node-selected',{detail:null}));assert.equal(f.workspace.dataset.empty,'true');if(!matches)assert.equal(f.workspace.dataset.panel,'graph');
 }
});
test('an explicit node discussion can open the pane without exposing an empty view on close',()=>{
 const f=fixture();f.events.dispatchEvent(new CustomEvent('atlas:discussion-visibility',{detail:{open:true,surface:'node'}}));assert.equal(f.workspace.dataset.empty,'false');assert.equal(f.workspace.dataset.panel,'split');f.events.dispatchEvent(new CustomEvent('atlas:discussion-visibility',{detail:{open:false}}));assert.equal(f.workspace.dataset.empty,'true');assert.equal(f.workspace.dataset.panel,'graph');
});

const pressEscape=f=>{const e=Object.assign(new Event('keydown',{cancelable:true}),{key:'Escape'});f.events.dispatchEvent(e);return e;};
test('Escape closes selected node details from split and expanded modes; next Escape never reopens them',()=>{
 for(const expanded of [false,true]){
  const f=fixture();select(f.events);if(expanded)f.detailsButton.onclick();
  assert.equal(pressEscape(f).defaultPrevented,true);assert.equal(f.workspace.dataset.panel,'graph');
  assert.equal(f.workspace.dataset.empty,'false');
  assert.equal(pressEscape(f).defaultPrevented,false);assert.equal(f.workspace.dataset.panel,'graph');
  select(f.events);assert.equal(f.workspace.dataset.panel,'split');
 }
});
test('Escape preserves dialogs, hidden workspace, mobile and already handled gestures',()=>{
 for(const scenario of ['dialog','hidden','mobile','handled','repeat','composing','editor']){
  const f=fixture(scenario==='mobile');select(f.events);
  if(scenario==='dialog')f.events.querySelector=()=>({});
  if(scenario==='hidden')f.workspace.checkVisibility=()=>false;
  if(scenario==='editor')f.events.closest=()=>({});
  const e=Object.assign(new Event('keydown',{cancelable:true}),{key:'Escape',repeat:scenario==='repeat',isComposing:scenario==='composing'});if(scenario==='handled')e.preventDefault();
  f.events.dispatchEvent(e);assert.equal(f.workspace.dataset.panel,'split',scenario);
 }
});
test('graph picking fills the graph, owns Escape and restores the previous presentation',()=>{
 for(const expanded of [false,true]){const f=fixture();select(f.events);if(expanded)f.detailsButton.onclick();const before=f.workspace.dataset.panel;f.events.dispatchEvent(new CustomEvent('atlas:graph-pick-mode',{detail:{active:true}}));assert.equal(f.workspace.dataset.panel,'graph');assert.equal(f.events.body.dataset.graphPicking,'true');assert.equal(pressEscape(f).defaultPrevented,false);f.events.dispatchEvent(new CustomEvent('atlas:graph-pick-mode',{detail:{active:true,ids:['chosen']}}));f.events.dispatchEvent(new CustomEvent('atlas:graph-pick-mode',{detail:{active:false}}));assert.equal(f.workspace.dataset.panel,before);assert.equal(f.events.body.dataset.graphPicking,'false');}
});
