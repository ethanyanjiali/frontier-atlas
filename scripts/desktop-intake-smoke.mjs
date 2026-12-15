// Actual main/preload/backend, isolated temporary profile and no model calls.
import {app,BrowserWindow} from 'electron';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {join,resolve} from 'node:path';
process.argv.push('--atlas-debug','--atlas-source='+resolve('.'));app.on('browser-window-created',(_,w)=>w.hide());await import('../desktop/main.mjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{app.dock?.hide();try{
 let discovery,w;for(let i=0;i<200;i++){try{discovery=JSON.parse(await readFile(join(app.getPath('userData'),'local-intake/intake.json'),'utf8'));w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith('http:'));if(w&&!w.webContents.isLoading())break;}catch{}await delay(100);}
 assert.ok(discovery);assert.ok(w);const token=(await readFile(discovery.token_file,'utf8')).trim(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const health=await (await fetch(discovery.url+'/v1/health',{headers})).json();assert.ok(health.default_graph);assert.equal(health.graphs[0].readOnly,false);
 const input={filename:'conversation.md',title:'Example conversation',mimeType:'text/markdown',text:'# Example\n\nA **saved** conversation.',kind:'codeviz-conversation',source:{app:'codeviz',codeviz_url:'codeviz://open?source=%2Ftmp%2Fexample'},idempotencyKey:'b'.repeat(64)};
 const response=await fetch(discovery.url+'/v1/items',{method:'POST',headers,body:JSON.stringify(input)}),result=await response.json();assert.equal(response.status,201,JSON.stringify(result));
 const state=await w.webContents.executeJavaScript("fetch('/api/inbox').then(r=>r.json())");assert.equal(state.items[0].artifactId,result.id);assert.equal(state.items[0].status,'review');
 const saved=await w.webContents.executeJavaScript("fetch('/api/artifacts').then(r=>r.json())");assert.equal(saved.artifacts.length,0);
 await w.webContents.executeJavaScript('window.atlasDesktop.openSettings()').catch(error=>{if(!/disposed|destroyed/.test(error.message))throw error;});for(let i=0;i<100;i++){if(!w.webContents.isLoading()&&w.webContents.getURL().includes('index.html'))break;await delay(50);}
 await delay(300);await w.webContents.executeJavaScript("document.getElementById('integrations-tab').click()");await delay(100);assert.equal(await w.webContents.executeJavaScript("document.getElementById('local-intake-enabled').checked"),true);assert.match(await w.webContents.executeJavaScript("document.getElementById('local-intake-apps').textContent"),/Codeviz/);
 assert.equal(await w.webContents.executeJavaScript("document.querySelector('#integrations-panel #calibre-enabled').checked"),true);
 await w.webContents.executeJavaScript('window.atlasDesktop.configureIntake(false)');assert.equal((await fetch(discovery.url+'/v1/health',{headers})).status,403);
 console.log('Desktop intake passed: authenticated gateway → real backend → Inbox draft; settings controls; saved store untouched.');app.quit();
 }catch(error){console.error(error);app.exit(1);}});
