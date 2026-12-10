// Read-only projection through injected feature APIs. No independent store/writer.
import {extractArtifact} from '../artifacts/extract.mjs';
import {createReadStream} from 'node:fs';
import {lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {HttpError} from '../../lib/http.mjs';
import {createHash} from 'node:crypto';
const revision=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,20);
const nodeRevision=(node,understanding)=>revision({title:node.title,description:node.description,content:node.content,understanding});
const artifactRevision=a=>revision({title:a.title,summary:a.summary,source:a.source,contentKey:a.contentKey,sha256:a.sha256,filename:a.filename,mimeType:a.mimeType,size:a.size,pdf:a.pdf,updatedAt:a.updatedAt,eventDate:a.eventDate});
export function projectKnowledge({getGraph,getArtifacts,getUnderstandings=async()=>[]}){
 const verify=async path=>{const stat=await lstat(path);if(!stat.isFile()||stat.isSymbolicLink())throw new HttpError('File unavailable.',404);return stat;};
 const object=(store,key)=>{if(!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(key))throw new HttpError('File unavailable.',404);return join(store.directory,'objects',key);};
 const snapshot=async()=>{const graph=await getGraph(),store=await getArtifacts(),items=await store.all(),docs=await getUnderstandings();return {graph,store,items,docs};};
 const files=a=>[{key:'original',name:a.filename,mimeType:a.mimeType,size:a.size,sha256:a.sha256},...(a.source?.attachments||[]).map(f=>({key:f.key,name:f.filename,mimeType:f.mimeType,size:f.size,sha256:f.sha256})),...(a.pdf?.status==='ready'?[{key:'reading-pdf',name:'reading-copy.pdf',mimeType:'application/pdf',size:a.pdf.size,sha256:a.pdf.sha256}]:[])];
 return {
 async catalog(){const {graph,items,docs}=await snapshot();const aliases=new Map(graph.nodes.flatMap(n=>[[n.id,n.uuid||n.id],[n.uuid||n.id,n.uuid||n.id]]));const raw=new Map(graph.nodes.map(n=>[n.uuid||n.id,n]));
 const active=(id,seen=new Set())=>{const n=raw.get(id);if(!n||n.archivedAt||seen.has(id))return false;seen.add(id);const parent=aliases.get(n.parent);return !parent||active(parent,seen);};
 const path=id=>{const out=[],seen=new Set();while(raw.has(id)&&!seen.has(id)){seen.add(id);const n=raw.get(id);out.unshift(n.title);id=aliases.get(n.parent);}return out.join(' › ');};
 const nodes=[...raw].filter(([id])=>active(id)).map(([id,n])=>{const doc=docs.find(d=>d.nodeId===id||d.nodeId===n.id),latest=doc?.revisions?.at(-1);return {id,parentId:aliases.get(n.parent)||null,title:n.title,summary:(n.description||n.content||latest?.summary||'').slice(0,1200),topicPaths:[path(id)],coverage:latest?'Topic and approved Understanding':'Topic description',knowledgeRevision:latest?.id||null,contentRevision:nodeRevision(n,latest)};});
 // Retain only inactive hierarchy identities for enforcing exclusions. Their
 // titles/content remain absent from the discoverable source catalog.
 const inactiveNodes=[...raw].filter(([id])=>!active(id)).map(([id,n])=>({id,parentId:aliases.get(n.parent)||null}));
 const artifacts=items.filter(a=>!a.deletedAt&&!['pending','discarded'].includes(a.inboxState)).map(a=>({id:a.id,title:a.title,summary:(a.summary||'').slice(0,1600),summaryStatus:a.summaryGeneration?.status||(a.summary?'saved':'unavailable'),originalUrl:a.source?.originalUrl||null,nodeIds:(a.nodeIds||[]).map(id=>aliases.get(id)).filter(Boolean),topicPaths:(a.nodeIds||[]).map(id=>aliases.get(id)).filter(id=>id&&active(id)).map(path),createdAt:a.createdAt,updatedAt:a.updatedAt,eventDate:a.eventDate?.value||null,coverage:a.source?.coverage||(a.summaryGeneration?.partial?'Partial source':a.summaryGeneration?.basis||'Saved source; coverage unspecified'),contentRevision:artifactRevision(a),files:files(a)}));return {nodes,artifacts,inactiveNodes};},
 async read({type,id}){const {graph,store,items,docs}=await snapshot();if(type==='node'){const n=graph.nodes.find(n=>(n.uuid||n.id)===id&&!n.archivedAt);if(!n)throw new HttpError('Topic unavailable.',404);const doc=docs.find(d=>d.nodeId===id||d.nodeId===n.id),latest=doc?.revisions?.at(-1),content=[n.title,n.description||n.content||'',latest?.markdown||''].filter(Boolean).join('\n\n');return {title:n.title,text:content.slice(0,48000),partial:content.length>48000,contentRevision:nodeRevision(n,latest)};}
 const a=items.find(a=>a.id===id&&!a.deletedAt&&!['pending','discarded'].includes(a.inboxState));if(!a)throw new HttpError('Artifact unavailable.',404);await verify(store.objectPath(id));for(const f of a.source?.attachments||[])await verify(object(store,f.key));const content=await extractArtifact(a,store.objectPath(id));return {title:a.title,text:content.text.slice(0,48000),partial:!!content.partial||content.text.length>48000,coverage:content.basis,reason:content.reason||null,contentRevision:artifactRevision(a),files:files(a)};},
 async file({type,id,key}){if(type!=='artifact')throw new HttpError('Only artifacts have files.',404);const store=await getArtifacts(),a=await store.get(id);if(a.deletedAt||['pending','discarded'].includes(a.inboxState))throw new HttpError('Artifact unavailable.',404);let path;
 if(key==='original')path=store.objectPath(id);else if(key==='reading-pdf'&&a.pdf?.status==='ready'){if(!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(a.pdf.key))throw new HttpError('File unavailable.',404);path=join(store.directory,'objects',a.pdf.key);}else{const f=a.source?.attachments?.find(f=>f.key===key);if(!f||!files(a).some(f=>f.key===key)||!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(key))throw new HttpError('File unavailable.',404);path=join(store.directory,'objects',key);}
 const stat=await verify(path);return {stream:createReadStream(path),size:stat.size};}
 };
}
