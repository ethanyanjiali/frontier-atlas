import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
const code=(await readFile(new URL('../../dist/inbox/index.js',import.meta.url),'utf8')).replace("import {pollView} from '../presentation/activity.js';",
 'function pollView(fn,ms){const id=setInterval(fn,ms);return ()=>clearInterval(id);}');
test('opening Inbox checks automatically and empty queue has no setup controls or status boilerplate',async()=>{
 const handlers={},requests=[],status={},items={};let markup='';const host={querySelectorAll:()=>[],querySelector:key=>!markup?null:key==='[data-inbox-status]'?status:key==='[data-inbox-items]'?items:null,set innerHTML(value){markup=value;},addEventListener(){},removeEventListener(){}};
 vm.runInNewContext(code,{CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},document:{addEventListener:(name,fn)=>handlers[name]=fn,dispatchEvent(){}},fetch:async(url,options)=>{requests.push([url,options.method]);return{ok:true,json:async()=>({items:[],lastError:'',config:{enabled:true}})};},setInterval:()=>1,clearInterval(){}});
 await new Promise(resolve=>setImmediate(resolve));requests.length=0;
 handlers['atlas:inbox-mount']({detail:{host,onOpenArtifact(){}}});await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(requests,[['/api/inbox/check','POST']]);assert.equal(items.innerHTML,'');assert.equal(status.hidden,true);assert.doesNotMatch(markup,/Enable collection|Set up|data-inbox-enable|No shared links/);
 handlers['atlas:inbox-refresh']();await new Promise(resolve=>setImmediate(resolve));assert.equal(requests.length,2);
 handlers['atlas:inbox-mount']({detail:{host:null}});handlers['atlas:inbox-mount']({detail:{host}});await new Promise(resolve=>setImmediate(resolve));assert.equal(requests.length,3);
 handlers['atlas:inbox-mount']({detail:{host}});await new Promise(resolve=>setImmediate(resolve));assert.equal(requests.length,3);
});

test('background status announces waiting items without triggering capture; transient failures retain badge',async()=>{
 const events=[],timers=[],requests=[];let fail=false,items=[{status:'review'},{status:'review',readAt:'2026-11-19T01:00:00Z'},{status:'error'},{status:'pending'}];
 vm.runInNewContext(code,{CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},document:{addEventListener(){},dispatchEvent:event=>events.push(event)},fetch:async(url,options)=>{requests.push([url,options.method]);if(fail)throw Error('offline');return{ok:true,json:async()=>({items})};},setInterval:(fn,ms)=>timers.push({fn,ms}),clearInterval(){}});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(events.at(-1).detail.count,2);assert.deepEqual(requests,[['/api/inbox','GET']]);assert.equal(timers[0].ms,30000);
 fail=true;await timers[0].fn();assert.equal(events.length,1);fail=false;items=[];await timers[0].fn();assert.equal(events.at(-1).detail.count,0);
});

test('Inbox selection follows the workspace entity and survives polling',async()=>{
 const handlers={},timers=[],items={},status={};let markup='';
 const card={dataset:{artifactId:'a'},toggleAttribute:(name,value)=>card.selected=value,querySelector:()=>({setAttribute:(name,value)=>card.current=value})};
 const host={querySelectorAll:()=>[card],querySelector:key=>!markup?null:key==='[data-inbox-status]'?status:items,set innerHTML(value){markup=value;},addEventListener(){},removeEventListener(){}};
 vm.runInNewContext(code,{CustomEvent:class{},document:{addEventListener:(name,fn)=>handlers[name]=fn,dispatchEvent(){}},fetch:async()=>({ok:true,json:async()=>({items:[{id:'receipt',artifactId:'a',title:'Evidence',status:'review',processing:['summary','date','topics']}]})}),setInterval:(fn,ms)=>{timers.push({fn,ms});return 1;},clearInterval(){}});
 const flush=()=>new Promise(resolve=>setImmediate(resolve));await flush();
 handlers['atlas:inbox-mount']({detail:{host,selectedArtifact:'a'}});await flush();
 assert.match(items.innerHTML,/data-selected="true"/);assert.match(items.innerHTML,/aria-current="true"/);assert.match(items.innerHTML,/inbox-spinner/);assert.match(items.innerHTML,/Generating summary · Estimating date · Finding topics/);
 await timers.find(t=>t.ms===5000).fn();assert.match(items.innerHTML,/data-selected="true"/);
 handlers['atlas:inbox-mount']({detail:{host,selectedArtifact:null}});assert.equal(card.selected,false);assert.equal(card.current,'false');
 await timers.find(t=>t.ms===5000).fn();assert.doesNotMatch(items.innerHTML,/data-selected/);
});

