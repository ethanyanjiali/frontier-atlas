import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
import {resolveSelection,findEntry,graphDestinations} from '../../dist/recent-work/selection.js';
const source=(await readFile(new URL('../../dist/recent-work/index.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'').replace('await preferencesReady;','');
const flush=()=>new Promise(setImmediate);
function fixture(entries=[]){
 const handlers=new Map(),events=[],elements=new Map(),requests=new Map();
 function element(key){if(elements.has(key))return elements.get(key);const e={hidden:false,dataset:{},textContent:'',innerHTML:'',classList:{add(){},remove(){},contains(){return false;}},querySelector:selector=>element(key+' '+selector),querySelectorAll:()=>[],setAttribute(){},replaceChildren(){this.textContent='';},addEventListener(){},contains(){return false;}};elements.set(key,e);return e;}
 const document={querySelector:element,body:element('body'),addEventListener:(name,fn)=>handlers.set(name,[...(handlers.get(name)||[]),fn]),dispatchEvent:e=>{events.push(e);for(const f of handlers.get(e.type)||[])f(e);}};
 vm.runInNewContext(source,{document,window:{addEventListener(){}},matchMedia:()=>({matches:false,addEventListener(){}}),location:{search:'?queue=inbox'},history:{replaceState(){}},URLSearchParams,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},setInterval:()=>1,clearInterval(){},fetch:async url=>url==='/api/recent-work'?{ok:true,json:async()=>({entries,discussions:[],nodes:[]})}:new Promise(resolve=>requests.set(url,resolve)),portablePreferences:{getItem(){},setItem(){}},createQueueDismissals:()=>({visible:()=>true}),updateFeed:()=>true,workItem:()=>'',updateInboxBadge(){},resolveSelection,findEntry,graphDestinations});
 return {events,requests,body:element('#recent-workspace [data-understanding-host]'),send:async(type,detail={})=>{for(const f of handlers.get(type)||[])await f({detail,stopImmediatePropagation(){}});await flush();},complete:(id)=>{requests.get('/api/artifacts/'+id)({ok:true,json:async()=>({artifact:{id,title:id,nodeIds:[]}})});}};

}

test('discard releases the selected Inbox detail and late artifact selection cannot remount it',async()=>{
 const f=fixture();await f.send('atlas:workspace-open');await f.send('atlas:artifact-open',{id:'a'});f.complete('a');await flush();
 assert.equal(f.events.filter(e=>e.type==='atlas:artifact-detail-mount').length,1);
 const releases=f.events.filter(e=>e.type==='atlas:artifact-detail-release').length;
 await f.send('atlas:inbox-discarded',{receiptId:'receipt-a',artifactId:'a'});
 assert.ok(f.events.filter(e=>e.type==='atlas:artifact-detail-release').length>releases);assert.match(f.body.textContent,/Choose an item/);
 await f.send('atlas:artifact-open',{id:'b'});await f.send('atlas:inbox-discarded',{receiptId:'receipt-b',artifactId:'b'});f.complete('b');await flush();
 assert.equal(f.events.filter(e=>e.type==='atlas:artifact-detail-mount').length,1);
 await f.send('atlas:artifact-changed');assert.match(f.body.textContent,/Choose an item/);
});

test('discard response for another item does not clear the user’s new selection',async()=>{
 const f=fixture();await f.send('atlas:workspace-open');await f.send('atlas:artifact-open',{id:'new'});f.complete('new');await flush();
 const releases=f.events.filter(e=>e.type==='atlas:artifact-detail-release').length;
 await f.send('atlas:inbox-discarded',{receiptId:'old',artifactId:'old'});
 assert.equal(f.events.filter(e=>e.type==='atlas:artifact-detail-release').length,releases);
});

test('discarding the old selection preserves a newer in-flight navigation',async()=>{
 const f=fixture();await f.send('atlas:workspace-open');await f.send('atlas:artifact-open',{id:'old'});f.complete('old');await flush();
 await f.send('atlas:artifact-open',{id:'new'});await f.send('atlas:inbox-discarded',{receiptId:'old-receipt',artifactId:'old'});f.complete('new');await flush();
 assert.equal(f.events.filter(e=>e.type==='atlas:artifact-detail-mount').at(-1).detail.id,'new');
});

test('opening or refreshing Inbox never falls back to a saved Recent work artifact',async()=>{
 const f=fixture([{id:'artifact:saved',type:'artifact',owner:{type:'artifact',id:'saved'},title:'Already saved',threads:[]}]);
 await f.send('atlas:workspace-open');assert.equal(f.events.filter(e=>e.type==='atlas:artifact-detail-mount').length,0);assert.match(f.body.textContent,/Choose an item from Inbox/);
 await f.send('atlas:workspace-open');assert.equal(f.events.filter(e=>e.type==='atlas:artifact-detail-mount').length,0);
});
