// Desktop-owned bridge lifecycle. Plugin transports remain ordinary HTTP clients.
import {spawn as spawnProcess} from 'node:child_process';
import {readFile,lstat,realpath} from 'node:fs/promises';
import {homedir} from 'node:os';
import {resolve,relative,isAbsolute} from 'node:path';
export function validateSidecar(s,fields=[]){
 if(s===undefined)return;
 if(!s||typeof s!=='object'||typeof s.command!=='string'||!s.command||s.command.length>4096||/[\r\n\0]/.test(s.command)||typeof s.script!=='string'||!s.script||isAbsolute(s.script)||s.script.split(/[\\/]/).includes('..')||!Array.isArray(s.args||[])||(s.args||[]).some(a=>typeof a!=='string'||a.length>4096||/[\r\n\0]/.test(a)))throw Error('Invalid sidecar command/script/args.');
 const u=new URL(s.healthUrl);if(u.protocol!=='http:'||!['127.0.0.1','[::1]'].includes(u.hostname)||u.username||u.password||u.search||u.hash)throw Error('Sidecar health must be an HTTP loopback URL without credentials.');
 if(s.readyTimeoutMs!==undefined&&(!Number.isInteger(s.readyTimeoutMs)||s.readyTimeoutMs<100||s.readyTimeoutMs>120000))throw Error('Sidecar readiness timeout must be 100–120000 ms.');
 for(const key of ['credentialField','urlField'])if(s[key]!==undefined&&!fields.some(f=>f.key===s[key]&&f.type===(key==='credentialField'?'secret':'text')))throw Error('Sidecar references an undeclared provider field.');
 if(s.tokenFile!==undefined&&(typeof s.tokenFile!=='string'||!(s.tokenFile.startsWith('~/')||isAbsolute(s.tokenFile))||!s.credentialField))throw Error('Declare a token-file path and credential field.');
}
export async function localToken(path,{home=homedir(),uid=process.getuid?.()}={}){
 const expanded=path.startsWith('~/')?resolve(home,path.slice(2)):resolve(path);
 try{const stat=await lstat(expanded);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>32768||uid!==undefined&&stat.uid!==uid||process.platform!=='win32'&&(stat.mode&0o077))throw Error('Bridge token file must be user-owned and private (0600).');const actual=await realpath(expanded),rel=relative(await realpath(home),actual);if(rel.startsWith('..')||isAbsolute(rel))throw Error('Bridge token file must be inside the user home.');const token=(await readFile(actual,'utf8')).trim();if(!token||/[\r\n\0]/.test(token))throw Error('Invalid bridge token file.');return token;}catch(e){if(e.code==='ENOENT')return '';throw e;}
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
export class SidecarManager{
 constructor({spawn=spawnProcess,fetcher=fetch,readToken=localToken,pause=wait,now=Date.now,environment=process.env}={}){Object.assign(this,{spawn,fetcher,readToken,pause,now,environment});this.entries=new Map();this.pending=new Map();}
 status(id){const e=this.entries.get(id);return e?{state:e.state,owned:!!e.child,diagnostics:this.redact(e,e.log||'')}:{state:'stopped',owned:false,diagnostics:''};}
 redact(e,text){let value=String(text).slice(-6000);for(const secret of e.secrets||[])if(secret)value=value.split(secret).join('[redacted]');return value.replace(/(Bearer\s+)[^\s"']+/gi,'$1[redacted]').replace(/((?:token|secret|password)\s*[:=]\s*)[^\s,;]+/gi,'$1[redacted]');}
 ensure({id,digest,root,script,manifest,config,saveCredential,enabled=true}){
  if(!manifest.sidecar)return Promise.resolve();if(this.pending.has(id))return this.pending.get(id);
  const task=this.start({id,digest,root,script,s:manifest.sidecar,config,saveCredential,enabled}).finally(()=>this.pending.delete(id));this.pending.set(id,task);return task;
 }
 async start({id,digest,root,script,s,config,saveCredential,enabled}){
  let e=this.entries.get(id);if(e&&e.digest!==digest){await this.stop(id);e=null;}if(!e){e={digest,state:'checking',log:'',secrets:Object.values(config.credentials||{})};this.entries.set(id,e);}
  const configured=s.urlField&&config.settings?.[s.urlField],url=new URL(s.healthUrl);
  if(configured){const base=new URL(configured);if(base.protocol!=='http:'||!['127.0.0.1','[::1]'].includes(base.hostname)||base.username||base.password||base.search||base.hash)throw Error('Bridge URL must be HTTP loopback.');url.host=base.host;}
  let token=config.credentials?.[s.credentialField]||'';
  const probe=async()=>{const fromFile=s.tokenFile?await this.readToken(s.tokenFile):'';if(fromFile)token=fromFile;if(token&&!e.secrets.includes(token))e.secrets.push(token);try{const response=await this.fetcher(url.href,{headers:token?{Authorization:'Bearer '+token}:{},redirect:'error',signal:AbortSignal.timeout(1000)});await response.body?.cancel();if(response.status===401||response.status===403){e.log='auth_unavailable: bridge rejected the configured token';return false;}return response.ok;}catch{return false;}};
  const ready=async()=>{e.state='ready';if(token&&s.credentialField&&token!==config.credentials?.[s.credentialField])await saveCredential?.(s.credentialField,token);};
  if(await probe()){await ready();return;}
  if(!enabled){e.state='external';return;}
  if(!e.child||e.exited){e.state='starting';e.exited=false;e.log='';
   const child=this.spawn(s.command,[script,...(s.args||[])],{cwd:root,env:{...this.environment},stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false});e.child=child;
   child.on('error',error=>{e.exited=true;e.state='failed';e.log=this.redact(e,error.code||'Bridge process failed to start');});
   child.on('exit',(code,signal)=>{e.exited=true;if(e.state!=='stopped')e.state='failed';e.log=(e.log+`\nBridge exited (${code??signal}).`).slice(-6000);});
   for(const stream of [child.stdout,child.stderr])stream?.on('data',data=>{e.log=(e.log+String(data)).slice(-6000);});
  }
  const deadline=this.now()+(s.readyTimeoutMs||10000);
  while(this.now()<deadline){if(await probe()){await ready();return;}if(e.exited)break;await this.pause(250);}
  e.state='failed';throw Error('Provider bridge did not become ready. '+this.redact(e,e.log||'Check Python, the bridge port and login session. You can run the bridge manually and retry.'));
 }
 async stop(id){const e=this.entries.get(id);if(!e)return;e.state='stopped';const child=e.child;if(child&&!e.exited){child.kill('SIGTERM');if(!e.exited)await Promise.race([new Promise(resolve=>child.once('exit',resolve)),this.pause(1500)]);if(!e.exited)child.kill('SIGKILL');}this.entries.delete(id);}
 async close(){await Promise.allSettled([...this.pending.values()]);await Promise.all([...this.entries.keys()].map(id=>this.stop(id)));}
}
