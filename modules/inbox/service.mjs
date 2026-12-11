import {appItem} from './app-item.mjs';
import {HttpError} from '../../lib/http.mjs';
import {readFile,writeFile,mkdir,rename,readdir,lstat,unlink} from 'node:fs/promises';
import {join,dirname,isAbsolute,resolve} from 'node:path';import {randomUUID} from 'node:crypto';
import {acceptedName,envelope,hash} from './envelope.mjs';
export const INTERVAL=5*60*1000;
export function inboxService({store,configFile,defaultFolder,legacyFolder,automatic=false,ingest,ingestApp,removeArtifact,keepArtifact=async()=>{},migratePending=async()=>{},getProcessing=async()=>[],isReadOnly,now=()=>Date.now(),removeFile=unlink,interval=INTERVAL}){
 const activeIds=new Set(),actionIds=new Set(),urlTails=new Map(),appTails=new Map();
 async function ingestOrdered(parsed){const previous=urlTails.get(parsed.url)||Promise.resolve();const task=previous.catch(()=>{}).then(()=>ingest(parsed));urlTails.set(parsed.url,task);try{return await task;}finally{if(urlTails.get(parsed.url)===task)urlTails.delete(parsed.url);}}
 let config={enabled:false,folder:defaultFolder},timer,pending=null,lastError='',lastChecked=null,closed=false,mutating=false;
 const cleanup=async item=>{if(item.source?.type==='app')return;try{const file=join(item.legacy&&legacyFolder?legacyFolder:config.folder,item.filename),stat=await lstat(file);if(!stat.isFile()||stat.isSymbolicLink())return;if(stat.size>16384)throw Error('Remove the oversized shared-link file from the intake folder manually.');if(hash(await readFile(file))===item.digest)await removeFile(file);}catch(e){if(e.code!=='ENOENT')throw e;}};
 async function scan(force=false){
  if(closed||mutating||!config.enabled)return;
  if(pending)return pending;
  pending=(async()=>{
   lastChecked=new Date(now()).toISOString();lastError='';
   if(await isReadOnly()){lastError='This graph is read-only. Unlock it to collect shared links.';return;}
   const scheduled=new Set();
   const incoming=[];for(const folder of [...new Set([config.folder,...(legacyFolder?[legacyFolder]:[])])]){let names;try{names=await readdir(folder);}catch(e){if(e.code==='ENOENT')continue;throw e;}for(const filename of names.filter(acceptedName).sort())incoming.push({filename,folder});}
   let cursor=0;
   const worker=async()=>{while(cursor<incoming.length){
    if(closed)break;
    const {filename,folder}=incoming[cursor++];
    const file=join(folder,filename);let stat;try{stat=await lstat(file);}catch(e){if(e.code==='ENOENT')continue;throw e;}if(!stat.isFile()||stat.isSymbolicLink()||now()-stat.mtimeMs<2000)continue;
    const bytes=stat.size<=16384?await readFile(file):Buffer.from('oversized:'+stat.size),digest=hash(bytes),id=hash(filename+'\0'+digest);let item;
    if(scheduled.has(id)||actionIds.has(id))continue;scheduled.add(id);
    activeIds.add(id);
    try{
    item=await store.get(id);
    if(item)item={...item,legacy:folder===legacyFolder};
    if(item&&['review','accepted','discarded'].includes(item.status)){try{await cleanup(item);}catch(e){lastError='Saved item cleanup will retry: '+e.message;}continue;}
    if(item&&!force&&item.nextAttempt>now())continue;
    item={...item,id,filename,digest,legacy:folder===legacyFolder,at:item?.at||new Date(now()).toISOString(),status:'pending',attempts:(item?.attempts||0)+1};
    try{
     if(stat.size>16384)throw Error('Shared link exceeds 16 KB.');
     const parsed=envelope(bytes,filename);Object.assign(item,parsed);await store.save(item);
     if(await isReadOnly())throw Error('This graph is read-only.');
     const artifact=await ingestOrdered(parsed);
     item={...item,artifactId:artifact.id,title:artifact.title,status:artifact.deletedAt?'discarded':'review',error:null,nextAttempt:null};await store.save(item);
     try{await cleanup(item);}catch(e){lastError='Artifact saved; inbox file cleanup will retry: '+e.message;}
    }catch(error){item={...item,status:'error',...(error.duplicateArtifactId?{duplicateArtifactId:error.duplicateArtifactId}:{}),error:String(error.message).slice(0,400),nextAttempt:now()+Math.min(60*60*1000,interval*2**Math.min(item.attempts-1,4))};await store.save(item);}
    }finally{activeIds.delete(id);}
   }};
   const results=await Promise.allSettled(Array.from({length:3},()=>worker()));const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;
  })().catch(e=>{lastError=String(e.message).slice(0,400);}).finally(()=>{pending=null;});
  return pending;
 }
 return {
  async init(){try{const saved=JSON.parse(await readFile(configFile,'utf8'));if(typeof saved.enabled!=='boolean'||!isAbsolute(saved.folder))throw Error('Invalid Inbox configuration.');config=saved;}catch(e){if(e.code!=='ENOENT')throw e;}
   if(!await isReadOnly()){const accepted=await migratePending(await store.all());for(const id of accepted||[]){const item=await store.get(id);if(item?.status==='review')await store.save({...item,status:'accepted'});}}
   if(automatic)config.enabled=true;
   if(legacyFolder&&config.folder===legacyFolder){for(const item of await store.all())if(item.legacy===undefined)await store.save({...item,legacy:true});config={...config,folder:defaultFolder};await mkdir(dirname(configFile),{recursive:true});const temp=configFile+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(config),{mode:0o600});await rename(temp,configFile);}
   if(config.enabled)await mkdir(config.folder,{recursive:true});
   timer=setInterval(()=>void scan(),interval);timer.unref?.();void scan();return this;
  },
  async status(){const waiting=(await store.all()).filter(i=>!['accepted','discarded'].includes(i.status)).sort((a,b)=>b.at.localeCompare(a.at)||a.id.localeCompare(b.id));const unreadCount=waiting.filter(i=>['review','error'].includes(i.status)&&!i.readAt).length;const items=await Promise.all(waiting.slice(0,100).map(async item=>{try{return {...item,processing:item.artifactId?await getProcessing(item.artifactId):[]};}catch(error){return error.status===404?{...item,artifactId:null,unavailable:true,status:'error',error:'This captured artifact is in Trash or no longer available.',processing:[]}:{...item,processing:[]};}}));return {config,lastChecked,lastError,running:!!pending,intervalMinutes:interval/60000,items,total:waiting.length,unreadCount};},
  async configure(input){if(pending||mutating)throw Error('Wait for Inbox collection to finish.');if(typeof input.enabled!=='boolean')throw Error('Choose whether intake is enabled.');const folder=input.folder||config.folder;if(typeof folder!=='string'||!isAbsolute(folder))throw Error('Choose an absolute inbox folder path.');
   mutating=true;try{if(await isReadOnly())throw Error('This graph is read-only.');if(config.folder!==folder&&(await store.all()).some(i=>!['accepted','discarded'].includes(i.status)))throw Error('Finish reviewing existing Inbox items before changing folders.');
   const next={enabled:input.enabled,folder:resolve(folder)};if(next.enabled)await mkdir(next.folder,{recursive:true});await mkdir(dirname(configFile),{recursive:true});const temp=configFile+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(next),{mode:0o600});await rename(temp,configFile);config=next;}finally{mutating=false;}if(config.enabled)void scan();return this.status();
  },
  async receive(input){
   if(closed)throw new HttpError('Inbox is closing.',503);
   const item=appItem(input),previous=appTails.get(item.id)||Promise.resolve();
   const task=previous.catch(()=>{}).then(async()=>{
    if(await isReadOnly())throw new HttpError('This graph is read-only.',403);
    if(!ingestApp)throw new HttpError('Local app intake is unavailable.',503);
    if(actionIds.has(item.id))throw new HttpError('This Inbox item is busy; retry shortly.',503);activeIds.add(item.id);try{
     const prior=await store.get(item.id);
     if(prior?.contentHash&&prior.contentHash!==item.contentHash)throw new HttpError('This export key was already used for different content.',409);
     if(prior&&['review','accepted','discarded'].includes(prior.status))return {id:prior.artifactId,status:prior.status,duplicate:true};
     const receipt={id:item.id,digest:item.digest,contentHash:item.contentHash,filename:item.filename,title:item.title,source:{type:'app',app:item.source.app},idempotencyKey:item.idempotencyKey,at:prior?.at||new Date(now()).toISOString(),status:'pending'};
     await store.save(receipt);
     try{const artifact=await ingestApp(item);await store.save({...receipt,artifactId:artifact.id,title:artifact.title,status:artifact.inboxState==='kept'?'accepted':'review'});return {id:artifact.id,status:artifact.inboxState==='kept'?'accepted':'review'};}
     catch(error){await store.save({...receipt,status:'error',error:'Could not save this export. Resend it from Codeviz.'});throw new HttpError(error.status?error.message:'Could not save this export. Retry from Codeviz.',error.status||503);}
    }finally{activeIds.delete(item.id);}
   });appTails.set(item.id,task);try{return await task;}finally{if(appTails.get(item.id)===task)appTails.delete(item.id);}
  },
  scan,
  busy:()=>!!pending||mutating||appTails.size>0,
  async action(id,action){if(activeIds.has(id)||mutating)throw Error('This Inbox item is busy; try again shortly.');mutating=true;try{actionIds.add(id);if(await isReadOnly())throw Error('This graph is read-only.');const item=await store.get(id);if(!item)throw Error('Inbox item not found.');if(item.status==='pending')throw Error('This Inbox item is still being saved.');if(action==='retry'){await store.save({...item,nextAttempt:0});}
   else if(action==='read'){await store.save({...item,readAt:item.readAt||new Date(now()).toISOString()});}
   else if(action==='accept'){if(item.status!=='review')throw Error('Save the artifact before accepting it.');await keepArtifact(item.artifactId);await store.save({...item,status:'accepted'});await cleanup(item);}
   else if(action==='discard'){if(item.artifactId)try{await removeArtifact(item.artifactId);}catch(error){if(error.status!==404)throw error;}await store.save({...item,status:'discarded'});await cleanup(item);}
   else throw Error('Unknown Inbox action.');}finally{actionIds.delete(id);mutating=false;}
   if(action==='retry'&&!pending)await scan(true);return this.status();
  },
  async close(){closed=true;clearInterval(timer);await pending;await Promise.allSettled([...appTails.values()]);}
 };
}
