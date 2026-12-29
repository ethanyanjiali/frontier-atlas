import {guideButton,bindMemoryGuide} from './memory-guide.js';
import {mountMemoryEntries,reviewButtons} from './memory-entries.js';
import {entryRow,memoryAttributes} from '../presentation/entry.js';
import {projectApi} from './api.js';
import {publicCitation,bindExtraction,memoryModelField,memoryTarget,searchNotice,modelName,esc,date,label} from './view.js';

const kinds=['decision','preference','procedure','fact','episode'];
const button=(action,text,primary=false)=>'<button type="button" data-do="'+action+'"'+(primary?' class="primary"':'')+'>'+text+'</button>';
const citations=c=>c.evidence.map(e=>esc(e.role+' · '+(e.web?.publisher||e.key.split('@')[0]))).join(', ');
const description=c=>'<span class="meta">'+esc(label(c.kind))+' · '+(c.origin==='manual'?'Personal entry':citations(c))+'</span><span class="memory-text">'+esc(c.text)+'</span>';

export async function mountLongTerm(root,project,writable,adapters=[],sources){
 const path='/'+project.id+'/long-term';
 const get=s=>root.querySelector(s);
 let state,preview,options,busy=false,timer;
 const connected=project.sessions.find(s=>s.id===project.currentSessionId);
 const historyAvailable=connected?.reference&&!project.contextRevoked&&adapters.find(a=>a.id===connected.client)?.capabilities?.historyRead!==false;
 const post=(action,fields={})=>projectApi(path,{action,version:state.version,...fields});
 const controls=html=>writable?'<div class="mem-actions">'+html+'</div>':'';
 function claimRow(c,editable){
  const actions=editable?button('edit','Edit')+(c.kind==='preference'&&!c.conflict&&state.shared?button('share','Share preference…'):''):'';
  const source=c.approvedAt?'<span class="claim-approved" title="'+esc(date(c.approvedAt))+'">Approved</span>':c.origin==='manual'?'Written by you':'Inferred';
  const meta='<div class="entry-meta">'+(state.reviewReasons?.[c.id]?'<span class="memory-kind">'+esc(label(c.kind))+'</span>':'')+(c.versionScope?'<span class="memory-kind" title="This observation names a version. Check current behavior before reusing it.">'+esc(c.versionScope)+' · Version-specific</span>':'')+(c.designLabel?'<span class="memory-kind">'+esc(c.designLabel)+'</span>':'')+source+(editable&&c.options?button('evidence','View evidence'):'')+'</div>';
  const reason=state.reviewReasons?.[c.id];
  const warning=reason?'<div class="claim-reason"><strong>Needs review</strong> · '+esc(reason)+
   (c.conflict?'. Excluded from recall. Saving an edit replaces the original guidance.':'')+'</div>':'';
  const bar='<div class="claim-footer">'+meta+(editable?reviewButtons(c):'')+'</div>';
  return '<div class="claim" data-id="'+esc(c.id)+'">'+entryRow({body:esc(c.text),actions,details:memoryAttributes(c.attributes,esc)+warning+bar+'<div class="mem-evidence"></div>'})+'</div>';
 }
 // Project sessions and memory generation have independent providers.
 const name=id=>({antigravity:'Antigravity','claude-code':'Claude Code',codex:'Codex',openai:'OpenAI',anthropic:'Anthropic',gemini:'Gemini'})[id]||adapters.find(a=>a.id===id)?.label||id;
 function participants(provider,model){
  return `<dl class="mem-participants">
   ${connected&&!project.contextRevoked?'<div><dt>Project agent</dt><dd>'+esc(name(connected.client))+'</dd></div>':''}
   <div><dt>Memory provider</dt><dd>${esc(name(provider))}</dd></div>
   ${model?'<div><dt>Memory model</dt><dd>'+esc(modelName(provider,model))+'</dd></div>':''}
  </dl>`;
 }
 function progressPanel(job){
  return `<div class="mem-progress">
   <div class="mem-progress-line" aria-live="polite" aria-atomic="true"><span></span><span></span></div>
   <div class="mem-track" role="progressbar" aria-label="Project memory" aria-valuemin="0"><i></i><b></b></div>
   <p class="meta">You can leave this view. Memory updates continue while Atlas is open.</p>
   ${job?'<div class="mem-progress-line">'+participants(job.provider,job.model)+(writable?'<button type="button" data-do="cancel" aria-label="Stop processing">Stop</button>':'')+'</div>':''}
  </div>`;
 }
 function paintProgress(job){
  const track=get('.mem-track');
  const {done=0,total=0,mode,stopping}=job||{};
  const saving=total&&done===total;
  const title=stopping?'Stopping…':!job?'Preparing project memory…':saving?'Saving memory…':
   mode==='rebuild'?'Rebuilding memory':'Building memory';
  const batch=total&&!saving?'Batch '+(done+1)+' of '+total:'';
  const [stage,count]=get('.mem-progress-line').children;
  if(stage.textContent!==title)stage.textContent=title;
  if(count.textContent!==batch)count.textContent=batch;
  if(total&&track.getAttribute('aria-valuenow')!==String(done)){
   track.setAttribute('aria-valuemax',total);
   track.setAttribute('aria-valuenow',done);
   track.setAttribute('aria-valuetext',done+' of '+total+' batches complete.');
  }
  track.style.setProperty('--complete',(total?100*done/total:0)+'%');
  track.style.setProperty('--current',(total&&!saving?100/total:100)+'%');
  track.classList.toggle('saving',!!saving);
  const cancel=get('[data-do=cancel]');
  if(cancel)cancel.disabled=!!stopping;
 }
 function poll(){
  clearTimeout(timer);
  // Only the progress display depends on the view. The graph backend owns the job.
  if(state.job||state.preparing)timer=setTimeout(()=>{
   if(root.isConnected&&!root.closest('[hidden],[data-projects-hidden]'))void load();
  },1600);
 }
 function draw(){
  const {claims,history,job,pending,last,error,staged}=state;
  const {preparing,lifecycle,notesWarning}=state;
  const running=job||preparing;
  const editable=writable&&!pending&&!running;
  const interrupted=!running&&['failed','canceled','running'].includes(lifecycle?.status);
  const status=pending?pending.items.length+' changes ready for review':
   staged?'Paused after '+staged+' batch'+(staged===1?'':'es'):last?'Last checked '+date(last.at)+(last.model?' · '+modelName(last.provider,last.model):''):'';
  const coverage=(lifecycle?.coverage||last?.coverage||'').replace(/^Available saved and native text/,'Project sources and agent chat');
  const empty=lifecycle?.status==='empty'?'No readable project history was found. Check access to the original conversation, then rebuild in Maintenance.':last?'No lasting decisions or preferences were found.':
   writable&&historyAvailable?'For earlier conversations, open Maintenance and choose Rebuild memory.':
   'Decisions and preferences will appear here as Atlas learns from your project.';
  root.innerHTML=`<div class="mem-top"><h3 class="memory-guide-heading">Project memory${claims.length?' <small class="mem-count">'+claims.length+'</small>':''}${guideButton}</h3>
    <div class="mem-browse">${editable&&!staged&&!interrupted?button('add','Add memory'):''}<button type="button" hidden class="mem-filter"></button><button type="button" hidden class="mem-fold"></button></div></div>
   ${running?progressPanel(job):status?'<p class="meta mem-status" aria-live="polite">'+esc(status)+(coverage?' · '+esc(coverage):'')+'</p>':''}
   ${!running&&!error&&!interrupted&&!staged&&state.skippedMessage?'<p class="meta mem-skipped">'+esc(state.skippedMessage)+'</p>':''}
   ${!running&&(error||interrupted)?'<div class="mem-interruption"><p role="alert">'+esc(error||'The previous memory update was interrupted.')+'</p>'+
     (editable?button('resume','Review sources…'):'')+'</div>':''}
   ${notesWarning?'<p role="alert">Memory is saved. Check the working folder for missing files or local edits before syncing.</p>':''}
   ${!running&&pending?reviewPanel(pending):''}
   <div class="mem-work" tabindex="-1"></div><p role="status" class="meta"></p>
   ${!claims.length&&!running&&!pending&&!interrupted&&!error?'<p class="memory-empty">'+empty+'</p>':''}
   <div class="mem-claims" role="group" aria-label="Project memory categories"></div>
   ${state.shared===null?'<p class="meta">Shared preferences are unavailable.</p>':sharedPanel()}
   ${history.length?'<details><summary>Revision history <small class="mem-count">'+history.length+'</small></summary>'+history.map(r=>'<div class="mem-top" data-id="'+esc(r.id)+'"><span>'+esc(date(r.at))+' · '+esc(r.action)+' · '+r.count+' memories</span>'+button('show','View')+'</div><div></div>').join('')+'</details>':''}
   ${editable?`<details class="memory-maintenance"><summary>Maintenance</summary>
    <p class="meta">Rebuild memory to recheck past evidence. Review the provider and usage before starting.</p>
    ${controls((staged&&!interrupted&&!error?button('resume','Resume paused work…'):'')+button('rebuild','Rebuild memory…')+(staged?button('discard','Clear paused work…'):'')+(notesWarning?button('sync-preview','Check working notes…'):''))}</details>`:''}`;
  bindMemoryGuide(root);
  mountMemoryEntries(root,project,claims,c=>claimRow(c,editable),state.reviewReasons);
  if(running)paintProgress(job);
  poll();
 }
 function sharedPanel(){
  const rows=state.shared||[];
  if(!rows.length)return '';
  return '<details><summary>Shared preferences <small class="mem-count">'+rows.length+'</small></summary>'+rows.map(p=>{
   const hidden=state.hidden.includes(p.id);
   return `<div class="mem-box" data-id="${esc(p.id)}"><span class="meta">${p.scope==='graph'?'This graph':'Library-wide'}${hidden?' · Ignored in this project':''}</span><span>${esc(p.text)}</span>
   ${controls(button('override',hidden?'Use in project':'Ignore in project')+button('unshare','Stop sharing…'))}</div>`;
  }).join('')+'</details>';
 }
 function reviewPanel(pending){
  return `<div class="mem-box"><strong>Review suggestions</strong><p class="meta">Select the changes to keep. Saving rejects unchecked suggestions.</p>`+
   pending.items.map(c=>{
    const old=state.claims.find(v=>v.id===c.replaces);
    return `<div data-id="${esc(c.id)}"><label class="mem-review"><input type="checkbox" value="${esc(c.id)}" ${writable?'':'disabled'}><span>${old?'<s>'+esc(old.text)+'</s><br>':''}${description(c)}</span></label>${controls(button('evidence','View evidence'))}<div class="mem-evidence"></div></div>`;
   }).join('')+controls(button('review','Save selection',true)+button('discard','Discard and rescan later'))+'</div>';
 }
 async function load(){
  try{
   const previous=state?.job,wasBusy=previous||state?.preparing;
   state=await projectApi(path);
   if(!root.isConnected)return;
   // Preserve keyboard focus, expanded sections and animation across polls.
   if(previous?.id&&previous.id===state.job?.id&&get('.mem-track')){
    paintProgress(state.job);
    poll();
   }else draw();
   if(wasBusy&&!state.job&&!state.preparing)root.dispatchEvent(new CustomEvent('notes-synced'));
  }
  catch{root.innerHTML='<p role="alert">Project memory is unavailable. Working notes and history are separate.</p>'+button('reload','Retry');}
 }
 function editor(c){
  get('.mem-work').innerHTML=`<div class="mem-box" data-id="${c?.id||''}"><select aria-label="Memory type">${kinds.map(k=>'<option value="'+k+'" '+(k===c?.kind?'selected':'')+'>'+label(k)+'</option>').join('')}</select>
  <textarea rows="4" maxlength="1200" aria-label="Memory text" placeholder="What should future agents remember?">${esc(c?.text||'')}</textarea>
  ${controls(button('save','Save memory',true)+button('close','Cancel'))}</div>`;
  get('textarea').focus();
 }
 async function configure(rebuild,retry){
  const picker=await memoryModelField({extractionTokens:state.extractionTokens,...retry},{batch:true});
  const docs=sources?.docs||[];
  const thread=historyAvailable&&/^[a-f0-9]{8}-[a-f0-9-]{27}$/i.test(connected.reference)?connected.reference.slice(0,8):'';
  const agent=connected?.surface==='desktop'?(connected.client==='antigravity'?'Antigravity desktop':'Codex desktop'):connected?.client==='antigravity'?'Antigravity CLI':adapters.find(a=>a.id===connected?.client)?.label||'agent';
  get('.mem-work').innerHTML=`<div class="mem-box"><strong>${rebuild?'Rebuild project memory':'Resume memory update'}</strong>
   <p class="meta">Project goals, saved updates and saved handoffs are included.</p>
   ${picker}
   ${historyAvailable?'<label><input type="checkbox" name="native"> Linked '+esc(agent)+' chat'+(thread?' <span class="meta" title="'+esc(connected.reference)+'">'+esc(thread)+'</span>':'')+'</label>':''}
   ${docs.length?'<label><input type="checkbox" name="repository"> Include '+esc(docs.join(' and '))+'</label>':''}
   ${sources?.git?'<label><input type="checkbox" name="git"> Include the latest 20 Git commit subjects, dates and IDs</label>':''}
   <details><summary>Limit chat to a message range</summary>
    <div class="mem-actions"><label>First <input name="first" type="number" min="1" placeholder="1"></label><label>Last <input name="last" type="number" min="1" placeholder="Latest"></label></div>
    <p class="meta">Leave blank for all messages. Numbers start at 1 and include saved handoffs before newly read chat.</p></details>
   <p role="status" class="meta preview-status"></p>
   ${controls(button('estimate','Preview usage',true)+button('close','Cancel'))}</div>`;
  bindExtraction(get('.mem-work'));
  // A fresh build reads the linked conversation like initial import.
  // Resume must preserve the exact sources, including a deliberate opt-out.
  const selected=retry||{native:!!historyAvailable};
  for(const name of ['native','repository','git']){
   const input=get('.mem-work [name='+name+']');
   if(input)input.checked=selected[name]===true;
  }
  for(const name of ['first','last']){
   if(!Number.isSafeInteger(selected[name]))continue;
   const input=get('.mem-work [name='+name+']');
   input.value=selected[name];
   input.closest('details').open=true;
  }
  options={rebuild,resume:!!retry};
 }
 async function handle(action,target){
  const work=get('.mem-work'),id=target.closest('[data-id]')?.dataset.id;
  const c=state?.claims.find(item=>item.id===id);
  switch(action){
   case 'evidence':{
    const panel=target.closest('[data-id]').querySelector('.mem-evidence');
    if(panel.childElementCount){panel.replaceChildren();target.textContent='View evidence';return;}
    const rows=await post(action,{id}).catch(error=>{
     // A saved public quote remains readable if the original chat moved.
     const saved=c?.evidence?.filter(e=>e.role==='web'&&e.web&&e.quote);
     if(!saved?.length)throw error;
     return [...saved.map(e=>({role:e.role,key:e.web.publisher,url:e.web.url,basis:e.web.basis,reason:e.web.reason,verifiedAt:e.verifiedAt,text:e.quote})),
      {role:'Other evidence',key:'Unavailable',text:error.message}];
    });
    panel.innerHTML=rows.map(r=>'<div class="mem-box"><strong>'+(r.role==='web'?publicCitation({...r,publisher:r.key})+' · '+esc(date(r.verifiedAt)):esc(r.role+' · '+r.key))+'</strong><div class="memory-text">'+esc(r.text)+'</div></div>').join('');
    target.textContent='Hide evidence';return;
   }
   case 'sync-preview':{
    preview=await post(action);
    work.innerHTML=`<div class="mem-box"><strong>Sync saved memories to working notes</strong><span class="meta">${esc(preview.directory)}</span>
      ${preview.changes.length?'Only the marked Atlas section changes. Expand a note to compare both versions.':'All working notes are up to date.'}
      ${preview.changes.map(p=>'<details><summary>'+esc(p.file)+'.md</summary><h4>Current</h4><div class="memory-text">'+esc(p.before)+'</div><h4>After sync</h4><div class="memory-text">'+esc(p.after)+'</div></details>').join('')}
      ${controls((preview.changes.length?button('sync','Sync working notes',true):'')+button('close','Close'))}</div>`;return;
   }
   case 'sync':await post(action,{key:preview.key});await load();root.dispatchEvent(new CustomEvent('notes-synced'));return;
   case 'share':
    work.innerHTML=`<div class="mem-box" data-id="${esc(id)}"><strong>Share preference</strong>
     <select aria-label="Preference destination"><option value="graph">All projects in this graph</option><option value="personal">All graphs in this library on this Mac</option></select>
     <textarea maxlength="400" rows="3" aria-label="Shared wording">${esc(c.text)}</textarea>
     <p class="meta">Only this text is shared with connected agents. Remove identifying details. This copy stays shared until you stop sharing it.</p>
     ${controls(button('publish','Review wording',true)+button('close','Cancel'))}</div>`;
    get('textarea').focus();return;
   case 'publish':{
    const select=get('.mem-work select'),text=get('textarea').value.trim();
    if(!confirm('Share with '+select.selectedOptions[0].textContent+'?\n\n'+text))return;
    await post('share',{scope:select.value,text,claim:id,confirm:true});break;
   }
   case 'override':await post(action,{id,hide:!state.hidden.includes(id)});break;
   case 'unshare':{
    const p=state.shared.find(v=>v.id===id);
    if(!confirm('Stop sharing this preference with all its recipients? Previously delivered copies may remain in agent chats.\n\n'+p.text))return;
    await post(action,{id,text:p.text,scope:p.scope,confirm:true});break;
   }
   case 'reload':return load();
   case 'add':return editor();
   case 'edit':if(c)return editor(c);return;
   case 'close':work.replaceChildren();(get('.mem-interruption button')||get('[data-do=add]')||get('.memory-maintenance summary'))?.focus();return;
   case 'rebuild':return configure(true);
   case 'resume':return configure(!!state.retry?.rebuild,state.retry||{native:state.lifecycle?.event!=='switch'});
   case 'sources':work.lastElementChild.remove();work.firstElementChild.hidden=false;return;
   case 'estimate':{
    const size=work.querySelector('[name=extractionTokens]');
    if(size&&!size.reportValidity())return;
    Object.assign(options,memoryTarget(work));
    options.native=!!get('[name=native]')?.checked;
    options.git=!!get('[name=git]')?.checked;
    for(const name of ['first','last'])options[name]=Number(get('[name='+name+']').value||0)||undefined;
    options.repository=!!get('[name=repository]')?.checked;
    const form=work.firstElementChild;
    const status=form.querySelector('.preview-status');
    status.textContent=options.native?'Reading linked chat and selected sources…':'Checking selected sources…';
    status.setAttribute('aria-busy','true');
    form.inert=true;
    try{preview=await post('preview',options);}
    finally{form.inert=false;status.removeAttribute('aria-busy');}
    status.textContent='';
    const {characters,calls,provider,coverage,done,changed,finalize,handoff}=preview;
    const switching=handoff&&calls&&handoff.provider!==provider;
    const next=switching?'Continue with '+esc(name(provider)):options.rebuild?'Rebuild memory':'Resume update';
    form.hidden=true;
    work.insertAdjacentHTML('beforeend',`<div class="mem-box"><strong>${calls?calls+' estimated model call'+(calls===1?'':'s'):finalize?'All batches completed':options.rebuild?'No readable text in these sources':'No new evidence to process'}</strong>
      ${calls||finalize?participants(provider,preview.model):''}
      ${switching?'<p class="meta">'+esc(name(handoff.provider))+' → '+esc(name(provider))+' · '+done+' completed batch'+(done===1?'':'es')+' preserved. The new provider receives remaining evidence and relevant memories from earlier batches.</p>':''}
      ${calls?searchNotice(preview.embedding):''}
      ${calls&&state.staged&&!done?'<p class="meta">The model or sources changed. Starting this build replaces the paused batches and starts at batch 1.</p>':''}
      <p class="meta">${esc(coverage)} · ${changed} sources · ${characters.toLocaleString()} characters${done&&!switching?' · '+done+' batches reused':''}</p>
      ${calls&&!switching?'<p class="meta">The memory provider receives selected text and relevant project memories. Large requests may split into extra calls. Check for private material before sending.</p>':''}
      <p role="status" class="meta preview-status"></p>
      ${controls((calls?button('run',next,true):finalize?button('run','Finish saving',true):'')+button('sources','Back')+button('close','Cancel'))}</div>`);return;
   }
   case 'run':{
    const status=work.lastElementChild.querySelector('.preview-status');
    status.textContent='Verifying sources before processing…';
    status.setAttribute('aria-busy','true');
    try{await post('run',{...options,key:preview.key});}
    finally{status.removeAttribute('aria-busy');}
    return load();
   }
   case 'show':{
    const revision=await post('history',{revision:id});
    target.parentElement.nextElementSibling.innerHTML='<div class="mem-box" data-id="'+esc(id)+'">'+revision.claims.map(description).join('<hr>')+
     (id!==state.history[0]?.id&&!state.job&&!state.pending?controls(button('restore','Restore this revision')):'')+'</div>';return;
   }
   case 'restore':if(!confirm('Restore these memories as a new revision?'))return;state=await post(action,{revision:id});break;
   case 'approve':
    await post(action,{id});break;
   case 'revoke':if(!confirm('Exclude this entry from future recall? You can reinstate it in Agents → Memory → Project, under the project’s More menu → Revoked entries. Copies in shared preferences, previous conversations or unsynced notes may remain.'))return;await post(action,{id});break;
   case 'forget':if(!confirm('Permanently erase this entry and its versions from project memory? Original chats and shared preferences stay unchanged. Atlas will remove this entry from managed notes when possible.'))return;state=await post(action,{id});break;
   case 'save':if(c?.conflict&&!confirm('Replace the earlier guidance with this edited entry?'))return;state=await post(action,{id:id||undefined,kind:get('.mem-work select').value,text:get('textarea').value});break;
   case 'review':{
    const accept=[...root.querySelectorAll('.mem-review input:checked')].map(el=>el.value);
    if(!accept.length&&!confirm('Reject all suggestions?'))return;
    state=await post(action,{proposal:state.pending.id,accept});break;
   }
   case 'discard':if(state.staged&&!confirm('Discard paused batches? Processing them again may use additional credits.'))return;state=await post(action);break;
   case 'cancel':state=await post(action);break;
   default:return;
  }
  await load();
  if(action==='approve'&&get('[role=status]'))get('[role=status]').textContent='Memory approved.';
  if(['save','approve','revoke','forget','restore','review'].includes(action))root.dispatchEvent(new CustomEvent('notes-synced'));
 }
 const click=async e=>{
  const target=e.target.closest('[data-do]');
  if(!target||busy)return;
  if(get('.mem-work')?.childElementCount&&!target.closest('.mem-work')&&target.dataset.do!=='reload'){
   get('.mem-work').scrollIntoView({block:'center'});return;
  }
  clearTimeout(timer);busy=target.disabled=true;
  const status=get('.mem-work .mem-box:not([hidden]) .preview-status')||get('[role=status]');
  if(status&&target.dataset.do!=='cancel')status.textContent='Working…';
  try{
   await handle(target.dataset.do,target);
   if(status)status.textContent='';
   const work=get('.mem-work');
   if(work?.childElementCount&&['sync-preview','resume','rebuild','estimate','sources'].includes(target.dataset.do)){
    work.scrollIntoView({block:'nearest'});
    work.lastElementChild.querySelector('select,input,button')?.focus({preventScroll:true});
   }
  }
  catch(error){
   if(target.dataset.do==='cancel')poll();
   if(status){
    status.textContent=error.message+' ';
    if(!status.matches('.preview-status')||error.status===409)status.insertAdjacentHTML('beforeend',button('reload','Refresh'));
    status.scrollIntoView({block:'nearest'});
   }
  }
  finally{
   busy=false;
   target.disabled=target.dataset.do==='cancel'&&!!state?.job?.stopping;
  }
 };
 root.onclick=click;
 root.addEventListener('projects-resume',()=>{
  if(!busy&&(state?.job||state?.preparing)){
   clearTimeout(timer);
   void load();
  }
 });

 await load();
}
