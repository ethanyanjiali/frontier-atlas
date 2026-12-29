// Actual Electron composition, temporary library only. No user's window or credentials.
import {app,BrowserWindow,dialog} from 'electron';import assert from 'node:assert/strict';import {resolve} from 'node:path';import {writeFile,mkdtemp,rm} from 'node:fs/promises';
const packaged=process.argv.includes('--packaged-fixture');process.argv.push('--atlas-debug',...(!packaged?['--atlas-source='+resolve('.')]:[]));
app.on('browser-window-created',(_,w)=>w.hide());
await import(packaged?resolve(process.env.ATLAS_DESKTOP_OUTPUT||'desktop-release','mac-arm64/Atlas.app/Contents/Resources/app.asar/desktop/main.mjs'):'../desktop/main.mjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function settled(w){for(let i=0;i<200;i++){if(w.webContents.getURL().startsWith('http://127.0.0.1:')&&!w.webContents.isLoading())return;await delay(50);}throw Error('Window failed to load');}
const js=(w,code)=>w.webContents.executeJavaScript(code);
const navigate=async(w,code)=>{await js(w,code).catch(e=>{if(!/destroyed|disposed/.test(e.message))throw e;});await settled(w);};
app.whenReady().then(async()=>{app.dock?.hide();try{
 while(!BrowserWindow.getAllWindows().length)await delay(20);const a=BrowserWindow.getAllWindows()[0];await settled(a);
 const original=await js(a,'window.atlasDesktop.graphs()'),originalOrigin=new URL(a.webContents.getURL()).origin;
 await js(a,'window.atlasDesktop.newWindow()');const b=BrowserWindow.getAllWindows().find(w=>w!==a);await settled(b);assert.equal(new URL(b.webContents.getURL()).origin,originalOrigin);
 await navigate(b,"window.atlasDesktop.createGraph('Golf')");const golf=await js(b,'window.atlasDesktop.graphs()');assert.notEqual(golf.currentGraphId,original.currentGraphId);assert.equal(new URL(a.webContents.getURL()).origin,originalOrigin);assert.equal((await js(a,"fetch('/api/graph').then(r=>r.json())")).nodes[0].title,'Atlas Debug');assert.equal((await js(b,"fetch('/api/graph').then(r=>r.json())")).nodes[0].title,'Golf');
 assert.equal((await js(a,'window.atlasDesktop.graphs()')).currentGraphId,original.currentGraphId);
 // A window cannot borrow another graph's authenticated transport.
 const cross=await js(a,`fetch(${JSON.stringify(new URL(b.webContents.getURL()).origin+'/api/graph')}).then(r=>r.status).catch(()=>0)`);assert.notEqual(cross,200);
 const created=await js(b,"fetch('/api/artifacts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'text',title:'Golf note',text:'Practice putting',autoTitle:false,autoSummary:false})}).then(r=>r.json())");assert.ok(created.artifact?.id);
 assert.equal((await js(b,"fetch('/api/artifacts').then(r=>r.json())")).artifacts.length,1);assert.equal((await js(a,"fetch('/api/artifacts').then(r=>r.json())")).artifacts.length,0);
 assert.equal(await js(a,`fetch('/api/artifacts/${created.artifact.id}').then(r=>r.status)`),404);
 const golfOrigin=new URL(b.webContents.getURL()).origin;
 await navigate(b,`window.atlasDesktop.switchGraph(${JSON.stringify(original.currentGraphId)})`);assert.equal(new URL(b.webContents.getURL()).origin,originalOrigin);
 await navigate(b,`window.atlasDesktop.switchGraph(${JSON.stringify(golf.currentGraphId)})`);assert.equal(new URL(b.webContents.getURL()).origin,golfOrigin);
 await delay(500);assert.equal(await js(b,"document.querySelectorAll('.library-sidebar nav button').length"),2);
 const viewport=await js(b,"({width:document.querySelector('#graph').getBoundingClientRect().width,window:innerWidth})");assert.equal(viewport.width,viewport.window,'dock must not reduce canvas width');
 const savedLayout=await js(b,"fetch('/api/presentation/tiles').then(r=>r.json())");b.setSize(1100,800);await delay(500);const resizedLayout=await js(b,"fetch('/api/presentation/tiles').then(r=>r.json())");assert.deepEqual(resizedLayout.value.cache,savedLayout.value.cache,'resize preserves tile placements');assert.equal(resizedLayout.value.camera.scale,savedLayout.value.camera.scale,'resize preserves zoom');b.setSize(1440,950);await delay(300);
 await js(b,"document.querySelector('[data-rotate-map=\"30\"]').click()");await delay(400);
 const rotatedState=await js(b,"fetch('/api/presentation/tiles').then(r=>r.json())");assert.equal(rotatedState.value.camera.rotation,30);assert.deepEqual(rotatedState.value.cache,savedLayout.value.cache);
 assert.equal(await js(b,"document.querySelector('.map-terrain').getAttribute('transform')"),'rotate(30)');
 assert.ok(!(await js(b,"document.querySelector('.map-city').getAttribute('transform')")).includes('rotate'),'city text stays upright');
 await js(b,"document.querySelector('[data-graph-view=mind]').click()");assert.equal(await js(b,"document.querySelector('[data-rotate-map]').hidden"),true);
 await js(b,"document.querySelector('[data-graph-view=tiles]').click()");assert.equal(await js(b,"document.querySelector('.map-terrain').getAttribute('transform')"),'rotate(30)');
 await writeFile('/private/tmp/atlas-graphs-sidebar.png',(await b.webContents.capturePage()).toPNG());
 await js(b,"document.dispatchEvent(new CustomEvent('atlas:node-open',{detail:{id:'world'}}));document.dispatchEvent(new CustomEvent('atlas:node-view',{detail:{view:'understanding'}}))");await delay(350);
 assert.equal(await js(b,"!!document.querySelector('#node-understanding [data-discuss-understanding]')"),true);
 assert.equal(await js(b,"!!document.querySelector('#node-understanding form, #node-understanding .revision-settings')"),false,'no separate revision agent UI');
 await writeFile('/private/tmp/atlas-understanding-discussion.png',(await b.webContents.capturePage()).toPNG());
 // Queue switching must preserve the right pane; exact thread selection must bypass last-used history.
 const queueThreads=await js(b,`(async()=>{const result=[];for(const title of ['Putting questions','Swing follow-up']){const t=await fetch('/api/discussions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:{type:'node',id:'world'},title})}).then(r=>r.json());await fetch('/api/discussions/'+t.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({composer:'Saved question'})});result.push(t.id);}return result;})()`);
 await js(b,"document.querySelector('#workspace-button').click()");await delay(450);
 const queueUrl=await js(b,'location.search');
 await js(b,"document.querySelector('[data-queue=discussions]').click()");await delay(100);
 assert.equal(await js(b,"document.querySelectorAll('[data-discussion]').length"),2);
 assert.equal(await js(b,"new URLSearchParams(location.search).get('thread')"),new URLSearchParams(queueUrl).get('thread'));
 await js(b,`document.querySelector('[data-discussion="${queueThreads[0]}"]').click()`);await delay(350);
 assert.equal(await js(b,"new URLSearchParams(location.search).get('thread')"),queueThreads[0]);
 await writeFile('/private/tmp/atlas-workspace-queues.png',(await b.webContents.capturePage()).toPNG());
 await js(b,"document.querySelector('[data-workspace-exit]').click()");await delay(200);
 await js(b,"document.querySelector('#graph-lock').click()");await delay(400);
 assert.equal(await js(b,"document.body.classList.contains('graph-locked')"),true);
 const lockedGraph=await js(b,"fetch('/api/graph').then(r=>r.json())");
 await js(b,"document.querySelector('#relayout').click();document.querySelector('[data-graph-undo]').click();document.querySelector('#rename').click()");
 assert.equal(await js(b,"document.querySelector('#node-editor').hidden"),true);
 assert.deepEqual(await js(b,"fetch('/api/graph').then(r=>r.json())"),lockedGraph);
 assert.equal(await js(a,"document.body.classList.contains('graph-locked')"),false,'lock is graph-specific');
 await navigate(b,'window.atlasDesktop.refresh()');await delay(300);assert.equal(await js(b,"document.querySelector('#graph-lock').getAttribute('aria-pressed')"),'true','lock survives reopening');assert.equal((await js(b,'window.atlasDesktop.graphs()')).currentGraphId,golf.currentGraphId);assert.equal(new URL(a.webContents.getURL()).origin,originalOrigin);
 await js(b,'window.atlasDesktop.openSettings()').catch(()=>{});while(b.webContents.isLoading())await delay(20);assert.equal((await js(b,'window.atlasDesktop.settings()')).appRunning,true);assert.equal(a.webContents.getURL(),originalOrigin+'/');
 assert.equal(await js(b,"!!document.querySelector('#new-window') && !document.querySelector('#debug-window')"),true);
 // Native transfer bridge uses test-owned dialogs and a temporary destination only.
 const transferRoot=await mkdtemp('/private/tmp/atlas-transfer-smoke-');
 const savedDialogs={save:dialog.showSaveDialog,open:dialog.showOpenDialog,message:dialog.showMessageBox};
 try{
  const settings=await js(b,'window.atlasDesktop.settings()');assert.equal(settings.graphCatalog.graphs.length,2);
  await js(b,"document.querySelector('#library-tab').click()");
  assert.equal(await js(b,"document.querySelectorAll('#export-graph-list input:checked').length"),2);
  dialog.showSaveDialog=async()=>({canceled:false,filePath:transferRoot+'/transfer.atlas-library'});
  const exported=await js(b,`window.atlasDesktop.exportLibrary([${JSON.stringify(golf.currentGraphId)}])`);assert.equal(exported.graphs,1);
  dialog.showMessageBox=async()=>({response:1});let pick=0;
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[pick++===0?transferRoot+'/transfer.atlas-library':transferRoot]});
  const imported=await js(b,'window.atlasDesktop.importLibrary()');assert.equal(imported.graphs[0].id,golf.currentGraphId);assert.notEqual(imported.location.path,settings.library.path);
  // Repeat the archive into the current library without replacing the other graph or its window.
  let confirmStep=0;dialog.showMessageBox=async()=>({response:confirmStep++===0?2:1});
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[transferRoot+'/transfer.atlas-library']});
  const updated=await js(b,'window.atlasDesktop.importLibrary()');assert.equal(updated.mode,'update');assert.equal(updated.updated,1);assert.ok(updated.backup);
  assert.equal(new URL(a.webContents.getURL()).origin,originalOrigin,'other graph window is unaffected');
  assert.equal((await js(b,'window.atlasDesktop.settings()')).graphCatalog.graphs.length,2);
  dialog.showMessageBox=async()=>({response:0});assert.deepEqual(await js(b,'window.atlasDesktop.requestRestart()'),{restarted:false});
  await writeFile('/private/tmp/atlas-library-transfer-settings.png',(await b.webContents.capturePage()).toPNG());
  // A project can move independently without bringing its linked context.
  await navigate(b,'window.atlasDesktop.returnToApp()');await delay(250);
  if(await js(b,"document.body.classList.contains('graph-locked')")){
   await js(b,"document.querySelector('#graph-lock').click()");await delay(400);
  }
  const project=await js(a,"fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Project move fixture'})}).then(r=>r.json())");
  assert.ok(project.id,JSON.stringify(project));
  await js(b,'window.atlasDesktop.openSettings()').catch(()=>{});
  while(b.webContents.isLoading())await delay(20);
  await js(b,"document.querySelector('#library-tab').click()");
  assert.equal(await js(b,"document.querySelector('#graph-move').hidden"),false);
  dialog.showMessageBox=async()=>({response:1});
  const request={kind:'project',source:original.currentGraphId,destination:golf.currentGraphId,projectId:project.id};
  const move=options=>js(b,'window.atlasDesktop.moveGraphItems('+JSON.stringify({...request,...options})+')');
  await js(b,"document.querySelector('[data-transfer=items]').onclick()");
  assert.equal(await js(b,"document.querySelector('#move-panel').hidden"),false);
  assert.equal(await js(b,"document.querySelectorAll('#move-selection details').length"),2);
  await js(b,"document.querySelector('[data-transfer=project]').onclick()");
  await js(b,`(async()=>{
   const source=document.querySelector('#move-source');
   source.value=${JSON.stringify(request.source)};
   await source.onchange();
   document.querySelector('#move-selection select').value=${JSON.stringify(project.id)};
   await document.querySelector('#move-review').onclick();
  })()`);
  assert.equal(await js(b,"document.querySelector('#move-target').value"),request.destination);
  assert.match(await js(b,"document.querySelector('#move-preview').textContent"),/Project move fixture/);
  assert.equal(await js(b,"document.querySelector('#move-confirm').hidden"),false);
  await js(b,"document.querySelector('#move-confirm').onclick()");
  assert.match(await js(b,"document.querySelector('#move-preview').textContent"),/Backup saved in/);
  assert.ok((await move({action:'list',source:golf.currentGraphId})).projects.some(p=>p.id===project.id));
  assert.ok(!(await move({action:'list'})).projects.some(p=>p.id===project.id));
  console.log('PASS: Settings project transfer, both windows and independent source/destination records.');
 }finally{dialog.showSaveDialog=savedDialogs.save;dialog.showOpenDialog=savedDialogs.open;dialog.showMessageBox=savedDialogs.message;await rm(transferRoot,{recursive:true,force:true});}
 a.close();await delay(100);assert.equal(a.isDestroyed(),true);assert.equal(b.isDestroyed(),false);assert.equal((await js(b,'window.atlasDesktop.settings()')).appRunning,true);
 app.on('will-quit',()=>console.log('PASS: orderly shutdown after closing a sibling window and repeated quit requests.'));
 console.log('PASS: independent graph windows, queue navigation, export/import/update, backup, restart cancellation and settings.');let relaunches=0;app.relaunch=()=>{relaunches++;};dialog.showMessageBox=async()=>({response:1});app.on('will-quit',()=>{assert.equal(relaunches,1);console.log('PASS: confirmed restart schedules exactly one relaunch after orderly shutdown.');});void js(b,'window.atlasDesktop.requestRestart()').catch(()=>{});
 }catch(error){console.error(error);app.exit(1);}});
