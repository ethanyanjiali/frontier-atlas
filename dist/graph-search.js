// Search is derived from live graph records; no storage or layout dependencies.
const normalize=s=>String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function distance(a,b){let row=Array.from({length:b.length+1},(_,i)=>i);for(let i=0;i<a.length;i++){const next=[i+1];for(let j=0;j<b.length;j++)next.push(Math.min(next[j]+1,row[j+1]+1,row[j]+(a[i]!==b[j])));row=next;}return row[b.length];}
export function searchNodes(nodes,query,limit=8){
 const q=normalize(query).slice(0,100);if(!q)return [];const index=new Map(nodes.map(n=>[n.id,n]));
 const results=[];for(const n of nodes){let p=n;const path=[],seen=new Set();while(p&&!seen.has(p.id)&&!p.archivedAt){seen.add(p.id);path.unshift(p.title);p=index.get(p.parent);}if(p)continue;
 const title=normalize(n.title),words=title.split(/\s+/);let score=title===q?0:title.startsWith(q)?1:words.some(w=>w.startsWith(q))?2:title.includes(q)?3:Infinity;
 if(!Number.isFinite(score)&&q.length>=3){const typo=Math.min(...[title,...words].filter(w=>w.length>=3).map(w=>distance(q,w)));if(typo<=(q.length<6?1:2))score=4+typo;else{let i=0;for(const c of title)if(c===q[i])i++;if(i===q.length)score=8+(title.length-q.length)/100;}}
 if(Number.isFinite(score))results.push({id:n.id,title:n.title,path:path.join(' › '),score});}
 return results.sort((a,b)=>a.score-b.score||a.title.localeCompare(b.title)).slice(0,limit);
}
export function mountGraphSearch({root,getNodes,onSelect}){
 root.innerHTML='<input type="search" aria-label="Find a node" placeholder="Find a node…" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="node-search-results"><div id="node-search-results" role="listbox" hidden></div>';
 const input=root.querySelector('input'),list=root.querySelector('div');let results=[],active=-1;
 function close(){list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
 function choose(i){const result=results[i];if(!result)return;input.value='';close();onSelect(result.id);}
 function highlight(){list.querySelectorAll('[role="option"]').forEach((b,i)=>b.setAttribute('aria-selected',String(i===active)));if(active>=0)input.setAttribute('aria-activedescendant','node-result-'+active);else input.removeAttribute('aria-activedescendant');}
 function render(){results=searchNodes(getNodes(),input.value);active=results.length?0:-1;list.replaceChildren();if(!input.value.trim())return close();for(const [i,result] of results.entries()){const button=document.createElement('button');button.type='button';button.role='option';button.id='node-result-'+i;button.tabIndex=-1;const title=document.createElement('strong'),path=document.createElement('small');title.textContent=result.title;path.textContent=result.path;button.append(title,path);button.onclick=()=>choose(i);list.append(button);}if(!results.length)list.textContent='No matching nodes';list.hidden=false;input.setAttribute('aria-expanded','true');highlight();}
 input.addEventListener('input',render);input.addEventListener('focus',render);input.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();input.blur();}else if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(list.hidden)render();if(results.length)active=(active+(e.key==='ArrowDown'?1:-1)+results.length)%results.length;highlight();}else if(e.key==='Enter'){e.preventDefault();choose(active);}});
 document.addEventListener('pointerdown',e=>{if(!root.contains(e.target))close();});
}

// Recent navigation is browser-local and resolves current titles/hierarchy on render.
export function recentNodes(nodes,ids){
 const index=new Map(nodes.map(n=>[n.id,n]));return [...new Set(ids)].flatMap(id=>{const n=index.get(id);if(!n)return [];let p=n;const path=[],seen=new Set();while(p){if(p.archivedAt||seen.has(p.id))return [];seen.add(p.id);path.unshift(p.title);p=index.get(p.parent);}return [{id:n.id,title:n.title,path:path.join(' › ')}];}).slice(0,3);
}
export function mountRecentNodes({root,getNodes,onSelect,storage,events=document}){
 const key='atlas:recent-nodes:v1';let ids=[];
 try{const saved=JSON.parse(storage?.getItem(key)||'[]');if(Array.isArray(saved))ids=saved.filter(id=>typeof id==='string').slice(0,3);}catch{}
 function render(){root.replaceChildren();const nodes=recentNodes(getNodes(),ids);root.hidden=!nodes.length;for(const n of nodes){const b=document.createElement('button');b.type='button';b.textContent=n.title;b.title=n.path;b.setAttribute('aria-label','Open recent node: '+n.path);b.onclick=()=>onSelect(n.id);root.append(b);}}
 events.addEventListener('atlas:node-selected',e=>{if(!e.detail?.id)return;ids=[e.detail.id,...ids.filter(id=>id!==e.detail.id)].slice(0,3);try{storage?.setItem(key,JSON.stringify(ids));}catch{}render();});
 render();return {render};
}
