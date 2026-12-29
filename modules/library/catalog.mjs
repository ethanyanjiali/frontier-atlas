// Registry mutations own only atlas.json and newly-created graph directories.
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {atlasPaths,atlasRegistry} from '../../lib/storage-paths.mjs';
import {validateGraphData} from '../graph/state.mjs';
import {acquireWriterLock} from './writer-lock.mjs';
// The central node is canonical for the graph label. Registry identity/path stay fixed.
async function graphLabels(location,manifest){
 return Promise.all(manifest.graphs.map(async entry=>{
  try{const data=JSON.parse(await readFile(join(location.path,entry.directory||'Graphs/'+entry.id,'graph.json'),'utf8'));validateGraphData(data);return {...entry,name:data.nodes.find(n=>n.id==='world').title};}
  catch{return entry;} // A missing synced sibling must not prevent opening a healthy graph.
 }));
}
// Boot and Settings need only registry entries. Sidebar refresh reconciles labels.
export async function registeredGraphs(location,graphId){
 const {manifest,id}=await atlasRegistry(location.path,graphId);
 return {libraryId:manifest.libraryId,currentGraphId:id,graphs:manifest.graphs.map(({id,name})=>({id,name}))};
}
export async function listGraphs(location,graphId,{synchronize=true}={}){
 const paths=await atlasPaths('',{config:{dataRoot:location.path},graphId});
 const file=join(paths.root,'atlas.json');let manifest=JSON.parse(await readFile(file,'utf8')),graphs=await graphLabels(location,manifest);
 if(synchronize&&graphs.some((g,i)=>g.name!==manifest.graphs[i].name)){
  let release;
  try{
   release=await acquireWriterLock({graphRoot:location.path,artifacts:location.path});
   manifest=JSON.parse(await readFile(file,'utf8'));graphs=await graphLabels(location,manifest);
   if(graphs.some((g,i)=>g.name!==manifest.graphs[i].name)){const temp=file+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify({...manifest,graphs},null,2),{flag:'wx'});await rename(temp,file);}
  }catch(error){if(error.code!=='ATLAS_LIBRARY_IN_USE')throw error;}
  finally{await release?.();}
 }
 return {libraryId:paths.libraryId,currentGraphId:paths.graphId,graphs:graphs.map(({id,name})=>({id,name}))};
}
export async function addGraph(location,name){
 if(typeof name!=='string'||!name.trim()||name.trim().length>80||/[\u0000-\u001f]/.test(name))throw Error('Enter a graph name of 1–80 characters.');
 await listGraphs(location); // Validate before acquiring the registry-only lease.
 const release=await acquireWriterLock({graphRoot:location.path,artifacts:location.path});
 try{
  await listGraphs(location,undefined,{synchronize:false});
  const manifestFile=join(location.path,'atlas.json'),manifest=JSON.parse(await readFile(manifestFile,'utf8'));
  const id=randomUUID(),label=name.trim(),slug=label.normalize('NFKD').replace(/[^a-zA-Z0-9 -]/g,'').trim().replace(/ +/g,'-').slice(0,60)||'Graph';
  const entry={id,name:label,directory:'Graphs/'+slug+'--'+id.slice(0,8)},root=join(location.path,entry.directory);
  await mkdir(root); // Exclusive: never overwrite another graph or an incomplete attempt.
  for(const directory of ['Artifacts','Discussions','Understanding','Layouts','Workspace'])await mkdir(join(root,directory));
  await writeFile(join(root,'graph.json'),JSON.stringify({schema:1,revision:0,nodes:[{id:'world',uuid:randomUUID(),title:label,parent:null,x:0,y:0}],history:[]}),{flag:'wx'});
  const next={...manifest,graphs:[...manifest.graphs,entry]},temp=manifestFile+'.'+randomUUID()+'.tmp';
  await writeFile(temp,JSON.stringify(next,null,2),{flag:'wx'});await rename(temp,manifestFile);
  return {id,name:label};
 }finally{await release();}
}
