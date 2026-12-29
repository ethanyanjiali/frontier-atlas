import {lstat,readFile,writeFile,mkdir,rename,unlink,copyFile,rm} from 'node:fs/promises';
import {join,dirname,relative,sep} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {constants,createReadStream} from 'node:fs';

const optional=async path=>lstat(path).catch(error=>{if(error.code!=='ENOENT')throw error;return null;});
export async function safePath(root,path){
 const parts=relative(root,path).split(sep);
 if(parts[0]==='..')throw Error('Invalid transfer path.');
 let current=root;
 for(const part of parts){
  current=join(current,part);
  if((await optional(current))?.isSymbolicLink())throw Error('Move requires local files without symbolic links.');
 }
}
async function verify(path,entry){
 const info=await lstat(path);
 if(!info.isFile()||info.size!==entry.size)throw Error('Missing or incomplete artifact file.');
 const hash=createHash('sha256');
 for await(const part of createReadStream(path))hash.update(part);
 if(hash.digest('hex')!==entry.sha256)throw Error('Artifact file failed verification.');
}

// Only called under both writer locks. Prepare and verify every replacement
// before publishing destination indexes, then retire the source records last.
export function moveFiles(root,config){
 const install=new Map(),retire=new Map(),objects=new Map();
 const stage=(map,path,data)=>map.set(path,data===null||Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data)));
 const tx={
  set:(path,data)=>stage(install,path,data),
  retire:(path,data)=>stage(retire,path,data),
  async move(src,dst){
   await safePath(root,src);await safePath(root,dst);
   if(await optional(dst))throw Error('The destination already contains this transcript.');
   tx.set(dst,await readFile(src));tx.retire(src,null);
  },
  object(src,dst,entry){
   if(objects.has(dst)&&objects.get(dst).entry.sha256!==entry.sha256)throw Error('Conflicting artifact objects.');
   objects.set(dst,{src,entry});
  },
  async commit(publish=rename){
   const id=randomUUID(),backup=join(root,'Backups','Before-move-'+id);
   await safePath(root,backup);await mkdir(backup,{recursive:true,mode:0o700});
   const prepared=[],temps=[],done=[],manifest=[];
   try{
    for(const [dst,{src,entry}] of objects){
     await safePath(root,src);await safePath(root,dst);
     if(await optional(dst)){await verify(dst,entry);continue;}
     await mkdir(dirname(dst),{recursive:true});
     const tmp=dst+'.'+id;temps.push(tmp);
     await copyFile(src,tmp,constants.COPYFILE_EXCL);
     await verify(tmp,entry);
     prepared.push({path:dst,tmp});
    }
    for(const [path,data] of [...install,...retire]){
     const local=!path.startsWith(root+sep);
     const base=local?config:root;
     await safePath(base,path);
     const exists=await optional(path);
     if(!exists&&!data)continue;
     if(exists&&!exists.isFile())throw Error('Expected a local file.');
     const sub=relative(base,path);
     const old=exists?join(local?join(config,'move-backups',id):backup,sub):null;
     if(old){
      await safePath(base,old);
      await mkdir(dirname(old),{recursive:true,mode:0o700});
      await copyFile(path,old,constants.COPYFILE_EXCL);
     }
     const tmp=data?path+'.'+id:null;
     if(tmp){
      await mkdir(dirname(path),{recursive:true});temps.push(tmp);
      await writeFile(tmp,data,{flag:'wx',mode:0o600});
     }
     prepared.push({path,tmp,old});
     manifest.push({path:sub,local,existed:!!old});
    }
    await writeFile(join(backup,'files.json'),JSON.stringify({id,files:manifest}),{flag:'wx',mode:0o600});
    for(const f of prepared){
     if(f.tmp)await publish(f.tmp,f.path);
     else await unlink(f.path);
     done.push(f);
    }
    return backup;
   }catch(error){
    let failed=false;
    for(const {path,old} of done.reverse()){
     try{
      if(!old)await unlink(path);
      else{const tmp=path+'.restore-'+id;temps.push(tmp);await copyFile(old,tmp,constants.COPYFILE_EXCL);await rename(tmp,path);}
     }catch{failed=true;}
    }
    if(failed)throw Error('Move interrupted. Restore the backup at '+backup);
    throw error;
   }finally{await Promise.allSettled(temps.map(file=>rm(file,{force:true})));}
  }
 };
 return tx;
}
