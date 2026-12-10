import {createReadStream} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,open,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
export const REPOSITORY='ethanyanjiali/frontier-atlas-downloads';
const origin='https://github.com/'+REPOSITORY;
export const RELEASE_FEED='https://raw.githubusercontent.com/'+REPOSITORY+'/main/releases.json';
const version=v=>{const m=/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(v||'');return m?m.slice(1).map(Number):null;};
export function compareVersions(a,b){const x=version(a),y=version(b);if(!x||!y)throw Error('Invalid stable version.');for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;}
function assetURL(url,tag,name){const expected=origin+'/releases/download/'+encodeURIComponent(tag)+'/'+encodeURIComponent(name);if(url!==expected)throw Error('Untrusted update asset URL.');return url;}
export function candidates(releases,current){if(!Array.isArray(releases))throw Error('Invalid release feed.');return releases.filter(r=>!r.draft&&!r.prerelease&&version(r.tag_name)&&compareVersions(r.tag_name,current)>0).sort((a,b)=>compareVersions(b.tag_name,a.tag_name));}
export function validateManifest(m,release,{platform,arch,systemVersion,librarySchema=1}){
 if(m?.schema!==1||m.version!==release.tag_name.replace(/^v/,'')||!Array.isArray(m.assets))throw Error('Invalid update manifest.');
 if(m.librarySchema!==librarySchema)return null;
 const item=m.assets.find(a=>a.platform===platform&&a.arch===arch);if(!item)return null;
 if(typeof item.minimumOS!=='string'||!version(item.minimumOS))throw Error('Invalid minimum OS.');
 const normalized=systemVersion.split('.').concat(['0','0']).slice(0,3).join('.');if(compareVersions(normalized,item.minimumOS)<0)return null;
 const expected=`Atlas-${m.version}-mac-arm64.zip`;
 if(platform!=='darwin'||arch!=='arm64')return null;
 if(item.name!==expected||!Number.isSafeInteger(item.size)||item.size<=0||item.size>2*1024**3||!/^[a-f0-9]{64}$/.test(item.sha256))throw Error('Invalid update asset.');
 const asset=release.assets?.find(a=>a.name===item.name);if(!asset||asset.size!==item.size)throw Error('Release asset size mismatch.');
 return {...item,url:assetURL(asset.browser_download_url,release.tag_name,item.name),version:m.version,notes:String(release.body||'').slice(0,30000),releaseURL:origin+'/releases/tag/'+encodeURIComponent(release.tag_name)};
}
// Only public GitHub release traffic, never credentials or library contents.
async function response(fetcher,url,signal){
 for(let n=0;n<6;n++){
  const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.username||parsed.password||(!['api.github.com','github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(parsed.hostname)&&url!==RELEASE_FEED))throw Error('Untrusted download redirect.');
  const res=await fetcher(url,{signal,redirect:'manual',headers:{Accept:'application/json','User-Agent':'Atlas-desktop-updater'}});
  if([301,302,303,307,308].includes(res.status)){url=new URL(res.headers.get('location'),url).href;continue;}
  if(!res.ok){const error=Error('Update service returned HTTP '+res.status+'.');error.status=res.status;throw error;}return res;
 }throw Error('Too many update redirects.');
}
async function json(fetcher,url,signal){const res=await response(fetcher,url,signal);let size=0;const chunks=[];for await(const chunk of res.body){size+=chunk.length;if(size>1024*1024)throw Error('Update metadata too large.');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString());}
export class DesktopUpdater{
 constructor({currentVersion,platform,arch,systemVersion,cacheDirectory,enabled,fetcher=fetch,onChange=()=>{}}){Object.assign(this,{currentVersion,platform,arch,systemVersion,cacheDirectory,enabled,fetcher,onChange});this.state={phase:'idle',currentVersion};this.file=null;this.pending=null;this.started=false;}
 emit(patch){this.state={...this.state,...patch};this.onChange(this.snapshot());}
 snapshot(){return structuredClone(this.state);}
 async status(){if(!await this.enabled()){this.cancel();return {...this.snapshot(),phase:'disabled',message:'Updates are disabled in developer mode or an unpackaged app. Use local source Refresh.'};}return this.snapshot();}
 cancel(){this.controller?.abort();}
 async start(){if(this.started)return this.status();this.started=true;return this.check();}
 async check(){if(['installing','ready'].includes(this.state.phase))return this.status();if(!await this.enabled())return this.status();if(this.pending)return this.pending;this.pending=this.runCheck().finally(()=>{this.pending=null;});return this.pending;}
 async runCheck(){this.controller=new AbortController();const timer=setTimeout(()=>this.controller.abort(),20000);this.emit({phase:'checking',error:null});try{
 let releases;try{releases=await json(this.fetcher,'https://api.github.com/repos/'+REPOSITORY+'/releases?per_page=30',this.controller.signal);}catch(error){if(![403,429].includes(error.status))throw error;releases=await json(this.fetcher,RELEASE_FEED,this.controller.signal);}let chosen=null;const newer=candidates(releases,this.currentVersion);
 for(const release of newer){const manifest=release.assets?.find(a=>a.name==='atlas-update.json');if(!manifest)continue;
 const data=await json(this.fetcher,assetURL(manifest.browser_download_url,release.tag_name,'atlas-update.json'),this.controller.signal);
 chosen=validateManifest(data,release,this);if(chosen)break;}
 if(!await this.enabled())return this.status();
 if(this.state.release?.version!==chosen?.version)this.file=null;
 this.emit({phase:chosen?(this.file?'downloaded':'available'):'current',release:chosen,checkedAt:new Date().toISOString(),message:chosen?'':newer.length?'No compatible update is available for this installation.':'Atlas is up to date.'});
 }catch(e){this.emit({phase:'error',error:e.name==='AbortError'?'Update check cancelled or timed out.':e.message});}finally{clearTimeout(timer);}return this.status();}
 async download(){if(['installing','ready'].includes(this.state.phase))return this.status();if(!await this.enabled())return this.status();if(this.pending)return this.pending;if(!this.state.release)throw Error('Check for a compatible update first.');this.pending=this.runDownload().finally(()=>{this.pending=null;});return this.pending;}
 async runDownload(){const item=this.state.release;this.controller=new AbortController();const timer=setTimeout(()=>this.controller.abort(),20*60*1000);let temp,handle;this.emit({phase:'downloading',received:0,total:item.size,error:null});try{
 await mkdir(this.cacheDirectory,{recursive:true});temp=join(this.cacheDirectory,randomUUID()+'.partial');handle=await open(temp,'wx',0o600);
 const res=await response(this.fetcher,item.url,this.controller.signal),hash=createHash('sha256');let received=0,last=0;
 for await(const chunk of res.body){if(!await this.enabled())throw Error('Download stopped because developer mode was enabled.');received+=chunk.length;if(received>item.size)throw Error('Update download is larger than expected.');hash.update(chunk);await handle.writeFile(chunk);if(Date.now()-last>200){this.emit({received});last=Date.now();}}
 if(received!==item.size||hash.digest('hex')!==item.sha256)throw Error('Update verification failed. The download was discarded.');
 await handle.sync();await handle.close();handle=null;const file=join(this.cacheDirectory,item.name);await rename(temp,file);temp=null;this.file=file;this.emit({phase:'downloaded',received});
 }catch(e){this.emit({phase:'error',error:e.name==='AbortError'?'Download cancelled or timed out.':e.message});}finally{clearTimeout(timer);await handle?.close();if(temp)await unlink(temp).catch(()=>{});}return this.status();}
 async install({prepare,restart}){
 if(this.installing)return this.installing;
 this.installing=(async()=>{try{if(!await this.enabled())return this.status();await this.check();if(!this.state.release)return this.status();if(!this.file)await this.download();if(!this.file||this.state.phase==='error')return this.status();const file=await this.verifiedFile();this.emit({phase:'installing',error:null});await prepare(file,this.state.release);if(!await this.enabled())throw Error('Installation stopped because developer mode was enabled.');this.emit({phase:'ready'});if(!await restart())this.emit({phase:'ready',message:'Update verified. Finish active work, then choose Install and restart.'});return this.status();}catch(error){this.emit({phase:'error',error:error.message});return this.status();}})().finally(()=>{this.installing=null;});return this.installing;
 }
 async verifiedFile(){if(!await this.enabled())throw Error('Updates are disabled in developer mode.');if(!this.file)throw Error('Download and verify an update first.');const hash=createHash('sha256');let size=0;for await(const bytes of createReadStream(this.file)){size+=bytes.length;hash.update(bytes);}if(size!==this.state.release.size||hash.digest('hex')!==this.state.release.sha256){this.file=null;this.emit({phase:'error',error:'Downloaded file changed. Download the update again.'});throw Error(this.state.error);}return this.file;}
}
