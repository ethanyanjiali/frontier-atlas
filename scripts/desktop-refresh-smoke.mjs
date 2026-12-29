// Proves live source refresh with a copied checkout and temporary library only.
import {connect} from 'node:net';import {once} from 'node:events';
import {app,BrowserWindow} from 'electron';import assert from 'node:assert/strict';
import {mkdtemp,realpath,cp,symlink,readFile,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';
const root=await mkdtemp(join(tmpdir(),'atlas-refresh-source-'));
for(const name of ['desktop','modules','lib','dist','package.json','server.mjs','store.mjs','seed.mjs'])await cp(resolve(name),join(root,name),{recursive:true,filter:p=>!p.includes('/dist/server')&&!p.endsWith('.test.mjs')});
await symlink(resolve('node_modules'),join(root,'node_modules'),'dir');
// Inspect the initial layout just before the shell restores the user's rail setting.
const shell=join(root,'dist/shell-controls.js');
await writeFile(shell,"window.fixtureRailHidden=document.querySelector('.graph-shell-rail').getClientRects().length===0;\n"+await readFile(shell,'utf8'));
const index=join(root,'dist/index.html'),original=await readFile(index,'utf8');await writeFile(index,original.replace('</head>','<meta name="refresh-fixture" content="before"></head>'));
process.argv.push('--atlas-debug','--atlas-source='+root);app.on('browser-window-created',(_,w)=>w.hide());await import('../desktop/main.mjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));const js=(w,s)=>w.webContents.executeJavaScript(s);
app.whenReady().then(async()=>{app.dock?.hide();try{
 let w;for(let i=0;i<300;i++){w=BrowserWindow.getAllWindows()[0];if(w?.webContents.getURL().startsWith('http:')&&!w.webContents.isLoading())break;await delay(50);}
 assert.equal(await js(w,"document.querySelector('[name=refresh-fixture]').content"),'before');
 const graph=await js(w,"fetch('/api/graph').then(r=>r.json())"),route='/node/'+graph.nodes[0].uuid;
 await w.loadURL(new URL(route,w.webContents.getURL()).href);await delay(200);
 await writeFile(index,original.replace('</head>','<meta name="refresh-fixture" content="after"></head>'));
 const apiFile=join(root,'dist/artifacts/api.js'),beforeApi=await readFile(apiFile,'utf8');await writeFile(apiFile,beforeApi+'\n// refreshed API fixture\n');
 await w.loadURL(new URL(route,w.webContents.getURL()).href);await delay(200);
 assert.equal(await js(w,"document.querySelector('[name=refresh-fixture]').content"),'before','Page reload must not mix a new UI with the old backend');
 assert.equal(await js(w,"fetch('/artifacts/api.js').then(r=>r.text())"),beforeApi,'Lazy imports must also remain at the running backend revision');
 // Simulate Chromium opening a spare connection to the old graph. This
 // used to leave Settings save and Refresh waiting for backend shutdown.
 const spare=connect(Number(new URL(w.webContents.getURL()).port),'127.0.0.1');
 await once(spare,'connect');
 const loaded=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('Refresh did not reload the fixture')),15000);
  w.webContents.once('did-finish-load',()=>{clearTimeout(timeout);resolve();});
 });
 assert.equal(await js(w,`(()=>{
  const button=document.querySelector('.desktop-refresh');
  button.click();
  return button.disabled&&button.getAttribute('aria-busy')==='true'&&!!document.querySelector('.desktop-refresh-notice[role=status]')?.textContent;
 })()`),true);
 await loaded;
 assert.ok(spare.destroyed,'Refresh must retire the unused socket');
 assert.equal(await js(w,'window.fixtureRailHidden'),true,'The unfinished rail must not paint');
 assert.ok(await js(w,`['workspace-button','artifact-store-button'].every(id=>{
  const b=document.getElementById(id),icon=b.querySelector('svg');
  return b.offsetWidth===40&&icon.getBoundingClientRect().width===20&&getComputedStyle(icon).fill==='none';
 })`),'Reload shows the styled navigation rail');
 const reloaded=new Promise(resolve=>w.webContents.once('did-finish-load',resolve));
 w.webContents.reload();
 await reloaded;
 assert.equal(await js(w,`window.fixtureRailHidden&&document.getElementById('workspace-button').offsetWidth===40&&!document.querySelector('.desktop-refresh-notice')`),true,'Cmd+R restores the rail without announcing another backend refresh');
 assert.equal(new URL(w.webContents.getURL()).pathname,route);assert.equal(await js(w,"document.querySelector('[name=refresh-fixture]').content"),'after');
 assert.match(await js(w,"fetch('/artifacts/api.js').then(r=>r.text())"),/refreshed API fixture/);
 // Use the real composition root, HTTP routes and saved Projects store after Refresh.
 const picked=await js(w,`(async()=>{const created=await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Software codebase visualizer',objective:'Explain open-source architecture'})}).then(r=>r.json());const found=[];for(const q of ['Software codebase visualizer','codeviz'])found.push(await fetch('/api/planning/sources?q='+encodeURIComponent(q)).then(r=>r.json()));return {id:created.id,found};})()`);
 for(const result of picked.found)assert.ok(result.sources.some(s=>s.type==='project'&&s.id===picked.id),'Refreshed Planning must discover the saved Project through the real server');
 const removed=await js(w,`(async()=>{const {createArtifactApi}=await import('/artifacts/api.js'),api=createArtifactApi();const item=await api.create({mode:'text',title:'Deletion fixture',text:'Original',autoSummary:false});const extra=await api.supplement(item.id,new File(['Supplement'], 'extra.txt',{type:'text/plain'}));const updated=await api.removeSupplement(item.id,extra.source.attachments[0].key);return {id:updated.id,attachments:updated.source.attachments,original:await (await fetch(api.content(item.id))).text()};})()`);
 assert.deepEqual(removed.attachments,[]);assert.equal(removed.original,'Original','Fresh desktop API must delete only the supplement');
 // Regression: valid graph/API data is not enough; a restored camera must show nodes.
 await w.loadURL(new URL('/',w.webContents.getURL()).href);await delay(350);
 const beforeCamera=await js(w,"fetch('/api/presentation/tiles').then(r=>r.json())");
 const offscreen={...beforeCamera.value,camera:{scale:.1,pan:{x:2458,y:1245},overviewScale:.28,rotation:120}};
 assert.equal(await js(w,`fetch('/api/presentation/tiles',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify({graphId:beforeCamera.graphId,revision:beforeCamera.revision,value:offscreen})})}).then(r=>r.status)`),200);
 await js(w,'window.atlasDesktop.refresh()').catch(e=>{if(!/destroyed|disposed/.test(e.message))throw e;});await delay(500);
 assert.ok(await js(w,`[...document.querySelectorAll('#nodes .node')].some(node=>{const n=node.getBoundingClientRect(),v=document.querySelector('#graph').getBoundingClientRect();return n.width>0&&n.height>0&&n.right>v.left&&n.left<v.right&&n.bottom>v.top&&n.top<v.bottom;})`),'Refresh must render a visible node after restoring an offscreen camera');
 const recovered=await js(w,"fetch('/api/presentation/tiles').then(r=>r.json())");
 assert.deepEqual(recovered.value.cache,offscreen.cache,'Camera recovery must preserve tile placement');
 assert.deepEqual(recovered.value.history,offscreen.history,'Camera recovery must preserve Undo history');
 assert.equal(recovered.value.camera.rotation,120,'Camera recovery must preserve rotation');
 assert.deepEqual((await js(w,"fetch('/api/graph').then(r=>r.json())")).nodes,graph.nodes,'Camera recovery must not change graph data');
 // Fit includes the entire rotated territory; manual zoom can go well beyond it.
 await js(w,"document.querySelector('#fit').click()");
 const fitScale=await js(w,"Number(document.querySelector('#scene').getAttribute('transform').match(/scale\\(([^)]+)\\)/)[1])");
 assert.ok(await js(w,`(()=>{const t=document.querySelector('.map-terrain').getBoundingClientRect(),v=document.querySelector('#graph').getBoundingClientRect();return t.left>=v.left-1&&t.right<=v.right+1&&t.top>=v.top-1&&t.bottom<=v.bottom+1;})()`),'Fit must contain all rotated territories');
 await js(w,"for(let i=0;i<20;i++)document.querySelector('#zoom-out').click()");
 const zoomedOut=await js(w,"Number(document.querySelector('#scene').getAttribute('transform').match(/scale\\(([^)]+)\\)/)[1])");
 assert.ok(zoomedOut<fitScale*.15,'Zoom-out must not stop at the old 35% overview limit');
 await js(w,"document.querySelector('#fit').click()");
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1')await writeFile(join(tmpdir(),'atlas-tile-fit.png'),(await w.webContents.capturePage()).toPNG());
 const status=await js(w,'window.atlasDesktop.developerStatus()');assert.equal(status.sourceRoot,await realpath(root));assert.ok(status.refreshedAt);assert.equal(status.restartRequired,false);
 await writeFile(join(root,'desktop/preload.cjs'),(await readFile(join(root,'desktop/preload.cjs'),'utf8'))+'\n// fixture shell change\n');assert.equal((await js(w,'window.atlasDesktop.developerStatus()')).shellAction,'rebuild');
 const settingsHtml=join(root,'desktop/ui/index.html');await writeFile(settingsHtml,(await readFile(settingsHtml,'utf8')).replace('</head>','<meta name="settings-fixture" content="source-settings"></head>'));
 await js(w,'window.atlasDesktop.openSettings()').catch(e=>{if(!/destroyed|disposed/.test(e.message))throw e;});await delay(350);
 assert.equal(await js(w,"document.querySelector('[name=settings-fixture]').content"),'source-settings');
 assert.equal(await js(w,"document.getElementById('phone-sharing-settings').hidden"),false);
 await js(w,'window.atlasDesktop.settings()');
 await js(w,"document.getElementById('app-tab').click()");await delay(100);
 assert.equal((await js(w,'window.atlasDesktop.updateStatus()')).phase,'disabled');
 assert.equal((await js(w,'window.atlasDesktop.updateStatus()')).currentVersion,JSON.parse(await readFile(join(root,'package.json'),'utf8')).version);
 assert.equal((await js(w,'window.atlasDesktop.checkUpdates()')).phase,'disabled');
 assert.equal(await js(w,"document.getElementById('update-check').disabled"),true);
 assert.match(await js(w,"document.getElementById('update-status').textContent"),/developer mode/);
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1')await writeFile(join(tmpdir(),'atlas-updates-settings.png'),(await w.webContents.capturePage()).toPNG());
 // Trusted selected-source page retains restricted Settings IPC.
 await js(w,"document.getElementById('back-app').click()");await delay(250);
 const visual='<style>.layers{display:grid;gap:14px}article{background:#e6efdf;padding:18px;border-radius:12px}h2{color:#355a43}</style><section class="layers"><h2>Inference pipeline</h2><article>Request → Batch scheduler</article><article>GPU execution <pre>launch(kernel, stream);</pre></article><article>Token stream → Client</article></section><script>window.executed=true</script>';
 const markdown='```atlas-html\n'+visual+'\n```';
 await js(w,`import('/discussions/message-view.js').then(({messageHtml})=>{const el=document.createElement('div');el.id='visual-fixture';el.style='position:fixed;right:20px;top:20px;width:600px;background:white;z-index:100';el.innerHTML=messageHtml(${JSON.stringify(markdown)});document.body.append(el);})`);await delay(300);
 const frame=w.webContents.mainFrame.frames.find(f=>f.url==='about:srcdoc');assert.ok(frame);// The trusted resize script runs under a nonce. The fixture script must stay blocked.
 assert.equal(await js(w,"document.querySelector('#visual-fixture iframe').getAttribute('sandbox')"),'allow-scripts');
 assert.equal(await frame.executeJavaScript("document.body.textContent.includes('Batch scheduler')"),true);
 assert.equal(await frame.executeJavaScript('typeof window.executed'),'undefined');assert.equal(await js(w,"document.querySelector('#visual-fixture iframe').contentDocument"),null);assert.equal(await js(w,'window.executed'),undefined);
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1')await writeFile(join(tmpdir(),'atlas-chat-html.png'),(await w.webContents.capturePage()).toPNG());
 console.log('PASS: page reload keeps UI/backend paired; Refresh loads new UI/API and deletes only the supplement; node URL/camera/data preserved, shell edits detected, HTML sandbox isolated.');
 app.once('will-quit',()=>void rm(root,{recursive:true,force:true}));app.quit();
 }catch(e){console.error(e);app.exit(1);}});
