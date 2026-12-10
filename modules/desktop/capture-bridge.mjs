import {createServer} from 'node:net';import {mkdir,writeFile,chmod,unlink} from 'node:fs/promises';import {join} from 'node:path';
import {HOST,frame,reader,validateCapture} from './capture-protocol.mjs';import {EXTENSION_ID} from './capture-identity.mjs';
const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
export async function installCaptureHost({directory,home,executable,hostScript,bundle}){
 await mkdir(directory,{recursive:true,mode:0o700});const wrapper=join(directory,'chrome-capture-host'),socket=join(directory,'capture.sock');
 await writeFile(wrapper,`#!/bin/sh\nexec env ELECTRON_RUN_AS_NODE=1 ${quote(executable)} ${quote(hostScript)} ${quote(socket)} ${quote(bundle)} "$@"\n`,{mode:0o700});await chmod(wrapper,0o700);
 const registry=join(home,'Library/Application Support/Google/Chrome/NativeMessagingHosts');await mkdir(registry,{recursive:true});
 await writeFile(join(registry,HOST+'.json'),JSON.stringify({name:HOST,description:'Atlas desktop capture',path:wrapper,type:'stdio',allowed_origins:[`chrome-extension://${EXTENSION_ID}/`]},null,2),{mode:0o600});
 return socket;
}
export async function startCaptureBridge({socketPath,handle}){
 await unlink(socketPath).catch(e=>{if(e.code!=='ENOENT')throw e;});
 const server=createServer(socket=>{socket.setTimeout(180000,()=>socket.destroy());socket.on('error',()=>{});const send=value=>socket.end(frame(value));socket.on('data',reader(async value=>{try{send(await handle(validateCapture(value)));}catch(e){send({error:e.message});}},e=>send({error:e.message})));});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(socketPath,resolve);});await chmod(socketPath,0o600);
 return async()=>{await new Promise(resolve=>server.close(resolve));await unlink(socketPath).catch(()=>{});};
}
