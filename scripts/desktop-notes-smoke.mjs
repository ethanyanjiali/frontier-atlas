import {writingDraftRoutes} from '../modules/library/writing-drafts.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
const graphRoot=await mkdtemp(tmpdir()+'/atlas-notes-draft-');
const draftRoutes=writingDraftRoutes({graphRoot,graphId:'fixture'});
import {app,BrowserWindow} from 'electron';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
app.whenReady().then(async()=>{app.dock?.hide();const note={item:{id:'fixture',title:'Memory hierarchy and performance notes from the workshop',updatedAt:'2026-11-19T20:00:00Z',contentHistory:[]},title:'Memory hierarchy and performance notes from the workshop',version:'fixture',markdown:'Notes from the workshop on memory access.\n\nFirst, decide which threads need each value.\n\n## Memory hierarchy\n\n- Registers are per thread.\n- Shared memory belongs to a block.\n  - Check the available space.\n\n> Start with measured access patterns.\n\n| Storage | Scope |\n| --- | --- |\n| Register | Thread |\n| Shared | Block |\n\n```cpp\n__shared__ float tile[32];\n```'};const server=createServer(async(req,res)=>{try{if(await draftRoutes(req,res,req.url))return;if(req.url.startsWith('/api/notes')){if(req.method==='PUT'){const chunks=[];for await(const c of req)chunks.push(c);const body=JSON.parse(Buffer.concat(chunks));note.markdown=body.markdown;note.title='Generated journal title';note.item.updatedAt=new Date().toISOString();}res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url.includes('?')?[note.item]:note));return;}if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/discussions/style.css"><link rel="stylesheet" href="/recent-work/style.css"><link rel="stylesheet" href="/notes/style.css"><main id="details" class="details open" style="max-width:685px;margin:0 auto"><section id="node-notes" hidden></section></main><script type="module" src="/notes/index.js"></script>');return;}const base=req.url.startsWith('/extension/')?'modules/browser-capture/extension':'dist',relative=req.url.replace(/^\/extension/,''),path=resolve(base,'.'+relative);if(!path.startsWith(resolve(base)+'/'))throw Error();if(req.url==='/extension/custom.html'){res.setHeader('Content-Type','text/html');res.end((await readFile(path,'utf8')).replace('<head>','<head><script>globalThis.chrome={storage:{session:{get:async()=>({fixture:{url:"https://example.com",title:"Custom title",text:"Selected excerpt"}}),remove:async()=>{}}},runtime:{sendNativeMessage:async(h,m)=>m.action==="capabilities"?{customCapture:true,graphId:"12345678-1234-1234-1234-123456789012"}:{id:"87654321-1234-1234-1234-123456789012"}}};</script>'));return;}res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(path));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const w=new BrowserWindow({show:false,width:1000,height:850,webPreferences:{sandbox:true,contextIsolation:true}});try{await w.loadURL('http://127.0.0.1:'+server.address().port);await w.webContents.executeJavaScript(`document.dispatchEvent(new CustomEvent('atlas:node-selected',{detail:{id:'topic',title:'CUDA'}}));document.dispatchEvent(new CustomEvent('atlas:node-view',{detail:{view:'notes'}}));`);await new Promise(r=>setTimeout(r,250));assert.equal(await w.webContents.executeJavaScript(`!!document.querySelector('[data-open]')`),true);await w.webContents.executeJavaScript(`document.querySelector('[data-open]').click()`);await new Promise(r=>setTimeout(r,250));assert.equal(await w.webContents.executeJavaScript(`document.querySelector('.note-markdown').textContent.includes('Registers')`),true);
// Exercise the real details-panel cascade. Plain paragraphs must match tight list items.
for(const theme of ['light','dark']){
 const result=await w.webContents.executeJavaScript(`(async()=>{
  document.documentElement.dataset.appearance='${theme}';
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  await Promise.all(document.getAnimations().map(a=>a.finished));
  const body=document.querySelector('.note-markdown'),p=body.querySelector('p'),li=body.querySelector('li');
  const edited=document.querySelector('.journal-edited');
  const type=el=>{const s=getComputedStyle(el);return [s.fontSize,s.color,s.lineHeight];};
  const panel=document.querySelector('#details');
  panel.style.width='340px';
  const narrowOverflow=panel.scrollWidth-panel.clientWidth;
  panel.style.width='';
  return {narrowOverflow,p:type(p),li:type(li),edited:type(edited),gap:p.getBoundingClientRect().top-edited.getBoundingClientRect().bottom,
   heading:parseFloat(getComputedStyle(body.querySelector('h2')).fontSize),table:getComputedStyle(body.querySelector('th')).borderTopStyle,
   overflow:body.scrollWidth-body.clientWidth,code:getComputedStyle(body.querySelector('pre')).overflowX};
 })()`);
 assert.equal(result.narrowOverflow,0);
 assert.deepEqual(result.p,result.li);
 assert.equal(result.p[0],'16px');
 assert.ok(parseFloat(result.p[0])>parseFloat(result.edited[0])&&result.p[1]!==result.edited[1]);
 assert.ok(result.gap>=8&&result.gap<=24,JSON.stringify(result));
 assert.ok(result.heading>parseFloat(result.p[0]));
 assert.equal(result.table,'solid');assert.equal(result.overflow,0);assert.equal(result.code,'auto');
 await writeFile('/private/tmp/atlas-notes-reader-'+theme+'.png',(await w.webContents.capturePage()).toPNG());
}
await w.webContents.executeJavaScript(`document.querySelector('[data-edit]').click()`);assert.equal(await w.webContents.executeJavaScript(`document.querySelector('textarea').value.includes('__shared__')`),true);await new Promise(r=>setTimeout(r,150));await writeFile('/private/tmp/atlas-notes-editor.png',(await w.webContents.capturePage()).toPNG());const run=code=>w.webContents.executeJavaScript(code);
const waitFor=async expr=>{for(let i=0;i<100;i++){if(await run(expr))return;await new Promise(r=>setTimeout(r,40));}throw Error(expr);};
await run(`const field=document.querySelector('textarea');field.value+=' New draft line';field.dispatchEvent(new Event('input',{bubbles:true}));`);
await waitFor(`document.querySelector('[role=status]').textContent==='Draft saved'`);
assert.ok(!note.markdown.includes('New draft line'));
await w.loadURL('http://127.0.0.1:'+server.address().port);
await run(`document.dispatchEvent(new CustomEvent('atlas:node-selected',{detail:{id:'topic',title:'CUDA'}}));document.dispatchEvent(new CustomEvent('atlas:node-view',{detail:{view:'notes'}}));`);
await waitFor(`!!document.querySelector('[data-open]')`);
await run(`document.querySelector('[data-open]').click()`);
await waitFor(`document.querySelector('textarea')?.value.endsWith('New draft line')`);
await run(`document.querySelector('[data-save]').click()`);await new Promise(r=>setTimeout(r,300));assert.equal(await w.webContents.executeJavaScript(`!document.querySelector('textarea') && !document.querySelector('[data-view]') && !document.querySelector('[data-history]') && document.querySelector('.note-markdown').textContent.includes('Registers')`),true);await w.loadURL('http://127.0.0.1:'+server.address().port+'/extension/custom.html#fixture');await new Promise(r=>setTimeout(r,200));assert.equal(await w.webContents.executeJavaScript(`document.querySelector('#title').value`),'Custom title');await writeFile('/private/tmp/atlas-custom-editor.png',(await w.webContents.capturePage()).toPNG());await w.webContents.executeJavaScript(`document.querySelector('#save').click()`);await new Promise(r=>setTimeout(r,200));assert.equal(await w.webContents.executeJavaScript(`document.querySelector('#status').textContent.startsWith('Saved.')`),true);console.log('PASS: Journal Edit/Save/read flow and custom capture editor with mocked native transport.');}finally{w.destroy();await rm(graphRoot,{recursive:true,force:true});await new Promise(r=>server.close(r));app.quit();}}).catch(e=>{console.error(e);app.exit(1);});
