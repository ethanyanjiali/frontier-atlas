// Isolated visual check using an actual PDF, no library or provider access.
import {app,BrowserWindow} from 'electron';import {createServer} from 'node:http';import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import PDFDocument from 'pdfkit';import {pdfPageRenderer} from '../modules/artifacts/pdf-pages.mjs';import assert from 'node:assert/strict';
const dir=await mkdtemp(join(tmpdir(),'atlas-pdf-view-'));app.setPath('userData',join(dir,'profile'));app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{app.dock?.hide();let window,server;
try{const chunks=[],doc=new PDFDocument({size:[600,800],margin:40});const done=new Promise(r=>{doc.on('data',c=>chunks.push(c));doc.on('end',r);});doc.fontSize(26).text('Original PDF with annotations');doc.moveDown().font('/System/Library/Fonts/Supplemental/Georgia.ttf').fontSize(15).text('Wikis for the LAB benchmark (an example). Saved highlights stay anchored to the original source.');doc.moveDown().fillColor('#376e9f').text('Charts and original page formatting remain intact.');doc.rect(40,230,180,90).fill('#4d9a72');doc.rect(240,230,180,90).fill('#d9aa51');doc.end();await done;const file=join(dir,'fixture.pdf');await writeFile(file,Buffer.concat(chunks));const render=pdfPageRenderer(),png=await render(file,'fixture',1),layer=JSON.parse(await render(file,'fixture',1,'text'));const source=layer.text,id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',url='/api/artifacts/'+id+'/page/1?source='+'a'.repeat(64);
let failImage=false;
server=createServer(async(req,res)=>{if(req.url.startsWith('/api/')){
 if(failImage&&!req.url.includes('layer=text')){res.writeHead(422);res.end();return;}
res.end(req.url.includes('layer=text')?JSON.stringify(layer):png);return;}if(req.url==='/pdf-reader.js'){res.setHeader('Content-Type','text/javascript');res.end(await readFile(new URL('../dist/studies/pdf-reader.js',import.meta.url)));return;}if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end(await readFile(new URL('../dist/studies/style.css',import.meta.url)));return;}res.setHeader('Content-Type','text/html');res.end(`<meta charset="utf-8"><link rel="stylesheet" href="/style.css"><header><h1>Study · PDF reading</h1><button>Structured / PDF</button></header><div class="layout pdf-mode"><aside id="outline">Page 1</aside><main id="reader"></main><aside id="annotations"><h2>Discussion</h2><p>Select a passage to ask a question.</p></aside></div><script type="module">import {mountPdfReader} from '/pdf-reader.js';const source=${JSON.stringify(source)};window.viewer=mountPdfReader({host:document.querySelector('#reader'),source,pages:[{page:1,start:0,end:source.length,url:${JSON.stringify(url)}}],markup:item=>{const span=document.createElement('span');span.textContent=item.text;if(item.text.includes('LAB benchmark'))return span.innerHTML.replace('LAB benchmark','<mark>LAB benchmark</mark>');return span.innerHTML;}});</script>`);});await new Promise(r=>server.listen(0,'127.0.0.1',r));window=new BrowserWindow({show:false,width:1440,height:1000,webPreferences:{sandbox:true}});await window.loadURL('http://127.0.0.1:'+server.address().port);for(let i=0;i<100;i++){if(await window.webContents.executeJavaScript('!!document.querySelector(".pdf-text-layer mark")'))break;await new Promise(r=>setTimeout(r,50));}assert.equal(await window.webContents.executeJavaScript('!!document.querySelector(".pdf-text-layer mark")'),true);assert.match(await window.webContents.executeJavaScript('getComputedStyle(document.querySelector(".pdf-text-layer mark").parentElement).fontFamily'),/Georgia/);
window.showInactive();window.webContents.focus();
const box=await window.webContents.executeJavaScript('(()=>{const r=document.querySelector(".pdf-text-layer mark").getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height};})()');window.webContents.sendInputEvent({type:'mouseDown',x:Math.round(box.x),y:Math.round(box.y+box.h/2),button:'left',clickCount:1});window.webContents.sendInputEvent({type:'mouseMove',x:Math.round(box.x+box.w),y:Math.round(box.y+box.h/2),buttons:['left']});window.webContents.sendInputEvent({type:'mouseUp',x:Math.round(box.x+box.w),y:Math.round(box.y+box.h/2),button:'left',clickCount:1});await new Promise(r=>setTimeout(r,100));assert.equal(await window.webContents.executeJavaScript('getSelection().toString()'),'LAB benchmark');
await writeFile('/private/tmp/atlas-study-pdf-visual.png',(await window.webContents.capturePage()).toPNG());
// A successful text response must leave a failed page visible and recoverable.
failImage=true;
await window.loadURL('http://127.0.0.1:'+server.address().port+'/?failure');
const check=async expression=>{
 for(let i=0;i<100;i++){
  if(await window.webContents.executeJavaScript(expression))return;
  await new Promise(r=>setTimeout(r,50));
 }
 assert.fail(expression);
};
await check('!!document.querySelector(".pdf-text-layer mark") && !!document.querySelector(".pdf-image-error button")');
failImage=false;
await window.webContents.executeJavaScript('document.querySelector(".pdf-image-error button").click()');
await check('document.querySelector(".pdf-reader-page img").naturalWidth>0 && !document.querySelector(".pdf-image-error")');
console.log('PASS: original PDF, selectable text, highlight overlay and image error recovery.');
}catch(error){console.error(error);process.exitCode=1;}finally{window?.destroy();if(server)await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});app.exit(process.exitCode||0);}});
