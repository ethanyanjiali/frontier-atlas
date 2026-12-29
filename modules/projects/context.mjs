import {createHash} from 'node:crypto';
export const sourceKey=s=>s.type+':'+s.id;
// Resolve live membership from stable IDs. Exclusions always win, including subtrees.
function membership(project,catalog){
 const nodes=new Map(catalog.nodes.map(n=>[n.id,n])),included=new Set(),excluded=new Set();
 const hierarchy=new Map([...(catalog.inactiveNodes||[]),...catalog.nodes].map(n=>[n.id,n]));
 const branch=(id,subtree,set,index=nodes)=>{if(!index.has(id)||set.has(id))return;set.add(id);if(subtree)for(const n of index.values())if(n.parentId===id)branch(n.id,true,set,index);};
 for(const s of project.scope)if(s.type==='node')branch(s.id,s.descendants,included);
 for(const s of project.excluded)if(s.type==='node')branch(s.id,true,excluded,hierarchy);
 const explicit=new Set(project.scope.filter(s=>s.type==='artifact').map(s=>s.id)),blocked=new Set(project.excluded.filter(s=>s.type==='artifact').map(s=>s.id));
 const artifacts=catalog.artifacts.filter(a=>!blocked.has(a.id)&&!a.nodeIds.some(id=>excluded.has(id))&&(explicit.has(a.id)||a.nodeIds.some(id=>included.has(id))));
 return {nodes,included,excluded,explicit,artifacts};
}
export function scopedIds(projects,catalog){
 const ids=new Set();
 for(const project of projects)for(const a of membership(project,catalog).artifacts)ids.add(a.id);
 return ids;
}
export function resolveContext(project,catalog){
 const {nodes,included,excluded,explicit,artifacts}=membership(project,catalog);
 const sources=[...nodes.values()].filter(n=>included.has(n.id)&&!excluded.has(n.id)).map(n=>({...n,type:'node',recommended:project.scope.some(s=>s.type==='node'&&s.id===n.id)}));
 for(const a of artifacts){sources.push({...a,type:'artifact',read:a.read===true,recommended:explicit.has(a.id)||!!a.authoredByUser||a.read===true||!!project.memory?.mentions?.includes(a.id)||[a.id,a.title].some(value=>value?.length>=4&&project.objective?.toLowerCase().includes(value.toLowerCase()))});}
 // Keep explicit and task-specific recommendations. Among comparable
 // sources prefer first-party writing and then acknowledged reading.
 const priority=s=>s.authoredByUser?3:s.type==='node'?2:s.read?1:0;
 sources.sort((a,b)=>Number(b.recommended)-Number(a.recommended)||priority(b)-priority(a)||a.title.localeCompare(b.title)||a.id.localeCompare(b.id));
 const fingerprint=createHash('sha256').update(JSON.stringify({scope:project.scope,excluded:project.excluded,sources})).digest('hex').slice(0,20);
 const entries=Object.fromEntries(sources.map(s=>[sourceKey(s),createHash('sha256').update(JSON.stringify(s)).digest('hex').slice(0,16)]));
 const previous=project.sharedContext||{},added=Object.keys(entries).filter(k=>!previous[k]).length,removed=Object.keys(previous).filter(k=>!entries[k]).length,updated=Object.keys(entries).filter(k=>previous[k]&&previous[k]!==entries[k]).length;
 const agentSummaries=new Map();
 for(const s of sources)if(s.type==='artifact'&&catalog.agentSummaries?.has(s.id))agentSummaries.set(s.id,catalog.agentSummaries.get(s.id));
 return {revision:fingerprint,agentSummaries,sources:sources.map(s=>({...s,revision:entries[sourceKey(s)]})),entries,changes:{added,removed,updated},missing:project.scope.filter(s=>!(s.type==='node'?nodes.has(s.id):catalog.artifacts.some(a=>a.id===s.id)))};
}
export function sourcePage(context,{q='',id='',type='',offset=0,limit=30}={}){
 const terms=String(q).slice(0,200).toLowerCase().split(/\s+/).filter(Boolean);
 const list=context.sources.filter(s=>(!id||s.id===id)&&(!type||s.type===type)&&terms.every(t=>(s.title+' '+s.summary+' '+(s.topicPaths||[]).join(' ')).toLowerCase().includes(t)));
 offset=Math.max(0,Number.parseInt(offset)||0);limit=Math.min(50,Math.max(1,Number.parseInt(limit)||30));
 return {revision:context.revision,total:list.length,offset,limit,sources:list.slice(offset,offset+limit),nextOffset:offset+limit<list.length?offset+limit:null};
}
export {contextMarkdown} from '../../dist/projects/api.js';
