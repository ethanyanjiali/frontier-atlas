import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePageRoute,pageUrl} from '../../dist/page-routes.js';
import {mountNavigation} from '../../dist/navigation.js';

test('page URLs round-trip node/artifact details, chats and library; unknown paths remain unserved',()=>{
  for(const path of ['/','/artifacts','/node/infra','/node/infra/chat','/node/infra/chat/123','/artifact/abc','/artifact/abc/chat/123'])assert.equal(pageUrl(parsePageRoute(path)),path);
  for(const path of ['/api/graph','/.env.local','/.local/graph.json','/node/../secret','/node/a/unknown','/node/a/chat/b/extra'])assert.equal(parsePageRoute(path),null);
});

test('refresh restores the exact discussion and Back restores node details without adding history',async()=>{
  const events=new EventTarget(),windowEvents=new EventTarget(),location={pathname:'/node/infra/chat/thread1'},writes=[];
  const history={pushState:(a,b,url)=>{writes.push(['push',url]);location.pathname=url;},replaceState:(a,b,url)=>{writes.push(['replace',url]);location.pathname=url;}};
  const opened=[],nodes=[];events.addEventListener('atlas:discussion-open',e=>opened.push(e.detail));events.addEventListener('atlas:node-open',e=>nodes.push(e.detail.id));
  const nav=mountNavigation({events,windowEvents,location,history,status:null,readOnly:false,fetcher:async()=>({ok:true,json:async()=>({nodes:[{id:'infra',title:'AI infra'}]})})});
  events.dispatchEvent(new Event('atlas:graph-ready'));windowEvents.dispatchEvent(new Event('load'));await new Promise(setImmediate);
  assert.equal(opened[0].threadId,'thread1');assert.equal(opened[0].title,'AI infra');assert.deepEqual(writes,[]);
  events.dispatchEvent(new CustomEvent('atlas:discussion-shown',{detail:{owner:{type:'node',id:'infra'},threadId:'thread1'}}));assert.deepEqual(writes,[]);
  events.dispatchEvent(new CustomEvent('atlas:discussion-shown',{detail:{owner:{type:'node',id:'infra'},threadId:'thread2'}}));assert.equal(location.pathname,'/node/infra/chat/thread2');assert.equal(writes.length,1);
  location.pathname='/node/infra';windowEvents.dispatchEvent(new Event('popstate'));await new Promise(setImmediate);assert.equal(nodes.at(-1),'infra');assert.equal(writes.length,1);
});

test('generic chat URL resolves to a concrete last-used thread with replace, not an extra Back entry',async()=>{
  const events=new EventTarget(),windowEvents=new EventTarget(),location={pathname:'/node/infra/chat'},writes=[];
  const history={pushState:(a,b,url)=>writes.push(['push',url]),replaceState:(a,b,url)=>writes.push(['replace',url])};
  mountNavigation({events,windowEvents,location,history,status:null,readOnly:false,fetcher:async()=>({ok:true,json:async()=>({nodes:[{id:'infra',title:'AI infra'}]})})});
  events.dispatchEvent(new Event('atlas:graph-ready'));windowEvents.dispatchEvent(new Event('load'));await new Promise(setImmediate);
  events.dispatchEvent(new CustomEvent('atlas:discussion-shown',{detail:{owner:{type:'node',id:'infra'},threadId:'last'}}));assert.deepEqual(writes,[['replace','/node/infra/chat/last']]);
});

test('root and category navigation writes UUID URLs; legacy chat links canonicalize without changing owner IDs',async()=>{
  const uuid='11111111-1111-4111-8111-111111111111',rootUuid='22222222-2222-4222-8222-222222222222';
  const events=new EventTarget(),windowEvents=new EventTarget(),location={pathname:'/node/infra/chat/thread1'},writes=[],opened=[];
  const history={pushState:(a,b,url)=>{writes.push(['push',url]);location.pathname=url;},replaceState:(a,b,url)=>{writes.push(['replace',url]);location.pathname=url;}};
  let title='AI infra';const nodes=()=>[{id:'infra',uuid,title},{id:'world',uuid:rootUuid,title:'AI'}];
  const nav=mountNavigation({events,windowEvents,location,history,status:null,readOnly:false,fetcher:async()=>({ok:true,json:async()=>({nodes:nodes()})})});
  events.addEventListener('atlas:discussion-open',e=>opened.push(e.detail));events.dispatchEvent(new CustomEvent('atlas:graph-ready',{detail:{nodes:nodes()}}));windowEvents.dispatchEvent(new Event('load'));await new Promise(setImmediate);
  assert.equal(location.pathname,'/node/'+uuid+'/chat/thread1');assert.equal(writes[0][0],'replace');assert.equal(opened[0].owner.id,'infra');
  title='Renamed infrastructure';await nav.apply();assert.equal(location.pathname,'/node/'+uuid+'/chat/thread1');assert.equal(opened.at(-1).title,title);
  events.dispatchEvent(new CustomEvent('atlas:node-selected',{detail:{id:'world',uuid:rootUuid,title:'Renamed root'}}));assert.equal(location.pathname,'/node/'+rootUuid);
});

test('workspace route restores its own surface and discussion events do not replace its URL',async()=>{
 const events=new EventTarget(),windowEvents=new EventTarget(),location={pathname:'/workspace'},writes=[];let opened=0;
 events.addEventListener('atlas:workspace-open',()=>opened++);
 mountNavigation({events,windowEvents,location,history:{pushState:(a,b,url)=>writes.push(url),replaceState:(a,b,url)=>writes.push(url)},status:null,readOnly:false,fetcher:async()=>{throw Error('No graph request needed');}});
 events.dispatchEvent(new Event('atlas:graph-ready'));windowEvents.dispatchEvent(new Event('load'));await new Promise(setImmediate);
 events.dispatchEvent(new CustomEvent('atlas:discussion-shown',{detail:{owner:{type:'node',id:'topic'},threadId:'thread',surface:'workspace'}}));
 assert.equal(opened,1);assert.deepEqual(writes,[]);assert.equal(parsePageRoute('/workspace').view,'workspace');assert.equal(pageUrl({view:'workspace'}),'/workspace');
});