test('a failed capture without an artifact remains clickable and opens its Inbox explanation',async()=>{
 const handlers={},items={},status={};let markup='',clicked,opened;
 const receipt={id:'failed',url:'https://www.wsj.com/article',status:'error',error:'Source refused access (HTTP 401).'};
 const host={querySelectorAll:()=>[],querySelector:key=>!markup?null:key==='[data-inbox-status]'?status:items,set innerHTML(value){markup=value;},addEventListener:(type,fn)=>{if(type==='click')clicked=fn;},removeEventListener(){}};
 vm.runInNewContext(code,{CustomEvent:class{},document:{addEventListener:(name,fn)=>handlers[name]=fn,dispatchEvent(){}},fetch:async()=>({ok:true,json:async()=>({items:[receipt]})}),setInterval:()=>1,clearInterval(){}});
 await new Promise(setImmediate);handlers['atlas:inbox-mount']({detail:{host,onOpenIssue:item=>opened=item}});await new Promise(setImmediate);
 assert.match(items.innerHTML,/data-inbox-issue="failed"/);assert.doesNotMatch(items.innerHTML,/class="inbox-title" disabled/);
 await clicked({target:{closest:()=>({dataset:{inboxIssue:'failed'}})}});assert.equal(opened.url,receipt.url);assert.equal(opened.error,receipt.error);
});

test('Inbox lazily reveals batches, keeps expanded count and ignores released observers',async()=>{
 const handlers={},items={append(){}},status={},observers=[],events=[];let markup='';
 const host={querySelectorAll:()=>[],querySelector:key=>!markup?null:key==='[data-inbox-status]'?status:items,set innerHTML(v){markup=v;},addEventListener(){},removeEventListener(){}};
 const data={unreadCount:130,items:Array.from({length:100},(_,i)=>({id:String(i),title:'Item '+i,status:'review'}))};
 vm.runInNewContext(code,{CustomEvent:class{constructor(type,{detail}){this.detail=detail;}},IntersectionObserver:class{constructor(fn){this.fn=fn;observers.push(this);}observe(){}disconnect(){}},document:{createElement:()=>({dataset:{}}),addEventListener:(n,fn)=>handlers[n]=fn,dispatchEvent:e=>events.push(e)},fetch:async()=>({ok:true,json:async()=>data}),setInterval:()=>1,clearInterval(){}});
 await new Promise(setImmediate);handlers['atlas:inbox-mount']({detail:{host}});await new Promise(setImmediate);
 const count=()=>items.innerHTML.match(/<article /g).length;assert.equal(count(),20);assert.equal(events.at(-1).detail.count,130);
 observers.at(-1).fn([{isIntersecting:true}]);assert.equal(count(),40);
 handlers['atlas:inbox-refresh']();await new Promise(setImmediate);assert.equal(count(),40);
 for(let i=0;i<3;i++)observers.at(-1).fn([{isIntersecting:true}]);assert.equal(count(),100);
 const old=observers.at(-1);handlers['atlas:inbox-mount']({detail:{host:null}});old.fn([{isIntersecting:true}]);assert.equal(count(),100);
});

test('clicking Inbox card padding opens the item while review buttons do not navigate',async()=>{
 const handlers={},items={},status={};let markup='',clicked,opened=0;const requests=[];
 const data={items:[{id:'r',artifactId:'a',title:'Evidence',status:'review'}]};
 const host={querySelectorAll:()=>[],querySelector:key=>!markup?null:key==='[data-inbox-status]'?status:items,set innerHTML(v){markup=v;},addEventListener:(name,fn)=>{if(name==='click')clicked=fn;},removeEventListener(){}};
 vm.runInNewContext(code,{CustomEvent:class{},document:{addEventListener:(n,fn)=>handlers[n]=fn,dispatchEvent(){}},fetch:async(url)=>{requests.push(url);return{ok:true,json:async()=>data};},setInterval:()=>1,clearInterval(){}});
 await new Promise(setImmediate);handlers['atlas:inbox-mount']({detail:{host,onOpenArtifact:()=>opened++}});await new Promise(setImmediate);
 const title={dataset:{inboxOpen:'a',id:'r'}},card={querySelector:()=>title};await clicked({target:{closest:selector=>selector==='button'?null:card}});assert.equal(opened,1);assert.equal(requests.at(-1),'/api/inbox/r/read');
 await clicked({target:{closest:()=>({dataset:{inboxAction:'accept',id:'r'}})}});assert.equal(opened,1);assert.equal(requests.at(-1),'/api/inbox/r/accept');assert.match(items.innerHTML,/recent-kind-row/);assert.match(items.innerHTML,/recent-item recent-artifact/);
});

