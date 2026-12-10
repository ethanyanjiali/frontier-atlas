import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
// Feed only Atlas's checksum-verified ZIP to Electron/Squirrel.Mac. Squirrel owns
// signature verification, replacement after quit, rollback and relaunch.
export function nativeInstaller({autoUpdater,timeout=120000,createHttpServer=createServer}){
 let pending=null,ready=false,selected=null,poisoned=false;
 // Native work can finish after a timeout; never let an unobserved EventEmitter error crash Atlas.
 autoUpdater.on('error',()=>{});
 return {
  prepare(file,release){
   if(poisoned)return Promise.reject(Error('Restart Atlas before retrying the native installer. The earlier attempt timed out.'));
   if(ready&&selected===file)return Promise.resolve();
   if(pending)return pending;
   ready=false;selected=file;
   pending=(async()=>{
    const info=await stat(file);if(!info.isFile()||info.size!==release.size)throw Error('The verified update is no longer available. Download it again.');
    const token=randomBytes(32).toString('hex');let base;
    const server=createHttpServer((req,res)=>{
     if(!['GET','HEAD'].includes(req.method)||req.headers.host!==new URL(base).host){res.writeHead(404);return res.end();}
     if(req.url==='/'+token+'/feed'){
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({url:base+'/'+token+'/app.zip',name:release.version,notes:'Atlas '+release.version}));
     }
     if(req.url!=='/'+token+'/app.zip'){res.writeHead(404);return res.end();}
     res.writeHead(200,{'Content-Type':'application/zip','Content-Length':info.size,'Cache-Control':'no-store'});
     if(req.method==='HEAD')return res.end();const stream=createReadStream(file);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
    });
    try{
     await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});base='http://127.0.0.1:'+server.address().port;
     await new Promise((resolve,reject)=>{
      const cleanup=()=>{clearTimeout(timer);autoUpdater.removeListener('error',failed);autoUpdater.removeListener('update-downloaded',downloaded);autoUpdater.removeListener('update-not-available',absent);};
      const failed=()=>{cleanup();reject(Error('macOS could not verify or stage this update. Atlas must be installed in a writable folder and both versions must have matching Developer ID signatures. Your current app was kept.'));};
      const downloaded=()=>{cleanup();ready=true;resolve();};const absent=()=>{cleanup();reject(Error('The native installer did not accept this update. Your current app was kept.'));};
      const timer=setTimeout(()=>{poisoned=true;cleanup();reject(Error('Preparing the update timed out. Your current app was kept. Retry installation.'));},timeout);timer.unref?.();
      autoUpdater.once('error',failed);autoUpdater.once('update-downloaded',downloaded);autoUpdater.once('update-not-available',absent);
      try{autoUpdater.setFeedURL({url:base+'/'+token+'/feed'});autoUpdater.checkForUpdates();}catch{failed();}
     });
    }finally{server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}
   })().finally(()=>{pending=null;});return pending;
  },
  quitAndInstall(){if(!ready)throw Error('Prepare a verified update before restarting.');autoUpdater.quitAndInstall();}
 };
}
