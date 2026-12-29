const el=id=>document.getElementById('move-'+id);
const element=(tag,text,cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
function choices(label,name,rows){
 const box=element('details',''),heading=element('summary',label+' · '+rows.length);
 const filter=element('input',''),list=element('div','','move-items');
 filter.type='search';filter.placeholder='Find '+label.toLowerCase();
 filter.setAttribute('aria-label',filter.placeholder);
 const byId=new Map(rows.map(r=>[r.id,r]));
 const title=r=>{
  const parts=[r.title];
  for(let parent=byId.get(r.parent);parent;parent=byId.get(parent.parent))parts.unshift(parent.title);
  return parts.join(' / ');
 };
 for(const row of rows){
  const item=element('label',title(row),'check-row');
  item.prepend(Object.assign(document.createElement('input'),{type:'checkbox',name,value:row.id}));
  list.append(item);
 }
 filter.oninput=()=>{for(const item of list.children)item.hidden=!item.textContent.toLowerCase().includes(filter.value.toLowerCase());};
 box.append(heading,filter,list);return box;
}
export function mountGraphMove(api,catalog,action){
 const section=document.getElementById('graph-move');
 if(!section)return;
 const graphs=catalog?.graphs||[];
 section.hidden=graphs.length<2||!api.moveGraphItems;
 if(section.hidden)return;
 const panel=el('panel'),source=el('source'),target=el('target'),preview=el('preview'),selection=el('selection'),confirm=el('confirm'),review=el('review');
 let kind,seq=0,approval;
 const reset=()=>{seq++;approval=null;preview.replaceChildren();confirm.hidden=true;review.hidden=false;};
 const fill=(field,rows)=>field.replaceChildren(...rows.map(g=>new Option(g.name,g.id)));
 const call=async input=>{
  try{return await api.moveGraphItems(input);}
  catch(error){preview.textContent=error.message.replace(/^Error invoking remote method .*?: Error: /,'');throw error;}
 };
 async function load(){
  reset();const check=seq;
  selection.replaceChildren();review.disabled=true;
  fill(target,graphs.filter(g=>g.id!==source.value));
  const data=await call({action:'list',kind,source:source.value});
  if(check!==seq)return;
  if(kind==='project'){
   const label=element('label','Project'),field=document.createElement('select');field.name='project';
   field.add(new Option('Choose a project…',''));
   for(const row of data.projects)field.add(new Option(row.title,row.id));
   label.append(field);
   selection.append(label,element('p','Move sessions, saved conversation, memory and Dream settings. Relink topics and artifacts in Context after moving.','hint'));
   if(!data.projects.length){preview.textContent='No projects in this graph.';return;}
  }else{
   const label=element('label','Archive selected branches and send transferred originals to Trash','check-row');
   label.prepend(Object.assign(document.createElement('input'),{type:'checkbox',name:'archive'}));
   selection.append(element('p','Topics include descendants and linked artifacts. Discussions, Understanding revisions and Study records stay in the source graph.','hint'),
    choices('Topics','nodes',data.nodes),choices('Artifacts','artifacts',data.artifacts),label);
  }
  review.disabled=false;
 }
 for(const btn of section.querySelectorAll('[data-transfer]'))btn.onclick=()=>action(async()=>{
  kind=btn.dataset.transfer;panel.hidden=false;
  el('heading').textContent=kind==='project'?'Move a project':'Transfer topics and artifacts';
  fill(source,graphs);source.value=catalog.currentGraphId||graphs[0].id;
  await load();
 });
 source.onchange=()=>action(load);
 target.onchange=reset;
 selection.onchange=e=>{if(e.target.type!=='search')reset();};
 el('close').onclick=()=>{reset();panel.hidden=true;};
 review.onclick=()=>action(async()=>{
  reset();const check=seq;
  const ids=name=>Array.from(selection.querySelectorAll('input[name='+name+']:checked'),i=>i.value);
  const input={kind,source:source.value,destination:target.value,projectId:selection.querySelector('select')?.value,
   nodes:ids('nodes'),artifacts:ids('artifacts'),archive:!!selection.querySelector('[name=archive]:checked')};
  if(kind==='project'&&!input.projectId){preview.textContent='Choose a project.';return;}
  preview.textContent='Checking selection…';
  const plan=await call({...input,action:'preview'});
  if(check!==seq)return;
  preview.replaceChildren(element('strong',plan.source+' → '+plan.destination));
  if(plan.project){
   preview.append(element('p',plan.project+' · '+plan.memory.claims+' memories · '+plan.memory.revisions+' revisions'+(plan.memory.scheduled?' · Schedule enabled':'')),
    element('p',plan.links+' context selections will be cleared. The working folder stays in place.','hint'));
  }else{
   const list=element('ul','');
   for(const row of plan.nodes)list.append(element('li','Topic · '+row.title+(row.archive?' · Archive original':'')));
   for(const row of plan.artifacts)list.append(element('li',row.title+(row.archive?' · Trash original':' · Keep original')));
   preview.append(element('p',plan.nodes.length+' topics · '+plan.artifacts.length+' artifacts'),list);
  }
  approval={...input,action:'apply',key:plan.key};
  confirm.textContent=plan.project?'Move project…':input.archive?'Move items…':'Copy items…';
  confirm.hidden=false;review.hidden=true;
 });
 confirm.onclick=()=>action(async()=>{
  if(!approval)return;
  section.inert=true;
  try{
   const result=await call(approval);
   if(!result)return;
   reset();selection.replaceChildren();review.hidden=true;
   preview.textContent='Transferred to '+result.destination+'. Backup saved in '+result.backup;
  }finally{section.inert=false;}
 });
}
