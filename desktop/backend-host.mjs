// Electron utility-process lifecycle. Has no window/UI or feature-store ownership.
import {utilityProcess} from 'electron';
import {join} from 'node:path';import {homedir} from 'node:os';import {randomBytes,randomUUID} from 'node:crypto';
export async function launchBackend({settings,secrets,configDirectory,sourceRoot,debug,key,prepareProvider,onHealth=()=>{},onPhase=()=>{}}){
 const token=randomBytes(32).toString('hex'),pending=new Map();
 const env={...process.env};for(const name of Object.keys(env))if(/(?:API_KEY|TOKEN|SECRET|PASSWORD)$/.test(name)||name.startsWith('ATLAS_')||name==='PORT')delete env[name];
 env.PATH=[join(homedir(),'.local/bin'),'/opt/homebrew/bin','/usr/local/bin',env.PATH||''].join(process.platform==='win32'?';':':');
 const child=utilityProcess.fork(join(sourceRoot,'desktop/backend.mjs'),[],{env,serviceName:'Atlas graph backend',stdio:'ignore'});
 let stopped=false,expected=false;
 const closed=Promise.withResolvers();
 const result={key,closed:closed.promise,graphId:settings.graphId,libraryPath:settings.library.path,sourceRoot,token,origin:'',
  agentActive(){return this.busy(true);},
  async busy(agentsOnly=false,describe=false){if(stopped)return false;return new Promise(resolve=>{const id=randomUUID(),timer=setTimeout(()=>{pending.delete(id);resolve(!agentsOnly);},describe?1000:5000);pending.set(id,value=>{clearTimeout(timer);resolve(value);});child.postMessage({type:'busy',requestId:id,agentsOnly,describe});});},
  async stop({interrupt=false}={}){if(stopped)return;expected=true;await new Promise(resolve=>{const timer=interrupt?setTimeout(()=>{if(!stopped)child.kill();},10000):null;child.once('exit',()=>{clearTimeout(timer);resolve();});child.postMessage({type:'stop',interrupt});});}
 };
 child.on('exit',()=>{stopped=true;result.lastOrigin=result.origin;result.origin='';closed.resolve({expected});for(const complete of pending.values())complete(false);pending.clear();});
 try{await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Object.assign(Error('Atlas backend did not become ready.'),{code:'STARTUP_TIMEOUT'})),120000);child.on('message',message=>{if(message.type==='startup-phase'){onPhase(message.phase);}else if(message.type==='dream-health'){onHealth(message.state);}else if(message.type==='prepare-provider'){Promise.resolve().then(()=>prepareProvider(message.providerId,message.agent===true)).then(config=>{if(!stopped)child.postMessage({type:'provider-ready',requestId:message.requestId,config});},()=>{if(!stopped)child.postMessage({type:'provider-ready',requestId:message.requestId,error:'Provider bridge unavailable. Check Settings for diagnostics.'});});}else if(message.type==='ready'){clearTimeout(timer);result.origin=message.url;resolve();}else if(message.type==='error'){clearTimeout(timer);reject(Object.assign(Error(message.message),{code:message.code}));}else if(message.type==='busy'){pending.get(message.requestId)?.(message.busy);pending.delete(message.requestId);}});child.once('exit',()=>{clearTimeout(timer);reject(Object.assign(Error('Atlas backend stopped.'),{code:'PROCESS_EXIT'}));});child.postMessage({type:'start',providerReadiness:true,settings,secrets:debug?{}:secrets,configDirectory,token,port:0,debug});});return result;}catch(error){if(!stopped)await new Promise(resolve=>{child.once('exit',resolve);child.kill();});throw error;}
}
