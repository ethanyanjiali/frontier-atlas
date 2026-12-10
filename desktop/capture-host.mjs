// Chrome starts this with Electron's Node runtime, never an Electron window.
import {connect} from 'node:net';import {spawn} from 'node:child_process';
import {frame,reader,validateCapture} from '../modules/desktop/capture-protocol.mjs';
import {EXTENSION_ID} from '../modules/desktop/capture-identity.mjs';
const [socketPath,bundle,origin]=process.argv.slice(2);
const reply=value=>{process.stdout.write(frame(value),()=>process.exit(0));};
if(origin!==`chrome-extension://${EXTENSION_ID}/`)reply({error:'Untrusted capture extension.'});
else{
 const timer=setTimeout(()=>reply({error:'Atlas did not respond. Open it and finish setup, then retry.'}),180000);timer.unref();
 process.stdin.on('data',reader(async message=>{try{
  validateCapture(message);let socket;
  for(let attempt=0;attempt<120;attempt++){
   try{socket=await new Promise((resolve,reject)=>{const s=connect(socketPath);s.once('connect',()=>{s.removeAllListeners('error');resolve(s);});s.once('error',reject);});break;}
   catch{if(attempt===0){const child=spawn('/usr/bin/open',['-a',bundle],{stdio:'ignore'});child.on('error',()=>{});}await new Promise(r=>setTimeout(r,500));}
  }
  if(!socket)throw Error('Could not wake Atlas. Open the updated desktop app once, then retry.');
  socket.on('error',e=>reply({error:e.message}));socket.on('data',reader(reply,e=>reply({error:e.message})));socket.write(frame(message));
 }catch(e){reply({error:e.message});}},e=>reply({error:e.message})));
}
