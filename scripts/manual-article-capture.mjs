// Explicit public-page capture check; separate profile and no Atlas library/backend.
import {app,BrowserWindow} from 'electron';import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {printableSnapshot} from '../modules/browser-capture/extension/capture.js';
const profile=await mkdtemp(join(tmpdir(),'atlas-public-capture-'));app.setPath('userData',profile);
app.whenReady().then(async()=>{app.dock?.hide();const w=new BrowserWindow({show:false,width:1200,height:1000,webPreferences:{sandbox:true,contextIsolation:true}});try{
 await w.loadURL('https://thinkingmachines.ai/blog/end-to-end-4-bit-training/');
 await w.webContents.executeJavaScript('document.fonts.ready.then(()=>true)');
 await writeFile('/private/tmp/atlas-source-figure.html',await w.webContents.executeJavaScript('document.querySelector("[data-nq-root]").closest("figure").outerHTML'));
 const snapshot=await w.webContents.executeJavaScript('('+printableSnapshot.toString()+')()');
 await writeFile('/private/tmp/atlas-snapshot.html',snapshot);
 await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<style>'+await readFile('modules/browser-capture/extension/print.css','utf8')+'</style><body></body>'));
 await w.webContents.executeJavaScript(await readFile('modules/browser-capture/extension/purify.min.js','utf8'));
 await w.webContents.executeJavaScript('window.chrome={runtime:{id:"fixture",onMessage:{addListener:fn=>{window.prepare=fn;}}}};void 0');
 await w.webContents.executeJavaScript(await readFile('modules/browser-capture/extension/print.js','utf8'));
 const result=await w.webContents.executeJavaScript('new Promise(resolve=>window.prepare('+JSON.stringify({type:'atlas:prepare-print',nonce:'',html:snapshot})+',{id:"fixture"},resolve))');if(result.error)throw Error(result.error);
 await writeFile('/private/tmp/atlas-thinkingmachines-fixed.pdf',await w.webContents.printToPDF({printBackground:true,preferCSSPageSize:true}));
 await w.webContents.executeJavaScript('document.querySelector("[data-nq-root]").scrollIntoView()');await writeFile('/private/tmp/atlas-quantizer-fixed.png',(await w.webContents.capturePage()).toPNG());
 console.log('Public article captured through snapshot + sanitizer + print preparation.');
 }catch(e){console.error(e);process.exitCode=1;}finally{w.destroy();await rm(profile,{recursive:true,force:true});app.exit(process.exitCode||0);}});
