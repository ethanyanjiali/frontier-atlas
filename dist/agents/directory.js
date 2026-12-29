// Conversations retain their own histories. Each role has one access policy per graph.
export function directory({root,esc,tag,save,paintTasks}){
 let data,index,roleId='planning',priorProject='';
 const readers=new Map();
 const projects=()=>data.projects.filter(p=>!p.unavailable);
 const active=p=>p.entries.filter(c=>!c.revoked&&!c.conflict);
 const sharedKey=c=>c.scope+':'+c.id;
 const projectKey=(p,c)=>'project:'+p.id+':'+c.id;
 const grants=role=>new Set(index.grants[role.id+':default']||[]);
 const byId=id=>root.querySelector('#'+id);
 function addReader(c,role,project=''){
  if(!readers.has(c))readers.set(c,[]);
  readers.get(c).push({role:role.id,project,name:role.name});
 }
 function mapReaders(){
  readers.clear();
  if(!index)return;
  for(const role of index.roles){
   if(!role.source)continue;
   if(role.source==='prior'){
    for(const p of projects())for(const c of active(p))if(p.priorIds==null||p.priorIds.includes(c.id))addReader(c,role,p.id);
    continue;
   }
   const ids=grants(role);
   if(!ids.size)continue;
   for(const c of data.preferences||[])if(ids.has(sharedKey(c))&&(role.source!=='projects'||projects().some(p=>!p.hidden.includes(c.id))))addReader(c,role);
   if(role.projectAccess)for(const p of projects())for(const c of active(p))if(ids.has(projectKey(p,c)))addReader(c,role);
  }
 }
 function render(){
  if(!index){root.innerHTML='<p class="empty">Agent access is unavailable. Refresh to try again.</p>';return;}
  const role=index.roles.find(r=>r.id===roleId);
  const menu=['Assistants','Background'].map(group=>'<h3>'+group+'</h3>'+index.roles.filter(r=>r.group===group).map(r=>
   '<button data-role="'+r.id+'" aria-pressed="'+(r===role)+'">'+esc(r.name)+'<small class="task-count" hidden></small></button>').join('')).join('');
  root.innerHTML='<aside aria-label="Agent roles">'+menu+'</aside><section class="inspector">'+
   '<h2>'+esc(role.name)+'</h2><p class="secondary">'+esc(role.description)+'</p><section id="running" aria-label="Active tasks" data-agent="'+esc(role.id)+'" hidden></section><div id="access-form"></div></section>';
  paintTasks();
  if(!role.source){byId('access-form').innerHTML='<article><h3>Fixed inputs</h3><p class="secondary">This agent has no access to saved memory.</p></article>';return;}
  accessForm(role);
 }
 function accessForm(role){
  const form=byId('access-form'),prior=role.source==='prior',local=role.source==='projects';
  const projectsHere=projects();
  const project=projectsHere.find(p=>p.id===priorProject)||projectsHere[0];
  const all=prior&&project?.priorIds==null;
  const ids=prior?new Set(project?.priorIds||[]):grants(role);
  if(prior&&!project){form.textContent='No projects with memory enabled in this graph.';return;}
  const control=(c,key)=>'<label><input type="checkbox" name="entry" value="'+esc(key)+'" '+(ids.has(key)||all?'checked':'')+'><span>'+esc(c.text)+(c.origin==='inferred'?' '+tag('Inferred',true):'')+'</span></label>';
  const group=(title,help,body)=>'<details class="scope-box" '+(prior?'open':'')+'><summary>'+title+'<small></small></summary><div class="secondary">'+esc(help)+'</div>'+body+'</details>';
  let content='';
  if(prior){
   content='<select id="prior-project" aria-label="Project">'+projectsHere.map(p=>'<option value="'+esc(p.id)+'" '+(p===project?'selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select>'+
    '<label><input type="checkbox" id="all-prior" '+(all?'checked':'')+'>All current and future active entries in this project</label>';
  }else for(const [scope,title,info] of [['personal','Personal memory','Preferences shared across graphs in this library on this Mac.'],['graph','Graph memory','Preferences shared within the “'+data.graphName+'” graph.']]){
   const values=(data.preferences||[]).filter(c=>c.scope===scope);
   content+=group(title,info,values.map(c=>control(c,sharedKey(c))).join('')+'<p class="secondary">'+(!data.preferences?'Preferences are unavailable.':values.length?'':'No shared preferences. Use Share preference in Projects → Memory.')+'</p>');
  }
  if(role.projectAccess||prior){
   const groups=(prior?[project]:projectsHere).map(p=>{
    const entries=active(p);
    if(!entries.length)return '';
    return '<h4>'+esc(p.name)+'</h4>'+entries.map(c=>control(c,prior?c.id:projectKey(p,c))).join('');
   }).join('');
   content+=group('Project memory',prior?'The memory agent can compare new evidence with these memories to avoid duplicates and flag conflicts.':local?'Only the matching project’s entries are used. Project exceptions still apply.':'Selected project entries can be sent in every conversation handled by this agent.',groups||'<p class="secondary">No active project memories available.</p>');
  }
  const applies=prior?'Choose which saved memories the memory agent may read. The project’s selected sources and working notes remain available.':'Changes apply to future requests for this role in the “'+data.graphName+'” graph.';
  form.innerHTML='<h3>Memory access</h3><p class="secondary">'+esc(applies)+'</p>'+
   (index.pausedRoles.includes(role.id)?'<p class="warning">Previous assignments are paused. Save a selection for the entire role.</p>':'')+content+
   (data.canWrite?'<div class="actions"><button id="save-access">Save access</button><button id="clear-access">Select none</button></div>':'');
  const toggle=byId('all-prior'),entries=[...form.querySelectorAll('[name=entry]')];
  if(prior)byId('prior-project').onchange=e=>{priorProject=e.target.value;accessForm(role);};
  const sync=()=>{
   for(const box of entries)box.disabled=!!toggle?.checked||!data.canWrite;
   for(const panel of form.querySelectorAll('.scope-box')){
    const total=panel.querySelectorAll('[name=entry]').length;
    panel.querySelector('summary small').textContent=toggle?.checked?'All active':total?panel.querySelectorAll('[name=entry]:checked').length+' of '+total+' selected':'None available';
   }
  };
  if(toggle)toggle.disabled=!data.canWrite;
  form.onchange=sync;sync();
  if(!data.canWrite)return;
  if(!prior&&(!data.preferences||role.projectAccess&&data.projects.some(p=>p.unavailable))){
   byId('save-access').disabled=true;
   byId('clear-access').disabled=true;
   form.insertAdjacentHTML('beforeend','<p>Refresh after memory loads to avoid removing unseen grants.</p>');
   return;
  }
  byId('clear-access').onclick=()=>{
   if(toggle)toggle.checked=false;
   for(const box of entries)box.checked=false;
   sync();
  };
  byId('save-access').onclick=()=>{
   const selected=toggle?.checked?[]:entries.filter(b=>b.checked).map(b=>b.value);
   if(!prior&&!local&&selected.some(k=>k.startsWith('project:')&&!ids.has(k))&&!confirm('Share the selected project entries with '+role.name+'? They can be sent to the configured provider in every conversation this agent handles, including unrelated work.'))return;
   save({role:role.id,id:'default',project:prior?project.id:undefined,confirm:true,version:prior?project.version:index.version,all:!!toggle?.checked,selected});
  };
 }
 root.onclick=e=>{
  const role=e.target.closest('[data-role]')?.dataset.role;
  if(role){roleId=role;priorProject='';render();if(window.innerWidth<=650)root.querySelector('.inspector').scrollIntoView({block:'start'});}
 };
 return {update(view,catalog){data=view;index=catalog;mapReaders();render();},
  open(role,project){roleId=role;priorProject=project;render();},
  recipients(c){
   if(!index)return '<p class="secondary">Agent access unavailable.</p>';
   const list=readers.get(c)||[];
   return '<details><summary>Atlas agents with access · '+list.length+'</summary>'+list.map(i=>'<div class="entry"><button data-action="access" data-project="'+esc(i.role)+'" data-prior="'+esc(i.project)+'">'+esc(i.name)+' ↗</button></div>').join('')+
    (projects().length!==data.projects.length?'<p>Some projects could not be checked.</p>':'')+'<p class="secondary">These roles may use this entry in future requests. This list doesn’t show past usage.</p></details>';
  }};
}
