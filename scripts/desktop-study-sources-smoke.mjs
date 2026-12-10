// Short, isolated source-switching fixture. No personal files, credentials or live models.
import {app,BrowserWindow} from 'electron';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import PDFDocument from 'pdfkit';
import {assets} from '../lib/assets.mjs';
import {createApplication} from '../lib/application.mjs';
import {artifactStudySources} from '../modules/artifacts/study-source.mjs';
import {artifactRoutes} from '../modules/artifacts/routes.mjs';
import {StudyService} from '../modules/studies/service.mjs';
import {studyRoutes} from '../modules/studies/routes.mjs';
import {DiscussionStore} from '../modules/discussions/store.mjs';
import {type3PdfFixture} from '../test/pdf-type3-fixture.mjs';
const dir=await mkdtemp(join(tmpdir(),'atlas-study-pdfs-ui-'));app.setPath('userData',join(dir,'profile'));app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
let window,server,study;
try{
 app.dock?.hide();await mkdir(join(dir,'objects'));
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',keys=['bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','cccccccc-cccc-cccc-cccc-cccccccccccc'],attachments=[];
 for(const [i,key] of keys.entries()){
  const doc=new PDFDocument({size:[600,800],margin:45}),chunks=[],done=new Promise(r=>{doc.on('data',c=>chunks.push(c));doc.on('end',r);});
  doc.fontSize(24).text(i?'Experiment results':'Systems design notes');doc.moveDown().fontSize(14).text(i?'Second PDF: the experiment measures latency and throughput.':'First PDF: read this supplement independently from the original artifact.');doc.rect(45,200,510,140).fill(i?'#a8cadc':'#b6cfad');doc.end();await done;
  const bytes=i?Buffer.concat(chunks):type3PdfFixture();await writeFile(join(dir,'objects',key),bytes);attachments.push({key,filename:i?'experiment-results.pdf':'systems-design-notes.pdf',mimeType:'application/pdf',sha256:createHash('sha256').update(bytes).digest('hex'),size:bytes.length,supplemental:true});
 }
 await writeFile(join(dir,'objects',id),'');const item={id,title:'Research reading · fixture',filename:'empty.txt',mimeType:'text/plain',size:0,source:{attachments}};
 const store={directory:dir,objectPath:()=>join(dir,'objects',id),get:async()=>item};let organizationCalls=0;const adapter=artifactStudySources({ready:Promise.resolve(store)});
 study=await new StudyService({file:join(dir,'studies.json'),threadStore:await new DiscussionStore(join(dir,'threads.json')).init(),...adapter,
  // Simulate an unreadable original while retaining a valid PDF catalog.
  readSource:async(id,key)=>key?adapter.readSource(id,key):{title:item.title,text:''},
  structureModel:{generateText:async()=>{organizationCalls++;return {text:JSON.stringify({sections:[{title:'Supplement',start:0}]})};}}}).init();
 let handler,workspace={};server=createServer((req,res)=>handler(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
 handler=createApplication({port,handlers:[async(req,res,path)=>{if(path!=='/api/presentation/workspace')return false;if(req.method==='PUT'){let body='';for await(const c of req)body+=c;workspace=JSON.parse(body).value;}res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({graphId:'fixture',revision:0,value:workspace}));return true;},studyRoutes({ready:Promise.resolve(study)}),artifactRoutes({ready:Promise.resolve(store)})],assets,readAsset:async f=>{const bytes=await readFile(new URL('../dist/'+f,import.meta.url));return f==='studies/index.js'?'Object.defineProperty(document,"hidden",{get:()=>false});\n'+bytes:bytes;},logError:()=>{}});
 window=new BrowserWindow({show:false,width:1360,height:920,webPreferences:{sandbox:true,contextIsolation:true,backgroundThrottling:false}});
 const js=code=>window.webContents.executeJavaScript(code),wait=async code=>{for(let i=0;i<250;i++){if(await js(code))return;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out: '+code+'\n'+await js('document.body.innerText'));};
 const choose=async key=>{await js(`document.querySelector('#study-source').open=true;document.querySelector('#study-source-options a[href*="source=${key}"]').click()`);await wait(`new URLSearchParams(location.search).get('source')==='${key}'&&!!document.querySelector('.pdf-text-layer .source-block')`);};
 await window.loadURL('http://127.0.0.1:'+port+'/study.html?artifact='+id);await wait('document.querySelector("#preparing-title").textContent==="Could not open Study"');
 assert.equal(await js('document.querySelector("#study-source").hidden'),false);assert.equal(await js('document.querySelectorAll("#study-source-options a").length'),3);
 await choose(keys[0]);assert.equal(organizationCalls,0,'PDF pages should not wait for an AI outline');
 // Real pointer selection must work on Type 3 text, not only a fabricated DOM Range.
 window.showInactive();window.webContents.focus();
 const box=await js(`(()=>{const r=document.querySelector('.pdf-text-layer .source-block').getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height};})()`);
 const y=Math.round(box.y+box.h/2),x=Math.round(box.x);
 window.webContents.sendInputEvent({type:'mouseDown',x,y,button:'left',clickCount:1});
 window.webContents.sendInputEvent({type:'mouseMove',x:Math.round(box.x+box.w),y,buttons:['left']});
 window.webContents.sendInputEvent({type:'mouseUp',x:Math.round(box.x+box.w),y,button:'left',clickCount:1});
 await wait(`getSelection().toString()==='ATLAS'&&!document.querySelector('#selection-bar').hidden`);
 await js(`document.querySelector('#highlight').click()`);await wait('!!document.querySelector(".pdf-text-layer mark")');
 assert.equal(await js('document.querySelector(".pdf-text-layer mark").textContent'),'ATLAS');
 await js('document.querySelector("#pdf-zoom-in").click()');assert.equal(await js('document.querySelector("#pdf-fit").textContent'),'125%');
 await choose(keys[1]);assert.equal(await js('document.querySelectorAll(".pdf-text-layer mark").length'),0);assert.equal(await js('document.querySelector("#pdf-fit").textContent'),'100%');
 await choose(keys[0]);await wait('!!document.querySelector(".pdf-text-layer mark")');assert.equal(await js('document.querySelector("#pdf-fit").textContent'),'125%');
 await js('document.querySelector("#mode-structured").click()');await wait('!document.querySelector(".layout").hidden&&!!document.querySelector("#section-0")');assert.equal(organizationCalls,1);
 await js('document.querySelector("#mode-pdf").click();document.querySelector("#study-source").open=true');await wait('!!document.querySelector(".pdf-text-layer mark")');
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1')await writeFile('/tmp/atlas-study-pdf-sources.png',(await window.webContents.capturePage()).toPNG());
 console.log('PASS: source picker, unreadable original, Type 3 mouse selection, independent highlights/zoom, lazy outline.');
}catch(error){console.error(error);process.exitCode=1;}
finally{window?.destroy();if(server)await new Promise(r=>server.close(r));await study?.settled();try{await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}finally{app.quit();}}

});
