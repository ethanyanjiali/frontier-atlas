// One-way archive updates. Stage new graph directories, then atomically switch the registry.
import {readFile,mkdir,rename,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';import {randomUUID} from 'node:crypto';
import {importLibrary,inspectArchive,exportLibrary} from './transfer.mjs';
import {listGraphs} from './catalog.mjs';import {atlasPaths} from '../../lib/storage-paths.mjs';
import {acquireWriterLock} from './writer-lock.mjs';
export async function planGraphImport(location,file){
 const archive=await inspectArchive(file),catalog=await listGraphs(location),byId=new Map(catalog.graphs.map(g=>[g.id,g]));
 return {fingerprint:archive.fingerprint,graphs:archive.graphs.map(g=>({...g,action:byId.has(g.id)?'update':'add',localName:byId.get(g.id)?.name})),bytes:archive.bytes};
}
export async function updateLibrary({location,file,expectedFingerprint},{publish=rename}={}){
 // Validate every archive byte before touching the destination registry or stopping any file ownership lease.
 const staging=join(location.path,'.incoming-'+randomUUID());await mkdir(staging);
 const releases=[],installed=[];let committed=false,backup=null,manifestTemp;
 try{
  const incoming=await importLibrary({file,parent:staging});
  if(expectedFingerprint&&incoming.fingerprint!==expectedFingerprint)throw Error('Archive changed since confirmation. Choose it again.');
  releases.push(await acquireWriterLock({graphRoot:location.path,artifacts:location.path}));
  const catalog=await listGraphs(location),manifestFile=join(location.path,'atlas.json'),original=await readFile(manifestFile,'utf8'),manifest=JSON.parse(original);
  const matched=incoming.graphs.filter(g=>catalog.graphs.some(old=>old.id===g.id));
  const oldPaths=[];
  for(const graph of matched){const paths=await atlasPaths('',{config:{dataRoot:location.path},graphId:graph.id});releases.push(await acquireWriterLock(paths));oldPaths.push(paths.graphRoot);}
  if(matched.length){const backups=join(location.path,'Backups');await mkdir(backups,{recursive:true});backup=join(backups,'Before-update-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8)+'.atlas-library');await exportLibrary({location,graphIds:matched.map(g=>g.id),destination:backup});}
  const replacements=new Map();
  for(const graph of incoming.graphs){const source=await atlasPaths('',{config:{dataRoot:incoming.location.path},graphId:graph.id});const directory='Graphs/'+graph.id+'--'+randomUUID().slice(0,8),target=join(location.path,directory);await rename(source.graphRoot,target);installed.push(target);replacements.set(graph.id,{id:graph.id,name:graph.name,directory});}
  const next={...manifest,graphs:manifest.graphs.map(g=>replacements.get(g.id)||g).concat([...replacements.values()].filter(g=>!catalog.graphs.some(old=>old.id===g.id)))};
  if(await readFile(manifestFile,'utf8')!==original)throw Error('Library registry changed during import. Please retry.');
  manifestTemp=manifestFile+'.'+randomUUID()+'.tmp';await writeFile(manifestTemp,JSON.stringify(next,null,2),{flag:'wx',mode:0o600});await publish(manifestTemp,manifestFile);committed=true;
  // Release path-based leases before retiring old directories. They are preserved in the verified archive.
  while(releases.length)await releases.pop()();
  const cleanup=await Promise.allSettled(oldPaths.map(path=>rm(path,{recursive:true,force:true})));
  return {updated:matched.length,added:incoming.graphs.length-matched.length,backup,cleanupPending:cleanup.some(r=>r.status==='rejected'),location};
 }finally{
  while(releases.length)await releases.pop()();
  if(!committed)for(const path of installed)await rm(path,{recursive:true,force:true});
  if(manifestTemp)await rm(manifestTemp,{force:true});
  await rm(staging,{recursive:true,force:true});
 }
}
