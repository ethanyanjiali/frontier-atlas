import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {renderPhoneSharing} from '../../desktop/ui/phone-sharing.js';
function fixture(){const elements=new Map();const get=id=>{if(!elements.has(id))elements.set(id,{value:'',children:[],append(item){this.children.push(item);},replaceChildren(){this.children=[];}});return elements.get(id);};return{get,render:state=>renderPhoneSharing(state,{getElementById:get,createElement:()=>({})})};}

test('sharing guide uses destination graph UUID and library path without changing catalog selection',()=>{
 const {get,render}=fixture(),state={library:{path:'/Users/test/Library/Mobile Documents/com~apple~CloudDocs/Agents/Atlas/Data/'},graphCatalog:{currentGraphId:'ai-id',graphs:[{id:'ai-id',name:'AI'},{id:'golf-id',name:'Golf'}]}};
 render(state);assert.equal(get('phone-sharing-settings').hidden,false);assert.match(get('phone-sharing-path').textContent,/Data\/Inbox\/AI--ai-id$/);assert.equal(get('phone-sharing-cloud-path').textContent,'On iPhone: iCloud Drive → Agents → Atlas → Data → Inbox → AI--ai-id');
 get('phone-sharing-graph').value='golf-id';get('phone-sharing-graph').onchange();assert.match(get('phone-sharing-path').textContent,/Inbox\/Golf--golf-id$/);assert.equal(state.graphCatalog.currentGraphId,'ai-id');render(state);assert.equal(get('phone-sharing-graph').value,'golf-id');
});
test('sharing guide stays out of onboarding and identifies non-iCloud folders',()=>{
 const {get,render}=fixture();render({});assert.equal(get('phone-sharing-settings').hidden,true);render({library:{path:'/local/library'},graphCatalog:{graphs:[{id:'id',name:'AI'}]}});assert.match(get('phone-sharing-cloud-path').textContent,/outside the standard iCloud/);
});
