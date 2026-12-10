// Chromium-only fixture, no real browser profile, network or library.
import {app,BrowserWindow,ipcMain} from 'electron';import {mkdtemp,rm,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import assert from 'node:assert/strict';import sharp from 'sharp';
import {decodeScreenshot,scrollSurface,stitchPlan,scrollingScreenshot} from '../modules/browser-capture/extension/scroll-capture.js';
app.on('window-all-closed',()=>{});
const profile=await mkdtemp(join(tmpdir(),'atlas-scroll-'));app.setPath('userData',profile);
const watchdog=setTimeout(()=>{console.error('Scrolling fixture timed out');app.exit(1);},25000);
app.whenReady().then(async()=>{app.dock?.hide();const w=new BrowserWindow({show:true,width:1000,height:800,webPreferences:{nodeIntegration:true,contextIsolation:false,backgroundThrottling:false}});
let failed=false;
try{
 await w.loadURL('data:text/html,'+encodeURIComponent('<meta http-equiv="Content-Security-Policy" content="connect-src https: http:"><style>body{margin:0}#pane{position:absolute;left:100px;top:80px;width:800px;height:600px;overflow:auto}.band{height:700px}.a{background:#ff0000}.b{background:#00ff00}.c{background:#0000ff}</style><div id="pane"><div class="band a"></div><div class="band b"></div><div class="band c"></div></div>'));
 let shot=0;ipcMain.handle('fixture-shot',async()=>{const image=await w.webContents.capturePage();await writeFile('/private/tmp/atlas-scroll-frame-'+(shot++)+'.png',image.toPNG());return image.toDataURL();});
 const result=await w.webContents.executeJavaScript(`(async()=>{const crypto=require('node:crypto');const decodeScreenshot=${decodeScreenshot.toString()},scrollSurface=${scrollSurface.toString()},stitchPlan=${stitchPlan.toString()},scrollingScreenshot=${scrollingScreenshot.toString()};document.querySelector('#pane').scrollTop=123;const tab={id:1,windowId:1,url:'https://fixture.test',active:true};const chrome={tabs:{get:async()=>tab,captureVisibleTab:()=>require('electron').ipcRenderer.invoke('fixture-shot')},scripting:{executeScript:async({func,args})=>[{result:func(...args)}]}};const result=await scrollingScreenshot(chrome,tab);return {...result,width:document.querySelector('#pane').clientWidth,scale:Math.min(devicePixelRatio,2),restored:document.querySelector('#pane').scrollTop};})()`);
 await writeFile('/private/tmp/atlas-scroll-capture.png',Buffer.from(result.data,'base64'));assert.equal(result.restored,123);const bytes=Buffer.from(result.data,'base64'),meta=await sharp(bytes).metadata();assert.equal(meta.width,Math.ceil(result.width*result.scale));assert.equal(meta.height,2100*result.scale);
 for(const [top,expected] of [[100,[255,0,0]],[800,[0,255,0]],[1800,[0,0,255]]]){const pixel=await sharp(bytes).extract({left:300,top:top*result.scale,width:1,height:1}).removeAlpha().raw().toBuffer();assert.ok([...pixel].every((v,i)=>Math.abs(v-expected[i])<=4));}
 await writeFile('/private/tmp/atlas-scroll-capture.png',bytes);console.log('PASS: Chromium nested-pane scrolling, actual stitched PNG pixels/dimensions and original scroll restoration.');
}catch(e){console.error(e);failed=true;}finally{clearTimeout(watchdog);w.destroy();await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100});app.exit(failed?1:0);}

});
