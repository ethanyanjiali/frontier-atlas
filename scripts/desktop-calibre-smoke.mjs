// Synthetic catalogue, isolated profile, hidden local window, no provider or device.
import {Readable} from 'node:stream';
import {app,BrowserWindow} from 'electron';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {assets} from '../lib/assets.mjs';
import {createApplication} from '../lib/application.mjs';
import {fixture} from '../test/calibre-fixture.mjs';
import {studyRoutes} from '../modules/studies/routes.mjs';

const dir=await mkdtemp(join(tmpdir(),'atlas-calibre-ui-'));
app.setPath('userData',dir);
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
let window,server,cleanup;
try{
 app.dock?.hide();
 const {api,store,study,pdf,opened}=await fixture({after:fn=>{cleanup=fn;}});
 const service=await study();
 const original=await store.put(Readable.from([pdf]),{title:'River & lake',nodeIds:['water']},{filename:'river.pdf',mimeType:'application/pdf'});
 let enabled=true;
 let handler;
 server=createServer((req,res)=>handler(req,res));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const port=server.address().port,origin='http://127.0.0.1:'+port;
 const shell=async(req,res,path)=>{
  if(path==='/api/integrations'){res.end(JSON.stringify({calibre:enabled}));return true;}
  if(path==='/api/artifacts'){res.end(JSON.stringify({artifacts:await store.all()}));return true;}
  if(path==='/api/graph'){res.end(JSON.stringify({nodes:[{id:'water',title:'Water'}]}));return true;}
  if(path.endsWith('/content')){res.writeHead(200,{'Content-Type':'text/plain'});res.end('PDF preview fixture');return true;}
  if(path!=='/api/presentation/workspace')return false;
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({graphId:'fixture',revision:0,value:{}}));return true;
 };
 handler=createApplication({port,handlers:[shell,api.route,studyRoutes({ready:Promise.resolve(service)})],assets,
  readAsset:f=>f==='index.html'?'<link rel="stylesheet" href="/artifacts/style.css"><button id="artifacts">Open</button>':readFile(new URL('../dist/'+f,import.meta.url))});
 window=new BrowserWindow({show:false,width:1240,height:840,webPreferences:{sandbox:true,contextIsolation:true,backgroundThrottling:false}});
 const js=code=>window.webContents.executeJavaScript(code);
 const wait=async code=>{for(let i=0;i<150;i++){if(await js(code))return;await new Promise(r=>setTimeout(r,35));}throw Error(code+' '+await js('document.body.innerText.slice(-1000)'));};
 async function loadStore(){
  await window.loadURL(origin+'/');
  await js("import('/artifacts/index.js').then(m=>{m.mountArtifactStore({button:document.querySelector('#artifacts')});document.querySelector('#artifacts').click()})");
  await wait("!!document.querySelector('[data-artifact]')");
 }
 await loadStore();
 await wait("document.querySelector('[data-calibre]').hidden===false&&document.querySelector('[data-calibre] img')?.naturalWidth>0");
 await js("document.querySelector('[data-calibre]').click()");
 await wait("!!document.querySelector('.calibre-results button')");
 await js("document.querySelector('.calibre-results button').click()");
 assert.ok(await js("document.querySelector('[data-topic-choice]').getClientRects().length"));
 await js("document.querySelector('[data-artifact-choice]').click()");
 await js("const query=document.querySelector('.calibre-library input');query.value='river pdf';query.dispatchEvent(new Event('input'))");
 assert.equal(await js("document.querySelector('.calibre-results b').textContent"),original.title);
 await js("document.querySelector('.calibre-results button').click()");
 assert.ok(await js("document.querySelector('[data-topic-choice]').hidden"));
 await js("document.querySelector('.calibre-library').close()");
 await wait("!document.querySelector('.calibre-library')");
 await js("document.querySelector('[data-artifact]').click()");
 await wait("document.querySelector('.artifact-calibre img')?.naturalWidth>0");
 await js("document.querySelector('.artifact-calibre').click()");
 await wait("!!document.querySelector('.calibre-results button')");
 await js("document.querySelector('.calibre-results button').click()");
 assert.equal(await js("document.querySelector('[data-artifact-choice]').hidden&&document.querySelector('[data-topic-choice]').hidden"),true);
 await js("document.querySelector('.calibre-library [data-save]').click()");
 await wait("!!document.querySelector('.artifact-calibre.is-linked')");
 await js("document.querySelector('.calibre-library').close()");
 await wait("!document.querySelector('.calibre-library')");
 await js("document.querySelector('.artifact-calibre').click()");
 await wait("!!document.querySelector('.calibre-library a:not([hidden])')");
 assert.ok(await js("!document.querySelector('[data-topic-choice]').getClientRects().length"));
 await js("document.querySelector('[data-show]').click()");
 await wait("document.querySelector('.calibre-library [role=status]').textContent.includes('Opened')");
 assert.deepEqual(opened,['calibre://show-book/_hex_-43616c69627265/1']);
 const items=await store.all(),item=items[0];assert.equal(items.length,1);assert.equal(item.id,original.id);
 enabled=false;await loadStore();
 await js("document.querySelector('[data-artifact]').click()");
 await wait("!!document.querySelector('.artifact-file-actions')");
 assert.ok(await js("document.querySelector('[data-calibre]').hidden&&!document.querySelector('.artifact-calibre')"));
 await window.loadURL(origin+'/study.html?artifact='+item.id);
 await wait("document.querySelectorAll('#outline-links a').length===2");
 assert.equal(await js("document.querySelector('#outline-links a').textContent"),'Start');
 await wait("document.querySelector('.source-image img')?.naturalWidth>0");
 await js("document.querySelector('[data-footnote]').click()");
 assert.ok(await js("document.querySelector('#section-1').open"));
 console.log('PASS Calibre link, EPUB Study, navigation, figure and footnote.');
}catch(e){console.error(e);process.exitCode=1;}
finally{
 window?.destroy();if(server)await new Promise(r=>server.close(r));await cleanup?.();await rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100});app.quit();
}
});
