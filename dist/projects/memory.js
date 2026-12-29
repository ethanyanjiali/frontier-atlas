import {mountLongTerm} from './long-term.js';
import {projectApi as api} from './api.js';
import {memoryModelField,memoryTarget,esc,date} from './view.js';

const names={FOCUS:'Key guidance',STATE:'Current state',DECISIONS:'Decisions',PREFERENCES:'Preferences',BRIEF:'Project brief',HANDOFF:'Latest handoff'};
const labels={saved:'Saved history',partial:'Partial history',unavailable:'History unavailable'};

export function showSwitch(p,from,adapters,launch){
 const dialog=document.getElementById('switch-agent');
 const options=adapters.filter(a=>a.capabilities.terminalLaunch&&a.id!==from.client);
 const choice=dialog.querySelector('select'),submit=dialog.querySelector('button[type=submit]'),help=dialog.querySelector('[role=status]');
 choice.innerHTML=options.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.label)+'</option>').join('');
 let allowPartial=false;
 choice.onchange=()=>{
  const resume=p.sessions.some(s=>s.client===choice.value&&s.reference&&s.directory===from.directory);
  help.textContent=resume?'Resume the previous session in this folder.':'Start a session in this folder and read the handoff.';
  allowPartial=false;submit.disabled=!choice.value;submit.textContent='Switch agent';
 };
 choice.disabled=false;choice.onchange();
 dialog.querySelector('form').onsubmit=async e=>{
  e.preventDefault();
  if(submit.disabled)return;
  submit.disabled=choice.disabled=true;dialog.dataset.busy='true';dialog.querySelector('[data-dismiss]').disabled=true;
  help.textContent='Preparing the handoff…';
  try{
   const result=await launch({version:p.version,client:choice.value,switchAgent:true,allowPartial});
   if(result.needsConfirmation){
    help.textContent=labels[result.coverage]+'. Continue with the available project memory? The original session will be kept.';
    submit.textContent='Continue anyway';allowPartial=true;return;
   }
   dialog.close();
  }catch(error){help.textContent=error.message;}
  finally{submit.disabled=choice.disabled=false;dialog.dataset.busy='false';dialog.querySelector('[data-dismiss]').disabled=false;}
 };
 dialog.showModal();
}

