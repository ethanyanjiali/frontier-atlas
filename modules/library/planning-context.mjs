// Read-only library projection. Never initialize a second feature store/writer.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {HttpError} from '../../lib/http.mjs';
import {validateArtifactIndex} from '../artifacts/records.mjs';
import {extractArtifact} from '../artifacts/extract.mjs';
export function planningContext({paths}){return async({graphId,type,id})=>{
 if(graphId!==paths.graphId)throw new HttpError('Planning sources belong to the current graph.',403);
 const p=paths;
 if(type==='node'){
 const graph=JSON.parse(await readFile(p.graph,'utf8')),node=graph.nodes.find(n=>(n.uuid===id||n.id===id)&&!n.archivedAt);if(!node)throw new HttpError('Topic no longer available.',404);
 const parent=graph.nodes.find(n=>n.id===node.parent);return {title:node.title,graphName:p.name||'Workspace',text:[node.title,parent?'Parent topic: '+parent.title:'',node.description||node.content||''].filter(Boolean).join('\n').slice(0,24000),id:node.uuid||node.id,capturedAt:new Date().toISOString()};
 }
 if(type!=='artifact')throw new HttpError('Unknown source type.');
 const index=validateArtifactIndex(JSON.parse(await readFile(join(p.artifacts,'index.json'),'utf8'))),item=index.artifacts[id];if(!item||item.deletedAt)throw new HttpError('Artifact no longer available.',404);
 const key=item.contentKey||item.id;if(!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(key))throw new HttpError('Invalid artifact content key.');
 let content;try{content=await extractArtifact(item,join(p.artifacts,'objects',key));}catch{content={text:item.summary||'',partial:true};}
 return {title:item.title,graphName:p.name||'Workspace',text:(content.text||item.summary||'').slice(0,24000),partial:!!content.partial,url:item.source.originalUrl||'',sha256:item.sha256,capturedAt:new Date().toISOString()};
};}
// Metadata-only mention search, scoped by injected paths rather than renderer input.
export function planningSources({paths}){return async(query='',{type,sort='relevance'}={})=>{
 const q=String(query).trim().toLocaleLowerCase().slice(0,160),graph=JSON.parse(await readFile(paths.graph,'utf8'));
 const nodes=graph.nodes.filter(n=>!n.archivedAt).map(n=>({type:'node',id:n.uuid||n.id,title:n.title,graphId:paths.graphId}));
 let artifacts=[];try{const index=validateArtifactIndex(JSON.parse(await readFile(join(paths.artifacts,'index.json'),'utf8')));artifacts=Object.values(index.artifacts).filter(a=>!a.deletedAt&&a.inboxState!=='pending').map(a=>({type:'artifact',id:a.id,title:a.title,graphId:paths.graphId,createdAt:a.createdAt,updatedAt:a.updatedAt,summary:(a.summary||'').slice(0,500)}));}catch{/* Topics remain searchable when the artifact index is unavailable. */}
 const terms=q.split(/\s+/).filter(Boolean);
 return [...nodes,...artifacts].filter(s=>(!type||s.type===type)&&terms.every(term=>(s.title+' '+(s.summary||'')).toLocaleLowerCase().includes(term))).sort((a,b)=>{
  if(sort==='recent'){const delta=(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0);if(delta)return delta;}
  return Number(!a.title.toLocaleLowerCase().startsWith(q))-Number(!b.title.toLocaleLowerCase().startsWith(q))||a.title.localeCompare(b.title);
 }).slice(0,30);
};}