test('discard reports the removed receipt and artifact only after success, and stale polls cannot resurrect it',async()=>{
 const handlers={},items={},status={},events=[],timers=[];let markup='',clicked,fail=true,releasePoll;
 const receipt={id:'r',artifactId:'a',title:'Pending summary',status:'review',processing:['summary']};
 const host={querySelectorAll:()=>[],querySelector:key=>!markup?null:key==='[data-inbox-status]'?status:items,set innerHTML(v){markup=v;},addEventListener:(type,fn)=>{if(type==='click')clicked=fn;},removeEventListener(){}};
 vm.runInNewContext(code,{confirm:()=>true,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},document:{addEventListener:(n,fn)=>handlers[n]=fn,dispatchEvent:e=>events.push(e)},fetch:async(url,options)=>{
  if(url.endsWith('/discard'))return {ok:!fail,json:async()=>fail?{error:'Try again'}:{items:[]}};
  if(url==='/api/inbox'&&releasePoll===null)return new Promise(resolve=>releasePoll=()=>resolve({ok:true,json:async()=>({items:[receipt]})}));
  return {ok:true,json:async()=>({items:[receipt]})};
 },setInterval:(fn,ms)=>{timers.push({fn,ms});return 1;},clearInterval(){}});
 await new Promise(setImmediate);handlers['atlas:inbox-mount']({detail:{host,selectedArtifact:'a'}});await new Promise(setImmediate);
 const button={dataset:{inboxAction:'discard',id:'r'}};
 await clicked({target:{closest:()=>button}});assert.equal(events.filter(e=>e.type==='atlas:inbox-discarded').length,0);assert.match(status.textContent,/Try again/);
 releasePoll=null;const poll=timers.find(t=>t.ms===5000).fn();await new Promise(setImmediate);fail=false;
 await clicked({target:{closest:()=>button}});assert.equal(items.innerHTML,'');
 const discarded=events.find(e=>e.type==='atlas:inbox-discarded');assert.equal(discarded.detail.receiptId,'r');assert.equal(discarded.detail.artifactId,'a');
 releasePoll();await poll;assert.equal(items.innerHTML,'');assert.equal(button.disabled,false);
});

test('unavailable Inbox capture offers issue details and discard, never preview, Keep or Retry',async()=>{
 const handlers={},items={},status={};let markup='';
 const item={id:'receipt',artifactId:null,unavailable:true,status:'error',title:'Missing capture',error:'This captured artifact is in Trash or no longer available.'};
 const host={querySelectorAll:()=>[],querySelector:key=>!markup?null:key==='[data-inbox-status]'?status:items,set innerHTML(value){markup=value;},addEventListener(){},removeEventListener(){}};
 vm.runInNewContext(code,{CustomEvent:class{},document:{addEventListener:(name,fn)=>handlers[name]=fn,dispatchEvent(){}},fetch:async()=>({ok:true,json:async()=>({items:[item]})}),setInterval:()=>1,clearInterval(){}});
 handlers['atlas:inbox-mount']({detail:{host}});await new Promise(setImmediate);
 assert.match(items.innerHTML,/data-inbox-issue="receipt"/);assert.match(items.innerHTML,/data-inbox-action="discard"/);
 assert.doesNotMatch(items.innerHTML,/data-inbox-open|data-inbox-action="(?:accept|retry)"/);
});

test('Keep announces the promoted artifact even after the receipt disappears',async()=>{
 const handlers={},events=[],items={},status={};let clicked,markup='';
 const host={querySelectorAll:()=>[],querySelector:key=>!markup?null:key==='[data-inbox-status]'?status:items,set innerHTML(value){markup=value;},addEventListener:(type,fn)=>{if(type==='click')clicked=fn;},removeEventListener(){}};
 vm.runInNewContext(code,{CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},document:{addEventListener:(name,fn)=>handlers[name]=fn,dispatchEvent:e=>events.push(e)},fetch:async url=>({ok:true,json:async()=>({items:url.endsWith('/accept')?[]:[{id:'r',artifactId:'a',title:'Item',status:'review'}]})}),setInterval:()=>1,clearInterval(){}});
 handlers['atlas:inbox-mount']({detail:{host,selectedArtifact:'a'}});await new Promise(setImmediate);
 await clicked({target:{closest:()=>({dataset:{inboxAction:'accept',id:'r'}})}});
 assert.equal(events.find(e=>e.type==='atlas:inbox-kept')?.detail.id,'a');
});
