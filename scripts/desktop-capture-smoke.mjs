// Actual native host -> isolated desktop -> authenticated fixture backend. No real profile.
import {app,BrowserWindow} from 'electron';import {spawn} from 'node:child_process';import {access} from 'node:fs/promises';import {join,resolve} from 'node:path';import assert from 'node:assert/strict';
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
 await w.webContents.executeJavaScript(`(async()=>{const s=await fetch('/api/presentation/workspace').then(r=>r.json());return fetch('/api/presentation/workspace',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({graphId:s.graphId,revision:s.revision,value:{...s.value,'atlas:graph-read-only':'true'}})}).then(r=>r.status);})()`);
 // Wait for disabled fixture enrichment to settle before lock can be enabled.
 for(let i=0;i<30;i++){const status=await w.webContents.executeJavaScript(`(async()=>{const s=await fetch('/api/presentation/workspace').then(r=>r.json());return fetch('/api/presentation/workspace',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({graphId:s.graphId,revision:s.revision,value:{...s.value,'atlas:graph-read-only':'true'}})}).then(r=>r.status);})()`);if(status===200)break;await delay(100);}
 assert.match((await send({action:'capabilities'})).error,/read-only/);
 const rejected=await w.webContents.executeJavaScript("fetch('/api/artifacts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'text',title:'blocked',text:'blocked'})}).then(r=>r.status)");assert.equal(rejected,423);
 console.log('PASS: native screenshot/custom capture and framed PDF upload, app artifact navigation, graph destination and backend read-only enforcement.');app.quit();
 }catch(e){console.error(e);app.exit(1);}});
