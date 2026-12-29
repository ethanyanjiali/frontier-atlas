import {copyPlainText} from '../modules/desktop/plain-text.mjs';
// Actual native host -> isolated desktop -> authenticated fixture backend. No real profile.
import {app,BrowserWindow,dialog} from 'electron';import {spawn} from 'node:child_process';import {access} from 'node:fs/promises';import {join,resolve} from 'node:path';import assert from 'node:assert/strict';
import {frame,reader} from '../modules/desktop/capture-protocol.mjs';import {EXTENSION_ID} from '../modules/desktop/capture-identity.mjs';
const packaged=process.argv.includes('--packaged-fixture'),appRoot=packaged?resolve(process.env.ATLAS_DESKTOP_OUTPUT||'desktop-release','mac-arm64/Atlas.app/Contents/Resources/app.asar'):resolve('.');
process.argv.push('--atlas-debug',...(!packaged?['--atlas-source='+resolve('.')]:[]),'--atlas-capture-smoke');app.on('browser-window-created',(_,w)=>w.hide());
await import(packaged?join(appRoot,'desktop/main.mjs'):'../desktop/main.mjs');const delay=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{app.dock?.hide();try{
 const socket=join(app.getPath('userData'),'capture.sock');for(let i=0;i<200;i++){try{await access(socket);break;}catch{await delay(50);}}
 const send=message=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,[join(appRoot,'desktop/capture-host.mjs'),socket,'/unused-fixture.app',`chrome-extension://${EXTENSION_ID}/`],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},stdio:['pipe','pipe','pipe']});const timer=setTimeout(()=>{child.kill();reject(Error('Native host timed out'));},20000);child.on('error',reject);child.stderr.on('data',data=>process.stderr.write(data));child.stdout.on('data',reader(value=>{clearTimeout(timer);resolve(value);},reject));child.stdin.end(frame({version:2,...message}));});
 const cap=await send({action:'capabilities'});assert.equal(cap.version,2);assert.ok(cap.graphId);assert.equal(cap.token,undefined);
 const result=await send({action:'upload',graphId:cap.graphId,data:Buffer.from('%PDF-1.4\nfixture\n%%EOF').toString('base64'),metadata:{filename:'fixture.pdf',mimeType:'application/pdf',capture:{protocolVersion:1,method:'chrome-pdf',url:'https://example.com/fixture.pdf',title:'Fixture'},nodeIds:[]}});assert.ok(result.id,JSON.stringify(result));
 const local=await send({action:'upload',graphId:cap.graphId,data:Buffer.from('%PDF-1.4\nreport\n%%EOF').toString('base64'),metadata:{filename:'report.pdf',mimeType:'application/pdf',capture:{protocolVersion:1,method:'chrome-print',local:true,title:'report'},nodeIds:[]}});assert.ok(local.id,JSON.stringify(local));
 assert.equal(cap.customCapture,true);
 for(const mode of ['screenshot','custom']){
  const captured=await send({action:'custom-capture',graphId:cap.graphId,mode,url:'https://example.com/capture',title:'Capture '+mode,text:mode==='custom'?'Pasted article content':'',files:[{name:'screenshot.png',mimeType:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='}]});
  assert.ok(captured.id,JSON.stringify(captured));
 }
 const w=BrowserWindow.getAllWindows()[0];await delay(500);assert.ok(w.webContents.getURL().includes('/artifact/'));
 const js=code=>w.webContents.executeJavaScript(code);
 const editor=async()=>{
  await js(`import('/artifacts/writing.js').then(({editText})=>{void editText({save:async()=>({})});})`);
  for(let i=0;i<100&&!await js('!!document.querySelector(".artifact-writing .ProseMirror")');i++)await delay(40);
 };
 await editor();
 await js(`document.querySelector('.artifact-writing [data-title]').value='My article';document.querySelector('.ProseMirror').focus();document.execCommand('insertText',false,'A first paragraph')`);
 await js("getSelection().selectAllChildren(document.querySelector('.ProseMirror'))");
 let plain;
 await copyPlainText(w.webContents.focusedFrame,{writeText:text=>{plain=text;}});
 assert.equal(plain,'A first paragraph');
 await js("getSelection().collapseToEnd()");
 const url=w.webContents.getURL();
 const captured=await send({action:'upload',graphId:cap.graphId,data:Buffer.from('%PDF-1.4\nwhile writing\n%%EOF').toString('base64'),metadata:{filename:'writing.pdf',mimeType:'application/pdf',capture:{protocolVersion:1,method:'chrome-pdf',url:'https://example.com/writing.pdf',title:'While writing'},nodeIds:[]}});
 assert.ok(captured.id,JSON.stringify(captured));await delay(400);
 assert.equal(w.webContents.getURL(),url);
 assert.equal(await js(`document.querySelector('.artifact-writing .ProseMirror').innerText.trim()`),'A first paragraph');
 await js(`document.querySelector('.ProseMirror').focus();document.execCommand('insertText',false,' with more text');document.querySelector('.artifact-writing [data-close]').click()`);
 for(let i=0;i<100&&await js('!!document.querySelector(".artifact-writing")');i++)await delay(40);
 await w.loadURL(url);await editor();
 assert.equal(await js(`document.querySelector('.artifact-writing [data-title]').value`),'My article');
 assert.equal(await js(`document.querySelector('.artifact-writing .ProseMirror').innerText.trim()`),'A first paragraph with more text');
 await js(`document.querySelector('.artifact-writing [data-save]').click()`);await delay(250);
 assert.equal(await js(`fetch('/api/writing-drafts/new:store').then(r=>r.json()).then(r=>r.value)`),null);
 await w.webContents.executeJavaScript(`(async()=>{const s=await fetch('/api/presentation/workspace').then(r=>r.json());return fetch('/api/presentation/workspace',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({graphId:s.graphId,revision:s.revision,value:{...s.value,'atlas:graph-read-only':'true'}})}).then(r=>r.status);})()`);
 // Wait for disabled fixture enrichment to settle before lock can be enabled.
 for(let i=0;i<30;i++){const status=await w.webContents.executeJavaScript(`(async()=>{const s=await fetch('/api/presentation/workspace').then(r=>r.json());return fetch('/api/presentation/workspace',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({graphId:s.graphId,revision:s.revision,value:{...s.value,'atlas:graph-read-only':'true'}})}).then(r=>r.status);})()`);if(status===200)break;await delay(100);}
 assert.match((await send({action:'capabilities'})).error,/read-only/);
 const rejected=await w.webContents.executeJavaScript("fetch('/api/artifacts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'text',title:'blocked',text:'blocked'})}).then(r=>r.status)");assert.equal(rejected,423);
 // The original graph is now locked. Pick the new graph, switch windows,
 // then save against the UUID returned by the native handshake.
 const switchTo=async code=>{
  await js(code).catch(e=>{if(!/destroyed|disposed/.test(e.message))throw e;});
  for(let i=0;i<160&&w.webContents.isLoading();i++)await delay(50);
 };
 await switchTo("window.atlasDesktop.createGraph('Life')");
 const next=await js('window.atlasDesktop.graphs()');
 assert.notEqual(next.currentGraphId,cap.graphId);
 assert.deepEqual(await js('window.atlasDesktop.graphActivity()'),[]);
 assert.equal(await js("document.querySelectorAll('.library-shortcuts button').length"),1);
 dialog.showMessageBox=async()=>({response:0});
 const chosen=await send({action:'capabilities'});
 assert.equal(chosen.graphId,next.currentGraphId);
 await switchTo('window.atlasDesktop.switchGraph('+JSON.stringify(cap.graphId)+')');
 // Only the background graph has work. Simulate its busy reply without
 // a provider call, exercising the real pool, preload and sidebar together.
 const {SessionPool}=await import(join(appRoot,'modules/desktop/session-pool.mjs'));
 const activity=SessionPool.prototype.activity;
 let running=true;
 SessionPool.prototype.activity=async function(library){
  const life=(await this.all()).find(s=>s.graphId===chosen.graphId);
  const check=life.agentActive;
  life.agentActive=async()=>running;
  try{return await activity.call(this,library);}finally{life.agentActive=check;}
 };
 try{
  assert.equal((await js('window.atlasDesktop.graphs()')).currentGraphId,cap.graphId);
  await js("Object.defineProperty(document,'hidden',{configurable:true,value:false});void 0");
  for(const busy of [true,false]){
   running=busy;
   assert.deepEqual(await js('window.atlasDesktop.graphActivity()'),busy?[chosen.graphId]:[]);
   let rendered=false;
   for(let i=0;i<50&&!rendered;i++){
    await js("document.dispatchEvent(new Event('visibilitychange'))");
    await delay(60);
    rendered=await js(`(()=>{
     const selector='[data-graph-id="${chosen.graphId}"]';
     const sibling=document.querySelector('.library-shortcuts '+selector);
     const entry=document.querySelector('.library-popover '+selector);
     return !!sibling&&!!entry&&sibling.dataset.name==='Life'&&
      [sibling,entry].every(b=>b.classList.contains('agent-active')===${busy})&&
      !document.querySelector('.library-trigger.agent-active')&&
      (getComputedStyle(sibling.querySelector('.library-glyph'),'::after').content!=='none')===${busy};
    })()`);
   }
   assert.ok(rendered,'Life indicator should reflect activity while the original graph stays selected');
  }
  console.log('PASS: Only Life shows the activity indicator from another graph, then clears when idle.');
 }finally{
  SessionPool.prototype.activity=activity;
  await js('delete document.hidden');
 }
 const delivered=await send({action:'upload',graphId:chosen.graphId,data:Buffer.from('%PDF-1.4\nlife\n%%EOF').toString('base64'),metadata:{filename:'Life.pdf',mimeType:'application/pdf',capture:{protocolVersion:1,method:'chrome-pdf',url:'https://example.com/life.pdf',title:'Life'},nodeIds:[]}});
 assert.ok(delivered.id,JSON.stringify(delivered));
 // Capture can still be finishing enrichment. A hidden fixture cannot
 // click the native quit prompt. Use the normal wait-for-completion path.
 dialog.showMessageBox=async(...args)=>{
  const prompt=args.at(-1);
  assert.equal(prompt.buttons[1],'Quit when finished');
  console.log('Waiting for capture enrichment to finish.');
  return {response:1};
 };
 setTimeout(()=>{console.error('Fixture did not finish shutting down');app.exit(1);},20000).unref();
 console.log('PASS: native screenshot/custom capture and framed PDF upload, app artifact navigation, graph destination and backend read-only enforcement.');app.quit();
 }catch(e){console.error(e);app.exit(1);}});
