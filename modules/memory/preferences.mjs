// Private to this Atlas installation and library. No graph data or evidence
// pointers enter a shared preference. Each published ID has one immutable file.
import {randomUUID} from 'node:crypto';
import {link,lstat,mkdir,open,readdir,rm,writeFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {HttpError} from '../../lib/http.mjs';
import {redact} from './claims.mjs';

// Chromium reserves Preferences in the profile. On case-insensitive volumes
// a lowercase path resolves to that file too. Keep real legacy folders in place.
export async function preferencePath(config,library){
 const legacy=join(config,'preferences');
 const info=await lstat(legacy).catch(e=>{if(e.code!=='ENOENT')throw e;});
 return join(info?.isDirectory()?legacy:join(config,'atlas-memory-preferences'),library);
}

function validate(text){
 if(typeof text!=='string'||!text.trim()||text.length>400||/[\r\n\0]|(?:https?:\/\/|file:|\/Users\/|\/home\/)|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/i.test(text)||redact(text)!==text)
  throw new HttpError('Use one short preference without links, paths, IDs or secrets.');
 return text.trim();
}
export class Preferences {
 constructor({preferenceDirectory,graphId,canWrite}){
  this.root=preferenceDirectory;this.graphId=graphId;this.canWrite=canWrite;
 }
 path(scope){
  if(scope!=='personal'&&scope!=='graph')throw new HttpError('Select a sharing scope.');
  return join(this.root,scope==='personal'?scope:'graph-'+this.graphId);
 }
 async read(scope){
  const dir=this.path(scope);
  const info=await lstat(dir).catch(e=>{if(e.code!=='ENOENT')throw e;});
  if(!info)return [];
  if(!info.isDirectory())throw new HttpError('Preference storage is unavailable.',409);
  const rows=[];
  for(const file of (await readdir(dir)).sort()){
   if(!/^[0-9a-f-]{36}\.txt$/.test(file))continue;
   const handle=await open(join(dir,file),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK).catch(e=>{if(e.code!=='ENOENT')throw e;});
   if(!handle)continue;
   try{
    const stat=await handle.stat();
    if(!stat.isFile()||stat.size>2048)throw new HttpError('Invalid preference file.',409);
    rows.push({id:file.slice(0,-4),scope,text:validate(await handle.readFile('utf8'))});
   }finally{await handle.close();}
  }
  return rows;
 }
 async list(){return [...await this.read('graph'),...await this.read('personal')];}
 async change({scope,text,id,action,confirm}){
  if(!await this.canWrite())throw new HttpError('This graph is read-only.',423);
  if(confirm!==true)throw new HttpError('Review the exact preference and its destination.');
  const dir=this.path(scope),existing=await this.read(scope);
  if(action==='unshare'){
   if(!existing.some(p=>p.id===id&&p.text===text))throw new HttpError('The preference changed. Refresh and retry.',409);
   await rm(join(dir,id+'.txt'));
   return;
  }
  const value=validate(text);
  if(existing.some(p=>p.text===value))return;
  if(existing.length>=100)throw new HttpError('Remove an older shared preference first.',409);
  await mkdir(dir,{recursive:true,mode:0o700});
  if(!(await lstat(dir)).isDirectory())throw new HttpError('Unsafe preference directory.',409);
  const key=randomUUID(),tmp=join(dir,key+'.tmp');
  await writeFile(tmp,value,{flag:'wx',mode:0o600});
  try{await link(tmp,join(dir,key+'.txt'));}finally{await rm(tmp,{force:true});}
 }
}
