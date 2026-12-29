import {bindEntryMenus} from '../presentation/entry.js';
bindEntryMenus(document);
import {importSession} from './import-session.js';
import {mountDream} from './dream-flow.js';
import {showSwitch,renderMemory} from './memory.js';
import {dismissMemoryTip,bindTip} from './memory-entries.js';
const hideMemoryTip=()=>dismissMemoryTip(document);
window.addEventListener('resize',hideMemoryTip);
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.claim-name'))hideMemoryTip();},true);
import {pollView,loadLibraryView} from '../presentation/activity.js';
import {createProjectClosure} from './closure.js';
import {readingLabel,projectApi as api,projectContextPreview,preferredProject} from './api.js';
import {preferences,preferencesReady} from '../portable-state.js';
import {esc,label,date,icon,iconButton,badge,conversationInfo,projectOverview,documentHtml} from './view.js';
const $=id=>document.getElementById(id);
const closure=createProjectClosure({api,onClosed:async()=>{detailTab='overview';await attempt(refreshCurrent);}});
const phases={preparing:'Preparing handoff',saving:'Saving conversation',memory:'Updating memory',notes:'Syncing working notes',handoff:'Preparing context',opening:'Opening agent'};
const inFlight=job=>!!job&&Object.hasOwn(phases,job.phase);
const handoff=id=>state.handoffs?.[id];
function handoffLabel(job){
 if(!inFlight(job))return job.phase==='failed'?'Switch failed':job.phase==='confirm'?'Switch needs attention':'';
 return phases[job.phase]+(job.total?' · '+Math.min(job.done+1,job.total)+' of '+job.total:'');
}
function drawHandoff(){
 const box=$('handoff-progress'),job=handoff(selected);
 if(!box||current?.project?.id!==selected)return;
 for(const button of $('detail').querySelectorAll('#pause-project,#resume-project,#switch-client,#connect-session,#relink,#change-session,[data-primary],[data-unlink-id]')){
  if(inFlight(job)&&!button.disabled){button.dataset.handoffBusy='true';button.disabled=true;}
  if(!inFlight(job)&&button.dataset.handoffBusy){delete button.dataset.handoffBusy;button.disabled=false;}
 }
 box.hidden=!job;
 box.classList.toggle('handoff-failed',job?.phase==='failed');
 if(!job)return;
 const name=launchLabel(job.client,job.desktop);
 let text=handoffLabel(job);
 if(inFlight(job))text+=' · '+(state.adapters.find(a=>a.id===job.client)?.label||job.client);
 if(job.phase==='failed')text='Switch failed. '+(job.error||'Check the conversation and try again.');
 if(job.phase==='cancelled')text='Switch cancelled.';
 const stale=['memory','notes'].includes(job.coverage);
 if(job.phase==='confirm')text=stale?
  (job.coverage==='notes'?'Working notes could not sync.':'The memory update did not finish.')+' The current agent is still connected.':
  'Atlas could save only part of the outgoing conversation. Keep the original and continue?';
 if(job.phase==='opened')text=job.sameThread?'Opened the same conversation in '+name+'.':job.desktop&&job.client==='antigravity'?'Select “'+job.conversationTitle+'” in Antigravity and ask it to read .atlas/'+selected+'/HANDOFF.md.':
  job.focused?'Switched to '+name+'. Ask the running agent to read the latest handoff.':
  'Opened '+name+'.'+(job.desktop?' Ask Codex to read .atlas/'+selected+'/HANDOFF.md and FOCUS.md in the same folder.':'');
 const actions=job.phase==='confirm'?
  (stale?'<button data-choice="retry">Retry update</button>':'')+'<button data-choice="continue">'+(stale?'Use last saved memory':'Continue anyway')+'</button>':'';
 box.innerHTML=(inFlight(job)?'<span class="spinner" aria-hidden="true"></span>':'')+'<span>'+esc(text)+'</span>'+actions+
  (inFlight(job)?'':'<button data-choice="dismiss">'+(job.phase==='confirm'?'Cancel':'Dismiss')+'</button>');
 box.onclick=e=>attempt(async()=>{
  const action=e.target.closest('button')?.dataset.choice;
  if(!action)return;
  const id=selected;
  if(action==='dismiss'){
   await api('/'+id+'/launch',{dismissHandoff:job.key});
   await pollHandoffs(true);return;
  }
  await startSwitch(id,{client:job.client,surface:job.surface,desktopReference:job.desktopReference,confirmDesktopFolder:job.confirmDesktopFolder,version:job.version,switchAgent:true,background:true,
   allowPartial:job.allowPartial||!stale,allowStale:stale&&action==='continue'});
 });
}
async function startSwitch(id,input){
 const result=await api('/'+id+'/launch',input);
 state.handoffs={...state.handoffs,[id]:result.handoff};
 nextHandoffCheck=0;
 renderList();drawHandoff();
 void pollHandoffs(true);
}
let checkingHandoffs=false,nextHandoffCheck=0;
async function pollHandoffs(force=false){
 if(checkingHandoffs||!active||document.hidden||(!force&&Date.now()<nextHandoffCheck))return;
 checkingHandoffs=true;
 try{
  const before=state.handoffs;
  const jobs=await api('/handoffs');
  if(before!==state.handoffs)return;
  nextHandoffCheck=Date.now()+(Object.values(jobs).some(inFlight)?700:12000);
  if(JSON.stringify(state.handoffs||{})===JSON.stringify(jobs))return;
  const old=handoff(selected),job=jobs[selected];
  state.handoffs=jobs;renderList();drawHandoff();
  if(job?.phase==='opened'&&old?.phase!=='opened')preferences.setItem('atlas.workspace.project-agent.'+selected,job.client);
  if((inFlight(old)!==inFlight(job)||job?.phase==='opened'&&old?.phase!=='opened')&&detailTab==='overview'&&!document.querySelector('dialog[open]')){
   agentStatus=null;await open(selected);
  }
 }catch{nextHandoffCheck=Date.now()+2500;}
 finally{checkingHandoffs=false;}
}
let detailTab='overview',launching=null,agentStatus=null,statusGeneration=0;
let active=parent===window,polling=false,lastPoll=0;
let state={projects:[],adapters:[],canWrite:true},selected=new URL(location.href).searchParams.get('project'),current=null,editorMode,sourceMode='scope',sourcePage=0,sourceQuery='',generation=0,discoveryGeneration=0;
function notice(message='',error=false){$('notice').textContent=message;$('notice').hidden=!message;$('notice').classList.toggle('error',error);}
async function attempt(fn){try{await fn();}catch(e){notice(e.message,true);}}
async function reload(){state=await api();$('create').disabled=!state.canWrite;renderList();void refreshSchedules();}
let schedules={},scheduleRequest=0;
const scheduleLabels={automatic:'Readiness',delayed:'Delayed readiness',scheduled:'Time',legacy:'Legacy'};
function showSchedule(row){
 const mode=schedules[row.dataset.id],badge=row.querySelector('.scheduled-dream');
 const kind=scheduleLabels[mode];
 badge.hidden=!kind;
 if(!kind){badge.removeAttribute('title');badge.removeAttribute('aria-label');return;}
 badge.title=(row.querySelector('.list-status.paused')?'Scheduled Dream paused · ':'Scheduled Dream enabled · ')+kind;
 badge.setAttribute('aria-label',badge.title);
}
async function refreshSchedules(){
 const request=++scheduleRequest;
 try{
  const next=await api('/schedules');
  if(request!==scheduleRequest)return;
  schedules=next;
  $('list').querySelectorAll('.project-row').forEach(showSchedule);
 }catch{/* Scheduling is optional. Keep the project list usable. */}
}
function renderList(){
 const q=$('search-projects').value.toLowerCase(),status=$('filter').value;
 const list=state.projects.filter(p=>(!status||p.status===status)&&(p.name+' '+p.objective).toLowerCase().includes(q)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));
 $('list').innerHTML=list.map(p=>{
  const job=handoff(p.id),description=job&&handoffLabel(job);
  const spinner=inFlight(job)?'<span class="spinner" aria-hidden="true"></span> ':'';
  return `<button class="project-row" data-id="${esc(p.id)}" aria-current="${p.id===selected}">
   <strong><span class="list-status ${esc(p.status)}" title="${label(p.status)}" aria-label="${label(p.status)}"></span>${esc(p.name)}</strong>
   <small>${spinner}${esc(description||label(p.status))}<span class="scheduled-dream" role="img" hidden>${icon('dream')}</span></small>
  </button>`;
 }).join('')||'<p class="empty">No projects.</p>';
 $('list').querySelectorAll('[data-id]').forEach(b=>{showSchedule(b);b.onclick=()=>attempt(()=>open(b.dataset.id));});
}
async function open(id){const token=++generation;selected=id;sourcePage=0;sourceQuery='';renderList();const value=await api('/'+id);if(token!==generation)return;current=value;if(state.canWrite&&preferences.getItem('atlas.workspace.project')!==id)preferences.setItem('atlas.workspace.project',id);renderDetail();await renderSources();if(detailTab==='overview')await renderAgentContext();}
async function refreshCurrent(){await reload();await openPreferred();}
async function openPreferred(){const id=preferredProject(state.projects,selected,preferences.getItem('atlas.workspace.project'));if(id)await open(id);else{selected=null;current=null;$('detail').innerHTML='<p class="empty">Create a project to get started.</p>';}}
async function update(patch){notice();const id=selected;await api('/'+id,{version:current.project.version,...patch},'PATCH');await refreshCurrent();}
const startSurfaces=new Map();
const launchIcon=desktop=>desktop?'M3 5h18v12H3zM8 21h8m-4-4v4':'m4 5 6 7-6 7m9 0h7';
function renderDetail(){const {project:p,canWrite,selectionLabels,changes,missing}=current;const readonly=canWrite?'':'disabled';
 const connection=p.sessions.find(s=>s.id===p.currentSessionId);
 const attached=!!(connection?.reference||connection?.url),client=attached?connection.client:preferences.getItem('atlas.workspace.project-agent.'+p.id)||'codex',desktop=(connection?.surface||agentStatus?.sessionId===connection?.id&&agentStatus?.surface)==='desktop',clientLabel=launchLabel(client,desktop);
 const closed=['completed','abandoned'].includes(p.status),previousDocument=$('agent-document'),keepDocument=previousDocument?.dataset.projectId===p.id?previousDocument.innerHTML:null;
 const linked=p.sessions.filter(s=>!s.detached&&(s.reference||s.url)).sort((a,b)=>Number(b.id===p.currentSessionId)-Number(a.id===p.currentSessionId));
 const disabled=(!canWrite||closed||launching===p.id)?'disabled':'';
 const pauseControl=p.status==='active'?iconButton('pause-project','pause','Pause project',disabled):
  p.status==='paused'?iconButton('resume-project','resume','Resume project',disabled):'';
 const conversations=p.formatVersion===2?`<section class="project-conversations" aria-label="Conversations">
 <div class="heading"><h3>Conversations <span class="meta">${linked.length}</span>
 <button type="button" class="claim-info" id="conversation-help" aria-label="About linked conversations" aria-describedby="conversation-tip"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5m0-9v.3"/></svg></button>
 <span class="claim-tip" popover="manual" role="tooltip" id="conversation-tip">The schedule stays with the project. Dream reads the primary chat and any unread messages saved up to each switch. Later replies in a paused chat wait until you switch back.</span></h3>
 ${!closed&&state.adapters.some(a=>a.capabilities.projectImport)?`<button id="relink" aria-haspopup="dialog" ${disabled}>Link conversation…</button>`:''}</div>
 ${linked.map(s=>{
  const primary=s.id===p.currentSessionId;
  return `<div class="project-thread" data-thread="${esc(s.id)}">
   <div class="thread-info">${conversationInfo(s,state.adapters,launchLabel,s.stats)}</div>
   <div class="thread-actions">${primary?'<span class="thread-primary">Primary</span>':`<button data-primary="${esc(s.id)}" ${disabled}>Make primary</button>`}
   <button ${primary?'id="revoke"':''} class="thread-unlink" data-unlink-id="${esc(s.id)}" ${disabled} aria-haspopup="dialog">Unlink</button></div>
  </div>`;
 }).join('')}
 </section>`:'';
 const rows=(list,key)=>list.map((s,i)=>`<div class="scope-row"><span class="name">${esc(selectionLabels[s.type+':'+s.id]||s.id)}<span class="badge">${s.type==='node'?'Topic':'Artifact'}</span></span>${s.type==='node'&&key==='scope'?`<button type="button" class="subtopics-toggle" role="switch" data-subtopics="${i}" aria-checked="${!!s.descendants}" aria-label="Include subtopics of ${esc(selectionLabels[s.type+':'+s.id]||s.id)}" ${readonly}><span class="toggle-track" aria-hidden="true"></span><span>Subtopics</span></button>`:''}<button class="icon" data-remove="${key}:${i}" title="Remove selection" aria-label="Remove selection" ${readonly}>×</button></div>`).join('');
 $('detail').innerHTML=`<div class="heading project-heading"><div class="title-line"><h2>${esc(p.name)}</h2>${badge(p.status)}</div><div class="actions">${pauseControl}${closed?iconButton('reopen-project','reopen','Reopen project',readonly):iconButton('complete-project','complete','Complete project',readonly)+iconButton('abandon-project','abandon','Abandon project',readonly)}${iconButton('edit-project','edit','Edit project',readonly)}</div></div>
 <p class="objective">${esc(p.objective)}</p>
 ${p.status==='paused'?'<p class="meta project-pause-note">Dreams are on hold. Open agent sessions can continue.</p>':''}
 <div id="handoff-progress" role="status" hidden></div>

 <div class="view-toolbar"><nav class="project-tabs" role="tablist" aria-label="Project details"><button id="overview-tab" role="tab" aria-controls="overview-panel" data-tab="overview" aria-selected="${detailTab==='overview'}" tabindex="${detailTab==='overview'?0:-1}">Overview</button><button id="context-tab" role="tab" aria-controls="context-panel" data-tab="context" aria-selected="${detailTab==='context'}" tabindex="${detailTab==='context'?0:-1}">Context <span class="meta">${current.sourceCount}</span></button><button id="memory-tab" role="tab" aria-controls="memory-panel" data-tab="memory" aria-selected="${detailTab==='memory'}" tabindex="${detailTab==='memory'?0:-1}">Memory</button><button id="dream-tab" role="tab" aria-controls="dream-panel" data-tab="dream" aria-selected="${detailTab==='dream'}" tabindex="${detailTab==='dream'?0:-1}">Dream Flow</button></nav></div>
 <section id="memory-panel" role="tabpanel" aria-labelledby="memory-tab" ${detailTab!=='memory'?'hidden':''}></section>
 <section id="dream-panel" role="tabpanel" aria-labelledby="dream-tab" ${detailTab!=='dream'?'hidden':''}></section>
 <section id="overview-panel" role="tabpanel" aria-labelledby="overview-tab" ${detailTab!=='overview'?'hidden':''}>
 ${projectOverview(p,current.analysisStatus,canWrite)}
 <h3 class="agent-title">Agent</h3>
 ${p.formatVersion===1?'<p class="mem-actions"><button id="setup-memory">Set up project memory…</button><span class="meta">Required to switch agents</span></p>':''}
 <div class="session-line">${!attached?`<div class="agent-choice" role="group" aria-label="Agent">${state.adapters.map(a=>`<button data-agent="${esc(a.id)}" ${a.capabilities.terminalLaunch?'':'disabled title="Interactive CLI resume unsupported"'} aria-pressed="${a.id===client}" ${readonly}>${esc(a.label)}</button>`).join('')}</div>`:''}${!attached&&p.formatVersion===2&&!closed?`<select id="start-surface" aria-label="Open agent in" ${disabled} hidden><option value="terminal">Terminal (CLI)</option><option value="desktop">Desktop app (GUI)</option></select>`:''}<button id="connect-session" title="Focus the running agent or open its session" ${!canWrite||launching===p.id||!state.adapters.find(a=>a.id===client)?.capabilities.terminalLaunch?'disabled':''} aria-busy="${launching===p.id}">${launching===p.id?'<span class="spinner" aria-hidden="true"></span>':`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${launchIcon(desktop)}"/></svg>`}<span>${agentStatus?.projectId===p.id&&agentStatus.sessionId===connection?.id&&agentStatus.running===true?'Show':attached&&connection.launchState!=='prepared'?'Open':'Start'} ${esc(clientLabel)}</span></button>${p.formatVersion===2&&attached&&connection.directory&&!closed?`<button id="switch-client" aria-haspopup="dialog" ${!canWrite||launching===p.id?'disabled':''}>Switch agent</button>`:''}<span class="session-tools"  ${!connection?'hidden':''}>${iconButton('export-context','export','Export CONTEXT.md',!connection||!canWrite?'disabled':'')}${p.formatVersion===2?'':iconButton('revoke','revoke','Unlink conversation',!connection||!canWrite||launching===p.id?'disabled':'')}</span></div>
 ${!attached?'<p id="start-hint" class="meta" hidden></p>':!state.adapters.find(a=>a.id===client)?.capabilities.terminalLaunch?'<p class="meta">Interactive resume unavailable. Enable the project agent or install a plugin with CLI resume support.</p>':''}
 ${attached&&desktop&&client==='antigravity'?`<p class="meta">In Antigravity, select <strong>${esc(connection.conversationTitle||connection.reference)}</strong>. The app opens without selecting the chat.</p>`:''}
 ${connection?`<dl class="agent-info"><div><dt>Session${attached&&client==='claude-code'?`<button id="change-session" type="button" aria-haspopup="dialog" ${!canWrite||launching===p.id?'disabled':''}>Change session ID</button>`:''}</dt><dd id="agent-reference" title="${esc(connection.reference)}">${esc(connection.reference||'Linked session')}</dd></div><div><dt>Connected</dt><dd>${esc(date(connection.createdAt))}</dd></div>${connection.directory?`<div><dt>Folder</dt><dd>${esc(connection.directory)}</dd></div>`:''}</dl>`:''}
 <div id="agent-reminder" hidden></div>
 <details class="overview-context" ${keepDocument!==null&&previousDocument?.closest('details')?.open?'open':''}>
 <summary>CONTEXT.md <span class="meta">${current.sourceCount} sources · ${p.lastSharedAt?'Exported '+esc(date(p.lastSharedAt)):'Not exported'}</span></summary>
 <div id="agent-document" class="agent-document" aria-label="Read-only agent context"><span class="spinner" aria-label="Loading context"></span></div></details>${conversations}</section>
 <section id="context-panel" role="tabpanel" aria-labelledby="context-tab" ${detailTab!=='context'?'hidden':''}><div class="heading"><h3>Context</h3><div class="actions"><button id="exclude-source" ${readonly}>Exclude</button><button id="add-source" ${readonly}>Add artifact</button><button id="choose-branches" ${readonly} ${parent===window?'hidden':''}>Choose branches</button></div></div>${rows(p.scope,'scope')||'<p class="meta">No context selected.</p>'}${p.excluded.length?'<p class="section-label">Excluded</p>'+rows(p.excluded,'excluded'):''}${missing.length?'<p class="meta">Some selected sources are unavailable.</p>':''}<div class="source-tools"><input id="context-search" type="search" placeholder="Search available sources" aria-label="Search available sources"><button id="refresh-context" title="Refresh context" aria-label="Refresh context">↻</button></div><div class="changes">${current.sourceCount} sources${p.lastSharedAt?` · ${changes.added} new, ${changes.updated} updated, ${changes.removed} removed since handoff`:''}</div><div id="context-list"></div><div class="pager"><button id="previous-sources" aria-label="Previous sources">←</button><span id="source-count" class="meta"></span><button id="next-sources" aria-label="Next sources">→</button></div></section>`;
 $('agent-document').closest('details').ontoggle=e=>{if(e.target.open&&!$('agent-document').dataset.revision&&!$('agent-document').hasAttribute('aria-busy'))attempt(renderAgentContext);};
 if(keepDocument!==null){$('agent-document').innerHTML=keepDocument;$('agent-document').dataset.projectId=p.id;}
 for(const [id,status]of [['complete-project','completed'],['abandon-project','abandoned']])if($(id))$(id).onclick=()=>closure.show(p,status);
 if($('analyze-project'))$('analyze-project').onclick=()=>attempt(async()=>{
  const button=$('analyze-project');button.disabled=true;
  try{await api('/'+p.id+'/analysis',{version:p.version});if(selected===p.id)await open(p.id);}
  finally{button.disabled=false;}
 });
 if($('add-outputs'))$('add-outputs').onclick=()=>closure.show(p,'outputs');
 if($('pause-project'))$('pause-project').onclick=()=>attempt(()=>update({status:'paused'}));
 if($('resume-project'))$('resume-project').onclick=()=>attempt(()=>update({status:'active'}));
 if($('reopen-project'))$('reopen-project').onclick=()=>attempt(()=>update({status:'planned'}));
 for(const link of $('overview-panel').querySelectorAll('[data-output-artifact]'))link.onclick=e=>{if(parent!==window&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();parent.postMessage({type:'atlas-projects-navigate',artifactId:link.dataset.outputArtifact},location.origin);}};
 $('edit-project').onclick=()=>showEditor('edit');
 if($('setup-memory'))$('setup-memory').onclick=()=>$('memory-tab').click();
 const memory=()=>attempt(()=>renderMemory($('memory-panel'),p,state.adapters,canWrite&&!launching?async choice=>{
  await api('/'+p.id+'/upgrade-memory',{version:p.version,...choice});
  if(selected===p.id)await refreshCurrent();
 }:null,async()=>{
  if(selected!==p.id)return;
  await refreshCurrent();
  notice('Working notes connected. Ask your agent to read AGENTS.md once.');
 }));
 let closeDream;
 function showTab(){
  closeDream?.();closeDream=null;
  if(detailTab==='overview')void refreshAgentStatus();
  if(detailTab==='memory')void memory();
  if(detailTab==='dream')closeDream=mountDream($('dream-panel'),p,canWrite,refreshSchedules);
 }
 showTab();
 if($('conversation-help'))bindTip($('conversation-help'),$('conversation-tip'));
 if($('relink'))$('relink').onclick=()=>{
  conversationEditor('Link conversation');
  importSession($('import-session'),state,(id,message)=>onImported(id,message,'overview'),p);
 };
 drawHandoff();
 if($('switch-client'))$('switch-client').onclick=()=>showSwitch(p,{...connection,surface:desktop?'desktop':'terminal'},state.adapters,input=>startSwitch(p.id,input));
 const tabs=[...$('detail').querySelectorAll('[data-tab]')];
 for(const b of tabs){b.onclick=()=>{detailTab=b.dataset.tab;for(const tab of tabs){const chosen=tab===b;tab.setAttribute('aria-selected',String(chosen));tab.tabIndex=chosen?0:-1;$(tab.getAttribute('aria-controls')).hidden=!chosen;}showTab();if(detailTab==='overview'){attempt(renderAgentContext);void refreshAgentStatus();void pollCurrent(true);}};b.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const index=e.key==='Home'?0:e.key==='End'?tabs.length-1:(tabs.indexOf(b)+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[index].click();tabs[index].focus();}};}
 for(const b of $('detail').querySelectorAll('[data-remove]'))b.onclick=()=>attempt(async()=>{const [key,index]=b.dataset.remove.split(':');await update({[key]:p[key].filter((_,i)=>i!==Number(index))});});
 for(const el of $('detail').querySelectorAll('[data-subtopics]'))el.onclick=()=>{el.disabled=true;attempt(async()=>{try{await update({scope:p.scope.map((s,i)=>i===Number(el.dataset.subtopics)?{...s,descendants:!s.descendants}:s)});}finally{if(el.isConnected)el.disabled=!canWrite;}});};
 $('add-source').onclick=()=>showSources('scope');$('exclude-source').onclick=()=>showSources('excluded');$('refresh-context').onclick=()=>attempt(()=>open(selected));
 $('choose-branches').onclick=()=>parent.postMessage({type:'atlas-projects-pick',projectId:selected},location.origin);
 let timer;$('context-search').oninput=e=>{sourceQuery=e.target.value;sourcePage=0;clearTimeout(timer);timer=setTimeout(()=>attempt(renderSources),180);};
 $('previous-sources').onclick=()=>{sourcePage=Math.max(0,sourcePage-20);attempt(renderSources);};$('next-sources').onclick=()=>{sourcePage+=20;attempt(renderSources);};
 const startSurface=$('start-surface'),start=$('connect-session');
 const choices=$('detail').querySelectorAll('[data-agent]');
 let chosen=client;
 function renderStart(){
  const adapter=state.adapters.find(a=>a.id===chosen);
  const selectable=startSurface&&adapter?.capabilities.desktopLaunch&&(chosen==='codex'||chosen==='antigravity'&&adapter.capabilities.projectImport);
  const gui=selectable&&startSurfaces.get(p.id+'/'+chosen)==='desktop';
  if(startSurface){
   startSurface.hidden=!selectable;
   startSurface.value=gui?'desktop':'terminal';
  }
  const hint=$('start-hint');
  hint.hidden=!gui;
  hint.textContent=!gui?'':chosen==='antigravity'?'Start a chat in Antigravity, then return here to link it.':'Atlas uses the local Codex CLI to create the thread and opens it in the desktop app.';
  start.disabled=!canWrite||launching===p.id||!adapter?.capabilities.terminalLaunch;
  start.title='Start '+launchLabel(chosen,gui);
  start.querySelector('path')?.setAttribute('d',launchIcon(gui));
  start.querySelector('span:last-child').textContent='Start '+(adapter?.label||chosen);
 }
 if(startSurface)startSurface.onchange=()=>{
  startSurfaces.set(p.id+'/'+chosen,startSurface.value);
  renderStart();
 };
 for(const button of choices)button.onclick=()=>{
  chosen=button.dataset.agent;
  preferences.setItem('atlas.workspace.project-agent.'+p.id,chosen);
  for(const choice of choices)choice.setAttribute('aria-pressed',String(choice===button));
  renderStart();
 };
 if(!attached)renderStart();
 if($('change-session'))$('change-session').onclick=()=>showSessionEditor(p);
 start.onclick=()=>attempt(async()=>{
  if(launching)return;
  const id=p.id,gui=!attached&&startSurface&&!startSurface.hidden&&startSurface.value==='desktop';
  launching=id;
  start.disabled=true;
  start.setAttribute('aria-busy','true');
  for(const choice of choices)choice.disabled=true;
  if(startSurface)startSurface.disabled=true;
  notice();
  let result;
  try{
   result=await api('/'+id+'/launch',{version:p.version,client:chosen,...(gui?{surface:'desktop'}:{})});
  }finally{
   launching=null;
   await refreshCurrent();
  }
  if(result?.needsLink&&selected===id&&!$('editor').open){
   conversationEditor('Link Antigravity conversation');
   importSession($('import-session'),state,(id,message)=>onImported(id,message,'overview'),current.project,{startDesktop:true});
  }
 });

 $('export-context').onclick=()=>attempt(async()=>{const id=selected,button=$('export-context');button.disabled=true;try{const result=await api('/'+id+'/handoff',{}),url=URL.createObjectURL(new Blob([result.markdown],{type:'text/markdown'}));const a=document.createElement('a');a.href=url;a.download='CONTEXT.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);notice('Context exported. Ask your agent to read CONTEXT.md.');await refreshCurrent();}finally{if(button.isConnected)button.disabled=false;}});
 for(const b of $('detail').querySelectorAll('[data-primary]'))b.onclick=()=>attempt(async()=>{
  b.disabled=true;
  try{
   await api('/'+p.id+'/current-session',{version:p.version,sessionId:b.dataset.primary});
   agentStatus=null;await refreshCurrent();
  }finally{b.disabled=false;}
 });
 if(p.formatVersion!==2&&$('revoke'))$('revoke').onclick=()=>unlinkConversation(connection);
 for(const b of $('detail').querySelectorAll('[data-unlink-id]'))b.onclick=()=>unlinkConversation(linked.find(s=>s.id===b.dataset.unlinkId));
 function unlinkConversation(target){
  const primary=target?.id===p.currentSessionId;
  const next=primary&&linked.findLast(s=>s.id!==target.id);
  const copy=primary&&target?.reference&&!p.contextRevoked;
  const unlink=async copyPrevious=>{
   const result=await api('/'+p.id+'/disconnect',{version:p.version,copyPrevious,sessionId:target?.id});
   $('editor').close();agentStatus=null;await refreshCurrent();
   if(copyPrevious&&result.memory?.coverage==='partial')notice('Only part of the previous chat could be saved.');
  };
  if(p.formatVersion!==2)return attempt(()=>unlink(false));
  conversationEditor('Unlink conversation');
  const root=$('import-session'),dialog=$('editor');
  root.innerHTML=`<p>Stop tracking <strong>${esc(target.conversationTitle||target.reference||target.url)}</strong>? Saved memories and the original chat stay intact.</p>
  ${next?`<p>New primary · ${esc(next.conversationTitle||next.reference)}</p>`:''}
  ${copy?'<label class="mem-check"><input type="checkbox" checked> Save chat text in project history</label>':''}
  <p role="status"></p><footer><button data-cancel>Cancel</button><button data-unlink>Unlink</button></footer>`;
  root.querySelector('[data-cancel]').onclick=()=>dialog.close();
  root.querySelector('[data-unlink]').onclick=async e=>{
   const b=e.currentTarget,cancel=root.querySelector('[data-cancel]');b.disabled=cancel.disabled=true;dialog.dataset.busy='true';
   try{await unlink(!!root.querySelector('input')?.checked);}
   catch(error){root.querySelector('[role=status]').textContent=error.message;}
   finally{b.disabled=cancel.disabled=false;dialog.dataset.busy='false';}
  };
 };
}

function resetImport(){
 // A queued close event can arrive after the next editor has opened.
 // Keep each picker and its async callbacks on its own element.
 const old=$('import-session');
 old.replaceWith(old.cloneNode(false));
}
function conversationEditor(title){
 resetImport();
 $('project-modes').hidden=true;$('editor-title').textContent=title;
 showImport(true);$('editor').showModal();
}
function launchLabel(client,desktop=false){
 const name=state.adapters.find(a=>a.id===client)?.label||client;
 return desktop?name+' desktop':['antigravity','codex'].includes(client)?name+' CLI':name;
}
async function refreshConversations(){
 const root=document.querySelector('.project-conversations'),p=current?.project;
 if(!root?.querySelector('[data-thread]')||!p||!active||detailTab!=='overview'||root.dataset.reading||
    Date.now()-Number(root.dataset.updated||0)<60000)return;
 root.dataset.reading='true';
 try{
  const result=await api('/'+p.id+'/conversation-stats');
  if(!root.isConnected||selected!==p.id||result.version!==p.version)return;
  const byId=new Map(result.threads.map(t=>[t.id,t]));
  for(const row of root.querySelectorAll('[data-thread]')){
   const id=row.dataset.thread,stats=byId.get(id),s=p.sessions.find(s=>s.id===id);
   const info=row.querySelector('.thread-info'),key=JSON.stringify(stats)||'';
   if(s&&stats&&key!==(info.dataset.summary??JSON.stringify(s.stats))){
    s.stats=stats;
    info.dataset.summary=key;
    info.innerHTML=conversationInfo(s,state.adapters,launchLabel,stats);
   }
  }
  root.dataset.updated=Date.now();
 }catch{/* Keep identity and link date when activity is unavailable. */}
 finally{delete root.dataset.reading;}
}
// Use the focused frame's Copy command during the click. Desktop may
// deny async clipboard permission. Never select or display the payload.
async function copyInstruction(instruction){
 let handled=false;
 const write=event=>{
  event.preventDefault();
  if(!event.clipboardData)return;
  event.clipboardData.setData('text/plain',instruction);
  handled=true;
 };
 document.addEventListener('copy',write,true);
 try{
  if(document.execCommand?.('copy')&&handled)return;
 }catch{/* Try the async Clipboard API below. */}
 finally{document.removeEventListener('copy',write,true);}
 await navigator.clipboard.writeText(instruction);
}
function showInstructionReminder(project,connection,desktop,running){
 const box=$('agent-reminder');
 if(!box)return;
 const key='atlas.workspace.agent-read-only.'+project.id+'.'+connection.id;
 // Only this conversation’s previous Atlas connection could have requested progress reports.
 box.hidden=project.status!=='active'||project.contextRevoked===true||connection.readOnlyContext===true||
  (!desktop&&!running)||!connection.contextFile||!!preferences.getItem(key);
 if(box.hidden||box.dataset.key===key)return;
 box.dataset.key=key;
 const notes=connection.memoryFolder?'.atlas/'+project.id+'/':'';
 const read=!desktop?'Reread the updated project instructions in the original Atlas CONTEXT.md if available. ':
  notes?'Reread BRIEF.md and FOCUS.md in '+notes+'. ':'';

 const instruction=read+'The Atlas connection is now read-only. Stop sending progress reports to Atlas, including any pending reports.'+
  (notes?' Keep lasting decisions and milestones in the working notes outside Atlas-managed sections. Dream updates project memory and status.':'');
 box.innerHTML='<div><strong>Agent instructions changed</strong><p></p></div><div class="actions"><button type="button" data-copy><span aria-live="polite">Copy instruction</span></button><button type="button" data-done>Done</button></div><p class="copy-error" role="alert" hidden>Couldn’t copy the instruction. Try again.</p>';
 box.querySelector('p').textContent=(desktop?'If this chat is open, paste':'Paste')+' the updated instructions into the chat. Atlas no longer needs progress reports.';
 const copy=box.querySelector('[data-copy]'),label=copy.querySelector('span'),error=box.querySelector('.copy-error');
 let reset;
 copy.onclick=async()=>{
  if(copy.getAttribute('aria-busy')==='true')return;
  clearTimeout(reset);
  error.hidden=true;
  copy.classList.remove('copied');
  copy.setAttribute('aria-busy','true');
  label.textContent='Copying…';
  try{
   await copyInstruction(instruction);
   copy.classList.add('copied');
   label.textContent='Copied';
   reset=setTimeout(()=>{
    copy.classList.remove('copied');
    label.textContent='Copy instruction';
   },2000);
  }catch{
   label.textContent='Try again';
   error.hidden=false;
  }finally{copy.removeAttribute('aria-busy');}
 };
 box.querySelector('[data-done]').onclick=()=>{box.hidden=true;preferences.setItem(key,'1');};
}
async function refreshAgentStatus(){
 void refreshConversations();
 const p=current?.project,connection=p?.sessions.find(s=>s.id===p.currentSessionId);
 if(!active||detailTab!=='overview'||document.visibilityState!=='visible'||launching||!current?.canWrite||!(connection?.reference||connection?.url))return;
 const token=++statusGeneration,view=generation,id=selected;let status;
 try{status=await api('/'+id+'/agent-status');}catch{status={sessionId:connection.id,running:null};}
 if(token!==statusGeneration||view!==generation||id!==selected||launching||status.sessionId!==current?.project.currentSessionId)return;
 agentStatus={...status,projectId:id};
 const reference=$('agent-reference');if(reference&&status.reference){reference.textContent=status.reference;reference.title=status.reference;}
 const button=$('connect-session');if(!button)return;
 const desktop=(connection.surface||status.surface)==='desktop';
 showInstructionReminder(current.project,connection,desktop,status.running===true);
 const name=launchLabel(connection.client,desktop);
 if(desktop)button.querySelector('path')?.setAttribute('d','M3 5h18v12H3zM8 21h8m-4-4v4');
 const action=status.running===true?'Show':connection.launchState==='prepared'?'Start':'Open';
 button.querySelector('span').textContent=action+' '+name;
 button.title=desktop?'Open '+name:status.running===true?'Show the running '+name+' session in Terminal':'Open '+name+' in Terminal';
}
window.addEventListener('focus',()=>{if(active)void refreshSchedules();void refreshAgentStatus();void pollCurrent(true);});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void pollCurrent(true);});
let previewGeneration=0;
async function renderAgentContext(){const token=++previewGeneration,id=selected,view=generation,target=$('agent-document');if(!target?.closest('details')?.open)return;target.setAttribute('aria-busy','true');try{const preview=await projectContextPreview(id);if(token!==previewGeneration||id!==selected||view!==generation||!target.isConnected)return;target.innerHTML=documentHtml(preview.markdown);target.removeAttribute('role');target.dataset.projectId=id;target.dataset.revision=preview.revision;}catch(error){if(target.isConnected&&token===previewGeneration){target.textContent=error.message;target.setAttribute('role','alert');}}finally{if(target.isConnected&&token===previewGeneration)target.setAttribute('aria-busy','false');}}
let sourcesGeneration=0;
async function renderSources(){const token=++sourcesGeneration,id=selected;const page=await api('/'+id+'/sources?q='+encodeURIComponent(sourceQuery)+'&offset='+sourcePage+'&limit=20');if(token!==sourcesGeneration||id!==selected||!$('context-list'))return;$('context-list').innerHTML=page.sources.map(s=>`<div class="source-card"><strong>${esc(s.title)}</strong>${s.recommended?'<span class="badge">Recommended</span>':''}<span class="badge">${s.type==='node'?'Topic':readingLabel(s)}</span><p>${esc(s.summary||'Summary unavailable.')}</p><div class="meta">${esc((s.topicPaths||[]).join(' · '))}</div><div class="meta">${esc(s.coverage||'')}${s.createdAt?' · Added '+esc(new Date(s.createdAt).toLocaleDateString()):''}${s.eventDate?' · Published '+esc(s.eventDate):''}</div>${s.files?.length?`<div class="meta">${s.files.map(f=>esc(f.name)).join(' · ')}</div>`:''}</div>`).join('')||'<p class="empty">No matching sources.</p>';$('previous-sources').disabled=!sourcePage;$('next-sources').disabled=page.nextOffset===null;$('source-count').textContent=page.total?`${page.offset+1}–${Math.min(page.offset+page.limit,page.total)} of ${page.total}`:'0 sources';}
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
function showEditor(mode){
 resetImport();
 editorMode=mode;
 $('project-form').reset();
 $('project-modes').hidden=mode==='edit';
 $('editor-title').textContent=mode==='new'?'Add project':'Edit project';
 if(mode==='edit')for(const k of ['name','objective'])$('project-form').elements[k].value=current.project[k];
 showImport(false);
 $('editor').showModal();
 $('project-form').elements.name.focus();
}
function showImport(enabled){
 $('project-form').hidden=enabled;
 $('import-session').hidden=!enabled;
 $('new-project').setAttribute('aria-pressed',String(!enabled));
 $('import-project').setAttribute('aria-pressed',String(enabled));
 $('editor').scrollTop=0;
}
$('new-project').onclick=()=>showImport(false);
$('import-project').onclick=()=>{
 showImport(true);
 if(!$('import-session').childElementCount)importSession($('import-session'),state,onImported);
};
$('editor').onclose=()=>{if(!$('editor').open)resetImport();};
$('editor').oncancel=e=>{if($('editor').dataset.busy==='true')e.preventDefault();};

function showSources(mode){sourceMode=mode;$('sources-title').textContent=mode==='scope'?'Add artifact':'Exclude context';$('source-query').value='';$('source-query').placeholder=mode==='scope'?'Find artifacts':'Find topics or artifacts';$('source-query').setAttribute('aria-label',$('source-query').placeholder);$('sources').showModal();attempt(discover);}
async function discover(){const token=++discoveryGeneration,id=selected;const result=await api('/discover?q='+encodeURIComponent($('source-query').value)+(sourceMode==='scope'?'&type=artifact':''));if(token!==discoveryGeneration||id!==selected)return;$('source-results').innerHTML=result.sources.map((s,i)=>`<div class="source-card"><div><strong>${esc(s.title)}</strong><span class="badge">${s.type==='node'?'Topic':readingLabel(s)}</span><p>${esc(s.summary||'Summary unavailable.')}</p></div><button data-source="${i}" ${current.project[sourceMode].some(p=>p.id===s.id&&p.type===s.type)?'disabled':''}>${sourceMode==='scope'?'Add':'Exclude'}</button></div>`).join('')||'<p class="empty">No matches.</p>';for(const b of $('source-results').querySelectorAll('[data-source]'))b.onclick=()=>attempt(async()=>{const s=result.sources[Number(b.dataset.source)];await update({[sourceMode]:[...current.project[sourceMode],{id:s.id,type:s.type,descendants:false}]});await discover();});}
const onImported=(id,noteError,tab='memory')=>attempt(async()=>{
 detailTab=tab;selected=id;$('filter').value='';$('search-projects').value='';
 await refreshCurrent();notice(noteError||'Conversation linked. Check Memory for progress and source coverage.');
});
$('create').onclick=()=>showEditor('new');$('search-projects').oninput=renderList;$('filter').onchange=renderList;
$('project-form').onsubmit=e=>{e.preventDefault();attempt(async()=>{const f=e.target,body={name:f.elements.name.value,objective:f.elements.objective.value};if(editorMode==='new'){const p=await api('',body);selected=p.id;await refreshCurrent();}else await update(body);$('editor').close();});};
let discoverTimer;$('source-query').oninput=()=>{clearTimeout(discoverTimer);discoverTimer=setTimeout(()=>attempt(discover),180);};
for(const b of document.querySelectorAll('[data-dismiss]'))b.onclick=()=>{const dialog=b.closest('dialog');if(dialog.dataset.busy!=='true')dialog.close();};
function escapeView(){if(hideMemoryTip())return;const modal=document.querySelector('dialog[open]');if(modal){if(modal.dataset.busy!=='true')modal.close();return;}if(parent!==window)parent.postMessage({type:'atlas-projects-close'},location.origin);else location.href='/';}
$('close').onclick=escapeView;document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!e.isComposing){e.preventDefault();escapeView();}});window.addEventListener('message',e=>{if(e.source===parent&&e.origin===location.origin&&e.data?.type==='atlas-projects-escape')escapeView();if(e.source!==parent||e.origin!==location.origin)return;if(e.data?.type==='atlas-projects-active'){active=!!e.data.active;
 document.documentElement.toggleAttribute('data-projects-hidden',!active);
 if(active){
  document.querySelector('#memory-panel:not([hidden]) .long-term')?.dispatchEvent(new Event('projects-resume'));
  document.querySelector('#dream-panel:not([hidden]) .df-panel')?.dispatchEvent(new Event('projects-resume'));
  void refreshSchedules();void refreshAgentStatus();void pollCurrent(true);void pollHandoffs(true);
 }}if(e.data?.type==='atlas-projects-show')attempt(async()=>{await reload();if(e.data.tab==='memory')detailTab='memory';await open(e.data.projectId);});if(e.data?.type==='atlas-projects-error')notice(e.data.message,true);});
document.addEventListener('atlas:persistence-error',e=>notice(e.detail?.message||'Could not save project selection.',true));
if(parent!==window)parent.postMessage({type:'atlas-projects-mounted'},location.origin);
await loadLibraryView({main:document.querySelector('main'),status:$('notice'),read:reload});
$('notice').hidden=true;
await preferencesReady;
if(!current&&!generation)await attempt(openPreferred);
if(parent!==window)parent.postMessage({type:'atlas-projects-ready'},location.origin);
// Refresh project changes and context counts without replacing a form or source search mid-edit.
// Dream Flow owns its live updates, including status publications.
// Activation can arrive while the initial library read is still pending.
function inspectingDream(){return detailTab==='dream'&&document.querySelector('#dream-panel .df-panel');}
async function pollCurrent(force=false){
 if(inspectingDream())return;
 if(detailTab==='memory'&&document.querySelector('.mem-work:not(:empty),.mem-review,.long-term details[open]'))return;
 if(launching||polling||!active||document.visibilityState!=='visible'||!selected||document.querySelector('dialog[open]')||(detailTab==='context'&&$('context-search')?.value))return;
 if(!force&&Date.now()-lastPoll<(current?.analysisStatus==='running'?1000:15000))return;
 polling=true;lastPoll=Date.now();void refreshAgentStatus();
 try{await attempt(async()=>{const id=selected,token=generation,next=await api('/'+id);if(inspectingDream()||id!==selected||token!==generation||document.querySelector('dialog[open]'))return;
  if(next.analysisStatus!==current?.analysisStatus||next.project.version!==current?.project.version||next.revision!==current?.revision){await reload();if(inspectingDream()||id!==selected||token!==generation)return;current=next;renderDetail();await renderSources();if(detailTab==='overview')await renderAgentContext();}
 });}finally{polling=false;}
}
pollView(()=>void pollHandoffs(),800,{active:()=>active,busy:()=>Object.values(state.handoffs||{}).some(inFlight)});
pollView(()=>void pollCurrent(),1000,{active:()=>active,busy:()=>current?.analysisStatus==='running'});
