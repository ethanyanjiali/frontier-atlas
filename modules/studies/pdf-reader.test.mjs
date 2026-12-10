import test from 'node:test';import assert from 'node:assert/strict';
import {verifiedPageItems,normalizePdfZoom,scrollAxisLock,pdfPixelWidth} from '../../dist/studies/pdf-reader.js';
test('PDF text anchors map to pinned Study offsets across pages and reject stale source',()=>{
 const source='First page\n\nSecond page',page={start:12,end:23};const layer={width:600,height:800,text:'Second page',items:[{text:'Second',start:0,end:6,x:10,y:20,width:50,height:12,angle:0},{text:'page',start:7,end:11,x:70,y:20,width:30,height:12,angle:0}]};
 const items=verifiedPageItems(page,layer,source);assert.equal(items[1].start,19);assert.equal(source.slice(items[0].start,items[1].end),'Second page');assert.throws(()=>verifiedPageItems(page,layer,source.replace('Second','Edited')),/does not match/);
 assert.equal(verifiedPageItems(page,{...layer,items:[{...layer.items[0],end:100}]},source).length,0);
});

test('PDF zoom is bounded and invalid saved preferences use fit width',()=>{assert.equal(normalizePdfZoom(.1),.5);assert.equal(normalizePdfZoom(5),3);assert.equal(normalizePdfZoom(undefined),1);assert.equal(normalizePdfZoom(1.25),1.25);});

test('PDF resolution follows zoom and display density with a bounded pixel width',()=>{assert.equal(pdfPixelWidth(1400,2),2800);assert.equal(pdfPixelWidth(600,1),1400);assert.equal(pdfPixelWidth(4000,2),5600);});
test('scroll gestures keep their first dominant axis through momentum and reset after a pause',()=>{const lock=scrollAxisLock();assert.deepEqual(lock({x:4,y:30,time:0}),{x:0,y:30});assert.deepEqual(lock({x:20,y:3,time:30}),{x:0,y:3});assert.deepEqual(lock({x:30,y:5,time:300}),{x:30,y:0});assert.deepEqual(lock({x:1,y:10,time:340}),{x:1,y:0});assert.deepEqual(lock({x:0,y:20,time:600,shift:true}),{x:20,y:0});});
