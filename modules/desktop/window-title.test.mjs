import test from 'node:test';
import assert from 'node:assert/strict';
import {windowTitle} from './window-title.mjs';
test('managed windows identify their surface and current graph',()=>{
 assert.equal(windowTitle({url:'http://localhost:4173/node/123',graph:'AI'}),'Atlas — Main — AI');
 assert.equal(windowTitle({url:'http://localhost:4173/dashboard.html',graph:'Golf'}),'Atlas — Dashboard — Golf');
 assert.equal(windowTitle({url:'http://localhost:4173/study.html?id=1',graph:'AI',pageTitle:'GPU financing — Study'}),'Atlas — Study — GPU financing — AI');
 assert.equal(windowTitle({url:'http://localhost:4173/study.html',pageTitle:'Atlas Study'}),'Atlas — Study');
 assert.match(windowTitle({url:'http://localhost/dashboard.html',debug:true}),/^Atlas — Dashboard — Debug/);
});
test('embedded dashboard title retains graph and restores main title on dismissal',()=>{
 assert.equal(windowTitle({url:'http://localhost/workspace',graph:'AI',pageTitle:'Atlas Dashboard'}),'Atlas — Dashboard — AI');
 assert.equal(windowTitle({url:'http://localhost/workspace',graph:'AI',pageTitle:'Frontier Atlas'}),'Atlas — Main — AI');
});
test('Planning title identifies its graph and restores the underlying view',()=>{
 assert.equal(windowTitle({url:'http://localhost/workspace',graph:'AI',pageTitle:'Atlas Planning'}),'Atlas — Planning — AI');
 assert.equal(windowTitle({url:'http://localhost/planning.html',graph:'Life'}),'Atlas — Planning — Life');
 assert.equal(windowTitle({url:'http://localhost/workspace',graph:'Life',pageTitle:'Frontier Atlas'}),'Atlas — Main — Life');
});
test('Projects keeps the graph name in embedded and standalone window titles',()=>{
 assert.equal(windowTitle({url:'http://localhost/workspace',graph:'Career',pageTitle:'Atlas Projects'}),'Atlas — Projects — Career');
 assert.equal(windowTitle({url:'http://localhost/projects.html',graph:'AI'}),'Atlas — Projects — AI');
});
