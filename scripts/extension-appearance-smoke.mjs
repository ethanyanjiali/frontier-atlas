// Visual fixture only: real packaged HTML/CSS/assets, no Chrome API or network.
import {app,BrowserWindow} from 'electron';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const dir=await mkdtemp(join(tmpdir(),'atlas-extension-style-'));app.setPath('userData',join(dir,'profile'));
app.whenReady().then(async()=>{app.dock?.hide();let w;try{
 w=new BrowserWindow({show:false,width:900,height:1000,webPreferences:{contextIsolation:true}});
 w.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>cb({cancel:true}));
 for(const page of ['custom','error','updates']){
  const html=(await readFile(`modules/browser-capture/extension/${page}.html`,'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'').replace('<head>','<head><base href="'+pathToFileURL(resolve('modules/browser-capture/extension')+'/').href+'">');
  const path=join(dir,page+'.html');await writeFile(path,html);await w.loadFile(path);
  if(page==='error')await w.webContents.executeJavaScript('document.querySelector("#error").textContent="This page needs a signed-in browser session. Return to the page and retry capture."');
  for(const mode of ['light','dark']){
   await w.webContents.executeJavaScript(`document.documentElement.dataset.appearance='${mode}';new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
   await new Promise(resolve=>setTimeout(resolve,220));
   const state=await w.webContents.executeJavaScript('({overflow:document.documentElement.scrollWidth>innerWidth,icon:document.querySelector(".capture-heading img").naturalWidth,background:getComputedStyle(document.documentElement).backgroundColor})');
   assert.equal(state.overflow,false);assert.ok(state.icon>0);if(mode==='dark')assert.notEqual(state.background,'rgb(255, 255, 255)');
   await writeFile(`/private/tmp/atlas-extension-${page}-${mode}.png`,(await w.webContents.capturePage()).toPNG());
  }
 }
 console.log('PASS: extension capture/error/update pages render with shared icons and light/dark themes, without horizontal overflow or network.');
 }catch(error){console.error(error);process.exitCode=1;}finally{w?.destroy();await rm(dir,{recursive:true,force:true});app.exit(process.exitCode||0);}});
