// Per-client, per-source session jobs survive artifact navigation, not app restart.
const clients=new WeakMap();
const icon='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 13V9a8 8 0 0 1 16 0v4M4 11H2v7h4v-7ZM18 11h4v7h-4ZM9 16h6m-6 4h6"/></svg>';
export function mountPodcastSupplements({root,item,api,onSaved}){
 if(item.filesAvailable===false||(item.inboxState==='pending'&&item.source?.captureMethod!=='youtube')||!/^https?:\/\//i.test(item.source?.originalUrl||''))return;
 if(!clients.has(api))clients.set(api,new Map());const jobs=clients.get(api),key=JSON.stringify([item.id,item.sha256,item.source?.originalUrl,item.source?.refetchedAt]);
 let state=jobs.get(key);if(!state||state.status!=='running'&&Date.now()-state.started>14*60*1000){state={status:'idle',listeners:new Set()};jobs.set(key,state);}
 const button=document.createElement('button');button.type='button';button.className='artifact-button artifact-icon';button.dataset.editControl='';root.append(button);
 const notice=document.createElement('div');notice.className='podcast-search-status';notice.hidden=true;root.after(notice);
 function paint(){
  if(!button.isConnected){state.listeners.delete(paint);return;}
  button.innerHTML=state.status==='running'?'<span class="podcast-spinner" aria-hidden="true"></span>':icon;
  button.setAttribute('aria-busy',String(state.status==='running'));
  button.title=state.status==='running'?'Searching for transcript':state.status==='ready'?'View transcript results':state.status==='error'?'Transcript search failed':'Find transcript';button.setAttribute('aria-label',button.title);
  button.classList.toggle('podcast-results-ready',state.status==='ready');
  notice.replaceChildren();notice.hidden=!['ready','error'].includes(state.status);
  if(!notice.hidden){notice.setAttribute('role',state.status==='error'?'alert':'status');const text=document.createElement('span');text.textContent=state.status==='error'?state.error:state.response.candidates.length?'Transcript results ready.':state.response.warning||'No matching transcript found.';const action=document.createElement('button');action.type='button';action.className='artifact-button';action.textContent=state.status==='error'?'Retry':'View results';action.onclick=state.status==='error'?search:show;notice.append(text,action);}
 }
 function notify(){for(const listener of state.listeners)listener();}
 const locked=()=>document.body.classList.contains('graph-locked')||document.documentElement.dataset.readOnly==='true';
 async function search(){
  if(locked()||state.status==='running')return;state.status='running';state.started=Date.now();state.error='';notify();
  try{state.response=await api.podcastSupplements(item.id);state.status='ready';}
  catch(error){state.error=error.message||'Transcript search failed. Please retry.';state.status='error';}
  notify();
 }
 function show(){
  const dialog=document.createElement('dialog');dialog.className='podcast-supplement-dialog';
  dialog.innerHTML='<header><h3>Podcast transcript</h3><button type="button" class="artifact-button" aria-label="Close" title="Close">×</button></header><p role="status" aria-live="polite"></p><div class="podcast-results"></div>';
  document.body.append(dialog);dialog.querySelector('header button').onclick=()=>dialog.close();
  const status=dialog.querySelector('[role=status]'),results=dialog.querySelector('.podcast-results');
  function render(){results.replaceChildren();status.textContent=state.status==='running'?'Searching…':state.status==='error'?state.error:state.response?.warning||(!state.response?.candidates.length?'No matching transcript found.':'');
   if(state.status==='error'){const retry=document.createElement('button');retry.className='artifact-button';retry.textContent='Retry';retry.onclick=()=>{dialog.close();search();};results.append(retry);}
   for(const candidate of state.status==='ready'?state.response.candidates:[]){
    const row=document.createElement('section'),link=document.createElement('a'),reason=document.createElement('p'),add=document.createElement('button');
    link.textContent=candidate.title;link.href=candidate.url;link.target='_blank';link.rel='noopener noreferrer';reason.textContent=candidate.reason;add.type='button';add.className='artifact-button';add.textContent='Add transcript';row.append(link,reason,add);results.append(row);
    add.onclick=async()=>{if(locked())return;add.disabled=true;add.setAttribute('aria-busy','true');try{const saved=await api.podcastSupplements(item.id,candidate.token);state.status='idle';state.response=null;notify();dialog.close();await onSaved(saved.artifact);}catch(error){status.textContent=error.message||'Could not add transcript.';status.setAttribute('role','alert');add.disabled=false;}finally{add.removeAttribute('aria-busy');}};
   }
  }
  state.listeners.add(render);dialog.addEventListener('close',()=>{state.listeners.delete(render);dialog.remove();},{once:true});render();dialog.showModal();
 }
 state.listeners.add(paint);paint();button.onclick=()=>{if(locked())return;if(state.status==='idle')search();else show();};
}
