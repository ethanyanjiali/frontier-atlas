import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join,isAbsolute} from 'node:path';
import {randomUUID} from 'node:crypto';
import {atlasPaths} from '../../lib/storage-paths.mjs';
import {validateGraphData} from '../graph/state.mjs';
// All sync vendors expose the same folder contract. No account-specific paths in feature code.
export async function inspectLibrary(location){
 if(location?.type!=='folder'||!isAbsolute(location.path))throw Error('Choose an absolute library folder.');
 const root=resolve(location.path),manifest=JSON.parse(await readFile(join(root,'atlas.json'),'utf8'));
 // Reuse the resolver with an injected locator rather than duplicating registry validation.
 const paths=await atlasPaths('',{config:{dataRoot:root}});
 validateGraphData(JSON.parse(await readFile(paths.graph,'utf8')));
 return {location:{type:'folder',path:root},name:paths.name,libraryId:manifest.libraryId};
}
export async function createLibrary(parent,name='My knowledge'){
 if(!isAbsolute(parent)||typeof name!=='string'||!name.trim()||name.length>80)throw Error('Choose a folder and a graph name.');
 // Create a new child folder exclusively; never seed/overwrite a selected existing folder.
 const root=join(parent,'Atlas Library');await mkdir(root);
 const id=randomUUID(),directory='Graphs/Graph--'+id.slice(0,8),graphRoot=join(root,directory);await mkdir(graphRoot,{recursive:true});
 await writeFile(join(graphRoot,'graph.json'),JSON.stringify({schema:1,revision:0,nodes:[{id:'world',uuid:randomUUID(),title:name.trim(),parent:null,x:0,y:0}],history:[]}),{flag:'wx'});
 await writeFile(join(root,'atlas.json'),JSON.stringify({schema:1,libraryId:randomUUID(),defaultGraphId:id,graphs:[{id,name:name.trim(),directory}],createdAt:new Date().toISOString()},null,2),{flag:'wx'});
 return inspectLibrary({type:'folder',path:root});
}
