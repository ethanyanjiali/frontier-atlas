// Exercise virtualized pages with a synthetic book and an isolated renderer.
import {app,BrowserWindow} from 'electron';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import PDFDocument from 'pdfkit';
import {assets} from '../lib/assets.mjs';

const dir=await mkdtemp(join(tmpdir(),'atlas-book-'));
app.setPath('userData',dir);
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const doc=new PDFDocument({autoFirstPage:false}),chunks=[];
const done=new Promise(resolve=>doc.on('end',resolve));
doc.on('data',bytes=>chunks.push(bytes));
for(let n=1;n<=262;n++)doc.addPage().fontSize(16).text('Book page '+n+(n===205?' unique search term':''));
doc.end();
app.whenReady().then(async()=>{
 app.dock?.hide();
 await done;
 const pdf=Buffer.concat(chunks);
 const server=createServer(async(req,res)=>{
  const path=req.url.split('?')[0];
  if(path==='/api/artifacts/'+id+'/content'){
   res.writeHead(200,{'Content-Type':'application/pdf','Content-Length':pdf.length});res.end(pdf);return;
  }
  if(!assets.has(path)){res.writeHead(404);res.end();return;}
  const [file,type]=assets.get(path);
  res.setHeader('Content-Type',type);res.end(await readFile(join('dist',file)));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const w=new BrowserWindow({show:false,width:720,height:540,webPreferences:{sandbox:true,contextIsolation:true,backgroundThrottling:false}});
 const run=s=>w.webContents.executeJavaScript(s);
 const wait=async expression=>{
  for(let i=0;i<200;i++){
   if(await run(expression))return;
   await new Promise(resolve=>setTimeout(resolve,30));
  }
  assert.fail('Timed out waiting for '+expression);
 };
 try{
  await w.loadURL('http://127.0.0.1:'+server.address().port+'/artifacts/book.html?id='+id);
  await wait("document.querySelector('#total')?.textContent==='/ 262' && !!document.querySelector('.textLayer span')");
  await run("document.querySelector('#next').click()");
  await wait("document.querySelector('#page').value==='2'");
  for(const page of [31,99,150,201,262]){
   await run(`{const input=document.querySelector('#page');input.value=${page};input.dispatchEvent(new Event('change'));}`);
   await wait(`document.querySelector('[data-page-number="${page}"] .textLayer')?.textContent.includes('Book page ${page}')`);
  }
  assert.ok(await run("document.querySelectorAll('.page canvas').length<20"));
  const fit=await run("document.querySelector('#fit').textContent");
  await run("document.querySelector('#in').click()");
  assert.notEqual(await run("document.querySelector('#fit').textContent"),fit);
  await run("document.querySelector('#fit').click();document.querySelector('#find').click();const q=document.querySelector('#query');q.value='unique search term';q.dispatchEvent(new Event('input'))");
  await wait("!!document.querySelector('[data-page-number=\"205\"] .highlight.selected')");
  await run("document.querySelector('#original').click()");
  await wait("location.hash.includes('page=205')");
  console.log('PASS: long PDF page jumps, selectable text, bounded canvases, zoom, search and native handoff.');
 }finally{
  w.destroy();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true});
 }
}).then(()=>app.quit()).catch(error=>{console.error(error);app.exit(1);});
