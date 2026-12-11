import {atlasPaths} from '../../lib/storage-paths.mjs';
import {readFile} from 'node:fs/promises';
import {listGraphs} from './catalog.mjs';
// Read presentation policy without starting every graph backend or acquiring writers.
export async function intakeCatalog(location,lastGraphId){
 if(!location)return {graphs:[],default_graph:null};
 const catalog=await listGraphs(location,lastGraphId,{synchronize:false});
 const graphs=await Promise.all(catalog.graphs.map(async graph=>{
  try{const paths=await atlasPaths('',{config:{dataRoot:location.path},graphId:graph.id});let state;try{state=JSON.parse(await readFile(paths.workspace,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
   if(state&&(!state.value||typeof state.value!=='object'||Array.isArray(state.value)))throw Error('Invalid workspace policy');
   return {...graph,readOnly:state?.value?.['atlas:graph-read-only']==='true'};
  }catch{return {...graph,readOnly:true};}
 }));
 return {graphs,default_graph:graphs.find(g=>g.id===lastGraphId&&!g.readOnly)?.id||graphs.find(g=>!g.readOnly)?.id||null};
}
