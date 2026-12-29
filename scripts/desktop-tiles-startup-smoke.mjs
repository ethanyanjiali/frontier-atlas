// Timed startup of an isolated, already laid-out graph, including the utility process.
import {app,BrowserWindow} from 'electron';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {createLibrary} from '../modules/library/location.mjs';
import {atlasPaths} from '../lib/storage-paths.mjs';
import {launchBackend} from '../desktop/backend-host.mjs';
import {createTileSession} from '../dist/graph-layout-session.js';

const root=await mkdtemp(join(tmpdir(),'atlas-first-tiles-'));
app.setPath('userData',join(root,'profile'));
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 app.dock?.hide();
 let runtime,win,exit=0;
 try{
  const {location}=await createLibrary(root,'Fixture');
  await writeFile(join(root,'storage.json'),JSON.stringify({dataRoot:location.path}));
  const paths=await atlasPaths(root);
  const nodes=Array.from({length:306},(_,i)=>({id:i?'topic'+i:'world',uuid:randomUUID(),title:'Sample topic '+i,parent:i===0?null:i<9?'world':'topic'+Math.floor((i-1)/8),x:i,y:i}));
  await writeFile(paths.graph,JSON.stringify({schema:1,revision:30,nodes,history:Array(30).fill({nodes})}));
  let state;
  createTileSession({save:s=>{state=s;}}).layout(nodes);
  await mkdir(join(paths.graphRoot,'Layouts'),{recursive:true});
  await writeFile(paths.layout,JSON.stringify({schema:1,revision:1,value:state}));
  win=new BrowserWindow({show:false,width:1440,height:1000,webPreferences:{sandbox:true,contextIsolation:true,backgroundThrottling:false}});
  const start=performance.now();
  runtime=await launchBackend({settings:{library:location,graphId:paths.graphId,plugins:[],provider:'fixture'},secrets:{},configDirectory:root,sourceRoot:process.cwd(),debug:true,key:'fixture'});
  console.log('Backend ready',Math.round(performance.now()-start),'ms');
  win.webContents.session.webRequest.onBeforeSendHeaders({urls:[runtime.origin+'/*']},(details,done)=>{details.requestHeaders['X-Atlas-Session']=runtime.token;done({requestHeaders:details.requestHeaders});});
  for(let i=0;i<3;i++){
   await win.loadURL(runtime.origin+'/');
   const timings=await win.webContents.executeJavaScript(`(async()=>{
    for(let n=0;n<300&&!document.querySelector('#nodes > *');n++)await new Promise(resolve=>setTimeout(resolve,20));
    if(!document.querySelector('#territories > *'))throw Error('No visible terrain');
    const resources=performance.getEntriesByType('resource');
    return {now:Math.round(performance.now()),count:resources.length,assets:resources.filter(e=>['/api/graph','/api/presentation/tiles','/api/presentation/workspace','/app.js'].includes(new URL(e.name).pathname)).map(e=>[new URL(e.name).pathname,Math.round(e.startTime),Math.round(e.responseEnd)]),marks:performance.getEntriesByType('mark').map(e=>[e.name,Math.round(e.startTime)]).slice(-8)};
   })()`);
   console.log(JSON.stringify(timings));assert.ok(timings.count>0);
  }
 }catch(e){console.error(e);exit=1;}
 finally{win?.destroy();await runtime?.stop();await rm(root,{recursive:true,force:true});app.exit(exit);}
});
