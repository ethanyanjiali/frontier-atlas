const mounted=new WeakMap();
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Public Study API only; the caller supplies active artifact membership.
export async function openExcerpts({artifactIds,artifactId,title,getArtifactIds,fetcher=fetch}){
 const dialog=document.createElement('dialog');dialog.className='artifact-excerpts';
 dialog.innerHTML='<header><div><h2>Excerpts</h2><p data-scope></p></div><button class="artifact-button" data-all hidden>All excerpts</button><button class="artifact-button" data-close aria-label="Close excerpts">×</button></header><input type="search" placeholder="Search excerpts…" aria-label="Search excerpts"><div data-results role="status">Loading…</div>';
 document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.showModal();
 const results=dialog.querySelector('[data-results]'),search=dialog.querySelector('input'),scope=dialog.querySelector('[data-scope]'),all=dialog.querySelector('[data-all]');
 let current=artifactId||'',items=[],limit=40,epoch=0;
 async function load(){
  const generation=++epoch,selected=current;items=[];
  scope.textContent=current?title||'This artifact':'All artifacts';all.hidden=!current;results.textContent='Loading…';
  try{
   const ids=selected?new Set([selected]):new Set(artifactIds||await getArtifactIds());
   const response=await fetcher('/api/studies/excerpts'+(selected?'?artifact='+encodeURIComponent(selected):''));if(!response.ok)throw Error('Could not load excerpts.');
   const {excerpts}=await response.json();if(epoch!==generation||!dialog.open)return;items=excerpts.filter(e=>ids.has(e.artifactId));limit=40;render();
  }catch(error){if(epoch===generation)results.textContent=error.message;}
 }
  function render(){const query=search.value.trim().toLowerCase(),filtered=items.filter(e=>(e.title+' '+e.quote).toLowerCase().includes(query));
   results.innerHTML=filtered.slice(0,limit).map(e=>`<a class="artifact-excerpt" href="/study.html?artifact=${encodeURIComponent(e.artifactId)}${e.sourceKey?'&amp;source='+encodeURIComponent(e.sourceKey):''}#annotation=${encodeURIComponent(e.annotationId)}" target="_blank" rel="noopener"><blockquote>${escape(e.quote)}</blockquote><span>${escape(e.title)}</span><time>${escape(new Date(e.createdAt).toLocaleDateString())}</time></a>`).join('')||'<p>No excerpts</p>';
   if(filtered.length>limit){const more=document.createElement('button');more.className='artifact-button';more.textContent='Show more';more.onclick=()=>{limit+=40;render();};results.append(more);}
  }
  results.addEventListener('click',event=>{const link=event.target.closest('a.artifact-excerpt');if(!link)return;const url=new URL(link.href),channel=new BroadcastChannel('atlas.study.navigation');channel.postMessage({type:'study',artifactId:url.searchParams.get('artifact'),sourceKey:url.searchParams.get('source')||'',annotationId:new URLSearchParams(url.hash.slice(1)).get('annotation')});setTimeout(()=>channel.close(),1000);});
  search.oninput=()=>{limit=40;render();};all.onclick=()=>{current='';search.value='';load();};await load();
}

export function mountArtifactExcerpts({root,item,getArtifactIds,fetcher=fetch}){
 mounted.get(root)?.();
 if(item.deletedAt||item.inboxState==='pending')return;
 const button=document.createElement('button');button.className='artifact-button artifact-icon artifact-excerpts-button';
 button.title=button.ariaLabel='Excerpts';button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 9-11 5 4-9 11-5-4Zm1 1-3 4h5m-7 2h13"/></svg><small hidden></small>';
 root.querySelector('a[href^="/study.html"]')?.after(button);
 async function refresh(){try{
  const response=await fetcher('/api/studies/excerpts?artifact='+encodeURIComponent(item.id));if(!response.ok)return;
  const {excerpts}=await response.json();if(!button.isConnected)return;
  const count=excerpts.filter(e=>e.artifactId===item.id).length,badge=button.querySelector('small');badge.textContent=String(count);badge.hidden=!count;button.title=button.ariaLabel='Excerpts · '+count;
 }catch{}}
 button.onclick=async()=>{await openExcerpts({artifactId:item.id,title:item.title,getArtifactIds,fetcher});refresh();};
 refresh();
 // Study lives in its own window; refresh counts when the reader returns to Atlas.
 const onFocus=()=>{if(button.isConnected)refresh();else window.removeEventListener('focus',onFocus);};window.addEventListener('focus',onFocus);mounted.set(root,()=>window.removeEventListener('focus',onFocus));
}
