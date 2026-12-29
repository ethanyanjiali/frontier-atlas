import test from 'node:test';
import assert from 'node:assert/strict';
import {captureDestination} from './capture-destination.mjs';
import {selectedText,copyPlainText} from './plain-text.mjs';

test('Chrome saves to the chosen graph or cancels without falling back',async()=>{
 const graphs=[{id:'1',name:'AI'},{id:'2',name:'Life'},{id:'3',name:'Locked',readOnly:true}];
 assert.equal(await captureDestination({graphs,default_graph:'1'},options=>{
  assert.deepEqual(options.buttons,['AI','Life','Cancel']);
  assert.equal(options.defaultId,0);
  return {response:1};
 }),'2');
 await assert.rejects(captureDestination({graphs},()=>({response:2})),/canceled/);
 assert.equal(await captureDestination({graphs:graphs.slice(0,1)}),'1');
 await assert.rejects(captureDestination({graphs:graphs.slice(2)}),/read-only/);
});
test('copy plain text respects focused editors and leaves passwords and empty selections alone',async()=>{
 const doc={getSelection:()=>'abc\ndef'};
 assert.equal(selectedText(doc),'abc\ndef');
 doc.activeElement={tagName:'INPUT',type:'text',selectionStart:1,selectionEnd:2,value:'abc'};
 assert.equal(selectedText(doc),'b');
 doc.activeElement.type='password';
 assert.equal(selectedText(doc),'');
 const copied=[];
 for(const value of ['', 'plain'])await copyPlainText({executeJavaScript:async()=>value},{writeText:text=>copied.push(text)});
 assert.deepEqual(copied,['plain']);
});
