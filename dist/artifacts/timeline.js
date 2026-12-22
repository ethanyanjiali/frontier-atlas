import {displayEventDate,artifactIndicators,artifactDate} from './presentation.js';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Text revisions are user activity. Keep the original event date available
// in the detail view and ignore timestamps from background enrichment.
function timelineDate(item){
 return item.textEditedAt?{value:item.textEditedAt,label:'Edited'}:artifactDate(item);
}
function timestamp(item,label){
 if(item.textEditedAt)return 'Edited '+new Date(label).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
 return displayEventDate(label);
}
export function artifactTimeline(items){
  const dated=[],undated=[];
  for(const item of items){const value=timelineDate(item)?.value||'';const normalized=/^\d{4}$/.test(value)?value+'-01-01':/^\d{4}-\d{2}$/.test(value)?value+'-01':value;const time=Date.parse(normalized);const entry={item,time,label:value};if(value&&Number.isFinite(time))dated.push(entry);else undated.push(entry);}
  dated.sort((a,b)=>b.time-a.time||a.item.id.localeCompare(b.item.id));undated.sort((a,b)=>a.item.title.localeCompare(b.item.title));return {dated,undated};
}
export function timelineMarkup(items,{topicLabels=()=>[]}={}){
  if(!items.length)return '<p class="artifact-help">Add an artifact to start this topic’s timeline.</p>';
  const {dated,undated}=artifactTimeline(items);
  const list=entries=>'<ol>'+entries.map(({item,label})=>`<li><span class="artifact-timeline-dot" aria-hidden="true"></span><div class="artifact-timeline-date">${label?`<time datetime="${escape(label)}" title="${escape(label)}">${escape(timestamp(item,label))}</time>`:'Date unknown'}${!item.textEditedAt&&artifactDate(item)&&!item.eventDate?' · '+escape(artifactDate(item).label):''}${!item.textEditedAt&&item.eventDate?.estimated?' · Estimated':''}</div><button class="artifact-timeline-card" data-artifact="${escape(item.id)}"><strong>${artifactIndicators(item)}${escape(item.title)}</strong>${item.summary?`<p>${escape(item.summary)}</p>`:''}<small>${escape(item.kind)} ↗</small>${topicLabels(item).map(label=>`<span class="artifact-timeline-topic">${escape(label)}</span>`).join('')}</button></li>`).join('')+'</ol>';
  return `<section class="artifact-timeline" aria-label="Artifact timeline">${list(dated)}${undated.length?'<h4>Undated</h4>'+list(undated):''}</section>`;
}

export function filterArtifacts(items,{query='',read='all',starred=false,nodeName=id=>id}={}){
 const q=query.trim().toLowerCase();return items.filter(a=>(read==='all'||(read==='read'?!!a.read:!a.read))&&(!starred||a.starred)&&[a.title,a.kind,a.authoredByUser?'my writing own notes':'',...(a.tags||[]),...(a.nodeIds||[]).map(nodeName),a.source?.originalUrl||'',a.filename||''].join(' ').toLowerCase().includes(q));
}
export function addedRecency(items){return [...items].sort((a,b)=>(Date.parse(b.textEditedAt||b.createdAt)||0)-(Date.parse(a.textEditedAt||a.createdAt)||0)||a.id.localeCompare(b.id));}
export function storeTimelineMarkup(items,selected,sort='event'){
 const {dated,undated}=sort==='added'?{dated:addedRecency(items).map(item=>({item,label:item.textEditedAt||item.createdAt})),undated:[]}:artifactTimeline(items);
 const list=entries=>'<ol>'+entries.map(({item,label})=>`<li><span class="artifact-timeline-dot" aria-hidden="true"></span><div class="artifact-timeline-date">${label?escape(timestamp(item,label)):'Date unknown'}${sort!=='added'&&!item.textEditedAt&&artifactDate(item)&&!item.eventDate?' · '+escape(artifactDate(item).label):''}${sort!=='added'&&!item.textEditedAt&&item.eventDate?.estimated?' · Est.':''}</div><button class="artifact-item ${selected===item.id?'selected':''}" data-artifact="${escape(item.id)}" aria-pressed="${selected===item.id}" title="${escape(item.title)}"><strong>${artifactIndicators(item)}${escape(item.title)}</strong></button></li>`).join('')+'</ol>';
 return `<section class="artifact-timeline artifact-store-timeline" aria-label="Artifact timeline">${list(dated)}${undated.length?'<h4>Undated</h4>'+list(undated):''}</section>`;
}

// Derived membership only: never add inherited links to saved artifact records.
export function topicArtifactScope(items,nodes,nodeId,includeDescendants=true){
 const byId=new Map(nodes.filter(n=>!n.archived&&!n.archivedAt).map(n=>[n.id,n])),children=new Map();
 for(const n of byId.values()){if(!children.has(n.parent))children.set(n.parent,[]);children.get(n.parent).push(n.id);}
 const ids=new Set([nodeId]),pending=[nodeId];while(pending.length){for(const id of children.get(pending.pop())||[])if(!ids.has(id)){ids.add(id);pending.push(id);}}
 const hasChildren=ids.size>1,scope=includeDescendants?ids:new Set([nodeId]),seen=new Set();
 const linked=items.filter(a=>!a.deletedAt&&(a.nodeIds||[]).some(id=>scope.has(id))&&!seen.has(a.id)&&seen.add(a.id));
 const path=id=>{const parts=[],visited=new Set();while(byId.has(id)&&!visited.has(id)){visited.add(id);const n=byId.get(id);parts.unshift(n.title);if(id===nodeId)break;id=n.parent;}return parts.join(' › ');};
 return {items:linked,hasChildren,topicLabels:a=>[...new Set(a.nodeIds||[])].filter(id=>scope.has(id)).map(path)};
}
