// Graph writer lease is owned by the backend. Serialize only short, local commits.
import {randomUUID} from 'node:crypto';
import {open, mkdir, lstat, rename, rm} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {HttpError} from '../../lib/http.mjs';

const limit=64*1024*1024;
const valid=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const stale=()=>new HttpError('Memory changed. Refresh before saving.',409);

export class Ledger {
 constructor({directory,graphId,canWrite}){
  this.directory=directory;
  this.graphId=graphId;
  this.canWrite=canWrite;
  this.queue=Promise.resolve();
  this.seen=new Set();
 }
 path(id){
  if(!valid(id))throw new HttpError('Invalid project.',400);
  return join(this.directory,id+'.json');
 }
 async read(id){
  const path=this.path(id);
  let file;
  try{
   if(!(await lstat(this.directory)).isDirectory())throw Error();
   file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
   const info=await file.stat();
   if(!info.isFile()||info.nlink!==1||info.size>limit)throw Error();
   const data=JSON.parse(await file.readFile('utf8'));
   if(data.schema!==1||data.graphId!==this.graphId||data.projectId!==id||!valid(data.version)||
      !Array.isArray(data.revisions)||data.revisions.some((r,i)=>!valid(r.id)||r.parent!==(data.revisions[i-1]?.id??null)||!Array.isArray(r.claims)))throw Error();
   this.seen.add(id);
   return data;
  }catch(error){
   if(!file&&error.code==='ENOENT'&&!this.seen.has(id)&&!await lstat(path+'.initialized').catch(e=>{if(e.code!=='ENOENT')throw e;}))return {schema:1,graphId:this.graphId,projectId:id,version:null,revisions:[],rejected:[],cursor:{},blocked:[]};
   throw new HttpError('Saved memory is unavailable. Check local storage or restore a backup.',503);
  }finally{await file?.close();}
 }
 change(id,version,mutate){
  const task=this.queue.then(async()=>{
   if(!await this.canWrite())throw new HttpError('This graph is read-only.',423);
   const data=await this.read(id);
   if(data.version!==version)throw stale();
   await mutate(data);
   data.version=randomUUID();
   const bytes=JSON.stringify(data);
   if(Buffer.byteLength(bytes)>limit)throw new HttpError('Memory storage limit reached. Your previous revision is safe.',413);
   await mkdir(this.directory,{recursive:true,mode:0o700});
   if(!(await lstat(this.directory)).isDirectory())throw new HttpError('Unsafe memory directory.',409);
   const tmp=join(this.directory,randomUUID()+'.tmp');
   try{
    const f=await open(tmp,'wx',0o600);
    try{await f.writeFile(bytes);await f.sync();}finally{await f.close();}
    if(!await this.canWrite())throw new HttpError('This graph is read-only.',423);
    if((await this.read(id)).version!==version)throw stale();
    const path=this.path(id);
    if(version===null){
     const marker=await open(path+'.initialized','wx',0o600);
     try{await marker.close();await rename(tmp,path);}
     catch(error){await rm(path+'.initialized',{force:true});throw error;}
    }else await rename(tmp,path);
    this.seen.add(id);
   }finally{await rm(tmp,{force:true});}
   return data;
  });
  this.queue=task.catch(()=>{});
  return task;
 }
}
