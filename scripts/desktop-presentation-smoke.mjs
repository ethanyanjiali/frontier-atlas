import {checkDarkAppearance} from './dark-appearance-fixture.mjs';
// Real shell/preload/backend, disposable profile, disabled providers. Never user's Atlas window.
import {app,BrowserWindow,nativeTheme} from 'electron';
import assert from 'node:assert/strict';import {tmpdir} from 'node:os';import {resolve,join} from 'node:path';import {writeFile,readFile} from 'node:fs/promises';
process.argv.push('--atlas-debug','--atlas-source='+resolve('.'));
app.on('browser-window-created',(_,window)=>window.hide());
await import('../desktop/main.mjs');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.whenReady().then(async()=>{app.dock?.hide();let w;try{
 const deadline=Date.now()+25000;while(Date.now()<deadline){w=BrowserWindow.getAllWindows()[0];if(w?.webContents.getURL().startsWith('http://127.0.0.1:')&&!w.webContents.isLoading())break;await delay(100);}
 assert.ok(w?.webContents.getURL().startsWith('http://127.0.0.1:'));w.setMinimumSize(360,600);w.setSize(1440,1000);const run=code=>w.webContents.executeJavaScript(code).catch(error=>{throw Error(error.message+'\nFixture expression: '+code);});
 const errors=[];w.webContents.on('console-message',event=>{if(event.level==='error')errors.push({message:event.message,source:event.sourceId,line:event.lineNumber});});
 const wait=async expression=>{for(let i=0;i<120;i++){try{if(await run(expression))return;}catch{}await delay(30);}throw Error('Timed out: '+expression);};
 await wait('!!document.querySelector(".nav-appearance")');assert.equal((await run('atlasDesktop.developerStatus()')).debug,true);
 const graph=await run("fetch('/api/graph').then(r=>r.json())");const root=graph.nodes[0].id;
 // Seed only this debug graph through its public routes.
 for(const [branch,children] of [['Technology',['AI models','Infrastructure','Inference']],['People',['Research','Leadership','Careers']],['Writing',['Essays','Reading notes']],['Products',['Codeviz','Atlas']]]){
  const result=await run(`fetch('/api/nodes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({parent:${JSON.stringify(root)},title:${JSON.stringify(branch)}})}).then(r=>r.json())`);
  const node=result.nodes?.find(n=>n.title===branch)||result.node||result;
  assert.ok(node.id,JSON.stringify(result));
  for(const title of children)await run(`fetch('/api/nodes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({parent:${JSON.stringify(node.id)},title:${JSON.stringify(title)}})}).then(r=>r.json())`);
 }
 const reload=()=>new Promise(resolve=>{w.webContents.once('did-finish-load',resolve);w.reload();});
 await reload();await wait('!!document.querySelector(".nav-appearance") && !!document.querySelector("#territories polygon")');await delay(240);
 await run(`import('/portable-state.js').then(async({preferences,preferencesReady})=>{await preferencesReady;await preferences.setItem('atlas.workspace.node-codebase.'+${JSON.stringify(graph.nodes[0].uuid)},'/fixture/repo');document.dispatchEvent(new CustomEvent('atlas:codebase-changed'));})`);
 assert.equal(await run('document.querySelectorAll("#nodes .codebase-badge").length'),1,'Linked Tile receives a badge without reloading');
 const geometry=await run('[...document.querySelectorAll("#territories polygon")].map(p=>p.getAttribute("points"))');
 const checkSearchPosition=async()=>{const boxes=await run(`(()=>{const search=document.querySelector('#graph-search').getBoundingClientRect(),catalog=document.querySelector('.library-sidebar').getBoundingClientRect(),rail=document.querySelector('.graph-library-actions'),r=rail.getBoundingClientRect(),shell=document.querySelector('.graph-shell-rail').getBoundingClientRect(),panel=document.querySelector('.graph-panel').getBoundingClientRect();return {top:search.top,width:search.width,bottom:search.bottom,catalogTop:catalog.top,railBottom:r.bottom,rightGap:panel.right-shell.right,center:(shell.top+shell.bottom)/2,expectedCenter:(panel.top+panel.bottom)/2,overflow:rail.scrollWidth>rail.clientWidth};})()`);assert.ok(boxes.top<=20,'Search must occupy the top row');assert.ok(boxes.catalogTop>boxes.railBottom,'Graph chooser must sit below rail');assert.ok(boxes.rightGap<=17,'Rail sits at right edge');assert.ok(Math.abs(boxes.center-boxes.expectedCenter)<2,'Rail stays vertically centered');assert.equal(boxes.overflow,false,'Rail cannot scroll horizontally');if(w.getSize()[0]>1000)assert.ok(boxes.width>=300,'Search is wider on desktop');};
 await run(`(()=>{const badge=document.createElement('span');badge.className='workspace-inbox-badge';badge.textContent='99+';document.querySelector('#workspace-button').append(badge);})()`);
 await checkSearchPosition();
 assert.equal(await run('document.querySelector(".library-popover").hidden'),true);
 await run('document.querySelector(".library-trigger").click()');assert.equal(await run('document.querySelector(".library-popover").hidden'),false);
 await writeFile(join(tmpdir(),'atlas-refresh-graph-chooser.png'),(await w.webContents.capturePage()).toPNG());
 await run('document.querySelector(".library-sidebar [data-add]").click();document.querySelector("#new-graph-name").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');
 assert.equal(await run('document.querySelector(".library-sidebar form").hidden'),true);
 assert.equal(await run('document.querySelector(".library-popover").hidden'),false);
 await run('document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');
 assert.equal(await run('document.querySelector(".library-popover").hidden'),true);assert.equal(await run('document.activeElement.classList.contains("library-trigger")'),true);


 const colors=[];
 for(const mode of ['light','dark']){
  await run(`atlasDesktop.setAppearance('${mode}')`);await wait(`document.documentElement.dataset.appearance==='${mode}'`);await delay(220);
  colors.push(await run('({background:getComputedStyle(document.querySelector(".graph-panel")).backgroundColor,tile:getComputedStyle(document.querySelector("#territories polygon")).fill,text:getComputedStyle(document.body).color})'));
  assert.deepEqual(await run('[...document.querySelectorAll("#territories polygon")].map(p=>p.getAttribute("points"))'),geometry,'Changing appearance cannot move the map');
  await writeFile(join(tmpdir(),'atlas-refresh-graph-'+mode+'.png'),(await w.webContents.capturePage()).toPNG());
 }
 assert.notEqual(colors[0].background,colors[1].background);assert.notEqual(colors[0].tile,colors[1].tile);assert.notEqual(colors[1].tile,'rgb(0, 0, 0)','Terrain CSS must resolve in SVG');
 await run('document.querySelector("[data-graph-view=mind]").click()');await delay(150);
 assert.equal(await run(`(()=>{const boxes=[...document.querySelectorAll('#nodes>.node>rect')].map(el=>el.getBoundingClientRect());return boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top));})()`),false,'Rendered Graph cards must not overlap');
 assert.equal(await run('document.querySelectorAll("#nodes .codebase-badge").length'),1,'Linked Graph receives the same badge');
 await writeFile(join(tmpdir(),'atlas-refresh-mind-dark.png'),(await w.webContents.capturePage()).toPNG());
 await run('document.querySelector("[data-graph-view=tiles]").click()');await delay(100);
 assert.deepEqual(await run('[...document.querySelectorAll("#territories polygon")].map(p=>p.getAttribute("points"))'),geometry,'Graph spacing must not alter Tile geometry');
 await run('document.querySelector(".nav-expand").dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));document.querySelector(".nav-expand").click();document.querySelector(".nav-expand").focus()');
 assert.equal(await run('getComputedStyle(document.querySelector(".nav-expand")).outlineStyle'),'none');
 const labels=await run('[...document.querySelectorAll(".graph-library-actions>button")].map(b=>b.textContent.trim())');assert.ok(labels.includes('Settings'));assert.ok(labels.includes('Refresh'));assert.ok(labels.every(Boolean),'Every expanded control has a label');
 await writeFile(join(tmpdir(),'atlas-navigation-expanded.png'),(await w.webContents.capturePage()).toPNG());
 // Give the hidden test document keyboard focus without activating the user's desktop.
 w.webContents.debugger.attach();
 await w.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
 w.webContents.focus();w.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});w.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});await delay(100);await run('document.querySelector(".nav-expand").focus()');assert.notEqual(await run('getComputedStyle(document.querySelector(".nav-expand")).outlineStyle'),'none','Keyboard focus remains visible');
 assert.equal(await run('document.querySelector(".nav-expand").getAttribute("aria-expanded")'),'true');
 const mapTransform=await run('document.querySelector("#scene").getAttribute("transform")');
 await run('document.dispatchEvent(new CustomEvent("atlas:projects-open"))');await wait('document.querySelector(".projects-host iframe")?.contentDocument?.documentElement?.dataset.appearance==="dark"');
 const frame='document.querySelector(".projects-host iframe").contentDocument';
 // Scroll the real shell's full-window surfaces with a tile map underneath.
 const sceneDisplay='getComputedStyle(document.querySelector("#scene")).display';
 async function checkPane(doc,pane){
  await wait(`${doc}.querySelector('${pane}')?.clientHeight>0`);
  const result=await run(`(async()=>{const doc=${doc},el=doc.querySelector("${pane}"),filler=doc.createElement('style');
   filler.textContent='${pane}::after{content:"";display:block;height:4000px;min-height:4000px;flex:none}';doc.head.append(filler);
   el.scrollTop=800;await new Promise(resolve=>setTimeout(resolve,40));
   const moved=el.scrollTop>0;el.scrollTop=el.scrollHeight;
   const style=doc.defaultView.getComputedStyle(el);filler.remove();
   return [moved,style.overscrollBehaviorY,${sceneDisplay}];})()`);
  assert.deepEqual(result,[true,'none','none'],pane+' scrolls with map suspended');
 }
 async function checkHost(title,panes){
  const host=`document.querySelector('dialog[open][aria-label="${title}"]')`;
  const doc=host+'.querySelector("iframe").contentDocument';
  await wait(`${doc}?.readyState==="complete" && ${doc}.querySelector('${panes[0]}')`);
  assert.ok(await run(`getComputedStyle(${host},"::backdrop").backgroundColor===getComputedStyle(${host}).backgroundColor && getComputedStyle(${host}).backgroundColor!=="rgba(0, 0, 0, 0)"`));
  for(const pane of panes)await checkPane(doc,pane);
 }
 await checkHost('Projects',['article','aside']);
 await run(`atlasDesktop.setAppearance('light')`);await wait(`${frame}.documentElement.dataset.appearance==='light'`);
 assert.equal(await run(`${frame}.querySelector('h1').textContent`),'Projects');await run('document.querySelector(".projects-host").close()');
 assert.notEqual(await run('getComputedStyle(document.querySelector("#scene")).display'),'none');
 assert.equal(await run('document.querySelector("#scene").getAttribute("transform")'),mapTransform);
 await run('document.dispatchEvent(new CustomEvent("atlas:planning-open"))');
 await wait('document.querySelector("iframe[title=Planning]")?.contentDocument?.querySelector("#tasks .group")');
 await checkHost('Planning',['#priorities','#tasks','#context']);
 await run('document.querySelector("dialog[open][aria-label=Planning]").close()');
 assert.notEqual(await run(sceneDisplay),'none');
 await run('document.querySelector("#workspace-button").click()');
 await wait('document.querySelector("#recent-workspace [data-feed]").childNodes.length>0');
 await checkPane('document','#recent-workspace [data-feed]');
 await run('document.dispatchEvent(new CustomEvent("atlas:planning-open"))');
 await wait('document.querySelector("iframe[title=Planning]")?.contentDocument?.querySelector("#tasks .group")');
 await checkHost('Planning',['#tasks']);
 await run('document.querySelector("dialog[open][aria-label=Planning]").close()');
 assert.equal(await run(sceneDisplay),'none','Workspace still covers the map after Planning closes');
 await run('document.querySelector("[data-workspace-exit]").click()');
 await wait(`${sceneDisplay}!=="none"`);
 await run('document.querySelector("[aria-label=\\"Open Dashboard\\"]").click()');
 await checkHost('Dashboard',['.dashboard-content']);
 await run('document.querySelector("dialog[open][aria-label=Dashboard]").close()');
 assert.notEqual(await run(sceneDisplay),'none');
 assert.equal(await run('document.querySelector("#scene").getAttribute("transform")'),mapTransform);
 await reload();await wait('document.documentElement.dataset.appearance==="light" && !!document.querySelector(".nav-expand")');assert.equal(await run('document.querySelector(".nav-expand").getAttribute("aria-expanded")'),'true');
 await run('document.querySelector(".nav-expand").click()');
 for(const width of [900,500]){w.setSize(width,850);await delay(240);await checkSearchPosition();assert.ok(await run('document.documentElement.scrollWidth<=innerWidth'),'Shell must not overflow horizontally');await writeFile(join(tmpdir(),'atlas-refresh-compact-'+width+'.png'),(await w.webContents.capturePage()).toPNG());}
 w.setSize(1440,1000);await wait('innerWidth>1000 && !matchMedia("(max-width:700px)").matches');await delay(150);w.webContents.focus();
 const escape=async()=>{w.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});w.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});await delay(100);};
 await run('document.querySelector("#nodes .node:not([data-id=world])").dispatchEvent(new MouseEvent("click",{bubbles:true,detail:0}))');await wait('document.querySelector(".workspace").dataset.panel==="split"');
 await run('document.activeElement.blur()');await escape();await wait('document.querySelector(".workspace").dataset.panel==="graph"');await escape();assert.equal(await run('document.querySelector("#reset-highlight").disabled'),true,'Second Escape clears graph highlight');
 await run('document.querySelector(".nav-appearance").click()');await wait('document.querySelector(".ui-theme-menu").open');await escape();assert.equal(await run('document.querySelector(".ui-theme-menu").open'),false);assert.equal(await run('document.activeElement.classList.contains("nav-appearance")'),true);
 await run('document.querySelector("#artifact-store-button").click()');await wait('document.querySelector(".artifact-dialog").open');await escape();assert.equal(await run('document.querySelector(".artifact-dialog").open'),false,'Escape closes Artifact Store');
 await run('atlasDesktop.openSettings()').catch(()=>{});await wait('!!document.querySelector("[data-appearance-picker] button") && document.getElementById("provider").options.length>1 && document.getElementById("back-app").hidden===false');
 await run('document.getElementById("app-tab").click()');await wait('!document.getElementById("app-panel").hidden');await run('document.querySelector("[data-appearance-choice=dark]").click()');await wait('document.documentElement.dataset.appearance==="dark"');
 assert.equal(nativeTheme.themeSource,'dark');assert.equal(JSON.parse(await readFile(join(app.getPath('userData'),'settings.json'),'utf8')).appearance,'dark');
 await checkDarkAppearance(w,'settings');await delay(240);await writeFile(join(tmpdir(),'atlas-refresh-settings-dark.png'),(await w.webContents.capturePage()).toPNG());
 await run('document.querySelector("[data-appearance-choice=system]").click()');await wait('document.documentElement.dataset.appearance==="system"');assert.equal(nativeTheme.themeSource,'system');
 await run('document.getElementById("provider-tab").click()');
 assert.ok(await run(`(()=>{
  const mode=document.getElementById('memory-embedding'),remote=document.getElementById('embedding-remote');
  if(mode.value!=='local'||!remote.hidden)return false;
  mode.value='openai';mode.dispatchEvent(new Event('change'));
  document.getElementById('memory-search').scrollIntoView({block:'center'});
  return !remote.hidden&&document.getElementById('embedding-hint').textContent.includes('API charges')&&remote.scrollWidth<=remote.clientWidth+1;
 })()`));
 if(process.env.ATLAS_EMBEDDING_SCREENSHOT){await delay(300);await writeFile(process.env.ATLAS_EMBEDDING_SCREENSHOT,(await w.webContents.capturePage()).resize({width:1050}).toPNG());}
 await run('document.getElementById("provider").focus()');await escape();await wait('!!document.querySelector("#graph") && !!document.querySelector(".nav-appearance")');
 assert.deepEqual(errors,[],'Native theme/navigation must not leave detached-frame errors');console.log('PASS: full-window scroll isolation, nested Planning over Workspace, camera restoration, real shell theme persistence, Settings picker, embedded Projects synchronization, SVG shade resolution unchanged tile geometry, and native Escape for Settings, Appearance, Artifact Store, graph pane and selection.');app.quit();
 }catch(error){console.error(error);app.exit(1);}
});
