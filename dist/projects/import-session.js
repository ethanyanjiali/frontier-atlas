import {projectApi} from './api.js';
import {bindExtraction,memoryModelField,memoryTarget,esc} from './view.js';

// Mounted lazily inside Add project. Opening Start fresh never reads a chat index.
export function importSession(root,{projects,adapters},onDone,project,{startDesktop=false}={}){
 const dialog=root.closest('dialog');
 const get=q=>root.querySelector(q);
 const enabled=adapters.filter(a=>a.capabilities.projectImport);
 const prior=project?.sessions.filter(s=>s.reference&&enabled.some(a=>a.id===s.client))||[];
 const connected=prior.find(s=>s.id===project?.currentSessionId)||prior.at(-1);
 let agent=enabled.find(a=>a.id===(startDesktop?'antigravity':connected?.client))||enabled[0],seq=0,timer,view;
 const request=fields=>projectApi('/import-session',{client:agent.id,surface:get('[name=surface]').value,...fields});
 root.innerHTML=`
 <fieldset data-pick>
  <label class="import-provider">Agent<select name="provider">
   ${adapters.map(a=>`<option data-client="${esc(a.id)}" value="${esc(a.id)}" ${a===agent?'selected':''} ${a.capabilities.projectImport?'':'disabled'}>${esc(a.label)}${a.capabilities.projectImport?'':' · Session import unsupported'}</option>`).join('')}
  </select></label>
  ${prior.length?`<label>Previous conversations<select name="previous"><option value="">Choose a conversation…</option>${prior.map(s=>`<option value="${esc(s.id)}">${esc(s.conversationTitle||s.label)} · ${esc(s.reference.slice(0,8))}${s.detached?' · Unlinked':project.currentSessionId===s.id?' · Primary':''}</option>`).join('')}</select></label>`:''}
  <label data-surface><span></span><select name="surface"></select></label>
  ${agent?`<label>Conversation<input type="search" placeholder="Search by title or date, or paste a session ID or link" autocomplete="off"></label>
  ${startDesktop?'<div class="heading" data-desktop-start><span class="meta">Send a first message in Antigravity, then refresh and select your conversation.</span><button type="button" data-refresh-chats>Refresh</button></div>':''}
  <div class="session-matches" aria-label="Local conversations"></div>
  <div class="import-folder" aria-live="polite" hidden><span>Suggested folder</span><div class="memory-text"></div></div>
  <label ${project?'hidden':''}>Save to<select name="target"><option value="">New Atlas project</option>${projects.map(p=>'<option value="'+esc(p.id)+'" '+(p.formatVersion===2?'':'disabled')+'>'+esc(p.name)+(p.formatVersion===1?' · Enable project memory first':p.formatVersion!==2?' · Unavailable':p.status==='completed'?' · Completed':'')+'</option>').join('')}</select></label>
  <p class="meta" ${project?'hidden':''}>Import builds project memory from available conversation text using your configured provider. Long chats may use many calls and count toward your plan or API bill.</p>
  <footer><button data-close>Cancel</button><button data-preview class="primary" disabled>Choose folder and preview…</button></footer>`:'<p class="meta">No agents support project import here.</p>'}
 </fieldset>
 <fieldset data-review hidden></fieldset><p class="meta" role="status"></p>`;
 if(!agent)return;
 const status=get('[role=status]'),pick=get('[data-pick]'),review=get('[data-review]');
 const search=get('[type=search]'),list=get('.session-matches'),preview=get('[data-preview]');
 const modes=dialog.querySelectorAll('#project-modes button,header [data-dismiss]');
 const hint=get('.import-folder'),surface=get('[name=surface]'),previous=get('[name=previous]');
 function surfaces(){
  const agy=agent.id==='antigravity';
  if(startDesktop)get('[data-desktop-start]').hidden=!agy;
  search.placeholder=agent.id==='claude-code'?'Paste a local Claude Code session ID':'Search by title or date, or paste a session ID or link';
  get('[data-surface]').hidden=!agy&&agent.id!=='codex';
  get('[data-surface] span').textContent=agy?'Conversation source':'Open in';
  surface.innerHTML=(agy?'':'<option value="auto">Detect from conversation</option>')+'<option value="desktop">Desktop app</option><option value="terminal">Terminal (CLI)</option>';
 }
 function showFolder(folder){
  hint.hidden=!folder;
  hint.lastElementChild.textContent=folder||'';
 }
 let selected='';
 function busy(value){
  dialog.dataset.busy=String(value);
  pick.disabled=review.disabled=value;
  for(const el of modes)el.disabled=value;
 }
 function highlight(){
  for(const item of list.querySelectorAll('[data-ref]'))item.setAttribute('aria-pressed',String(item.dataset.ref===selected));
 }
 async function lookup(){
  const token=++seq;
  try{
   const {sessions,suggestedFolder}=await request({action:'search',q:search.value});
   if(token!==seq||!list.isConnected)return;
   showFolder(suggestedFolder);
   list.innerHTML=sessions.map(s=>`<button data-ref="${esc(s.id)}" title="${esc(s.id)}"><strong>${esc(s.title||'Untitled conversation')}</strong><small>${s.surface==='desktop'?'Desktop · ':''}${esc(s.updated?.slice(0,10)||'')}</small></button>`).join('')||'<p class="meta">No matches in the local index. You can still preview an exact session ID.</p>';
   highlight();
  }catch(error){if(token===seq)list.textContent=error.message||'Search unavailable. Paste an exact session ID above.';}
 }
 function reset(){
  clearTimeout(timer);seq++;if(previous)previous.value='';
  showFolder('');selected='';search.value='';status.textContent='';preview.disabled=true;list.replaceChildren();

  void lookup();
 }
 get('[name=provider]').onchange=e=>{
  const next=enabled.find(a=>a.id===e.target.value);
  if(next&&next!==agent){agent=next;surfaces();reset();}
 };
 surface.onchange=()=>{
  if(startDesktop)get('[data-desktop-start]').hidden=agent.id!=='antigravity'||surface.value!=='desktop';
  if(agent.id==='antigravity')reset();
 };
 if(previous)previous.onchange=()=>{
  const s=prior.find(s=>s.id===previous.value);
  if(!s)return reset();
  agent=enabled.find(a=>a.id===s.client);get('[name=provider]').value=agent.id;
  surfaces();surface.value=s.surface||(s.client==='codex'?'auto':'terminal');
  search.value=s.reference;search.oninput();previous.value=s.id;
 };
 search.oninput=()=>{
  if(previous)previous.value='';
  showFolder('');selected='';list.replaceChildren();status.textContent='';preview.disabled=!search.value.trim();
  clearTimeout(timer);seq++;timer=setTimeout(lookup,200);
 };
 function dispose(){
  if(dialog.open&&root.isConnected)return;
  clearTimeout(timer);seq++;root.onclick=null;
  dialog.removeEventListener('close',dispose);
 }
 dialog.addEventListener('close',dispose);
 root.onclick=async e=>{
  const b=e.target.closest('button');if(!b||b.disabled||dialog.dataset.busy==='true')return;
  if(b.hasAttribute('data-refresh-chats'))return reset();
  if(b.hasAttribute('data-close'))return dialog.close();
  if(b.dataset.ref){
   clearTimeout(timer);
   const token=++seq;
   if(previous)previous.value='';selected=b.dataset.ref;preview.disabled=false;status.textContent='';highlight();
   showFolder('');
   try{
    const {suggestedFolder}=await request({action:'suggest',reference:selected});
    if(token===seq&&hint.isConnected)showFolder(suggestedFolder);
   }catch{/* Preview verifies the session again, even when the hint is unavailable. */}
   return;
  }
  if(b.hasAttribute('data-back')){review.hidden=true;pick.hidden=false;status.textContent='';return;}
  if(b.hasAttribute('data-attach')&&get('[name=extractionTokens]')?.reportValidity()===false)return;
  busy(true);
  try{
   if(b.hasAttribute('data-preview')){
    status.textContent='Checking the selected session…';
    view=await request({action:'preview',reference:selected||search.value.trim(),archive:false,relink:!!project,id:project?.id||get('[name=target]').value});
    status.textContent='';
    if(view.cancelled)return;
    const picker=project?'':await memoryModelField(view,{batch:true});
    const warnings=[view.mismatch&&!view.cwd?'No original folder recorded. Confirm the project folder.':view.mismatch?'This conversation started in another folder. Only the chosen folder will be used for project work.':'',
     view.replacing?'The current agent will lose live Atlas access. Its session will be retained. Pause its work first.':'',
     view.archive&&view.coverage!=='saved'?'The saved text may have gaps.':''].filter(Boolean);
    review.innerHTML=`${view.id?'<h3>'+esc(view.project)+'</h3>':'<label>Project name<input maxlength="160" name="name" value="'+esc(view.project)+'"></label>'}
     <p>${esc(agent.label)}${view.surface==='desktop'?' desktop':' CLI'} · ${esc(view.title||[...list.querySelectorAll('[data-ref]')].find(b=>b.dataset.ref===view.reference)?.querySelector('strong').textContent||'Selected conversation')}</p>
     <details><summary>Session details</summary><p class="meta">Graph · ${esc(view.graphId)}</p><code class="memory-text">${esc(view.reference)}</code></details>
     ${view.mismatch?'<p class="meta">Original folder</p><div class="memory-text">'+esc(view.cwd||'Unknown')+'</div>':''}
     <p class="meta">Project folder</p><div class="memory-text">${esc(view.directory)}</div>
     ${project?'<p>This becomes the primary chat. Saved memories and the schedule stay with the project. Scheduled Dreams can send unread messages from this chat and earlier linked chats to your memory provider.</p>':`<p>${view.duplicate?'Already linked. Atlas will reuse this project. ':''}${view.archive?view.count+' new text entries.':'Atlas will build memory from available chat text. Provider usage applies.'}</p>`}
     ${view.copyAvailable?'<label class="mem-check"><input type="checkbox" name="copyPrevious" checked> Save previous chat text in project history</label>':''}
     ${view.canConnectNotes?'<label class="mem-check"><input type="checkbox" name="connectNotes" checked> Use project memory in '+esc(agent.label)+'</label><p class="meta">Atlas adds a short instruction to AGENTS.md and keeps private notes in .atlas in this folder. No Terminal session opens.</p>':''}
     ${picker}
     ${warnings.map(w=>'<p>'+w+'</p>').join('')}
     ${warnings.length?'<label class="mem-check"><input name="confirm" type="checkbox"> Continue with these changes</label>':''}
     <footer><button data-back>Back</button><button class="primary" data-attach>${project?'Link conversation':'Import and build memory'}</button></footer>`;
    bindExtraction(review);
    pick.hidden=true;review.hidden=false;dialog.scrollTop=0;
   }else if(b.hasAttribute('data-attach')){
    status.textContent='Linking conversation…';
    const {id,noteError}=await request({action:'attach',ticket:view.ticket,copyPrevious:!!get('[name=copyPrevious]')?.checked,connectNotes:!!get('[name=connectNotes]')?.checked,...memoryTarget(review),name:get('[name=name]')?.value,confirm:!!get('[name=confirm]')?.checked});
    dialog.close();await onDone(id,noteError);
   }
  }catch(error){status.textContent=error.message;status.scrollIntoView({block:'nearest'});}
  finally{busy(false);}
 };
 surfaces();reset();
}
