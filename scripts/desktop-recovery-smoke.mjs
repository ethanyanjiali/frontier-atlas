// Exercise real Electron lifecycle failures only in a disposable Atlas profile.
import {stallIndexes} from '../test/stalled-indexes.mjs';
import {atlasPaths} from '../lib/storage-paths.mjs';
import {addGraph,registeredGraphs} from '../modules/library/catalog.mjs';
import {Ledger} from '../modules/memory/store.mjs';
import {randomUUID} from 'node:crypto';
import {app,BrowserWindow,dialog,utilityProcess,powerMonitor} from 'electron';
import {readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
const packaged=process.argv.includes('--packaged-fixture');
process.argv.push('--atlas-debug',...packaged?[]:['--atlas-source='+resolve('.')]);
app.on('browser-window-created',(_,w)=>w.hide());
const fork=utilityProcess.fork.bind(utilityProcess);
let launches=0,child,reconnects=0;
utilityProcess.fork=(script,...args)=>{
 if(!script.endsWith('/desktop/backend.mjs'))return fork(script,...args);
 if(++launches===1)throw Object.assign(Error('Simulated busy filesystem'),{code:'EBUSY'});
 return child=fork(script,...args);
};
dialog.showMessageBox=async(_owner,options)=>{
 assert.match(options.message,/reconnected/);
 reconnects++;
 return {response:1};
};
async function until(description,condition){
 for(let i=0;i<600;i++){if(await condition())return;await delay(80);}
 throw Error('Timeout waiting for '+description);
}
const url=()=>BrowserWindow.getAllWindows()[0]?.webContents.getURL()||'';
await import(packaged?resolve(process.env.ATLAS_DESKTOP_OUTPUT,'mac-arm64/Atlas.app/Contents/Resources/app.asar/desktop/main.mjs'):'../desktop/main.mjs');
app.whenReady().then(async()=>{
app.dock?.hide();
try{
 const profile=app.getPath('userData');
 assert.match(profile,/atlas-debug-/);
 await until('debug settings',async()=>readFile(join(profile,'settings.json')).catch(()=>false));
 const {library}=JSON.parse(await readFile(join(profile,'settings.json'),'utf8'));
 assert.ok(library.path.startsWith(profile+'/'));
 const {libraryId,currentGraphId}=await registeredGraphs(library);
 async function state(id=currentGraphId){
  const file=await readFile(join(profile,'runtime-health.json'),'utf8').catch(()=>'{}');
  return JSON.parse(file).graphs?.[libraryId+':'+id]||{};
 }
 await until('busy filesystem and recovery screen',async()=>url().startsWith('data:')&&(await state()).backend==='waiting');
 await until('independent intake',async()=>readFile(join(profile,'local-intake/intake.json')).catch(()=>false));
 // Add an opt-in while the initial graph is still down. Neither this graph
 // nor the fixture project has any user messages or access to a model.
 const sibling=await addGraph(library,'Background');
 const ledger=new Ledger({graphId:sibling.id,directory:join(profile,'dreaming',libraryId,sibling.id),canWrite:async()=>true});
 await ledger.change(randomUUID(),null,d=>{d.schedule={flow:true,mode:'automatic',provider:'debug-disabled'};});
 powerMonitor.emit('resume');
 await until('scheduled sibling without a window',async()=>!!(await state(sibling.id)).scannedAt);
 assert.equal((await state()).backend,'waiting');
 assert.equal(BrowserWindow.getAllWindows().length,1);
 console.log('PASS: background schedule discovery and scan while foreground startup was unavailable.');
 const paths=await atlasPaths(profile,{graphId:currentGraphId});
 assert.ok(paths.graphRoot.startsWith(profile+'/'));
 const gate=await stallIndexes(paths,22000);
 await until('first graph paint with four unavailable indexes',async()=>{
  if(!url().startsWith('http://127.0.0.1:'))return false;
  return BrowserWindow.getAllWindows()[0].webContents.executeJavaScript("document.querySelector('#scene #nodes')?.childElementCount>0");
 });
 assert.equal(gate.expired,false,'render waited for an unrelated index');
 gate.release();
 await until('all blocked indexes released',async()=>gate.pending===0);
 gate.stop();
 console.log('PASS: visible graph nodes while four unrelated file opens remained blocked.');
 const ready=async()=>{const s=await state();return s.backend==='ready'&&s.scannedAt&&url().startsWith('http://127.0.0.1:');};
 await until('first successful scheduler scan',ready);
 async function rendered(){
  const contents=BrowserWindow.getAllWindows()[0].webContents;
  if(contents.isLoading())return false;
  return contents.executeJavaScript("window.atlasDesktop.graphs().then(g=>g.currentGraphId)").then(id=>id===currentGraphId);
 }
 await until('usable foreground bridge',rendered);
 const first=url(),firstScan=(await state()).scannedAt;
 assert.equal(launches,3);
 console.log('PASS: intake survived the failed launch. Graph recovered and scanned.');
 child.kill();
 await until('new graph and fresh scan',async()=>reconnects===1&&url()!==first&&await ready()&&(await state()).scannedAt>firstScan);
 await until('reconnected foreground bridge',rendered);
 assert.equal(BrowserWindow.getAllWindows().length,1);
 console.log('PASS: graph crash, writer reacquisition, fresh scan and approved window reconnect.');
 app.quit();
}catch(error){console.error(error);app.exit(1);}});
