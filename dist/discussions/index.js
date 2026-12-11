import {codevizReady} from '../codeviz-integration.js';
import {mountMentions} from './mentions.js';
import {modelOptions,effortOptions} from './model-controls.js';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=e=>`${e?.type}:${e?.id}`;
import {api as defaultApi} from './api.js';
import {threadManager} from './thread-manager.js';
import {renderDiagrams} from './diagrams.js';
import {storedMessageHtml,studyQuoteHtml,toolActivityHtml} from './message-view.js';
export function mountDiscussions({root,entry,manageButton,api=defaultApi,capabilities={threads:true,context:true},ownerLabel,emptyTitle="What would you like to explore?",emptyText="Ask a question or develop an idea. I can bring in sources and save notes as we go."}){
  let pendingImages=[];
  let selected=null,owner=null,label='',thread=null,data={threads:{},questions:{}},timer=null,epoch=0,sending=false,saveQueue=Promise.resolve(),models=null,messageSignature='';
  const sendBlocked=()=>!!thread?.readOnly||(capabilities.queue===false&&thread?.run?.status==='running');
  const home=root.parentNode;let externalHost=null,defaultHost=null;
  function updateManagerButton(){if(manageButton)manageButton.hidden=root.hidden||!!externalHost||owner?.type!=='node'||capabilities.threads===false;if(root.querySelector('[data-threads]'))$('[data-threads]').hidden=capabilities.threads===false||(owner?.type!=='artifact'&&!externalHost);}

  const $=s=>root.querySelector(s);
  root.innerHTML=`<header class="discussion-header"><button data-back>← Details</button><strong></strong><button data-threads aria-label="Manage threads" title="Manage conversations">☰</button></header><div class="discussion-model-bar chat-model-controls"><select aria-label="Model for this conversation" title="Change model for this conversation" disabled><option>Loading model…</option></select><select class="discussion-effort" aria-label="Reasoning effort" title="Reasoning effort" disabled><option>Low effort</option></select><span data-provider></span></div><div class="discussion-thread-title"></div><p class="discussion-status" role="status"></p><div class="discussion-messages" aria-label="Conversation" role="log"></div><details class="discussion-context"><summary>Sources in this conversation</summary><div data-contexts></div><div data-evidence></div></details><form class="discussion-composer"><textarea aria-label="Message" placeholder="Ask anything, explore an idea, or ask me to bring in another source…" rows="3"></textarea><div data-images></div><button type="button" data-attach aria-label="Attach images" title="Attach images">＋</button><input data-image-files type="file" accept="image/png,image/jpeg,image/webp" multiple hidden><button data-send aria-label="Send message" title="Send message">↑</button></form>`;
  const form=$('.discussion-composer'),footer=document.createElement('div');footer.className='discussion-compose-footer';
  const mentionButton=document.createElement('button');mentionButton.type='button';mentionButton.className='atlas-mention-button';mentionButton.dataset.mention='';mentionButton.textContent='@';mentionButton.title='Mention an Atlas source';mentionButton.setAttribute('aria-label','Mention an Atlas source');
  const codevizButton=document.createElement('button');codevizButton.type='button';codevizButton.dataset.codevizMention='';codevizButton.title='Mention a Codeviz codebase';codevizButton.setAttribute('aria-label','Mention a Codeviz codebase');codevizButton.innerHTML='<img src="/graph-codeviz-icon.png" alt="">';
  footer.append($('[data-attach]'),mentionButton,codevizButton,$('.discussion-model-bar'),$('[data-send]'));form.append(footer);
  const mentions=mountMentions({form,input:form.querySelector('textarea'),api,onChange:saveComposer});
  mentionButton.onclick=()=>{const input=form.querySelector('textarea');input.focus();input.setRangeText((input.selectionStart&&!/\s$/.test(input.value.slice(0,input.selectionStart))?' ':'')+'@',input.selectionStart,input.selectionEnd,'end');input.dispatchEvent(new Event('input',{bubbles:true}));};codevizButton.onclick=()=>mentions.open('codebase');
  mentionButton.hidden=codevizButton.hidden=capabilities.context===false;void codevizReady.then(enabled=>{codevizButton.hidden=!enabled||capabilities.context===false;});
  $('.discussion-context').hidden=capabilities.context===false;
  $('[data-back]').hidden=capabilities.back===false;
  $('.discussion-header').hidden=capabilities.back===false&&capabilities.threads===false;
  const emptyHtml=()=>'<div class="discussion-empty"><h3>'+escape(emptyTitle)+'</h3><p>'+escape(emptyText)+'</p></div>';
  function status(s){$('.discussion-status').textContent=s;}
  async function safe(fn){try{await fn();}catch(e){status(e.message);if(thread)$('[data-send]').disabled=sendBlocked();else $('.discussion-model-bar select').innerHTML='<option>Model unavailable</option>';}}
  function paint(){
    if(!thread)return;
    $('.discussion-header strong').textContent=`${ownerLabel|| (owner.type==='node'?'Topic':'Artifact')}: ${label}`;
    $('.discussion-thread-title').textContent=thread.title;
    const messages=$('.discussion-messages'),nearBottom=messages.scrollHeight-messages.scrollTop-messages.clientHeight<100;
    const signature=thread.id+':'+(thread.study?.quote||'')+':'+JSON.stringify(thread.messages.map(m=>[m.id,m.text,m.delivery]));
    if(signature!==messageSignature){const expanded=new Set([...messages.querySelectorAll("[data-activity] details[open]")].map(el=>el.parentElement.dataset.activity));messageSignature=signature;messages.innerHTML=studyQuoteHtml(thread)+(thread.messages.map(m=>m.role==='tool'?`<div class="discussion-activity" data-activity="${escape(m.id)}">${toolActivityHtml(m.text)}</div>`:`<article class="discussion-message ${m.role==='user'?'user':'assistant'}"><small>${m.role==='user'?(m.delivery==='queued'?'You · Queued':m.delivery==='delivered'?'You · Delivered':'You'):escape(m.model==='codex-default'?'Codex (model not recorded)':m.model||'Assistant')}${m.effort?' · '+escape(m.effort)+' effort':''}</small><div>${(m.images||[]).map(src=>`<img class="discussion-image" src="${escape(src)}" alt="Attached image">`).join('')}${storedMessageHtml(m)}</div></article>`).join('')||emptyHtml());
    for(const el of messages.querySelectorAll("[data-activity] details"))el.open=expanded.has(el.parentElement.dataset.activity);renderDiagrams(messages);}
    if(nearBottom)messages.scrollTop=messages.scrollHeight;
    $('[data-contexts]').innerHTML=thread.contexts.map(c=>`<span class="discussion-chip">${escape(c.title)}</span>`).join('')||'<p>Ask me to bring in a node, artifact, or another conversation.</p>';
    const evidence=thread.run?.context;
    $('[data-evidence]').textContent=evidence?`Last run: ${evidence.relatedDiscussions.length} related discussions indexed, ${evidence.linkedArtifacts.length} linked artifacts indexed. ${[evidence.owner,...evidence.sources].map(s=>`${s.title}${s.missing?' (missing)':s.partial?' (partial)':''}`).join(' · ')}`:'Context is recorded when you send a message.';
    const busy=thread.run?.status==='running';$('[data-send]').disabled=sending||sendBlocked();
    const picker=$('.discussion-model-bar select');picker.disabled=busy||!models||thread.readOnly;if(models){picker.innerHTML=modelOptions(models,thread.model);$('[data-provider]').textContent=models.provider==='codex'?'Codex · ChatGPT sign-in':models.provider;}
    const effort=$('.discussion-effort');effort.disabled=busy||!models||thread.readOnly;
    if(models)effort.innerHTML=effortOptions(models,thread.model,thread.effort);
    status(busy?'Agent working… You can leave and return.':thread.run?.status==='error'||thread.run?.status==='interrupted'?thread.run.error:'');
    clearTimeout(timer);if(busy||thread.titleGeneration?.status==='pending'){const token=epoch;timer=setTimeout(()=>{if(token===epoch)safe(()=>refresh());},1500);}
  }
  window.addEventListener('focus',()=>{if(!root.hidden&&thread)safe(()=>refresh());});
  async function refresh(composer=false){const token=epoch,id=thread?.id;const loaded=await api();if(token!==epoch)return;data=loaded;if(id&&data.threads[id])thread=data.threads[id];if(composer){$('.discussion-composer textarea').value=thread?.composer||'';mentions.set(thread?.composerMentions||[]);}paint();}
  async function open(ref,title,threadId=null,host=externalHost||defaultHost){
    if(!root.hidden)document.dispatchEvent(new CustomEvent('atlas:discussion-close'));
    externalHost=host;epoch++;const token=epoch;clearTimeout(timer);owner={...ref};label=title||ref.id;
    if(externalHost)externalHost.append(root);else if(ref.type==='artifact'){const host=await new Promise((resolve,reject)=>document.dispatchEvent(new CustomEvent('atlas:artifact-chat-host',{detail:{id:ref.id,resolve,reject}})));if(token!==epoch)return;host.append(root);}else home.append(root);
    root.hidden=false;entry.hidden=true;updateManagerButton();
    document.dispatchEvent(new CustomEvent('atlas:discussion-visibility',{detail:{open:true,surface:externalHost?'workspace':ref.type}}));
    pendingImages=[];paintImages();mentions.set();thread=null;models=null;messageSignature='';$('.discussion-model-bar select').innerHTML='<option>Loading model…</option>';$('.discussion-model-bar select').disabled=true;$('[data-provider]').textContent='';$('.discussion-header strong').textContent=label;$('.discussion-thread-title').textContent='';$('.discussion-messages').innerHTML=emptyHtml();$('.discussion-composer textarea').value='';$('[data-send]').disabled=true;status('Opening conversation…');
    await safe(async()=>{const next=await api('/open',{owner,threadId});if(token!==epoch)return;thread=next;await refresh(true);if(token!==epoch)return;try{models=await api('/models');}catch{models=null;$('[data-provider]').textContent='Model information unavailable';}if(token===epoch){paint();$('.discussion-composer textarea').focus();document.dispatchEvent(new CustomEvent('atlas:discussion-shown',{detail:{owner:thread.owner,threadId:thread.id,surface:externalHost?'workspace':owner.type}}));}});
  }
  $('.discussion-model-bar select').onchange=e=>safe(async()=>{const id=thread.id,token=epoch,model=e.target.value;e.target.disabled=true;const updated=await api('/'+id,{model,effort:null},'PATCH');if(token===epoch){thread=updated;paint();}});
  document.addEventListener('atlas:discussion-default-host',e=>{defaultHost=e.detail?.host||null;});
  entry.onclick=()=>{if(selected)safe(()=>open({type:'node',id:selected.id},selected.title));};
  document.addEventListener('atlas:node-selected',e=>{selected=e.detail;entry.hidden=!selected?.id||!root.hidden;updateManagerButton();});
  document.addEventListener('atlas:node-details-request',()=>{if(!root.hidden&&!externalHost&&owner?.type==='node')document.dispatchEvent(new CustomEvent('atlas:discussion-close'));});
  document.addEventListener('atlas:discussion-open',e=>safe(()=>open(e.detail.owner,e.detail.title,e.detail.threadId,e.detail.host||null)));
  document.addEventListener('atlas:discussion-close',()=>{epoch++;clearTimeout(timer);root.hidden=true;home.append(root);externalHost=null;entry.hidden=!selected?.id;updateManagerButton();document.dispatchEvent(new CustomEvent('atlas:discussion-visibility',{detail:{open:false}}));});
  $('[data-back]').onclick=()=>{epoch++;clearTimeout(timer);root.hidden=true;home.append(root);externalHost=null;entry.hidden=!selected?.id;updateManagerButton();document.dispatchEvent(new CustomEvent('atlas:discussion-visibility',{detail:{open:false}}));if(owner.type==='artifact')document.dispatchEvent(new CustomEvent('atlas:artifact-return',{detail:{id:owner.id}}));};
  let managed=null;
  const manager=threadManager({api,onChoose:id=>open(managed.owner,managed.title,id,managed.host),onNew:async()=>{const created=await api('',{owner:managed.owner,title:'New discussion'});await open(managed.owner,managed.title,created.id,managed.host);},onDeleted:async()=>{if(!root.hidden&&key(owner)===key(managed.owner)){await open(managed.owner,managed.title);return thread?.id;}},onChanged:()=>{if(!root.hidden)safe(()=>refresh());}});
  function manage(ref,title,host=externalHost||defaultHost){managed={owner:{...ref},title,host};return manager.open(managed.owner,!root.hidden&&key(owner)===key(ref)?thread?.id:null);}
  document.addEventListener('atlas:discussion-manage',e=>{if(e.detail.owner)safe(()=>manage(e.detail.owner,e.detail.title,e.detail.host||null));});
  $('[data-threads]').onclick=()=>{if(owner)safe(()=>manage(owner,label));};
  if(manageButton)manageButton.onclick=()=>{if(!root.hidden&&owner?.type==='node')safe(()=>manage(owner,label));else if(selected)safe(()=>manage({type:'node',id:selected.id},selected.title));};
  updateManagerButton();
  $('.discussion-effort').onchange=e=>safe(async()=>{const id=thread.id,token=epoch,effort=e.target.value;e.target.disabled=true;const updated=await api('/'+id,{effort},'PATCH');if(token===epoch){thread=updated;paint();}});
  root.addEventListener('click',async e=>{const review=e.target.closest('[data-review-understanding]');if(review){document.dispatchEvent(new CustomEvent('atlas:understanding-review',{detail:{nodeId:review.dataset.reviewUnderstanding}}));return;}const copy=e.target.closest('[data-copy-code]');if(copy){try{await navigator.clipboard.writeText(copy.closest('.chat-code').querySelector('code').textContent);copy.textContent='Copied';}catch{copy.textContent='Select code to copy';}return;}const b=e.target.closest('[data-reference-type]');if(!b)return;safe(async()=>{const type=b.dataset.referenceType,id=b.dataset.referenceId;if(type==='artifact')document.dispatchEvent(new CustomEvent('atlas:artifact-open',{detail:{id}}));else if(type==='node')document.dispatchEvent(new CustomEvent('atlas:node-open',{detail:{id}}));else{const t=await api('/'+id);await open(t.owner,t.title,t.id);}});});
  function paintImages(){$('[data-images]').innerHTML=pendingImages.map((v,i)=>`<span><img class="discussion-image-preview" src="${escape(v.data)}" alt="${escape(v.name)}"><button type="button" data-remove-image="${i}" title="Remove image">×</button></span>`).join('');}
  async function attachImages(files){for(const file of files){if(pendingImages.length>=4)throw Error('Attach up to four images.');if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>4*1024*1024)throw Error('Use PNG, JPEG or WebP up to 4 MB each.');const token=epoch;const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});if(token!==epoch)return;pendingImages.push({data,name:file.name});paintImages();}}
  $('[data-attach]').onclick=()=>$('[data-image-files]').click();
  $('[data-image-files]').onchange=e=>safe(async()=>{await attachImages(e.target.files);e.target.value='';});
  $('[data-images]').onclick=e=>{const b=e.target.closest('[data-remove-image]');if(b){pendingImages.splice(Number(b.dataset.removeImage),1);paintImages();}};
  $('.discussion-composer').addEventListener('paste',e=>{if(e.clipboardData.files.length){e.preventDefault();e.stopPropagation();safe(()=>attachImages(e.clipboardData.files));}});
  $('.discussion-composer').addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();});
  $('.discussion-composer').addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();e.stopPropagation();safe(()=>attachImages(e.dataTransfer.files));}});
  function saveComposer(){const id=thread?.id,value=$('.discussion-composer textarea').value,refs=mentions.get();if(!id)return;saveQueue=saveQueue.catch(()=>{}).then(()=>api('/'+id,{composer:value,composerMentions:refs},'PATCH')).catch(e=>status(e.message));}
  $('.discussion-composer textarea').oninput=saveComposer;
  $('.discussion-composer textarea').onkeydown=e=>{if(mentions.keydown(e))return;if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(thread)$('.discussion-composer').requestSubmit();}};
  $('.discussion-composer').onsubmit=e=>{e.preventDefault();if(!thread||sending||sendBlocked())return;sending=true;safe(async()=>{try{const id=thread.id,token=epoch,value=$('.discussion-composer textarea').value,images=pendingImages.map(i=>i.data),refs=mentions.get();$('[data-send]').disabled=true;status('Sending…');await saveQueue;await api('/'+id+'/messages',{text:value,images,mentions:refs});document.dispatchEvent(new CustomEvent('atlas:discussion-activity',{detail:{threadId:id}}));if(token===epoch){pendingImages=[];paintImages();mentions.set();if($('.discussion-composer textarea').value===value)$('.discussion-composer textarea').value='';await refresh();}}finally{sending=false;if(thread)$('[data-send]').disabled=sendBlocked();}});};

}
const root=document.querySelector('#discussions'),entry=document.querySelector('#discuss-node');
if(root&&entry&&document.documentElement.dataset.readOnly!=='true')mountDiscussions({root,entry,manageButton:document.querySelector('#manage-node-conversations')});