export async function renderMemory(panel,project,adapters,upgrade,connected){
 const {id,formatVersion}=project;
 const closed=['completed','abandoned'].includes(project.status);
 const client=value=>adapters.find(a=>a.id===value)?.label||value;
 const sessions=project.sessions.filter(s=>s.reference&&!s.detached);
 const native=sessions.length?`<details><summary>Original agent conversations <small class="mem-count">${sessions.length}</small></summary>
 <p class="meta">The original chats stay in each agent’s own storage. Atlas keeps these session IDs to resume them.</p>
 ${sessions.map(s=>`<p class="memory-text">${esc(client(s.client))}${s.id===project.currentSessionId?' · Current':''}<br><code>${esc(s.reference)}</code></p>`).join('')}</details>`:'';
 if(formatVersion!==2){
  if(formatVersion!==1){panel.textContent='Refresh Atlas to load this project format.';return;}
  const directory=project.sessions.find(s=>s.id===project.currentSessionId)?.directory;
  let picker='',modelError='';
  if(upgrade){
   panel.innerHTML='<p class="meta">Loading memory models…</p>';
   try{picker=await memoryModelField();}catch(error){modelError=error.message;}
   if(!panel.isConnected)return;
  }
  panel.innerHTML=`<section class="mem-box memory-setup">
   <div class="mem-top"><h3>Set up project memory</h3></div>
   <p>${closed?'Save memories in Atlas while this project stays closed. Its final analysis, outputs and working folder stay unchanged.':'Keep working notes when switching agents. Existing sessions, sources and saved updates stay in place.'}</p>
   <p class="meta">Atlas will send project goals, progress and available conversation text to your configured provider to build memory. Long histories may use many calls and count toward your plan or API bill.</p>
   ${closed?'':`<details><summary>Working files and project format</summary><p class="meta">Project format v1 → v2</p>
    <p class="meta">${directory?'Atlas will add missing files here.':'Atlas will add missing files here when you start an agent in a project folder.'} Existing notes stay intact.</p>
    <code class="memory-text">${directory?esc(directory)+'/':''}.atlas/${esc(id)}/</code>
   </details>`}
   ${picker}
   <button type="button" class="primary" ${upgrade&&!modelError?'':'disabled'}>Enable project memory</button>
   <p role="status">${esc(modelError)}</p>
  </section>${native}`;
  const button=panel.querySelector('button');
  button.onclick=async()=>{
   button.disabled=true;
   panel.querySelector('[role=status]').textContent='Enabling project memory…';
   try{await upgrade(memoryTarget(panel));}
   catch(error){panel.querySelector('[role=status]').textContent=error.message;button.disabled=false;}
  };
  return;
 }
 panel.innerHTML='<p class="meta">Loading project memory…</p>';
 const data=await api('/'+id+'/memory?recent=1');
 if(!panel.isConnected)return;
 const noteInfo=closed?'These Markdown files are in the project folder. Rebuilding memory while the project is closed leaves them unchanged.':
  'Atlas copies saved memories into these files. Notes you or your agent add outside the marked sections stay local until a memory update considers them.';
 const session=project.sessions.find(s=>s.id===project.currentSessionId);
 const agentName=session?.client==='antigravity'?'Antigravity':'Codex';
 const linkable=!closed&&!project.contextRevoked&&['codex','antigravity'].includes(session?.client)&&session.directory&&(session.imported||session.memoryFolder);
 const setup=linkable&&upgrade&&!session.agentInstructions;
 const notesBody=data=>
  (data.notes?Object.entries(data.notes).map(([key,value])=>'<details><summary>'+names[key]+'<small>'+esc(key)+'.md</small></summary><div class="memory-text">'+esc(value||'No entries yet.')+'</div></details>').join(''):
  setup?'':'<p class="meta">'+(data.unavailable?'The project folder is unavailable.':'Open an agent to initialize project memory in the working folder.')+'</p>');
 const notesSection=closed&&!data.notes&&!data.unavailable?'':`<details class="working-notes">
  <summary>Working notes <small>Project folder</small></summary>
  ${setup?`<p class="meta">Use saved memory in ${agentName} without opening Terminal. Atlas adds instructions to AGENTS.md and keeps the notes in .atlas.</p>
    <code class="memory-text">${esc(session.directory)}</code>
    <p><button type="button" data-setup-notes>Connect working notes</button></p><span role="status"></span>`:
    '<p class="meta">'+(linkable&&session.agentInstructions?'Ask '+agentName+' to read AGENTS.md for Key guidance. ':'' )+noteInfo+'</p>'}
  <div>${notesBody(data)}</div></details>`;
 const archiveCount=data.total?`<small class="mem-count">${data.total}</small>`:'<small>No saved messages</small>';
 const archiveInfo=data.latest?esc(labels[data.latest.coverage]||'Saved handoff')+' · '+esc(date(data.latest.at)):
  'Atlas can read the original chat to build memory. It saves messages here when you switch agents.';
 panel.innerHTML=`<div class="long-term"></div>${notesSection}
  <details class="handoff-history"><summary>Handoff archive ${archiveCount}</summary>
   <p class="meta">${archiveInfo}</p>
   ${data.archivePath?'<details><summary>Archive location</summary><div class="memory-text">'+esc(data.archivePath)+'</div></details>':''}
   ${data.total?'<form class="history-filter"><input type="search" aria-label="Search handoff messages" placeholder="Search handoff messages"><button>Search</button></form><div class="history-entries"></div><button class="history-more">Load more</button>':''}
  </details>${native}`;
 const form=panel.querySelector('.history-filter'),more=panel.querySelector('.history-more'),list=panel.querySelector('.history-entries');
 const connect=panel.querySelector('[data-setup-notes]');
 if(connect)connect.onclick=async()=>{
  const status=connect.parentElement.nextElementSibling;
  connect.disabled=true;status.textContent='Connecting working notes…';
  try{
   await api('/'+id+'/setup-notes',{version:project.version});
   await connected();
  }catch(error){status.textContent=error.message;connect.disabled=false;}
 };
 const notes=panel.querySelector('.working-notes>div');
 if(notes)panel.querySelector('.long-term').addEventListener('notes-synced',async()=>{
  try{
   const updated=await api('/'+id+'/memory?recent=1');
   if(notes.isConnected)notes.innerHTML=notesBody(updated);
  }catch{notes.textContent='Reopen Memory to refresh working notes.';}
 });
 void mountLongTerm(panel.querySelector('.long-term'),project,!!upgrade,adapters,data.sourceOptions);
 if(!form)return;
 let query='',last=data,serial=0;
 function draw(row,append=false){
  last=row;
  if(!append)list.replaceChildren();
  for(const m of row.messages){
   const entry=document.createElement('section');
   entry.innerHTML='<div class="meta">#'+m.number+' · '+esc(client(m.client))+' · '+esc(m.role)+'</div><div class="memory-text">'+esc(m.text)+'</div>';
   list.append(entry);
  }
  if(!row.messages.length)list.textContent='No recorded messages.';
  more.hidden=!row.more;more.textContent=row===data?'Browse from the beginning':'Load more';
 }
 async function load(append){
  const token=++serial;more.disabled=true;
  try{
   const result=await api('/'+id+'/memory?after='+(append?last.nextAfter:0)+'&q='+encodeURIComponent(query));
   if(token===serial)draw(result,append);
  }catch{if(token===serial)list.textContent='Unable to load history. Try searching again.';}
  finally{if(token===serial)more.disabled=false;}
 }
 form.onsubmit=e=>{e.preventDefault();query=form.querySelector('input').value;void load(false);};
 more.onclick=()=>load(last!==data);
 if(data.messages.some(m=>m.truncated))await load(false);else draw(data);
}
