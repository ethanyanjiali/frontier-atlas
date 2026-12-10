import {app,BrowserWindow} from 'electron';import assert from 'node:assert/strict';import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
const dir=await mkdtemp(join(tmpdir(),'atlas-understanding-style-'));app.setPath('userData',dir);
app.on('window-all-closed',()=>{}); // Let the fixture report failures after cleanup.
app.whenReady().then(async()=>{app.dock?.hide();const w=new BrowserWindow({show:false,width:1080,height:740,webPreferences:{sandbox:true,contextIsolation:true}});try{
 const css=(await Promise.all(['dist/style.css','dist/recent-work/style.css','dist/discussions/style.css','dist/understanding/style.css'].map(f=>readFile(f,'utf8')))).join('\n');
 const prose='NVFP4 is NVIDIA’s 4-bit floating-point tensor format. Each element stores one sign bit, two exponent bits, and one mantissa bit. Two shared scales cover different numerical ranges across a tensor.';
 for(const figureClass of ['understanding-figure understanding-html-figure','chat-html-figure'])for(const host of ['details','workspace-fixture'])for(const mode of ['add','remove','approved']){
 const html='<meta charset="utf-8"><style>'+css+'</style><div class="'+host+'" style="position:static;width:auto;height:auto;padding:24px"><section class="understanding-view"><p class="understanding-proposal-summary">Remove two paragraphs · Awaiting approval</p><div class="understanding-body"><section class="understanding-change '+mode+'"><span class="change-sign">'+(mode==='add'?'+':mode==='remove'?'−':'')+'</span><div><h1>NVFP4</h1><p id="prose">'+prose+'</p><ul><li>Sign, exponent and mantissa</li></ul><figure class="'+figureClass+'"><figcaption>Visual explanation</figcaption><iframe title="Visual explanation" sandbox=""></iframe></figure></div></section></div></section></div>';
 await w.loadURL('data:text/html,'+encodeURIComponent(html));
 const style=await w.webContents.executeJavaScript('(()=>{const p=getComputedStyle(document.getElementById("prose"));return {size:p.fontSize,color:p.color,line:p.lineHeight,margin:p.marginTop}})()');assert.deepEqual(style,{size:'16px',color:'rgb(41, 67, 51)',line:'26.4px',margin:'0px'});
 const visual=await w.webContents.executeJavaScript('({caption:getComputedStyle(document.querySelector("figcaption")).display,border:getComputedStyle(document.querySelector("figure")).borderTopWidth,frame:getComputedStyle(document.querySelector("iframe")).borderTopWidth})');assert.deepEqual(visual,{caption:'none',border:'0px',frame:'0px'});
 if(host==='details'&&mode==='add')await writeFile('/private/tmp/atlas-understanding-type.png',(await w.webContents.capturePage()).toPNG());
 }
 console.log('PASS: Understanding prose retains readable typography in node/workspace and addition/removal/approved views.');
 }catch(e){console.error(e);process.exitCode=1;}finally{w.destroy();await rm(dir,{recursive:true,force:true});app.exit(process.exitCode||0);}});
