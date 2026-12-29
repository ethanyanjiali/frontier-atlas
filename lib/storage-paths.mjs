import {readFile,stat} from 'node:fs/promises';
import {join,isAbsolute,resolve} from 'node:path';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Resolve graph identity without hydrating graph files. The backend still opens
// the requested graph through atlasPaths before initializing any store.
export async function atlasRegistry(dataRoot,graphId){
  if(!isAbsolute(dataRoot))throw Error('Atlas dataRoot must be an absolute directory.');
  const root=resolve(dataRoot),manifest=JSON.parse(await readFile(join(root,'atlas.json'),'utf8'));
  if(manifest.schema!==1||!uuid.test(manifest.libraryId)||!Array.isArray(manifest.graphs)||!manifest.graphs.length)throw Error('Invalid Atlas library manifest.');
  const ids=new Set(),directories=new Set();for(const g of manifest.graphs){const directory=g.directory||'Graphs/'+g.id;if(!uuid.test(g.id)||ids.has(g.id)||typeof g.name!=='string'||!g.name.trim()||!/^Graphs\/[A-Za-z0-9][A-Za-z0-9._ -]{0,150}$/.test(directory)||directories.has(directory.toLowerCase()))throw Error('Invalid graph registry.');ids.add(g.id);directories.add(directory.toLowerCase());}
  const id=graphId||manifest.defaultGraphId;if(!ids.has(id))throw Error('Requested Atlas graph does not exist.');
  return {root,manifest,id};
}
export async function atlasPaths(dataDirectory,{graphId,config:providedConfig}={}){
 let config=providedConfig;try{if(!config)config=JSON.parse(await readFile(join(dataDirectory,'storage.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;config={};}
 if(config.dataRoot){
  const {root,manifest,id}=await atlasRegistry(config.dataRoot,graphId);
  const entry=manifest.graphs.find(g=>g.id===id),graphRoot=join(root,entry.directory||'Graphs/'+id);
  // Configured libraries must already exist. Never silently seed missing synced data.
  if(!(await stat(join(graphRoot,'graph.json'))).isFile())throw Error('The requested graph file is unavailable.');
  return {root,legacyBrowserImport:manifest.graphs.find(g=>g.id===id).legacyBrowserImport===true,graphId:id,libraryId:manifest.libraryId,name:manifest.graphs.find(g=>g.id===id).name,graphRoot,planning:join(graphRoot,'Planning'),projects:join(graphRoot,'Projects'),graph:join(graphRoot,'graph.json'),artifacts:join(graphRoot,'Artifacts'),discussions:join(graphRoot,'Discussions','discussions.json'),understanding:join(graphRoot,'Understanding','understanding.json'),layout:join(graphRoot,'Layouts','tiles.json'),workspace:join(graphRoot,'Workspace','state.json')};
 }
 if(config.artifacts!==undefined&&(typeof config.artifacts!=='string'||!isAbsolute(config.artifacts)))throw Error('Artifact storage requires an absolute directory in storage.json.');
 return {root:dataDirectory,legacyBrowserImport:true,graphId:'legacy',graphRoot:dataDirectory,planning:join(dataDirectory,'Planning'),projects:join(dataDirectory,'Projects'),graph:join(dataDirectory,'graph.json'),artifacts:config.artifacts||join(dataDirectory,'artifacts'),discussions:join(dataDirectory,'discussions.json'),understanding:join(dataDirectory,'understanding.json'),layout:join(dataDirectory,'tile-layout.json'),workspace:join(dataDirectory,'workspace.json')};
}
export async function artifactDirectory(dataDirectory){return (await atlasPaths(dataDirectory)).artifacts;}
