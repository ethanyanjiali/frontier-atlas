// Read-only library projection. Never initialize a second feature store/writer.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {HttpError} from '../../lib/http.mjs';
import {validateArtifactIndex} from '../artifacts/records.mjs';
import {extractSingle} from '../artifacts/extract.mjs';
import {objectFile} from '../artifacts/object-file.mjs';
export function planningContext({paths}){return async({graphId,type,id,fileKey,offset=0,limit=24000,pageStart=1})=>{
 if(graphId!==paths.graphId)throw new HttpError('Planning sources belong to the current graph.',403);
 const p=paths;
 if(type==='node'){
 const graph=JSON.parse(await readFile(p.graph,'utf8')),node=graph.nodes.find(n=>(n.uuid===id||n.id===id)&&!n.archivedAt);if(!node)throw new HttpError('Topic no longer available.',404);
 const parent=graph.nodes.find(n=>n.id===node.parent);return {title:node.title,graphName:p.name||'Workspace',text:[node.title,parent?'Parent topic: '+parent.title:'',node.description||node.content||''].filter(Boolean).join('\n').slice(0,24000),id:node.uuid||node.id,capturedAt:new Date().toISOString()};
 }
 if(type!=='artifact')throw new HttpError('Unknown source type.');
 const index=validateArtifactIndex(JSON.parse(await readFile(join(p.artifacts,'index.json'),'utf8'))),item=index.artifacts[id];if(!item||item.deletedAt)throw new HttpError('Artifact no longer available.',404);
 const key=item.contentKey||item.id;if(!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(key))throw new HttpError('Invalid artifact content key.');
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>48000||!Number.isSafeInteger(pageStart)||pageStart<1)throw new HttpError('Use a nonnegative offset, limit 1–48000 and a positive PDF pageStart.');
 const files=[{key:'original',filename:item.filename,mimeType:item.mimeType},...(item.source.attachments||[]).map(f=>({key:f.key,filename:f.filename,mimeType:f.mimeType})),...(item.pdf?.status==='ready'?[{key:'reading-pdf',filename:'Reading copy.pdf',mimeType:'application/pdf'}]:[])];
 let target=item,targetKey=key;
 if(fileKey&&fileKey!=='original'){
  if(fileKey==='reading-pdf'&&item.pdf?.status==='ready'){target={...item,mimeType:'application/pdf',size:item.pdf.size||0};targetKey=item.pdf.key;}
  else {const f=item.source.attachments?.find(f=>f.key===fileKey);if(!f)throw new HttpError('Associated file not found.',404);target={...f,source:{type:'upload'}};targetKey=f.key;}
 }
 let content;try{content=await extractSingle(target,objectFile(p.artifacts,targetKey,target.mimeType),{pageStart});}catch{content={text:'',partial:true,reason:'saved-file-unavailable'};}
 const fallback=!content.text&&!!item.summary,full=content.text||(!fileKey?item.summary:'')||'',end=Math.min(full.length,offset+limit),nextOffset=end<full.length?end:null;
 const ref={graphId,type,id,...(fileKey?{fileKey}:{}),pageStart,limit};
 return {title:item.title,graphName:p.name||'Workspace',files,sourceCoverage:content.sourceCoverage||target.source?.coverage,pagesRead:content.pagesRead,totalPages:content.pages,text:full.slice(offset,end),images:offset?[]:content.images||[],offset,nextOffset,totalCharacters:full.length,pageStart,nextPage:content.nextPage||null,partial:!!content.partial||fallback||offset>0||nextOffset!==null,reason:content.reason||(fallback?'summary-only':null),continuation:nextOffset!==null?{...ref,offset:nextOffset}:content.nextPage?{...ref,offset:0,pageStart:content.nextPage}:null,notice:nextOffset!==null?'Response character limit reached. Call source with continuation for the next part.':content.nextPage?'More PDF pages are available; call source with continuation.':content.partial||fallback?'Extraction is partial; check reason.':'End of saved text.',url:item.source.originalUrl||'',sha256:item.sha256,capturedAt:new Date().toISOString()};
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
