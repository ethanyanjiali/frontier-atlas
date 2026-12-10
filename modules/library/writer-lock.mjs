// Local-machine writer coordination. Lock files stay outside the synced library.
import lockfile from 'proper-lockfile';
import {mkdir,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
export async function acquireWriterLock(paths,{lockRoot=join(tmpdir(),'atlas-writers-'+(process.getuid?.()??'local'))}={}){
 await mkdir(lockRoot,{recursive:true,mode:0o700});const held=[];
 try{
  const resources=[];for(const path of [paths.graphRoot,paths.artifacts]){await mkdir(path,{recursive:true});resources.push(await realpath(path));}
  for(const path of [...new Set(resources)].sort()){
   const key=createHash('sha256').update(path).digest('hex');
   held.push(await lockfile.lock(path,{lockfilePath:join(lockRoot,key+'.lock'),stale:10000,update:2000,retries:0}));
  }
 }catch(error){await Promise.allSettled(held.map(release=>release()));if(error.code==='ELOCKED')throw Object.assign(Error('This graph is already open in another Atlas backend. Use that window, close its backend, or open a different library. Debug windows use separate temporary data.'),{code:'ATLAS_LIBRARY_IN_USE'});throw error;}
 let released=false;return async()=>{if(released)return;released=true;await Promise.all(held.map(release=>release()));};
}
