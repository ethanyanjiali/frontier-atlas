import test from 'node:test';import assert from 'node:assert/strict';import {updateInboxBadge} from '../../dist/recent-work/inbox-badge.js';
test('Workspace badge is compact, accessible, reused, and clears after review',()=>{
 const children=[],attributes={};const button={querySelector:()=>children[0],ownerDocument:{createElement:()=>({dataset:{},setAttribute(){}})},append:child=>children.push(child),classList:{add(){}},setAttribute:(key,value)=>attributes[key]=value};
 updateInboxBadge(button,2,'Workspace');assert.equal(children.length,1);assert.equal(children[0].hidden,false);assert.equal(children[0].textContent,'2');assert.equal(attributes['aria-label'],'Workspace — 2 unread Inbox items');
 updateInboxBadge(button,1,'Workspace');assert.equal(children.length,1);assert.match(button.title,/1 unread Inbox item/);
 updateInboxBadge(button,0,'Workspace');assert.equal(children[0].hidden,true);assert.equal(attributes['aria-label'],'Workspace');updateInboxBadge(button,120,'Workspace');assert.equal(children[0].textContent,'99+');updateInboxBadge(null,4,'Workspace');
});
