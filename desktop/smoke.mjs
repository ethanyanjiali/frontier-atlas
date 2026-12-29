import PDFDocument from 'pdfkit';
import {pdfPageRenderer} from '../modules/artifacts/pdf-pages.mjs';
// Disposable integration probe; never opens the user's library or credentials.
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLibrary} from '../modules/library/location.mjs';
import {startAtlas} from '../server.mjs';
const temporary=await mkdtemp(join(tmpdir(),'atlas-desktop-smoke-'));let instance;
try{
 const library=await createLibrary(temporary,'Desktop fixture'),configDirectory=join(temporary,'installation');await mkdir(configDirectory);await writeFile(join(configDirectory,'storage.json'),JSON.stringify({dataRoot:library.location.path}));
 instance=await startAtlas({port:0,configDirectory,accessToken:'fixture-only',readConfig:async()=>({provider:'fixture',model:'fixture'}),readXToken:async()=>'',generationProviders:{},conversationProviders:{}});
 assert.equal((await fetch(instance.url)).status,401);
 const request=path=>fetch(instance.url+path,{headers:{'X-Atlas-Session':'fixture-only'}});
 assert.equal((await request('/')).status,200);const graph=await (await request('/api/graph')).json();assert.equal(graph.nodes[0].title,'Desktop fixture');
 for(const path of ['/study.html','/studies/index.js','/studies/outline.js','/studies/transcript.js','/dashboard.html','/dashboard/index.js','/dashboard/style.css','/projects.html','/projects/index.js','/projects/style.css','/projects/host.js','/projects/host.css','/projects/api.js','/projects/view.js','/projects/graph-picker.js'])assert.equal((await request(path)).status,200,path);
 const projects=await (await request('/api/projects')).json();assert.deepEqual(projects.projects,[]);assert.equal(projects.canWrite,true);
 const maintenance=await fetch(instance.url+'/api/maintenance/short-summaries',{method:'POST',headers:{'X-Atlas-Session':'fixture-only','Content-Type':'application/json'},body:JSON.stringify({action:'status',scope:'projects'})});
 assert.equal(maintenance.status,200);assert.equal((await maintenance.json()).preview.total,0);
 const dashboard=await (await request('/api/dashboard')).json();assert.deepEqual(dashboard.config.dashboards,[]);assert.deepEqual(dashboard.results,{});
 // Automatic Inbox collection briefly runs on startup, even for an empty library.
 for(let i=0;i<100&&await instance.busy();i++)await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(await instance.busy(),false);
 await assert.rejects(startAtlas({port:instance.port,configDirectory:join(temporary,'missing')}),{code:'EADDRINUSE'});
 const pdf=new PDFDocument({size:[200,200],margin:20}),chunks=[];const finished=new Promise(resolve=>{pdf.on('data',c=>chunks.push(c));pdf.on('end',resolve);});pdf.text('Original figure');pdf.rect(20,60,80,60).fill('#00aa55');pdf.end();await finished;const pdfPath=join(temporary,'fixture.pdf');await writeFile(pdfPath,Buffer.concat(chunks));const png=await pdfPageRenderer()(pdfPath,'fixture',1);assert.equal(png.subarray(1,4).toString(),'PNG');
 console.log('Desktop backend smoke passed: authenticated shell/graph, idle detection, competing-instance guard.');
}finally{await instance?.close();await rm(temporary,{recursive:true,force:true});}

if(process.parentPort)process.exit(0);
