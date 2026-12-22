// Synthetic artifacts, isolated renderer and no model calls.
import {Readable} from 'node:stream';
import {app,BrowserWindow} from 'electron';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {assets} from '../lib/assets.mjs';
import {createApplication} from '../lib/application.mjs';
import {ArtifactStore} from '../modules/artifacts/store.mjs';
import {artifactRoutes} from '../modules/artifacts/routes.mjs';
const dir=await mkdtemp(join(tmpdir(),'atlas-writing-'));
app.setPath('userData',dir);
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 let window,server,store;
 try{
  app.dock?.hide();
  const nodes=[{id:'topic',title:'Reading'}];
  const capture=async(url,{thread}={})=>{
   const data={id:'123',text:'First post 1/6'};
   const rest=Array.from({length:5},(_,i)=>({id:String(i+124),text:'Example '+(i+2)+'/6'}));
   const body={schema:'atlas.x.v1',data,...(thread?{thread:rest}:{})};
   return {stream:Readable.from([JSON.stringify(body)]),mimeType:'application/json',filename:'post.json',captureMethod:'x-api',originalUrl:url,finalUrl:url,...(thread?{threadSize:6}:{})};
  };
  store=await new ArtifactStore(join(dir,'Artifacts'),{capture,titles:{generate:async()=>({summary:'Example',summaryGeneration:{status:'ready'}})}}).init();
  let handler;
  server=createServer((req,res)=>handler(req,res));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const port=server.address().port;
  const shell=async(req,res,path)=>{
   if(path==='/api/integrations'){res.end('{}');return true;}
   if(path==='/api/graph'){res.end(JSON.stringify({nodes}));return true;}
   return false;
  };
  handler=createApplication({port,handlers:[shell,artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>nodes})],assets,
   readAsset:f=>f==='index.html'?'<meta charset="utf-8"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/artifacts/style.css"><link rel="stylesheet" href="/discussions/style.css"><button id="artifact-store-button">Store</button><section id="node-artifacts" class="node-artifacts"></section>':readFile(new URL('../dist/'+f,import.meta.url))});
  window=new BrowserWindow({show:false,width:1150,height:820,webPreferences:{sandbox:true,contextIsolation:true,backgroundThrottling:false}});
  const js=s=>window.webContents.executeJavaScript(s);
  const wait=async expr=>{for(let n=0;n<100;n++){if(await js(expr))return;await new Promise(r=>setTimeout(r,40));}throw Error(expr+' '+await js('document.body.innerText.slice(-550)'));};
  const click=s=>js('document.querySelector('+JSON.stringify(s)+').click()');
  const insert=text=>js('document.execCommand("insertText",false,'+JSON.stringify(text)+')');
  const save=async()=>{await click('.artifact-writing [data-save]');await wait('!document.querySelector(".artifact-writing")');await store.settled();};
  await window.loadURL('http://127.0.0.1:'+port);
  await js(`(async()=>{await import('/artifacts/index.js');const {mountNodeArtifacts}=await import('/artifacts/node-panel.js');const root=document.querySelector('#node-artifacts');mountNodeArtifacts({root,dropTarget:root});document.dispatchEvent(new CustomEvent('atlas:node-selected',{detail:{id:'topic',title:'Reading'}}));})()`);
  await click('#artifact-store-button');
  await wait('!document.querySelector("[data-action=add]").disabled');await click('[data-action=add]');await click('.artifact-upload-note');
  const ready='!!document.querySelector(".artifact-writing .ProseMirror")';
  await wait(ready);
  assert.ok(await js('document.querySelector(".artifact-writing [data-save]").disabled'));
  await js('document.querySelector(".artifact-writing [data-title]").value="Essay ideas";document.querySelector(".ProseMirror").focus()');
  await click('[data-format=bold]');await insert('A central idea');await click('[data-format=bold]');
  await js('document.execCommand("insertParagraph")');await insert('Supporting evidence');await click('[data-format=bullet]');
  for(const theme of ['light','dark']){
   await js(`document.documentElement.dataset.appearance='${theme}'`);
   await new Promise(r=>setTimeout(r,240));
   await writeFile(join(tmpdir(),'atlas-writing-'+theme+'.png'),(await window.webContents.capturePage()).toPNG());
  }
  await save();
  await wait('!!document.querySelector(".artifact-preview strong") && !!document.querySelector(".artifact-preview li")');
  const [item]=await store.all();assert.equal(item.authoredByUser,true);assert.deepEqual(item.nodeIds,[]);
  await click('.artifact-edit-text');await wait(ready);
  await js('document.querySelector(".ProseMirror").focus();document.execCommand("selectAll")');await insert('Updated thought');await save();
  assert.match(await readFile(store.objectPath(item.id),'utf8'),/Updated thought/);
  await click('.artifact-add-text');await wait(ready);
  await js('document.querySelector(".ProseMirror").focus()');await click('[data-format=italic]');await insert('Another perspective');await save();
  await click('.artifact-text-reader summary');await wait('!!document.querySelector(".artifact-transcript-text em")');
  await click('.artifact-supplement button.artifact-button:not(.artifact-supplement-remove)');await wait(ready);
  await js('document.querySelector(".ProseMirror").focus();document.execCommand("selectAll")');await insert('Revised perspective');await save();
  assert.equal((await store.all()).length,1);assert.equal((await store.get(item.id)).source.attachments.length,1);
  await click('[data-action=close]');await click('.node-artifact-write');await wait(ready);
  await js('document.querySelector(".ProseMirror").focus()');await js(`(()=>{
   const data=new DataTransfer();
   data.setData('text/html','<p>Node <strong>thought</strong></p><p><a href="javascript:void(0)">Evidence</a><img src="data:," alt="chart"></p>');
   document.querySelector('.ProseMirror').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  })()`);
  assert.ok(await js('!!document.querySelector(".ProseMirror strong") && !document.querySelector(".ProseMirror :is(img,a)")'));
  await save();
  await wait('!!document.querySelector(".node-artifact-list [data-artifact]")');
  assert.deepEqual((await store.all()).find(a=>a.title==='Node thought').nodeIds,['topic']);
  const post=await store.url({url:'https://x.com/fixture/status/123',title:'Short thread',autoSummary:false});
  await store.settled();
  await js(`document.dispatchEvent(new CustomEvent('atlas:artifact-open',{detail:{id:'${post.id}'}}))`);
  await wait('!!document.querySelector(".artifact-file-actions .artifact-x-thread svg")');
  assert.equal(await js('document.querySelector(".artifact-x-thread").ariaLabel'),'Fetch X thread or replies');
  window.webContents.debugger.attach();
  await window.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
  await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',windowsVirtualKeyCode:9});
  const ring=await js(`(()=>{const first=document.querySelector('.artifact-file-actions .artifact-button');first.focus();const css=getComputedStyle(first);return [first.matches(':focus-visible'),css.outlineOffset,css.outlineStyle];})()`);
  assert.deepEqual(ring,[true,'-3px','solid']);
  window.webContents.debugger.detach();
  await new Promise(r=>setTimeout(r,180));
  await writeFile(join(tmpdir(),'atlas-x-toolbar.png'),(await window.webContents.capturePage()).toPNG());
  await click('.artifact-x-thread');
  await wait('document.querySelector(".artifact-preview")?.textContent.includes("Example 6/6")');
  assert.equal((await store.get(post.id)).source.threadSize,6);
  assert.equal(await js('document.querySelector(".artifact-x-thread").ariaLabel'),'Refresh X thread');
  assert.equal(await js('document.querySelectorAll(".artifact-file-actions [data-refetch]").length'),0);
  await click('.artifact-list [data-artifact="'+item.id+'"]');
  await wait('!!document.querySelector(".artifact-edit-text")');
  await click('.artifact-edit-text');await wait(ready);
  await js('document.querySelector(".ProseMirror").focus()');await insert('Another thought');await save();
  await wait('document.querySelector(".artifact-info")?.textContent.includes("Last edited")');
  assert.equal(await js('document.querySelector(".artifact-list [data-artifact]").dataset.artifact'),item.id);
  assert.match(await js('document.querySelector(".artifact-list .artifact-timeline-date").textContent'),/Edited/);
  console.log('PASS Store + node creation, rich paste, edit, add and revise supplement, timeline and X thread.');
 }finally{window?.destroy();server?.close();await store?.settled();await rm(dir,{recursive:true,force:true});}
}).then(()=>app.quit()).catch(e=>{console.error(e);app.exit(1);});
