// Isolated HTML sizing and sandbox fixture. No library or provider access.
import {app,BrowserWindow} from 'electron';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {htmlFigure} from '../dist/html-visual.js';
const dir=await mkdtemp(join(tmpdir(),'atlas-figure-size-'));app.setPath('userData',dir);
app.whenReady().then(async()=>{app.dock?.hide();let window;
try{
 window=new BrowserWindow({show:false,width:1000,height:600,webPreferences:{sandbox:true}});
 const markup=htmlFigure({title:'Tall diagram',height:560,autoHeight:true,html:'<style>.diagram{height:1800px;overflow:auto}@media(max-width:600px){.diagram{padding-bottom:500px}}</style><div class="diagram">'+('<p>Diagram stage</p>'.repeat(60))+'</div><script>parent.postMessage({type:"escape-attempt"},"*")</script>'});
 // Install the production handler into the fixture renderer through its exported function.
 const {installFigureSizing}=await import('../dist/html-visual.js');
 await window.loadURL('data:text/html,'+encodeURIComponent('<!doctype html><style>iframe{width:100%;border:0}</style><body>'+markup+'</body>'));
 const js=code=>window.webContents.executeJavaScript(code);
 await js(`window.escapeAttempt=false;window.addEventListener('message',e=>{if(e.data?.type==='escape-attempt')window.escapeAttempt=true});const sizingInstalled=Symbol.for('atlas.htmlFigure.sizing');(${installFigureSizing.toString()})(window);document.querySelector('iframe').srcdoc=document.querySelector('iframe').srcdoc;`);
 async function wait(expr){for(let i=0;i<100;i++){if(await js(expr))return;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out: '+expr);}
 await wait("parseFloat(document.querySelector('iframe').style.height)>2000");
 const wide=await js("parseFloat(document.querySelector('iframe').style.height)");window.setSize(480,600);
 await wait(`parseFloat(document.querySelector('iframe').style.height)>${wide+400}`);
 window.setSize(1000,600);await wait(`Math.abs(parseFloat(document.querySelector('iframe').style.height)-${wide})<4`);
 assert.equal(await js('window.escapeAttempt'),false);
 await js("window.postMessage({type:'atlas-figure-height',height:99999},'*')");await new Promise(r=>setTimeout(r,100));
 assert.ok(await js("parseFloat(document.querySelector('iframe').style.height)<99999"));
 console.log('PASS: tall diagrams expand, resize and shrink; generated scripts and foreign resize messages stay blocked.');
}catch(error){console.error(error);process.exitCode=1;}finally{window?.destroy();await rm(dir,{recursive:true,force:true});app.exit(process.exitCode||0);}

}).catch(error=>{console.error(error);app.exit(1);});
