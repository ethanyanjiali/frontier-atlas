import {esc} from './view.js';

export function createProjectClosure({api,onClosed}){
 const dialog=document.createElement('dialog');dialog.id='project-closure';dialog.className='project-closure';dialog.setAttribute('aria-labelledby','closure-title');document.body.append(dialog);
 let project,status,action,existing=new Set(),selected=new Map(),busy=false,queryGeneration=0,timer;
 const find=id=>dialog.querySelector('#'+id);
 const message=text=>{find('closure-error').textContent=text;find('closure-error').hidden=!text;};
 function renderSelection(){
  if(status==='outputs')find('closure-submit').disabled=busy||!selected.size;
  find('closure-selected').innerHTML=[...selected.values()].map(a=>`<span class="output-selection"><span>${esc(a.title)}</span><button type="button" data-remove-output="${esc(a.id)}" aria-label="Remove ${esc(a.title)}" title="Remove">×</button></span>`).join('');
  dialog.querySelectorAll('[data-remove-output]').forEach(b=>b.onclick=()=>{selected.delete(b.dataset.removeOutput);renderSelection();void discover();});
 }
 async function discover(){
  const token=++queryGeneration;
  try{
   const result=await api('/discover?type=artifact&q='+encodeURIComponent(find('closure-search').value));
   if(token!==queryGeneration||!dialog.open||busy)return;
   find('closure-results').innerHTML=result.sources.filter(a=>!existing.has(a.id)).map(a=>`<button type="button" class="output-result" data-output="${esc(a.id)}" aria-pressed="${selected.has(a.id)}"><span><strong>${esc(a.title)}</strong>${a.summary?`<small>${esc(a.summary.slice(0,150))}</small>`:''}</span><span class="output-check" aria-hidden="true">${selected.has(a.id)?'✓':'+'}</span></button>`).join('')||'<p class="meta">No matching artifacts.</p>';
   dialog.querySelectorAll('[data-output]').forEach(b=>b.onclick=()=>{const a=result.sources.find(a=>a.id===b.dataset.output);if(selected.has(a.id))selected.delete(a.id);else if(selected.size+existing.size<50)selected.set(a.id,{id:a.id,title:a.title});else{message('Choose up to 50 artifacts including those already attached.');return;}renderSelection();void discover();});
  }catch(error){if(token===queryGeneration&&dialog.open&&!busy)message(error.message);}
 }
 function setBusy(value){busy=value;dialog.dataset.busy=String(value);dialog.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=value);find('closure-submit').setAttribute('aria-busy',String(value));find('closure-submit').textContent=value?'Saving…':action;}
 async function submit(event){
  event.preventDefault();if(busy||status==='outputs'&&!selected.size)return;
  setBusy(true);message('');++queryGeneration;
  try{
   if(status==='outputs'){
    await api('/'+project.id+'/outputs',{version:project.version,artifactIds:[...selected.keys()]});
   }else{
   const latest=await api('/'+project.id);
   await api('/'+project.id+'/close',{version:latest.project.version,status,note:find('closure-note').value,artifactIds:[...selected.keys()]});
   }
  }catch(error){setBusy(false);message(error.message);void discover();return;}
  setBusy(false);dialog.close();await onClosed();
 }
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 dialog.addEventListener('close',()=>{++queryGeneration;clearTimeout(timer);});
 return {show(value,outcome){
  project=value;status=outcome;selected=new Map();busy=false;dialog.dataset.busy='false';
  const adding=status==='outputs';
  existing=new Set(adding?project.progress.findLast(e=>e.kind==='closure').artifacts.map(a=>a.id):[]);
  action=adding?'Add artifacts':status==='completed'?'Complete':'Abandon';
  dialog.innerHTML=`<form><header><h2 id="closure-title">${adding?'Add output artifacts':action+' project'}</h2><button type="button" class="icon" id="closure-cancel-top" aria-label="Cancel">×</button></header><p class="meta">${esc(project.name)}</p>${adding?'<p class="meta">Choose additional saved artifacts. The project will stay completed.</p>':'<label for="closure-note">Closing note <span class="meta">Optional</span></label><textarea id="closure-note" rows="3" maxlength="12000" placeholder="What did this project produce?"></textarea>'}<div class="heading closure-artifacts-heading"><h3>Artifacts</h3></div><div id="closure-selected" class="output-pills"></div><input id="closure-search" type="search" placeholder="Find saved artifacts" aria-label="Find saved artifacts"><div id="closure-results" aria-label="Saved artifacts"></div><p class="meta">Atlas will use your configured model to analyze the objective, progress, closing note and output summaries.${!adding&&action==='Complete'&&project.formatVersion===2?' Atlas will also process changed project notes and available chat for memory. Provider usage may apply.':''}</p><p id="closure-error" class="check-error" role="alert" hidden></p><footer><button type="button" id="closure-cancel">Cancel</button><button type="submit" id="closure-submit" class="primary">${action}</button></footer></form>`;
  for(const id of ['closure-cancel','closure-cancel-top'])find(id).onclick=()=>dialog.close();
  find('closure-search').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>void discover(),180);};
  dialog.querySelector('form').onsubmit=submit;renderSelection();dialog.showModal();find(adding?'closure-search':'closure-note').focus();void discover();
 }};
}
