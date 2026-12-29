import {bindEntryMenus,entryRow,moreActions,memoryAttributes} from '../presentation/entry.js';
bindEntryMenus(document);
import {directory} from './directory.js';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const time=t=>new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const label=s=>s.charAt(0).toUpperCase()+s.slice(1);
const number=n=>n.toLocaleString();
const sum=(rows,fn)=>rows.reduce((n,r)=>n+Number(fn(r)||0),0);
const option=(value,text)=>'<option value="'+esc(value)+'">'+esc(text)+'</option>';
const tag=(text,dim=false)=>'<span class="tag'+(dim?' dim':'')+'">'+esc(text)+'</span>';
const mode={enable:'Memory setup',import:'Project import',switch:'Agent switch',completion:'Completion',dream:'Background dream',update:'Manual update',rebuild:'Rebuild'};
let data,projects,tab='overview',limit=40,busy=false,reviewId='';
const countText=(n,unit)=>number(n)+' '+unit+(n===1?'':'s');
const savedEntries=p=>p.entries.filter(c=>!c.revoked);
function projectRow(p){
 const saved=savedEntries(p),revoked=p.entries.length-saved.length,flagged=saved.filter(c=>c.reason).length;
 const stats=[saved.length?number(saved.length)+(saved.length===1?' memory':' memories'):'No saved memories',flagged&&number(flagged)+(flagged===1?' needs review':' need review'),revoked&&number(revoked)+' revoked'].filter(Boolean);
 const actions=(saved.length?button('review','Inspect agent access',p.id,'all'):'')+
  (flagged?button('review','Needs review',p.id,'insights'):'')+
  (revoked?button('review','Revoked entries',p.id,'revoked'):'');
 return '<article class="memory-project"><button class="project-jump" data-action="project" data-project="'+esc(p.id)+'">'+
  '<span><strong>'+esc(p.name)+'</strong><span class="secondary">'+esc(stats.join(' · '))+'</span></span><span aria-hidden="true">›</span></button>'+
  moreActions(actions,'Review project memory')+'</article>';
}
const agents=directory({root:$('directory'),esc,tag,paintTasks,save:input=>execute(async()=>{
 await request(input,'access');
 await load('Access saved for future calls.');
 $('notice').scrollIntoView({block:'nearest'});
})});
for(const name of ['memory','directory'])$(name+'-tab').onclick=()=>{
 if(name==='directory'&&!stopping)void refreshTasks();
 for(const page of ['memory','directory']){
  $(page).hidden=page!==name;$(page+'-tab').setAttribute('aria-pressed',String(page===name));
 }
};
async function request(body,endpoint='memory'){
 const response=await fetch('/api/agents/'+endpoint,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 const result=await response.json();
 if(!response.ok)throw Error(result.error||'Memory unavailable.');
 return result;
}
function notice(text,error=false){$('notice').classList.remove('loading');$('notice').textContent=text;$('notice').classList.toggle('error',error);}
const button=(action,text,project='',id='',style='')=>'<button data-action="'+action+'" data-project="'+esc(project)+'" data-id="'+esc(id)+'" class="'+style+'">'+esc(text)+'</button>';
const projectLink=p=>button('project',p.name,p.id);
function metrics(pairs){
 $('metrics').innerHTML=pairs.map(([text,n])=>'<div class="metric">'+esc(text)+'<b>'+esc(typeof n==='number'?number(n):n)+'</b></div>').join('');
}
function card(p,c){
 const actions=data.canWrite?button(c.revoked?'reinstate':'revoke',c.revoked?'Reinstate':'Revoke…',p.id,c.id,c.revoked?'':'danger'):'';
 const meta=tag(label(c.kind),c.revoked)+projectLink(p)+'<span>'+esc(time(c.at))+'</span>'+
  (c.revoked?tag('Revoked',true):c.approvedAt?'Approved':c.origin==='inferred'?'Inferred':'Written by you')+
  (data.canWrite&&c.cited&&!c.revoked?button('evidence','View evidence',p.id,c.id):'');
 const details=(c.previous?'<div class="secondary">'+(c.conflict?'Existing entry':'Previous wording')+' · '+esc(c.previous)+'</div>':'')+
  (!c.revoked&&c.reason?'<div class="warning">'+esc(c.reason)+(c.conflict?' · Excluded from recall':'')+'</div>':'')+
  (!c.revoked&&!c.conflict?agents.recipients(c):'')+'<div class="evidence"></div>';
 return '<article>'+entryRow({body:esc(c.text),meta,details:memoryAttributes(c.attributes,esc)+details,actions})+'</article>';
}
function sharedCard(pref){
 const receivers=projects.filter(p=>!p.hidden.includes(pref.id));
 const details='<details><summary>Projects in this graph · '+receivers.length+' of '+projects.length+' eligible</summary>'+projects.map(p=>{
   const enabled=!p.hidden.includes(pref.id);
   return '<div class="recipient"><strong>'+esc(p.name)+'</strong>'+tag(enabled?'Eligible':'Ignored',!enabled)+
   (data.canWrite?button('override',enabled?'Ignore here':'Use here',p.id,pref.id):'')+'</div>';
  }).join('')+'</details>'+agents.recipients(pref);
 const actions=data.canWrite?button('unshare','Stop sharing…','',pref.id,'danger'):'';
 return '<article>'+entryRow({body:esc(pref.text),actions,details})+'</article>';
}
const activityItems=r=>[...r.items,...(r.mergedItems||[])];
function activityCard(p,r){
 const items=activityItems(r);
 const counts=[r.items.length-r.replacements-r.conflicts,r.replacements,r.conflicts,r.duplicates]
  .map((n,i)=>n?n+' '+['added','replaced',n===1?'conflict':'conflicts','duplicates skipped'][i]:'').filter(Boolean);
 if(r.mergedItems?.length)counts.push(r.mergedItems.length+' updated by merging');
 const usage=[r.provider,r.model,number(r.calls)+(r.calls===1?' model call':' model calls'),number(r.characters)+' input characters',r.metered?number(r.tokens)+' tokens reported':'',r.reused?r.reused+' batches resumed':'',(r.duration/1000).toFixed(1)+' s'].filter(Boolean);
 if(r.embedding){
  const provider=r.embedding==='openai'?'OpenAI':r.embedding==='local'?'On-device':r.embedding;
  usage.push(r.embeddingBatches?provider+' embedding batches · '+number(r.embeddingBatches)+(r.embeddingFallback?' · Keyword fallback used':''):r.embedding==='keywords'?'Keyword search':'No embedding requests');
 }
 if(r.skippedMessage)counts.push(r.skippedMessage);
 const result=r.status==='completed'?counts.join(' · ')||'No changes':r.failure||'No changes applied';
 return '<article><div class="row">'+projectLink(p)+'<span>'+esc(time(r.at))+'</span>'+tag(mode[r.mode]||r.mode,true)+tag(label(r.status),r.status!=='completed')+'</div>'+
  (items.length?'<details class="changes"><summary>'+esc(result)+'</summary>'+items.map(c=>'<div class="entry">'+
   entryRow({body:esc(c.text||'Entry removed'),meta:tag(c.status,c.status!=='Active')+esc(c.kind||''),
    actions:data.canWrite&&['Active','Conflict'].includes(c.status)?button('revoke','Revoke…',p.id,c.id,'danger'):'',
    details:memoryAttributes(c.attributes,esc)+(c.previous?'<p class="secondary">Earlier · '+esc(c.previous)+'</p>':'')})+'</div>').join('')+'</details>':'<p class="text">'+esc(result)+'</p>')+
   '<details><summary>Sources and usage</summary><p class="secondary">'+esc(r.coverage)+' · '+r.sources+' sources processed</p><p class="secondary">'+esc(usage.join(' · '))+'</p></details></article>';
}
function overview(){
 const entries=projects.flatMap(p=>p.entries);
 const saved=entries.filter(c=>!c.revoked);
 const withMemory=projects.filter(p=>p.entries.some(c=>!c.revoked)).length;
 const partial=data.projects.length!==projects.length;
 const scopes=[
  ['personal','Personal','Preferences across graphs in this library on this Mac.'],
  ['graph','Graph','Preferences shared only within the “'+data.graphName+'” graph.'],
  ['project','Project','Decisions, preferences, procedures, facts and episodes saved in individual projects.']
 ];
 $('overview').innerHTML='<div class="levels">'+scopes.map(([id,name,description])=>{
  const count=id==='project'?saved.length:data.preferences?.filter(v=>v.scope===id).length;
  const display=count==null||id==='project'&&partial&&!projects.length?'Unavailable':number(count)+(id==='project'&&partial?' loaded':'');
  const tally=id==='project'&&count!=null&&(!partial||projects.length)?'<span class="project-count"><b>'+display+'</b><small>in '+countText(withMemory,'project')+'</small></span>':'<b>'+display+'</b>';
  return '<button data-action="view" data-id="'+id+'"><span><strong>'+name+'</strong><span class="secondary">'+esc(description)+'</span></span>'+tally+'<span aria-hidden="true">›</span></button>';
 }).join('')+'</div>'+
 '<p class="secondary session"><strong>Session context</strong> stays with each conversation. Only saved memories appear in these counts.</p>'+
 (partial&&!projects.length?'':'<h3>Project activity</h3>');
 if(partial&&!projects.length){$('metrics').hidden=true;return;}
 metrics([['Enabled projects',projects.length],['Needs review',saved.filter(c=>c.reason).length],['Revoked entries',entries.length-saved.length],['Recorded runs',sum(projects,p=>p.runs.length)]]);
}
function configure(){
 const views={
  overview:['Memory by scope','Your instructions come first. Agents then use relevant project, graph and personal guidance, in that order.'],
  personal:['Personal memory','These preferences apply across graphs in this library on this Mac. Access below is for the current graph.'],
  graph:['Graph memory','These preferences apply only to the “'+data.graphName+'” graph. Choose agent access in Directory.'],
  project:reviewId?['Review project memory','Check which agents can use a memory or review revoked entries.',
   {all:'All saved entries',insights:'Needs review',revoked:'Revoked',decision:'Decisions',preference:'Preferences',procedure:'Procedures',episode:'Episodes',fact:'Facts'}]:['Project memory','Select a project to open its Memory tab.'],
  activity:['Dreaming activity','Latest 200 runs per project, including setup, switches and completion. Token totals reflect reported usage.',
   {all:'All runs',dream:'Background dreams',import:'Imports',enable:'Memory setup',switch:'Agent switches',completion:'Completions',update:'Earlier updates',rebuild:'Rebuilds',failed:'Failed or canceled'}]
 };
 const [title,intro,choices]=views[tab];
 $('memory-title').textContent=title;
 $('intro').textContent=intro;
 $('overview').hidden=tab!=='overview';
 $('rows').hidden=$('filters').hidden=$('count').hidden=tab==='overview';
 if(tab==='overview')$('rows').replaceChildren();
 $('filter').innerHTML=Object.entries(choices||{}).map(([k,v])=>option(k,v)).join('');
 $('scope').hidden=tab!=='activity';$('filter').hidden=!choices;
 $('back-projects').hidden=tab!=='project'||!reviewId;
 $('query').placeholder=tab==='project'&&!reviewId?'Search projects':tab==='activity'?'Search runs':'Search '+tab+' memory';
 $('query').value='';
 for(const b of document.querySelectorAll('[data-tab]')){
  if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
 }
}
function render(){
 $('metrics').hidden=tab==='graph'||tab==='personal'||tab==='project';
 if(tab==='overview')return overview();
 const scope=$('scope').value,q=$('query').value.trim().toLowerCase(),filter=$('filter').value;
 const selected=projects.filter(p=>!scope||p.id===scope);
 const matches=(...parts)=>!q||parts.join(' ').toLowerCase().includes(q);
 let rows=[],empty,draw,breakdown='';
 const countBy=(list,getKey)=>{
  const counts=new Map();
  for(const item of list){const key=getKey(item);counts.set(key,(counts.get(key)||0)+1);}
  return [...counts].map(([key,count])=>esc(key)+' · '+number(count)).join(' &nbsp; / &nbsp; ');
 };
 if(tab==='project'&&!reviewId){
  rows=projects.filter(p=>matches(p.name)).sort((a,b)=>Number(b.entries.some(c=>!c.revoked))-Number(a.entries.some(c=>!c.revoked))||a.name.localeCompare(b.name));
  draw=projectRow;
  empty='No projects with memory enabled in this graph.';
 }else if(tab==='project'){
  const project=projects.find(p=>p.id===reviewId);
  $('memory-title').textContent=project?.name||'Project unavailable';
  rows=(project?.entries||[]).filter(c=>(filter==='revoked'?c.revoked:!c.revoked&&(filter==='all'||filter===c.kind||filter==='insights'&&c.reason))&&matches(c.text,c.kind,c.reason))
   .sort((a,b)=>b.at.localeCompare(a.at));
  draw=c=>card(project,c);
  empty=project?'No saved memories in this project.':'Refresh to check this project’s memory.';
 }else if(tab==='personal'||tab==='graph'){
  rows=(data.preferences||[]).filter(v=>v.scope===tab&&matches(v.text));
  draw=sharedCard;
  empty='No '+tab+' preferences yet. In Projects → Memory, open a preference’s actions and choose Share preference and select '+label(tab)+'.';
 }else{
  const all=selected.flatMap(p=>p.runs.map(r=>({p,r})));
  const metered=sum(all,x=>x.r.metered);
  metrics([['Recorded runs',all.length],['Dreaming enabled',selected.filter(p=>p.schedule?.enabled).length],['Model calls',sum(all,x=>x.r.calls)],['Reported tokens',metered?sum(all,x=>x.r.tokens):'—']]);
  breakdown=countBy(all,x=>mode[x.r.mode]||x.r.mode);
  if(all.length){
   const changes=sum(all,x=>activityItems(x.r).length),failed=sum(all,x=>x.r.status==='failed');
   breakdown+=' &nbsp; / &nbsp; '+changes+(changes===1?' entry':' entries')+' recorded · '+failed+(failed===1?' failed run':' failed runs');
  }
  rows=all.filter(({p,r})=>(filter==='all'||filter===r.mode||filter==='failed'&&r.status!=='completed')&&matches(p.name,r.model,r.provider,r.status,...activityItems(r).map(c=>c.text)))
   .sort((a,b)=>b.r.at.localeCompare(a.r.at));
  draw=({p,r})=>activityCard(p,r);
  empty='No recorded runs yet. Background dreaming is optional and starts from the end of the current chat.';
 }
 const unavailable=tab==='personal'||tab==='graph'?!data.preferences:!projects.length&&data.projects.length>0;
 if(unavailable){
  $('metrics').hidden=true;
  $('count').textContent='Unavailable';
  $('rows').innerHTML='<div class="empty">Unable to load this memory scope. Refresh to try again.</div>';
  return;
 }
 $('count').textContent=countText(rows.length,tab==='project'&&!reviewId?'project':'result');
 if(breakdown)$('metrics').insertAdjacentHTML('beforeend','<details class="breakdown"><summary>Breakdown</summary>'+breakdown+'</details>');
 const schedules=tab==='activity'?selected.filter(p=>p.schedule?.enabled||p.running).map(p=>'<div class="row">'+projectLink(p)+esc(p.running?'In progress':p.schedule.status||'Enabled')+(p.schedule?.next?' · Eligible after '+esc(time(p.schedule.next)):'')+'</div>').join(''):'';
 $('rows').innerHTML=schedules+(rows.length?rows.slice(0,limit).map(draw).join(''):'<div class="empty">'+(q||filter&&filter!=='all'?'No matching results.':empty)+'</div>')+(rows.length>limit?button('more','Show more'):'');
}
async function load(message=''){
 const scope=$('scope').value;
 const initial=!data;
 const [view,catalog]=await Promise.all([request(),request(null,'access').catch(()=>null)]);
 data=view;
 $('graph-name').textContent='Graph · '+data.graphName;
 $('graph-name').title=$('graph-name').textContent;
 agents.update(data,catalog);
 projects=data.projects.filter(p=>!p.unavailable);
 const missing=data.projects.filter(p=>p.unavailable).map(p=>p.name);
 $('scope').innerHTML=option('','All projects here')+projects.map(p=>option(p.id,p.name)).join('');
 if(projects.some(p=>p.id===scope))$('scope').value=scope;
 if(initial)configure();
 $('content').hidden=false;
 notice([message,!catalog?'Agent directory unavailable.':catalog.pausedRoles.length?'Review access in Directory for previously assigned roles — '+catalog.roles.filter(r=>catalog.pausedRoles.includes(r.id)).map(r=>r.name).join(', ')+'.':catalog.legacyCount?'Earlier work-specific grants remain paused. Choose role access in Directory.':'',missing.length?'Some memory could not be loaded. Totals exclude '+missing.join(', ')+'.':'',!data.preferences?'Graph and personal preferences could not be loaded. Project memory is separate.':'',projects.some(p=>p.schedule===null)?'Some schedules are unavailable.':'',!data.canWrite?'Read-only graph.':''].filter(Boolean).join(' '),!!missing.length);
 render();
}
async function execute(fn){
 if(busy)return;
 busy=true;$('reload').disabled=true;
 try{await fn();}catch(error){notice(error.message+' Refresh to check the latest state.',true);$('notice').scrollIntoView({block:'nearest'});}
 finally{busy=false;$('reload').disabled=false;}
}
$('reload').onclick=()=>execute(()=>load());
function close(){if(parent!==window)parent.postMessage({type:'atlas-agents-close'},location.origin);else window.close();}
$('close').onclick=close;
document.onkeydown=e=>{if(e.key==='Escape')close();};
$('back-projects').onclick=()=>{
 const id=reviewId;
 document.querySelector('[data-tab="project"]').click();
 [...document.querySelectorAll('.project-jump')].find(b=>b.dataset.project===id)?.focus();
};
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{if(!data)return;reviewId='';tab=b.dataset.tab;limit=40;$('scope').value='';configure();render();};
for(const id of ['scope','query','filter'])$(id).oninput=()=>{limit=40;render();};
$('content').onclick=e=>{
 const target=e.target.closest('[data-action]');
 if(!target)return;
 const {action,id,project}=target.dataset;
 const p=projects.find(x=>x.id===project);
 if(action==='view'){
  const button=document.querySelector('[data-tab="'+id+'"]');
  button.click();button.focus();return;
 }
 if(action==='review'&&p){
  reviewId=p.id;limit=40;configure();$('filter').value=id;render();$('back-projects').focus();return;
 }
 if(action==='access'){
  agents.open(project,target.dataset.prior);$('directory-tab').click();window.scrollTo(0,0);return;
 }
 if(action==='project')return parent.postMessage({type:'atlas-agents-project',id:project},location.origin);
 if(action==='more'){limit+=40;render();return;}
 execute(async()=>{
  const input={action,id,project,version:p?.version};
  if(action==='evidence'){
   const panel=target.closest('article').querySelector('.evidence');
   if(panel.childElementCount){panel.replaceChildren();target.textContent='View evidence';return;}
   const rows=await request(input);
   panel.innerHTML=rows.map(row=>'<div class="entry">'+tag(row.role)+' '+esc(row.key)+'<br>'+esc(row.text)+'</div>').join('');
   target.textContent='Hide evidence';return;
  }
  if(action==='override')input.hide=!p.hidden.includes(id);
  if(action==='unshare'){
   const pref=data.preferences.find(s=>s.id===id);
   if(!confirm('Stop sharing this wording with all recipients? Copies already delivered may remain.\n\n'+pref.text))return;
   Object.assign(input,{text:pref.text,scope:pref.scope,confirm:true});
  }
  if(action==='revoke'&&!confirm('Exclude this memory from future recall? You can reinstate it from this project’s Revoked entries. Shared copies, working notes and earlier conversations remain unchanged.'))return;
  await request(input);
  await load(action==='revoke'?'Memory revoked.':'Updated.');
 });
};
// Activity is independent of memory reads and never rebuilds the access form.
let tasks=[],revision=0,unavailable=false,stopping=false;
const selectedTasks=()=>tasks.filter(t=>t.role===$('running')?.dataset.agent);
function paintTasks(){
 for(const badge of document.querySelectorAll('.task-count')){
  const role=badge.parentElement.dataset.role;
  const n=role?tasks.filter(t=>t.role===role).length:tasks.length;
  badge.hidden=!n;
  if(n){
   badge.textContent=n;
   badge.title=badge.ariaLabel=countText(n,'active task');
  }
 }
 const running=$('running');
 if(!running)return;
 const visible=selectedTasks();
 running.hidden=!visible.length&&!unavailable;
 if(unavailable){running.textContent='Task status unavailable.';return;}
 const rows=visible.map(t=>{
  const subject=(t.role==='consolidation'?data?.projects.find(p=>p.id===t.subject)?.name:t.subject)||'';
  const p=t.progress;
  const batch=p&&p.total>1&&p.done<p.total?'Batch '+number(p.done+1)+' of '+number(p.total):'';
  const detail=[subject,p?.provider,p?.model,batch,...t.steps.filter(s=>s!==t.label)].filter(Boolean).join(' · ');
  return '<div class="task-row"><div><strong>'+esc(t.label)+'</strong>'+
   '<div class="secondary">'+esc(detail)+'</div></div><time data-start="'+t.started+'"></time>'+
   '<button data-stop="'+esc(t.id)+'" '+(!t.canStop||t.stopping?'disabled':'')+' aria-label="'+esc('Stop '+t.label+' '+detail)+'">'+
    (t.stopping?'Stopping…':!t.canStop?'Saving…':'Stop')+'</button></div>';
 });
 const html='<div class="heading"><h2>Active tasks · '+visible.length+'</h2></div>'+rows.join('');
 if(html!==running.lastRows||!running.firstElementChild){running.lastRows=html;running.innerHTML=html;}
 for(const time of running.querySelectorAll('time')){
  const secs=Math.max(0,Math.floor((Date.now()-Number(time.dataset.start))/1000));
  time.textContent=Math.floor(secs/60)+'m '+secs%60+'s';
 }
}
async function refreshTasks(ids){
 const seq=++revision;
 try{
  const result=await request(ids?{ids}:null,'tasks');
  if(seq!==revision)return;
  unavailable=false;tasks=result.tasks;paintTasks();
  if(ids&&!result.stopped)notice('That task has already finished or is saving.');
 }catch{
  if(seq!==revision)return;
  if(ids)notice('Could not stop this task. Check the graph lock and try again.',true);
  else{unavailable=true;tasks=[];paintTasks();}
 }
}
$('directory').addEventListener('click',async e=>{
 const button=e.target.closest('#running [data-stop]');if(!button||stopping)return;
 const ids=[button.dataset.stop];
 stopping=true;
 try{await refreshTasks(ids);}finally{stopping=false;}
});
async function pollTasks(){
 if(!document.hidden&&!stopping)await refreshTasks();
 setTimeout(pollTasks,1500);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!stopping)void refreshTasks();});
void pollTasks();
void execute(()=>load());
