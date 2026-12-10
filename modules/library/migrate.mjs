import {readFile,writeFile,mkdir,readdir,rename} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {atlasPaths} from '../../lib/storage-paths.mjs';
import {validateGraphData} from '../graph/state.mjs';
import {validateArtifactIndex} from '../artifacts/records.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
async function copyVerified(source,target,files){
 const bytes=await readFile(source);await mkdir(dirname(target),{recursive:true});await writeFile(target,bytes,{flag:'wx',mode:0o600});
 if(hash(await readFile(target))!==hash(bytes))throw Error('Migration verification failed: '+target);
 files.push({source,target,bytes:bytes.length,sha256:hash(bytes)});
}
async function copyTree(source,target,files){for(const e of await readdir(source,{withFileTypes:true})){if(e.isSymbolicLink())throw Error('Symlinks are not portable: '+e.name);if(e.isDirectory())await copyTree(join(source,e.name),join(target,e.name),files);else if(e.isFile())await copyVerified(join(source,e.name),join(target,e.name),files);}}
// Run only with the app stopped. Source files are never removed or modified.
export async function migrateLibrary({dataDirectory,destination,name='AI',layout=null}){
 const old=await atlasPaths(dataDirectory);if(old.graphId!=='legacy')throw Error('Library already configured.');
 const root=resolve(destination);if(root===resolve(dataDirectory)||root.startsWith(resolve(old.artifacts)+'/'))throw Error('Choose a separate library destination.');
 const graph=validateGraphData(JSON.parse(await readFile(old.graph,'utf8'))),index=validateArtifactIndex(JSON.parse(await readFile(join(old.artifacts,'index.json'),'utf8')));
 const graphId=randomUUID(),libraryId=randomUUID(),slug=name.normalize('NFKD').replace(/[^a-zA-Z0-9 _-]/g,'').trim().slice(0,60)||'Graph',directory='Graphs/'+slug+'--'+graphId.slice(0,8),graphRoot=join(root,directory),files=[];
 await mkdir(root,{recursive:true});const marker=join(root,'migration-in-progress.json');await writeFile(marker,JSON.stringify({graphId,startedAt:new Date().toISOString()}),{flag:'wx'});
 // Refuse to overwrite any existing library. Partial migrations remain recoverable.
 try{await readFile(join(root,'atlas.json'));throw Error('Destination already contains an Atlas library.');}catch(e){if(e.code!=='ENOENT')throw e;}
 await copyVerified(old.graph,join(graphRoot,'graph.json'),files);
 await copyVerified(old.discussions,join(graphRoot,'Discussions','discussions.json'),files);
 await copyVerified(old.understanding,join(graphRoot,'Understanding','understanding.json'),files);
 await copyTree(old.artifacts,join(graphRoot,'Artifacts'),files);
 for(const item of Object.values(index.artifacts))for(const entry of [{key:item.contentKey||item.id,size:item.size,sha256:item.sha256},...(item.source.attachments||[]),...(item.pdf?.status==='ready'?[item.pdf]:[])]){
  const bytes=await readFile(join(graphRoot,'Artifacts','objects',entry.key));if(bytes.length!==entry.size||hash(bytes)!==entry.sha256)throw Error('Saved artifact failed integrity verification: '+item.id);
 }
 await mkdir(join(graphRoot,'Layouts'),{recursive:true});await mkdir(join(graphRoot,'Workspace'),{recursive:true});
 if(layout)await writeFile(join(graphRoot,'Layouts','tiles.json'),JSON.stringify({schema:1,revision:1,value:{schema:1,cache:layout,history:[],signature:JSON.stringify(graph.nodes)}}));
 const backup=join(root,'..','Backups','migration-'+new Date().toISOString().replace(/[:.]/g,'-'));await mkdir(backup,{recursive:true});
 for(const file of ['graph.json','discussions.json','understanding.json','storage.json'])await copyVerified(join(dataDirectory,file),join(backup,file),[]);
 await writeFile(join(backup,'migration-report.json'),JSON.stringify({graphId,files},null,2));
 // Ensure no writer changed the input while it was copied.
 for(const file of files)if(hash(await readFile(file.source))!==file.sha256)throw Error('Source changed during migration. Configuration was not switched.');
 const manifest={schema:1,libraryId,defaultGraphId:graphId,graphs:[{id:graphId,name,directory,legacyBrowserImport:true}],createdAt:new Date().toISOString()};
 await writeFile(join(root,'atlas.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 await rename(marker,join(backup,'migration-completed.json'));
 const config=join(dataDirectory,'storage.json'),temp=config+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify({dataRoot:root},null,2)+'\n',{mode:0o600});await rename(temp,config);
 return {root,graphId,graphRoot,files:files.length,bytes:files.reduce((s,f)=>s+f.bytes,0),backup};
}
