import {codevizEnabled,codevizReady} from './codeviz-integration.js';
import {preferences,preferencesReady} from './portable-state.js';
import {codebasePreferenceKey,codebaseQueryKey,codebaseShortcut} from './graph-codebase-link.js';

export function mountCodebase({host,document:doc=document,settings=preferences,ready=preferencesReady,fetcher=fetch}={}){
 if(!host)return;
 let selected=null,dialogTopic=null,busy=false;
 host.classList.add('codebase-actions');host.setAttribute('role','group');host.setAttribute('aria-label','Codebase');host.hidden=true;
 host.innerHTML='<button type="button" class="action node-action-icon" data-codebase-open aria-label="Link codebase" title="Link codebase"><img class="codeviz-icon" src="/graph-codeviz-icon.png" alt="" aria-hidden="true"></button><button type="button" class="action codebase-settings" data-codebase-settings data-edit-control aria-label="Codebase settings" title="Codebase settings" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button>';
 void codevizReady.then(()=>render());
 const open=host.querySelector('[data-codebase-open]'),edit=host.querySelector('[data-codebase-settings]');
 edit.setAttribute('aria-haspopup','dialog');
 const dialog=doc.createElement('dialog');dialog.className='codebase-dialog';dialog.setAttribute('aria-label','Codebase');
 dialog.innerHTML='<form><header><h2>Codebase</h2><button type="button" class="action codebase-close" aria-label="Close" title="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><label for="codebase-source">Folder or Codeviz link</label><input id="codebase-source" name="source" placeholder="/path/to/repository" autocomplete="off" required maxlength="8192"><button type="button" class="codebase-query-option" role="switch" aria-checked="false"><span class="codebase-switch" aria-hidden="true"></span><span>Allow agent questions<small>Codeviz answers about this codebase are shared with your Atlas chat provider.</small></span></button><p class="codebase-error" role="alert" hidden></p><footer><button type="button" class="action codebase-remove" aria-label="Remove codebase link" title="Remove codebase link"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button><button type="submit" class="action primary">Save</button></footer></form>';
 doc.body.append(dialog);
 const form=dialog.querySelector('form'),input=dialog.querySelector('input'),error=dialog.querySelector('[role=alert]'),remove=dialog.querySelector('.codebase-remove');
 const queryOption=dialog.querySelector('.codebase-query-option');
 queryOption.onclick=()=>queryOption.setAttribute('aria-checked',String(queryOption.getAttribute('aria-checked')!=='true'));
 const setQueryOption=topic=>{queryOption.setAttribute('aria-checked',String(!!source(topic)&&settings.getItem(codebaseQueryKey(topic.uuid))===source(topic)));queryOption.hidden=locked();};
 const locked=()=>doc.body.classList.contains('graph-locked');
 const source=topic=>topic?settings.getItem(codebasePreferenceKey(topic.uuid)):null;
 const message=text=>{error.textContent=text||'';error.hidden=!text;};
 function render(){const linked=!!source(selected);host.hidden=!codevizEnabled()||!selected||locked()&&!linked;host.classList.toggle('linked',linked);open.title=linked?'Open codebase in Codeviz':'Link codebase';open.setAttribute('aria-label',open.title);open.disabled=busy;edit.hidden=!linked||locked();edit.disabled=busy;}
 function configure(){if(!codevizEnabled()||!selected||locked())return;dialogTopic={...selected};input.value=source(dialogTopic)||'';remove.hidden=!input.value;input.readOnly=false;setQueryOption(dialogTopic);form.querySelector('[type=submit]').hidden=false;message();dialog.showModal();input.focus();}
 function showLaunchError(topic,text){dialogTopic=topic;input.value=source(topic)||'';input.readOnly=locked();setQueryOption(topic);remove.hidden=locked()||!input.value;form.querySelector('[type=submit]').hidden=locked();message(text);if(!dialog.open)dialog.showModal();}
 async function save(value){
  if(busy||locked()||!dialogTopic)return;const topic=dialogTopic,key=codebasePreferenceKey(topic.uuid),previous=settings.getItem(key);busy=true;
  for(const button of dialog.querySelectorAll('button'))button.disabled=true;render();message();
  try{const grant=queryOption.getAttribute('aria-checked')==='true'?value:'';if(await settings.setItem(codebaseQueryKey(topic.uuid),grant)===false)throw Error('Could not save agent access. Refresh Atlas and retry.');const saved=await settings.setItem(key,value);if(saved===false){settings.values[key]=previous||'';throw Error('Could not save the codebase link. Refresh Atlas and retry.');}dialog.close();doc.dispatchEvent(new CustomEvent('atlas:codebase-changed',{detail:{uuid:topic.uuid}}));}
  catch(e){message(e.message);}finally{busy=false;for(const button of dialog.querySelectorAll('button'))button.disabled=false;render();}
 }
 form.onsubmit=e=>{e.preventDefault();try{void save(codebaseShortcut(input.value));}catch(e){message(e.message);}};
 input.oninput=()=>message();
 remove.onclick=()=>void save('');edit.onclick=configure;
 dialog.querySelector('.codebase-close').onclick=()=>dialog.close();
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
 open.onclick=async()=>{
  if(busy||!selected)return;if(!source(selected))return configure();const topic={...selected};busy=true;render();
  try{const response=await fetcher('/api/nodes/'+encodeURIComponent(topic.uuid)+'/codebase/open',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),result=await response.json();if(!response.ok)throw Error(result.error||'Could not open Codeviz.');}
  catch(e){if(selected?.uuid===topic.uuid)showLaunchError(topic,e.message);}finally{busy=false;render();}
 };
 doc.addEventListener('atlas:node-selected',e=>{selected=e.detail?.uuid?{uuid:e.detail.uuid}:null;void ready.then(render);});
 doc.addEventListener('atlas:node-clear',()=>{selected=null;render();});
 new MutationObserver(render).observe(doc.body,{attributes:true,attributeFilter:['class']});
 return {dialog};
}

if(document.documentElement.dataset.readOnly!=='true'&&/Mac/.test(navigator.platform))mountCodebase({host:document.querySelector('#node-codebase')});
