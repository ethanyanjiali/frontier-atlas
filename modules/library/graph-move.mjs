import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {atlasPaths} from '../../lib/storage-paths.mjs';
import {validateGraphData} from '../graph/state.mjs';
import {ensureNodeUuids} from '../graph/identity.mjs';
import {validateArtifactIndex} from '../artifacts/records.mjs';
import {recordObjects} from '../artifacts/record-transfer.mjs';
import {objectFile} from '../artifacts/object-file.mjs';
import {acquireWriterLock} from './writer-lock.mjs';
import {moveFiles,safePath} from './move-files.mjs';

async function json(path,fallback){
 try{return JSON.parse(await readFile(path,'utf8'));}
 catch(e){if(e.code==='ENOENT'&&fallback)return fallback;throw e;}
}
function branch(nodes,roots){
 const ids=new Set(roots);
 for(let n=0;n!==ids.size;){
  n=ids.size;
  for(const node of nodes)if(ids.has(node.parent))ids.add(node.id);
 }
 return ids;
}
function revision(graph,nodes){
 const history=[...(graph.history||[]),{nodes:graph.nodes}].slice(-30);
 const data=validateGraphData({...graph,revision:graph.revision+1,history,nodes});
 ensureNodeUuids(data);
 return data;
}
async function snapshot(paths,projects,projectOnly){
 const index=join(paths.artifacts,'index.json');
 for(const file of [paths.graph,paths.workspace,...(projectOnly?[]:[index]),join(paths.projects,'projects.json')])await safePath(paths.root,file);
 const workspace=await json(paths.workspace,{value:{}});
 if(!workspace?.value||workspace.value['atlas:graph-read-only']==='true')throw Error('Unlock both graphs before moving items.');
 const graph=validateGraphData(await json(paths.graph));
 if(projectOnly)return {graph,projects:await projects(paths),catalog:{nodes:[],artifacts:[]},name:graph.nodes.find(n=>n.id==='world').title};
 const inactive=branch(graph.nodes,graph.nodes.filter(n=>n.archivedAt).map(n=>n.id));
 const nodes=graph.nodes.filter(n=>!inactive.has(n.id)).map(n=>({...n,parentId:n.parent}));
 const data=await json(index,{schema:1,revision:0,artifacts:{}});
 validateArtifactIndex(data);
 const artifacts=Object.values(data.artifacts).filter(a=>!a.deletedAt&&!['pending','discarded'].includes(a.inboxState));
 return {graph,index,data,projects:await projects(paths),catalog:{nodes,artifacts},name:nodes.find(n=>n.id==='world').title};
}
const pick=({id,title})=>({id,title});
function selection(s){
 return {projects:s.projects.map(({id,name})=>({id,title:name})),nodes:s.catalog.nodes.filter(n=>n.parent).map(n=>({...pick(n),parent:n.parent})),artifacts:s.catalog.artifacts.map(pick)};
}
function check(ids,available){
 if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||!available.has(id)))throw Error('An item is unavailable. Refresh the selection.');
}
function attach(graph,nodes){
 const ids=new Set(nodes.map(n=>n.id)),existing=new Set(graph.nodes.map(n=>n.id));
 if(nodes.some(n=>existing.has(n.id)))throw Error('A selected topic already exists in the destination.');
 const root=graph.nodes.find(n=>!n.parent);
 let y=Math.max(...graph.nodes.map(n=>n.y))+150;
 const added=[];
 for(const node of nodes.filter(n=>!ids.has(n.parent))){
  const members=branch(nodes,[node.id]),group=nodes.filter(n=>members.has(n.id));
  const top=Math.min(...group.map(n=>n.y));
  for(const n of group)added.push({...n,parent:n===node?'world':n.parent,x:root.x+260+n.x-node.x,y:y+n.y-top});
  y+=Math.max(...group.map(n=>n.y))-top+150;
 }
 return revision(graph,[...graph.nodes,...added]);
}
export async function graphMove({location,config,input,projects,planProject,planMemory,publish}){
 const {source,destination,projectId,nodes=[],artifacts=[],archive=false,action}=input;
 const paths=id=>atlasPaths('',{config:{dataRoot:location.path},graphId:id});
 if(!source)throw Error('Select a source graph.');
 const from=await paths(source),projectOnly=input.kind==='project';
 if(action==='list')return selection(await snapshot(from,projects,projectOnly));
 if(!destination||source===destination||!['preview','apply'].includes(action))throw Error('Choose another graph.');
 const to=await paths(destination);
 if(from.libraryId!==to.libraryId||from.graphRoot===to.graphRoot)throw Error('Both graphs must be in the active library.');
 const locks=[];
 try{
  if(action==='apply'){
   for(const p of [from,to].sort((a,b)=>a.graphId.localeCompare(b.graphId))){
    await safePath(p.root,p.artifacts);
    locks.push(await acquireWriterLock(p));
   }
  }
  const src=await snapshot(from,projects,projectOnly),dst=await snapshot(to,projects,projectOnly);
  const project=src.projects.find(p=>p.id===projectId);
  if(projectOnly!==!!projectId||projectId&&!project)throw Error('Project is no longer available.');
  const tx=moveFiles(from.root,config);
  if(project&&(nodes.length||artifacts.length||archive))throw Error('Move the project separately from topics and artifacts.');
  const nodeIds=branch(src.catalog.nodes,nodes);
  const validNodes=new Set(src.catalog.nodes.filter(n=>n.parent).map(n=>n.id));
  check([...nodeIds],validNodes);
  const chosen=src.graph.nodes.filter(n=>nodeIds.has(n.id));
  const selected=new Set(artifacts);
  for(const a of src.catalog.artifacts)if(a.nodeIds.some(id=>nodeIds.has(id)))selected.add(a.id);
  check([...selected],new Set(src.catalog.artifacts.map(a=>a.id)));
  const records=src.catalog.artifacts.filter(a=>selected.has(a.id));
  if(!project&&!chosen.length&&!records.length)throw Error('Choose a project, topic or artifact.');
  const stamp=new Date().toISOString();
  if(chosen.length)tx.set(to.graph,attach(dst.graph,chosen));
  const retiredNodes=new Set(),retiredArtifacts=new Set();
  if(archive){
   // Archive only explicitly requested branches and their exclusive items.
   // A project can depend on a subset of a topic shared with other work.
   for(const id of nodeIds)retiredNodes.add(id);
   for(const a of records)if(artifacts.includes(a.id)||a.nodeIds.some(id=>nodeIds.has(id))){
    if(a.nodeIds.some(id=>!nodeIds.has(id))&&!artifacts.includes(a.id))continue;
    retiredArtifacts.add(a.id);
   }
   const scoped=new Set(src.catalog.nodes.filter(n=>retiredNodes.has(n.id)).map(n=>n.uuid||n.id));
   for(const other of src.projects){
    for(const ref of other.scope){
     if(ref.type==='artifact'&&retiredArtifacts.has(ref.id))throw Error('Another project uses an artifact. Keep originals to continue.');
     if(ref.type!=='node')continue;
     const root=src.catalog.nodes.find(n=>(n.uuid||n.id)===ref.id);
     if(!root)continue;
     const used=ref.descendants?branch(src.catalog.nodes,[root.id]):new Set([root.id]);
     if(scoped.has(ref.id)||[...used].some(id=>retiredNodes.has(id))||records.some(a=>retiredArtifacts.has(a.id)&&a.nodeIds.some(id=>used.has(id))))
      throw Error('Another project uses this branch. Keep originals to continue.');
    }
    if(other.progress.some(e=>e.artifacts?.some(a=>retiredArtifacts.has(a.id))))throw Error('A project uses these outputs. Keep originals to continue.');
   }
  }
  if(retiredNodes.size)tx.retire(from.graph,revision(src.graph,src.graph.nodes.map(n=>retiredNodes.has(n.id)&&!retiredNodes.has(n.parent)?{...n,archivedAt:stamp,updatedAt:stamp}:n)));
  const sourceItems={...src.data?.artifacts},targetItems={...dst.data?.artifacts};
  for(const a of records){
   if(a.source.calibre)throw Error('Use the Calibre library to link this book in the destination.');
   if(targetItems[a.id])throw Error('An artifact already exists in the destination: '+a.title);
   if([a.summaryGeneration,a.titleGeneration,a.pdf,a.topicSuggestions].some(job=>job?.status==='pending'))throw Error('Finish processing '+a.title+' first.');
   const item={...a,nodeIds:a.nodeIds.filter(id=>nodeIds.has(id))};
   delete item.topicSuggestions;
   targetItems[a.id]=item;
   if(retiredArtifacts.has(a.id))sourceItems[a.id]={...a,deletedAt:stamp,updatedAt:stamp};
   for(const obj of recordObjects(a))tx.object(objectFile(from.artifacts,obj.key,obj.mimeType),join(to.artifacts,'objects',obj.key),obj);
  }
  if(records.length){
   const next={...dst.data,revision:dst.data.revision+1,artifacts:targetItems};
   validateArtifactIndex(next);tx.set(dst.index,next);
   if(retiredArtifacts.size)tx.retire(src.index,{...src.data,revision:src.data.revision+1,artifacts:sourceItems});
  }
  let memory;
  if(project){
   for(const paths of [from,to]){
    await safePath(paths.root,join(paths.graphRoot,'Memory'));
    await safePath(config,join(config,'dreaming',paths.libraryId,paths.graphId));
   }
   memory=await planMemory(from,to,project.id,config,tx);
   await planProject(from,to,project,tx);
  }
  const preview={source:src.name,destination:dst.name,project:project?.name,memory,links:project?.scope.length,
   nodes:chosen.map(n=>({...pick(n),archive:retiredNodes.has(n.id)})),
   artifacts:records.map(a=>({...pick(a),archive:retiredArtifacts.has(a.id)}))};
  const key=createHash('sha256').update(JSON.stringify([from.libraryId,source,destination,project,preview,chosen,records,dst.graph.revision,dst.data?.revision])).digest('hex');
  if(action==='preview')return {...preview,key};
  if(input.key!==key)throw Error('Selection changed. Preview the move again.');
  return {...preview,backup:await tx.commit(publish)};
 }finally{for(const release of locks.reverse())await release();}
}
