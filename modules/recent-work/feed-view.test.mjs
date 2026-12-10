import test from 'node:test';
import assert from 'node:assert/strict';
import {updateFeed} from '../../dist/recent-work/feed-view.js';
function fixture(){
 let rows=[],writes=0;
 const feed={scrollTop:0,getBoundingClientRect:()=>({top:20}),
  set innerHTML(value){writes++;rows=JSON.parse(value)},
  get innerHTML(){return 'browser-normalized markup'},
  querySelectorAll(){return rows.map((id,index)=>({dataset:{entry:id},getBoundingClientRect:()=>({top:20+index*100-feed.scrollTop,bottom:120+index*100-feed.scrollTop})}))}};
 return {feed,writes:()=>writes};
}
const markup=ids=>JSON.stringify(ids);
test('unchanged polling retains DOM and user scroll despite normalized HTML',()=>{
 const {feed,writes}=fixture();const html=markup(['a','b','c','d']);updateFeed(feed,html,'recent');feed.scrollTop=125;
 for(let i=0;i<10;i++)assert.equal(updateFeed(feed,html,'recent'),false);
 assert.equal(writes(),1);assert.equal(feed.scrollTop,125);
});
test('new activity above the viewport preserves visible card and partial offset',()=>{
 const {feed}=fixture();updateFeed(feed,markup(['a','b','c','d']),'recent');feed.scrollTop=125;
 updateFeed(feed,markup(['new','a','b','c','d']),'recent');assert.equal(feed.scrollTop,225);
 updateFeed(feed,markup(['new','a','b','c','d','e']),'recent');assert.equal(feed.scrollTop,225);
});
test('removed anchor falls back to next surviving card; top and queue switches stay at top',()=>{
 const {feed}=fixture();updateFeed(feed,markup(['a','b','c','d']),'recent');feed.scrollTop=125;
 updateFeed(feed,markup(['a','c','d']),'recent');assert.equal(feed.scrollTop,25);
 updateFeed(feed,markup(['x','y']),'discussions');assert.equal(feed.scrollTop,0);
 updateFeed(feed,markup(['new','x','y']),'discussions');assert.equal(feed.scrollTop,0);
});
