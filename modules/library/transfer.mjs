// Versioned, streaming, credential-free library exchange. No feature store mutations.
import {createReadStream,createWriteStream} from 'node:fs';
import {readFile,readdir,lstat,mkdir,rename,rm,writeFile} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createGzip,createGunzip} from 'node:zlib';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {atlasPaths} from '../../lib/storage-paths.mjs';
import {validateArtifactIndex} from '../artifacts/records.mjs';
import {validateGraphData} from '../graph/state.mjs';
const MAX_HEADER=16*1024*1024, MAX_TOTAL=20*1024**3, MAX_FILES=100000;
const known=/^(graph\.json|(?:Artifacts|Inbox\/Drafts)\/index\.json|(?:Artifacts|Inbox\/Drafts)\/objects\/[a-zA-Z0-9._-]+|Discussions\/discussions\.json|Understanding\/understanding\.json|Layouts\/tiles\.json|Workspace\/state\.json|Inbox\/state\.json|Studies\/studies\.json|Planning\/planning\.json|Memory\/[0-9a-f-]{36}\.json(?:\.initialized)?|Projects\/(?:projects|conversation-[0-9a-f-]{36}-[0-9a-f-]{36})\.json|Dashboard\/(config|[0-9a-f-]{36})\.json|Imports\/(drafts\.json|[0-9a-f-]{36}(?:\.(?:png|jpg))?))$/;
const digest=()=>createHash('sha256');
async function hash(file){const h=digest();for await(const b of createReadStream(file))h.update(b);return h.digest('hex');}
async function inventory(root,prefix=''){
 const result=[];
 for(const name of (await readdir(join(root,prefix))).sort()){
  const path=prefix?prefix+'/'+name:name,stat=await lstat(join(root,path));
  if(stat.isSymbolicLink())throw Error('Library export does not follow symbolic links: '+path);
  if(stat.isDirectory()&&['Artifacts','Artifacts/objects','Discussions','Understanding','Layouts','Workspace','Inbox','Inbox/Drafts','Inbox/Drafts/objects','Studies','Planning','Projects','Memory','Dashboard','Imports'].includes(path))result.push(...await inventory(root,path));
  else if(stat.isFile()&&known.test(path))result.push({path,size:stat.size,sha256:await hash(join(root,path))});
 }
 return result;
}
function validateHeader(h){
 if(h?.format!=='atlas-library'||h.version!==1||!Array.isArray(h.files)||!h.files.length||h.files.length>MAX_FILES||!Array.isArray(h.manifest?.graphs)||!h.manifest.graphs.length)throw Error('Unsupported or invalid Atlas library archive.');
 const ids=new Set(),dirs=new Set();
 for(const g of h.manifest.graphs){if(!/^[0-9a-f-]{36}$/i.test(g.id)||ids.has(g.id)||g.directory!=='Graphs/'+g.id||typeof g.name!=='string'||!g.name.trim())throw Error('Invalid archive graph registry.');ids.add(g.id);dirs.add(g.directory);}
 if(!ids.has(h.manifest.defaultGraphId))throw Error('Invalid archive default graph.');
 let total=0;const paths=new Set();
 for(const f of h.files){const parts=typeof f.path==='string'?f.path.split('/'):[];if(parts.length<3||!dirs.has(parts.slice(0,2).join('/'))||!known.test(parts.slice(2).join('/'))||parts.some(p=>p==='.'||p==='..')||paths.has(f.path.toLowerCase())||!Number.isSafeInteger(f.size)||f.size<0||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('Invalid archive file entry.');paths.add(f.path.toLowerCase());if(!/(?:Artifacts|Inbox\/Drafts)\/objects\//.test(f.path)&&f.size>128*1024*1024)throw Error('Archive metadata exceeds 128 MiB per file.');total+=f.size;}
 if(total>MAX_TOTAL)throw Error('Archive exceeds the 20 GiB library transfer limit.');
 for(const g of h.manifest.graphs)if(!paths.has((g.directory+'/graph.json').toLowerCase()))throw Error('Archive is missing a graph.');
 return h;
}
async function validateContents(root,graphs){
 for(const g of graphs){const graphRoot=join(root,g.directory);validateGraphData(JSON.parse(await readFile(join(graphRoot,'graph.json'),'utf8')));
  for(const relative of ['Discussions/discussions.json','Understanding/understanding.json','Layouts/tiles.json','Workspace/state.json','Inbox/state.json','Studies/studies.json','Planning/planning.json','Projects/projects.json','Dashboard/config.json','Imports/drafts.json']){try{JSON.parse(await readFile(join(graphRoot,relative),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}}
  for(const f of await inventory(graphRoot,'Memory').catch(e=>{if(e.code==='ENOENT')return [];throw e;}))if(f.path.endsWith('.json'))JSON.parse(await readFile(join(graphRoot,f.path),'utf8'));
  // Dashboard owns the shape; transfer validates JSON while preserving exact saved bytes.
  for(const f of await inventory(graphRoot,'Dashboard').catch(e=>{if(e.code==='ENOENT')return [];throw e;}))JSON.parse(await readFile(join(graphRoot,f.path),'utf8'));
  for(const directory of ['Artifacts','Inbox/Drafts']){let index;try{index=validateArtifactIndex(JSON.parse(await readFile(join(graphRoot,directory,'index.json'),'utf8')));}catch(e){if(e.code==='ENOENT')continue;throw e;}
  for(const item of Object.values(index.artifacts))for(const entry of [{key:item.contentKey||item.id,size:item.size,sha256:item.sha256},...(item.contentHistory||[]),...(item.source.attachments||[]),...(item.pdf?.status==='ready'?[item.pdf]:[])]){
   if(!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(entry.key))throw Error('Invalid artifact object key.');
   const file=join(graphRoot,directory,'objects',entry.key),stat=await lstat(file);
   if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==entry.size||await hash(file)!==entry.sha256)throw Error('Saved artifact failed integrity verification: '+item.id);
  }}
 }
}
export async function exportLibrary({location,graphIds,destination}){
 if(!Array.isArray(graphIds)||!graphIds.length||new Set(graphIds).size!==graphIds.length)throw Error('Select at least one graph.');
 if(typeof destination!=='string'||!destination.endsWith('.atlas-library'))throw Error('Choose an .atlas-library export file.');
 const sourceManifest=await readFile(join(location.path,'atlas.json'),'utf8'),manifest=JSON.parse(sourceManifest),files=[],roots=new Map();
 for(const id of graphIds){const p=await atlasPaths('',{config:{dataRoot:location.path},graphId:id});if(resolve(destination).startsWith(resolve(p.graphRoot)+'/'))throw Error('Save the archive outside graph data folders.');roots.set(id,p.graphRoot);for(const f of await inventory(p.graphRoot))files.push({...f,path:'Graphs/'+id+'/'+f.path});}
 await validateContents(location.path,manifest.graphs.filter(g=>graphIds.includes(g.id)).map(g=>({...g,directory:g.directory||'Graphs/'+g.id})));
 const graphs=graphIds.map(id=>({id,name:manifest.graphs.find(g=>g.id===id).name,directory:'Graphs/'+id}));
 const header=validateHeader({format:'atlas-library',version:1,createdAt:new Date().toISOString(),manifest:{schema:1,libraryId:manifest.libraryId,createdAt:manifest.createdAt,defaultGraphId:graphIds.includes(manifest.defaultGraphId)?manifest.defaultGraphId:graphIds[0],graphs},files});
 const json=Buffer.from(JSON.stringify(header));if(json.length>MAX_HEADER)throw Error('Archive manifest is too large.');
 const size=Buffer.alloc(4);size.writeUInt32BE(json.length);const temp=destination+'.'+randomUUID()+'.tmp';
 async function* bytes(){yield size;yield json;for(const f of files){const [,id,...rest]=f.path.split('/');const h=digest();let count=0;for await(const chunk of createReadStream(join(roots.get(id),...rest))){h.update(chunk);count+=chunk.length;yield chunk;}if(count!==f.size||h.digest('hex')!==f.sha256)throw Error('Library changed during export. Retry when changes have finished.');}}
 try{
  await pipeline(Readable.from(bytes()),createGzip(),createWriteStream(temp,{flags:'wx',mode:0o600}));
  if(await readFile(join(location.path,'atlas.json'),'utf8')!==sourceManifest)throw Error('Graph registry changed during export. Please retry.');
  for(const [id,root] of roots){const after=await inventory(root),before=files.filter(f=>f.path.startsWith('Graphs/'+id+'/')).map(f=>({...f,path:f.path.slice(('Graphs/'+id+'/').length)}));if(JSON.stringify(after)!==JSON.stringify(before))throw Error('Library changed during export. Please retry.');}
  await rename(temp,destination);return {graphs:graphs.length,files:files.length};
 }finally{await rm(temp,{force:true});}
}
// Bounded incremental reader; even large original PDFs never become one in-memory buffer.
async function reader(file){
 const input=createReadStream(file),stream=input.pipe(createGunzip());input.on('error',e=>stream.destroy(e));const iterator=stream[Symbol.asyncIterator]();let pending=Buffer.alloc(0);
 return {async take(n){while(!pending.length){const next=await iterator.next();if(next.done)throw Error('Truncated Atlas library archive.');pending=next.value;}const out=pending.subarray(0,n);pending=pending.subarray(out.length);return out;},async exact(n){const chunks=[];let left=n;while(left){const b=await this.take(left);chunks.push(b);left-=b.length;}return Buffer.concat(chunks,n);},async end(){if(pending.length||!(await iterator.next()).done)throw Error('Unexpected trailing archive content.');},close(){input.destroy();stream.destroy();}};
}
async function readHeader(r){const size=(await r.exact(4)).readUInt32BE();if(size<2||size>MAX_HEADER)throw Error('Invalid archive header size.');return validateHeader(JSON.parse((await r.exact(size)).toString('utf8')));}
export async function inspectArchive(file){const r=await reader(file);try{const h=await readHeader(r);return {fingerprint:digest().update(JSON.stringify(h)).digest('hex'),graphs:h.manifest.graphs.map(({id,name})=>({id,name})),bytes:h.files.reduce((sum,f)=>sum+f.size,0)};}finally{r.close();}}
export async function importLibrary({file,parent}){
 const r=await reader(file);let stage;
 try{
  const h=await readHeader(r),id=randomUUID(),target=join(resolve(parent),'Atlas Library '+new Date().toISOString().slice(0,10)+' '+id.slice(0,8));stage=join(resolve(parent),'.atlas-import-'+id);await mkdir(stage,{mode:0o700});
  for(const f of h.files){const targetFile=join(stage,f.path);await mkdir(dirname(targetFile),{recursive:true});const hash=digest();
   async function* content(){let left=f.size;while(left){const chunk=await r.take(Math.min(left,65536));left-=chunk.length;hash.update(chunk);yield chunk;}}
   await pipeline(Readable.from(content()),createWriteStream(targetFile,{flags:'wx',mode:0o600}));if(hash.digest('hex')!==f.sha256)throw Error('Archive checksum mismatch: '+f.path);
  }
  await r.end();
  await writeFile(join(stage,'atlas.json'),JSON.stringify({...h.manifest,libraryId:randomUUID()},null,2),{flag:'wx',mode:0o600});
  await atlasPaths('',{config:{dataRoot:stage}});await validateContents(stage,h.manifest.graphs);
  await rename(stage,target);stage=null;return {fingerprint:digest().update(JSON.stringify(h)).digest('hex'),location:{type:'folder',path:target},graphs:h.manifest.graphs.map(({id,name})=>({id,name}))};
 }finally{r.close();if(stage)await rm(stage,{recursive:true,force:true});}
}
