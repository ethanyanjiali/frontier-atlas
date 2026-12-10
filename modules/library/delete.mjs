// Delete one stopped graph. Registry publication precedes file removal so a failed
// removal can never leave a live catalog entry pointing at partially deleted data.
import {readFile,writeFile,rename,rm,lstat,realpath,readdir} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {atlasPaths} from '../../lib/storage-paths.mjs';
import {acquireWriterLock} from './writer-lock.mjs';
export async function deleteGraph(location,id){
 const releases=[];let temp;
 try{
  releases.push(await acquireWriterLock({graphRoot:location.path,artifacts:location.path}));
  const paths=await atlasPaths('',{config:{dataRoot:location.path},graphId:id});
  const file=join(paths.root,'atlas.json'),manifest=JSON.parse(await readFile(file,'utf8'));
  if(manifest.graphs.length<2)throw Error('Create another graph before deleting the last graph.');
  // Never follow a graph directory alias to data outside this library.
  if((await lstat(paths.graphRoot)).isSymbolicLink()||await realpath(dirname(paths.graphRoot))!==join(await realpath(paths.root),'Graphs'))throw Error('Cannot delete an aliased graph directory.');
  releases.push(await acquireWriterLock(paths));
  const graphs=manifest.graphs.filter(g=>g.id!==id),defaultGraphId=manifest.defaultGraphId===id?graphs[0].id:manifest.defaultGraphId;
  temp=file+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify({...manifest,graphs,defaultGraphId},null,2),{flag:'wx'});await rename(temp,file);temp=null;
  // Release directory leases before removing their paths.
  await releases.pop()();
  const failures=[];
  try{await rm(paths.graphRoot,{recursive:true,force:true});}catch{failures.push(paths.graphRoot);}
  // Only library-owned intake folders. Custom/shared external inboxes stay intact.
  const inbox=join(paths.root,'Inbox');
  try{if(!(await lstat(inbox)).isSymbolicLink())for(const name of await readdir(inbox)){if(name===id||name.endsWith('--'+id.slice(0,8))){const path=join(inbox,name);try{await rm(path,{recursive:true,force:true});}catch{failures.push(path);}}}}catch(error){if(error.code!=='ENOENT')failures.push(inbox);}
  return {graphId:id,nextGraphId:defaultGraphId,cleanupPending:failures};
 }finally{while(releases.length)await releases.pop()();if(temp)await rm(temp,{force:true});}
}
