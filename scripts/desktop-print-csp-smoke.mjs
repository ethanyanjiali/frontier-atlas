// Executes the shipped print sanitizer with its manifest CSP in isolated Chromium.
import {app,BrowserWindow} from 'electron';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';import assert from 'node:assert/strict';
const profile=await mkdtemp(join(tmpdir(),'atlas-print-csp-'));app.setPath('userData',profile);
const root=new URL('../modules/browser-capture/extension/',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('manifest.json',root)));
const purify=await readFile(new URL('purify.min.js',root),'utf8'),print=await readFile(new URL('print.js',root),'utf8');
const timeout=setTimeout(()=>app.exit(1),20000);app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{app.dock?.hide();const w=new BrowserWindow({show:false,webPreferences:{contextIsolation:true}});
let failed=false;
try{
 await w.loadURL('data:text/html,'+encodeURIComponent(`<meta http-equiv="Content-Security-Policy" content="${manifest.content_security_policy.extension_pages}"><body></body>`)+'#fixture');
 await w.webContents.executeJavaScript('window.violations=[];document.addEventListener("securitypolicyviolation",e=>violations.push(e.violatedDirective));window.chrome={runtime:{id:"fixture",onMessage:{addListener:fn=>window.prepare=fn}}};void 0;');
 await w.webContents.executeJavaScript(purify+';void 0;');await w.webContents.executeJavaScript(print+';void 0;');
 const result=await w.webContents.executeJavaScript(`new Promise(resolve=>prepare({type:'atlas:prepare-print',nonce:'fixture',html:'<html><head><title>Media article</title></head><body><h1>Keep article</h1><video autoplay src="https://example.invalid/movie.mp4"><source src="https://example.invalid/second.mp4"><track src="https://example.invalid/subtitles.vtt"></video><audio src="https://example.invalid/audio.mp3"></audio><p>Keep explanation</p></body></html>'},{id:'fixture'},reply=>setTimeout(()=>resolve({reply,media:document.querySelectorAll('video,audio,source,track').length,text:document.body.textContent,violations}),100)))`);
 assert.equal(result.reply.ready,true);assert.equal(result.media,0);assert.deepEqual(result.violations,[]);assert.match(result.text,/Keep article/);assert.match(result.text,/Keep explanation/);
 console.log('PASS: shipped print sanitizer preserves article text and blocks media before insertion, with no CSP violations.');
}catch(e){failed=true;console.error(e);}finally{clearTimeout(timeout);w.destroy();await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100});app.exit(failed?1:0);}

});
