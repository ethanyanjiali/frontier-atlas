import test from 'node:test';import assert from 'node:assert/strict';import {focusStudyWindow} from './study-windows.mjs';
test('Study focuses a matching graph/artifact, including an in-flight window, without reloading',()=>{
 let focus=0,restore=0;const w={isDestroyed:()=>false,isMinimized:()=>true,restore:()=>restore++,show(){},focus:()=>focus++,webContents:{getURL:()=>''}};
 const pending=new WeakMap([[w,'http://localhost:1/study.html?artifact=a']]),sessions=new Map([[w,{key:'graph-a'}]]);
 const args={windows:[w],sessions,pending,url:'http://localhost:2/study.html?artifact=a',runtime:{key:'graph-a'}};
 assert.equal(focusStudyWindow(args),true);assert.equal(focus,1);assert.equal(restore,1);
 assert.equal(focusStudyWindow({...args,runtime:{key:'graph-b'}}),false);
 assert.equal(focusStudyWindow({...args,url:'http://localhost:2/study.html?artifact=b'}),false);
 pending.delete(w);w.webContents.getURL=()=>args.url;assert.equal(focusStudyWindow(args),true);
 w.isDestroyed=()=>true;assert.equal(focusStudyWindow(args),false);
});
