import {pollView} from '../presentation/activity.js';
import {createProjectClosure} from './closure.js';
import {projectApi as api,projectContextPreview,preferredProject} from './api.js';
import {preferences,preferencesReady} from '../portable-state.js';
import {esc,label,date,icon,iconButton,badge,timeline,finalAnalysis,documentHtml} from './view.js';
const $=id=>document.getElementById(id);
const closure=createProjectClosure({api,onClosed:async()=>{detailTab='timeline';await attempt(refreshCurrent);}});
let detailTab='timeline',launching=null,agentStatus=null,statusGeneration=0;
let active=parent===window,polling=false,lastPoll=0;
let state={projects:[],adapters:[],canWrite:true},selected=new URL(location.href).searchParams.get('project'),current=null,editorMode,sourceMode='scope',sourcePage=0,sourceQuery='',generation=0,discoveryGeneration=0;
function notice(message='',error=false){$('notice').textContent=message;$('notice').hidden=!message;$('notice').classList.toggle('error',error);}
async function attempt(fn){try{await fn();}catch(e){notice(e.message,true);}}
async function reload(){state=await api();$('create').disabled=!state.canWrite;renderList();}
function renderList(){const q=$('search-projects').value.toLowerCase(),status=$('filter').value;const list=state.projects.filter(p=>(!status||p.status===status)&&(p.name+' '+p.objective).toLowerCase().includes(q)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));$('list').innerHTML=list.map(p=>`<button class="project-row" data-id="${esc(p.id)}" aria-current="${p.id===selected}"><strong><span class="list-status ${esc(p.status)}" title="${label(p.status)}" aria-label="${label(p.status)}"></span>${esc(p.name)}</strong><small>${label(p.status)}</small></button>`).join('')||'<p class="empty">No projects.</p>';$('list').querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>attempt(()=>open(b.dataset.id)));}
async function open(id){const token=++generation;selected=id;sourcePage=0;sourceQuery='';renderList();const value=await api('/'+id);if(token!==generation)return;current=value;if(state.canWrite&&preferences.getItem('atlas.workspace.project')!==id)preferences.setItem('atlas.workspace.project',id);renderDetail();await renderSources();if(detailTab==='agent')await renderAgentContext();}
async function refreshCurrent(){await reload();const id=preferredProject(state.projects,selected,preferences.getItem('atlas.workspace.project'));if(id)await open(id);else{selected=null;current=null;$('detail').innerHTML='<p class="empty">Create a project to get started.</p>';}}
async function update(patch){const id=selected;await api('/'+id,{version:current.project.version,...patch},'PATCH');await refreshCurrent();}
function renderDetail(){const {project:p,canWrite,selectionLabels,changes,missing}=current;const readonly=canWrite?'':'disabled';
 const connection=p.sessions.find(s=>s.id===p.currentSessionId),checking=p.progressCheck?.status==='running',canCheck=state.adapters.find(a=>a.id===connection?.client)?.capabilities.progressCheck;
 const attached=!!(connection?.reference||connection?.url),client=attached?connection.client:preferences.getItem('atlas.workspace.project-agent.'+p.id)||'codex',clientLabel=state.adapters.find(a=>a.id===client)?.label||client;
 const closed=['completed','abandoned'].includes(p.status),previousDocument=$('agent-document'),keepDocument=previousDocument?.dataset.projectId===p.id?previousDocument.innerHTML:null;
 const finalEntry=closed?p.progress.findLast(e=>e.kind==='closure'):null;
 const progressSummary=closed?(finalEntry?.text||label(p.status)+(finalEntry?.artifacts.length?' with '+finalEntry.artifacts.length+' artifact'+(finalEntry.artifacts.length===1?'':'s')+'.':'.')):p.currentState?.summary||p.progress.at(-1)?.report?.summary||p.progress.at(-1)?.report?.progress||(checking?'Checking progress…':p.progressCheck?.status==='error'?'Progress check failed.':'No progress summary yet.');
 const rows=(list,key)=>list.map((s,i)=>`<div class="scope-row"><span class="name">${esc(selectionLabels[s.type+':'+s.id]||s.id)}<span class="badge">${s.type==='node'?'Topic':'Artifact'}</span></span>${s.type==='node'&&key==='scope'?`<button type="button" class="subtopics-toggle" role="switch" data-subtopics="${i}" aria-checked="${!!s.descendants}" aria-label="Include subtopics of ${esc(selectionLabels[s.type+':'+s.id]||s.id)}" ${readonly}><span class="toggle-track" aria-hidden="true"></span><span>Subtopics</span></button>`:''}<button class="icon" data-remove="${key}:${i}" title="Remove selection" aria-label="Remove selection" ${readonly}>×</button></div>`).join('');
 $('detail').innerHTML=`<div class="heading project-heading"><div class="title-line"><h2>${esc(p.name)}</h2>${badge(p.status)}</div><div class="actions">${closed?iconButton('reopen-project','reopen','Reopen project',readonly):iconButton('complete-project','complete','Complete project',readonly)+iconButton('abandon-project','abandon','Abandon project',readonly)}${iconButton('edit-project','edit','Edit project',readonly)}</div></div>
 <p class="objective">${esc(p.objective)}</p><div class="current-state" aria-label="Current project state"><p>${esc(progressSummary)}</p>${!closed&&p.currentState?.checkedAt?`<time class="meta" datetime="${esc(p.currentState.checkedAt)}" title="Last checked">${esc(date(p.currentState.checkedAt))}</time>`:''}</div>

 <div class="view-toolbar"><nav class="project-tabs" role="tablist" aria-label="Project details"><button id="timeline-tab" role="tab" aria-controls="timeline-panel" data-tab="timeline" aria-selected="${detailTab==='timeline'}" tabindex="${detailTab==='timeline'?0:-1}">Timeline</button><button id="context-tab" role="tab" aria-controls="context-panel" data-tab="context" aria-selected="${detailTab==='context'}" tabindex="${detailTab==='context'?0:-1}">Context <span class="meta">${current.sourceCount}</span></button><button id="agent-tab" role="tab" aria-controls="agent-panel" data-tab="agent" aria-selected="${detailTab==='agent'}" tabindex="${detailTab==='agent'?0:-1}">Agent</button></nav><div class="actions">${iconButton('auto-progress','automatic',p.autoProgress===false?'Enable automatic progress checks':'Automatic checks: every three days or new session activity',`${canCheck?readonly:'disabled'} aria-pressed="${!!canCheck&&p.autoProgress!==false}"`)}<button id="check-progress" class="icon" title="Check progress" aria-label="Check progress" ${!canWrite||closed||!connection||connection.launchState==='prepared'||!canCheck||checking?'disabled':''} aria-busy="${checking}">${checking?'<span class="spinner" aria-hidden="true"></span>':icon('refresh')}</button></div></div>
 ${connection&&!canCheck?'<p class="meta">The connected client does not support progress checks.</p>':''}${!closed&&p.progressCheck?.status==='error'?`<div class="check-error" role="alert"><div><p>${esc(p.progressCheck.error)}</p>${p.progressCheck.finishedAt?`<time class="meta" datetime="${esc(p.progressCheck.finishedAt)}" title="Failed check">${esc(date(p.progressCheck.finishedAt))}</time>`:''}</div>${connection&&canCheck?iconButton('retry-progress','refresh','Retry progress check',readonly):''}</div>`:''}
 <section id="timeline-panel" role="tabpanel" aria-labelledby="timeline-tab" ${detailTab!=='timeline'?'hidden':''}>${!closed&&p.progressCheck?.sessionId===connection?.id&&p.progressCheck?.status==='complete'?`<p class="meta" role="status" id="progress-check-result">${p.progressCheck.changed?'Timeline updated':'Check complete — no new timeline update identified'}${p.progressCheck.finishedAt?` · ${esc(date(p.progressCheck.finishedAt))}`:''}</p>`:''}${p.status==='completed'&&finalEntry?.outcome==='completed'?`<button id="add-outputs" ${readonly}>${icon('artifact')} Add output artifacts</button>`:''}${finalAnalysis(finalEntry,current.analysisStatus,canWrite)}<ol class="progress-timeline">${timeline(p)}</ol>${!p.progress.length?'<p class="empty">No updates yet.</p>':''}${p.progress.length>40?`<p class="meta">Latest 40 of ${p.progress.length} updates</p>`:''}</section>
 <section id="agent-panel" role="tabpanel" aria-labelledby="agent-tab" ${detailTab!=='agent'?'hidden':''}>
 <div class="session-line">${!attached?`<div class="agent-choice" role="group" aria-label="Agent">${state.adapters.filter(a=>a.capabilities.terminalLaunch).map(a=>`<button data-agent="${esc(a.id)}" aria-pressed="${a.id===client}" ${readonly}>${esc(a.label)}</button>`).join('')}</div>`:''}<button id="connect-session" title="Focus the running agent or open its session" ${!canWrite||checking||launching===p.id||!state.adapters.find(a=>a.id===client)?.capabilities.terminalLaunch?'disabled':''} aria-busy="${launching===p.id}">${launching===p.id?'<span class="spinner" aria-hidden="true"></span>':`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 5 6 7-6 7m9 0h7"/></svg>`}<span>${agentStatus?.projectId===p.id&&agentStatus.sessionId===connection?.id&&agentStatus.running===true?'Show':attached&&connection.launchState!=='prepared'?'Open':'Start'} ${esc(clientLabel)}</span></button><span class="session-tools" ${!connection?'hidden':''}>${iconButton('export-context','export','Export CONTEXT.md',!connection||!canWrite?'disabled':'')}${iconButton('revoke','revoke','Disconnect agent',!connection||!canWrite||checking||launching===p.id?'disabled':'')}</span></div>
 ${connection?`<dl class="agent-info"><div><dt>Session${attached&&client==='claude-code'?`<button id="change-session" type="button" aria-haspopup="dialog" ${!canWrite||checking||launching===p.id?'disabled':''}>Change session ID</button>`:''}</dt><dd id="agent-reference" title="${esc(connection.reference)}">${esc(connection.reference||'Linked session')}</dd></div><div><dt>Connected</dt><dd>${esc(date(connection.createdAt))}</dd></div>${connection.directory?`<div><dt>Folder</dt><dd>${esc(connection.directory)}</dd></div>`:''}</dl>`:''}
 <dl class="agent-stats"><div><dt>Sources</dt><dd class="stat-count">${current.sourceCount}</dd></div><div><dt>Updates</dt><dd class="stat-count">${p.progress.filter(entry=>entry.sessionId===connection?.id).length}</dd></div><div><dt>Last check</dt><dd>${esc(p.currentState?.sessionId===connection?.id&&p.currentState?.checkedAt?date(p.currentState.checkedAt):'—')}</dd></div><div><dt>Last export</dt><dd>${esc(p.lastSharedAt?date(p.lastSharedAt):'Not exported')}</dd></div></dl>
 <div class="document-heading"><span>CONTEXT.md</span><span class="badge" title="Current selected sources; credentials omitted">Live preview</span></div><div id="agent-document" class="agent-document" aria-label="Read-only agent context"><span class="spinner" aria-label="Loading context"></span></div></section>
 <section id="context-panel" role="tabpanel" aria-labelledby="context-tab" ${detailTab!=='context'?'hidden':''}><div class="heading"><h3>Context</h3><div class="actions"><button id="exclude-source" ${readonly}>Exclude</button><button id="add-source" ${readonly}>Add artifact</button><button id="choose-branches" ${readonly} ${parent===window?'hidden':''}>Choose branches</button></div></div>${rows(p.scope,'scope')||'<p class="meta">No context selected.</p>'}${p.excluded.length?'<p class="section-label">Excluded</p>'+rows(p.excluded,'excluded'):''}${missing.length?'<p class="meta">Some selected sources are unavailable.</p>':''}<div class="source-tools"><input id="context-search" type="search" placeholder="Search available sources" aria-label="Search available sources"><button id="refresh-context" title="Refresh context" aria-label="Refresh context">↻</button></div><div class="changes">${current.sourceCount} sources${p.lastSharedAt?` · ${changes.added} new, ${changes.updated} updated, ${changes.removed} removed since handoff`:''}</div><div id="context-list"></div><div class="pager"><button id="previous-sources" aria-label="Previous sources">←</button><span id="source-count" class="meta"></span><button id="next-sources" aria-label="Next sources">→</button></div></section>`;
 if(keepDocument!==null){$('agent-document').innerHTML=keepDocument;$('agent-document').dataset.projectId=p.id;}
 for(const [id,status]of [['complete-project','completed'],['abandon-project','abandoned']])if($(id))$(id).onclick=()=>closure.show(p,status);
 if($('analyze-project'))$('analyze-project').onclick=()=>attempt(async()=>{
  const button=$('analyze-project');button.disabled=true;
  try{await api('/'+p.id+'/analysis',{version:p.version});if(selected===p.id)await open(p.id);}
  finally{button.disabled=false;}
 });
 if($('add-outputs'))$('add-outputs').onclick=()=>closure.show(p,'outputs');
 if($('reopen-project'))$('reopen-project').onclick=()=>attempt(()=>update({status:'planned'}));
 for(const link of $('timeline-panel').querySelectorAll('[data-output-artifact]'))link.onclick=e=>{if(parent!==window&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();parent.postMessage({type:'atlas-projects-navigate',artifactId:link.dataset.outputArtifact},location.origin);}};
 $('edit-project').onclick=()=>showEditor('edit');$('auto-progress').onclick=()=>attempt(()=>update({autoProgress:p.autoProgress===false}));
 const tabs=[...$('detail').querySelectorAll('[data-tab]')];
 for(const b of tabs){b.onclick=()=>{detailTab=b.dataset.tab;for(const tab of tabs){const chosen=tab===b;tab.setAttribute('aria-selected',String(chosen));tab.tabIndex=chosen?0:-1;$(tab.getAttribute('aria-controls')).hidden=!chosen;}if(detailTab==='agent'){attempt(renderAgentContext);void refreshAgentStatus();}};b.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const index=e.key==='Home'?0:e.key==='End'?tabs.length-1:(tabs.indexOf(b)+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[index].click();tabs[index].focus();}};}
 for(const b of $('detail').querySelectorAll('[data-remove]'))b.onclick=()=>attempt(async()=>{const [key,index]=b.dataset.remove.split(':');await update({[key]:p[key].filter((_,i)=>i!==Number(index))});});
 for(const el of $('detail').querySelectorAll('[data-subtopics]'))el.onclick=()=>{el.disabled=true;attempt(async()=>{try{await update({scope:p.scope.map((s,i)=>i===Number(el.dataset.subtopics)?{...s,descendants:!s.descendants}:s)});}finally{if(el.isConnected)el.disabled=!canWrite;}});};
 $('add-source').onclick=()=>showSources('scope');$('exclude-source').onclick=()=>showSources('excluded');$('refresh-context').onclick=()=>attempt(()=>open(selected));
 $('choose-branches').onclick=()=>parent.postMessage({type:'atlas-projects-pick',projectId:selected},location.origin);
 let timer;$('context-search').oninput=e=>{sourceQuery=e.target.value;sourcePage=0;clearTimeout(timer);timer=setTimeout(()=>attempt(renderSources),180);};
 $('previous-sources').onclick=()=>{sourcePage=Math.max(0,sourcePage-20);attempt(renderSources);};$('next-sources').onclick=()=>{sourcePage+=20;attempt(renderSources);};
 for(const button of $('detail').querySelectorAll('[data-agent]'))button.onclick=()=>{preferences.setItem('atlas.workspace.project-agent.'+p.id,button.dataset.agent);for(const choice of $('detail').querySelectorAll('[data-agent]'))choice.setAttribute('aria-pressed',String(choice===button));$('connect-session').disabled=!canWrite||checking||launching===p.id;$('connect-session').querySelector('span').textContent='Start '+button.textContent;};
 if($('change-session'))$('change-session').onclick=()=>showSessionEditor(p);
 $('connect-session').onclick=()=>attempt(async()=>{const id=selected;if(launching)return;launching=id;const button=$('connect-session');button.disabled=true;button.setAttribute('aria-busy','true');notice();try{await api('/'+id+'/launch',{version:current.project.version,client:attached?connection.client:preferences.getItem('atlas.workspace.project-agent.'+id)||'codex'});}finally{launching=null;await refreshCurrent();}});
 $('check-progress').onclick=()=>attempt(async()=>{const buttons=[$('check-progress'),$('retry-progress')].filter(Boolean);if(buttons[0].disabled)return;for(const button of buttons)button.disabled=true;notice();try{await api('/'+selected+'/check-progress',{});await refreshCurrent();}finally{for(const button of buttons)if(button.isConnected)button.disabled=false;}});
 if($('retry-progress'))$('retry-progress').onclick=$('check-progress').onclick;
 $('export-context').onclick=()=>attempt(async()=>{const id=selected,button=$('export-context');button.disabled=true;try{const result=await api('/'+id+'/handoff',{}),url=URL.createObjectURL(new Blob([result.markdown],{type:'text/markdown'}));const a=document.createElement('a');a.href=url;a.download='CONTEXT.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);notice('Context exported. Ask your agent to read CONTEXT.md.');await refreshCurrent();}finally{if(button.isConnected)button.disabled=false;}});
 $('revoke').onclick=()=>attempt(async()=>{await api('/'+selected+'/disconnect',{version:current.project.version});agentStatus=null;await refreshCurrent();});
 void refreshAgentStatus();
}
async function refreshAgentStatus(){
 const p=current?.project,connection=p?.sessions.find(s=>s.id===p.currentSessionId);
 if(!active||detailTab!=='agent'||document.visibilityState!=='visible'||launching||!current?.canWrite||!(connection?.reference||connection?.url))return;
 const token=++statusGeneration,view=generation,id=selected;let status;
 try{status=await api('/'+id+'/agent-status');}catch{status={sessionId:connection.id,running:null};}
 if(token!==statusGeneration||view!==generation||id!==selected||launching||status.sessionId!==current?.project.currentSessionId)return;
 agentStatus={...status,projectId:id};
 const reference=$('agent-reference');if(reference&&status.reference){reference.textContent=status.reference;reference.title=status.reference;}
 const button=$('connect-session');if(!button)return;
 const name=state.adapters.find(a=>a.id===connection.client)?.label||connection.client;
 const action=status.running===true?'Show':connection.launchState==='prepared'?'Start':'Open';
 button.querySelector('span').textContent=action+' '+name;
 button.title=status.running===true?'Show the running '+name+' session in Terminal':'Open '+name+' in Terminal';
}
window.addEventListener('focus',()=>{void refreshAgentStatus();void pollCurrent(true);});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void pollCurrent(true);});
let previewGeneration=0;
async function renderAgentContext(){const token=++previewGeneration,id=selected,view=generation,target=$('agent-document');if(!target)return;target.setAttribute('aria-busy','true');try{const preview=await projectContextPreview(id);if(token!==previewGeneration||id!==selected||view!==generation||!target.isConnected)return;target.innerHTML=documentHtml(preview.markdown);target.removeAttribute('role');target.dataset.projectId=id;target.dataset.revision=preview.revision;}catch(error){if(target.isConnected&&token===previewGeneration){target.textContent=error.message;target.setAttribute('role','alert');}}finally{if(target.isConnected&&token===previewGeneration)target.setAttribute('aria-busy','false');}}
let sourcesGeneration=0;
async function renderSources(){const token=++sourcesGeneration,id=selected;const page=await api('/'+id+'/sources?q='+encodeURIComponent(sourceQuery)+'&offset='+sourcePage+'&limit=20');if(token!==sourcesGeneration||id!==selected||!$('context-list'))return;$('context-list').innerHTML=page.sources.map(s=>`<div class="source-card"><strong>${esc(s.title)}</strong>${s.recommended?'<span class="badge">Recommended</span>':''}<span class="badge">${s.type==='node'?'Topic':'Artifact'}</span><p>${esc(s.summary||'Summary unavailable.')}</p><div class="meta">${esc((s.topicPaths||[]).join(' · '))}</div><div class="meta">${esc(s.coverage||'')}${s.createdAt?' · Added '+esc(new Date(s.createdAt).toLocaleDateString()):''}${s.eventDate?' · Published '+esc(s.eventDate):''}</div>${s.files?.length?`<div class="meta">${s.files.map(f=>esc(f.name)).join(' · ')}</div>`:''}</div>`).join('')||'<p class="empty">No matching sources.</p>';$('previous-sources').disabled=!sourcePage;$('next-sources').disabled=page.nextOffset===null;$('source-count').textContent=page.total?`${page.offset+1}–${Math.min(page.offset+page.limit,page.total)} of ${page.total}`:'0 sources';}
function showSessionEditor(project){
 const dialog=$('session-editor'),form=$('session-form'),input=$('session-reference'),error=$('session-error');
 const previous=$('agent-reference').textContent;
 $('previous-reference').textContent=previous;
 form.reset();error.hidden=true;
 const busy=value=>{
  dialog.dataset.busy=String(value);
  for(const el of form.elements)el.disabled=value;
  form.querySelector('[type=submit]').textContent=value?'Checking…':'Switch session';
 };
 dialog.oncancel=e=>{if(dialog.dataset.busy==='true')e.preventDefault();};
 form.onsubmit=async e=>{
  e.preventDefault();if(dialog.dataset.busy==='true')return;
  const reference=input.value.trim().toLowerCase();
  error.hidden=true;
  try{
   if(reference===previous.toLowerCase())throw Error('This session is already connected.');
   busy(true);
   await api('/'+project.id+'/change-session',{version:project.version,reference});
  }catch(e){
   busy(false);error.textContent=e.message;error.hidden=false;input.focus();input.select();return;
  }
  busy(false);dialog.close();agentStatus=null;
  notice('Session changed. To share live project context with Claude, export CONTEXT.md and ask Claude to read it.');
  await attempt(refreshCurrent);
 };
 dialog.showModal();input.focus();
}
function showEditor(mode){editorMode=mode;$('project-form').reset();$('editor-title').textContent=mode==='new'?'New project':'Edit project';if(mode==='edit'){for(const k of ['name','objective'])$('project-form').elements[k].value=current.project[k];}$('editor').showModal();}
function showSources(mode){sourceMode=mode;$('sources-title').textContent=mode==='scope'?'Add artifact':'Exclude context';$('source-query').value='';$('source-query').placeholder=mode==='scope'?'Find artifacts':'Find topics or artifacts';$('source-query').setAttribute('aria-label',$('source-query').placeholder);$('sources').showModal();attempt(discover);}
async function discover(){const token=++discoveryGeneration,id=selected;const result=await api('/discover?q='+encodeURIComponent($('source-query').value)+(sourceMode==='scope'?'&type=artifact':''));if(token!==discoveryGeneration||id!==selected)return;$('source-results').innerHTML=result.sources.map((s,i)=>`<div class="source-card"><div><strong>${esc(s.title)}</strong><span class="badge">${s.type==='node'?'Topic':'Artifact'}</span><p>${esc(s.summary||'Summary unavailable.')}</p></div><button data-source="${i}" ${current.project[sourceMode].some(p=>p.id===s.id&&p.type===s.type)?'disabled':''}>${sourceMode==='scope'?'Add':'Exclude'}</button></div>`).join('')||'<p class="empty">No matches.</p>';for(const b of $('source-results').querySelectorAll('[data-source]'))b.onclick=()=>attempt(async()=>{const s=result.sources[Number(b.dataset.source)];await update({[sourceMode]:[...current.project[sourceMode],{id:s.id,type:s.type,descendants:false}]});await discover();});}
$('create').onclick=()=>showEditor('new');$('search-projects').oninput=renderList;$('filter').onchange=renderList;
$('project-form').onsubmit=e=>{e.preventDefault();attempt(async()=>{const f=e.target,body={name:f.elements.name.value,objective:f.elements.objective.value};if(editorMode==='new'){const p=await api('',body);selected=p.id;await refreshCurrent();}else await update(body);$('editor').close();});};
let discoverTimer;$('source-query').oninput=()=>{clearTimeout(discoverTimer);discoverTimer=setTimeout(()=>attempt(discover),180);};
for(const b of document.querySelectorAll('[data-dismiss]'))b.onclick=()=>b.closest('dialog').close();
function escapeView(){const modal=document.querySelector('dialog[open]');if(modal){if(modal.dataset.busy!=='true')modal.close();return;}if(parent!==window)parent.postMessage({type:'atlas-projects-close'},location.origin);else location.href='/';}
$('close').onclick=escapeView;document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!e.isComposing){e.preventDefault();escapeView();}});window.addEventListener('message',e=>{if(e.source===parent&&e.origin===location.origin&&e.data?.type==='atlas-projects-escape')escapeView();if(e.source!==parent||e.origin!==location.origin)return;if(e.data?.type==='atlas-projects-active'){active=!!e.data.active;if(active){void refreshAgentStatus();void pollCurrent(true);}}if(e.data?.type==='atlas-projects-show')attempt(async()=>{await reload();await open(e.data.projectId);});if(e.data?.type==='atlas-projects-error')notice(e.data.message,true);});
document.addEventListener('atlas:persistence-error',e=>notice(e.detail?.message||'Could not save project selection.',true));
await preferencesReady;await attempt(refreshCurrent);if(parent!==window)parent.postMessage({type:'atlas-projects-ready'},location.origin);
// Refresh progress and context counts without replacing a form or source search mid-edit.
async function pollCurrent(force=false){
 if(launching||polling||!active||document.visibilityState!=='visible'||!selected||document.querySelector('dialog[open]')||(detailTab==='context'&&$('context-search')?.value))return;
 if(!force&&Date.now()-lastPoll<(current?.analysisStatus==='running'||current?.project.progressCheck?.status==='running'?1000:15000))return;
 polling=true;lastPoll=Date.now();void refreshAgentStatus();
 try{await attempt(async()=>{const id=selected,token=generation,next=await api('/'+id);if(id!==selected||token!==generation||document.querySelector('dialog[open]'))return;
  if(next.analysisStatus!==current?.analysisStatus||next.project.version!==current?.project.version||next.revision!==current?.revision){await reload();if(id!==selected||token!==generation)return;current=next;renderDetail();await renderSources();if(detailTab==='agent')await renderAgentContext();}
 });}finally{polling=false;}
}
pollView(()=>void pollCurrent(),1000,{active:()=>active,busy:()=>current?.analysisStatus==='running'||current?.project.progressCheck?.status==='running'});
