import {newTextArtifact,editText,writeIcon} from './writing.js';
import {integrations} from '../integration-settings.js';
import {renderMarkdown} from '../discussions/vendor/markdown.js';
import {openExcerpts,mountArtifactExcerpts} from './excerpts.js';
import {mountPodcastSupplements} from './podcast-supplements.js';
import {transcriptionJobs} from './transcription-jobs.js';
import {mountSupplements} from './supplements.js';
import {filterArtifacts,storeTimelineMarkup} from './timeline.js';
import {artifactFlags,bindArtifactFlags,displayEventDate,artifactDate,documentDetails} from './presentation.js';
import {mountArtifactUpload,captureUpload} from './upload.js';
import {showLinkSuggestions} from './suggestions.js';
import {artifactApi} from './api.js';
import {summaryView,summaryPending} from './summary.js';

const calibreIcon='<img class="artifact-calibre-icon" src="/artifacts/calibre-icon.png" alt="">';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const bytes=n=>n<1024?n+' B':n<1024**2?(n/1024).toFixed(1)+' KB':(n/1024**2).toFixed(1)+' MB';

// Own DOM, state, requests, and styles; no access to the graph's internal state.
export function mountArtifactStore({button,api=artifactApi}){
  const dialog=document.createElement('dialog');dialog.className='artifact-dialog';dialog.setAttribute('aria-labelledby','artifact-heading');
  dialog.innerHTML=`<div class="artifact-shell"><header class="artifact-header"><div><h2 id="artifact-heading">Artifact store</h2></div><button class="artifact-button" data-calibre data-edit-control hidden>${calibreIcon}Calibre</button><button class="artifact-button" data-excerpts>Excerpts</button><button class="artifact-button" data-action="add" data-edit-control>＋ Add artifact</button><button class="artifact-close" data-action="close" aria-label="Close artifact store">×</button></header><p class="artifact-status" role="status" aria-live="polite"></p><div class="artifact-body"><div class="artifact-browser"><div class="artifact-tools"><input type="search" class="artifact-search" placeholder="Search titles, tags, sources, or linked nodes…" aria-label="Search artifacts"><div class="artifact-filters"><select data-trash-filter data-edit-control aria-label="Artifact collection"><option value="active">Artifacts</option><option value="trash">Trash</option></select><select data-read-filter aria-label="Filter by read status"><option value="all">All</option><option value="unread">Unread</option><option value="read">Read</option></select><select data-star-filter aria-label="Filter by starred status"><option value="all">All stars</option><option value="starred">★ Starred</option></select><button class="artifact-button artifact-sort" data-sort-added aria-pressed="false" aria-label="Newest saved first" title="Newest saved first"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4v16m-3-3 3 3 3-3M11 5h10M11 10h7M11 15h4M11 20h1"/></svg></button><span class="artifact-count"></span></div></div><section class="artifact-list" aria-label="All artifacts"></section></div><section class="artifact-detail" aria-label="Artifact details"></section></div></div>`;
  document.body.append(dialog);
  let embedded=null,mountEpoch=0;
  const detailHome=dialog.querySelector('.artifact-body'),detail=dialog.querySelector('.artifact-detail');
  const $=s=>embedded?.host.querySelector(s)||dialog.querySelector(s);
  const isOpen=()=>dialog.open||!!embedded;
  function releaseDetail(){mountEpoch++;if(!embedded)return;previewToken++;detailHome.append(detail);embedded.status?.remove();embedded=null;}

  let artifacts=[],nodes=[],selected=null,selectedNode=null,saving=false,previewToken=0,nodesAvailable=true,suppressClose=false,disposeUpload=null,openingChat=false,detailScroll=0;
  let refreshTranscripts;
  const jobs=transcriptionJobs(api,async id=>{
    document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id}}));
    if(!isOpen())return;
    const epoch=mountEpoch;
    let updated;
    try{updated=await api.get(id);}catch{return;}
    if(!isOpen()||epoch!==mountEpoch)return;
    artifacts=artifacts.map(a=>a.id===id?updated:a);
    renderList();
    if(selected===id&&refreshTranscripts?.(updated)){
      paintSummary(updated);
      if(summaryPending(updated))watchSummary(id,previewToken);
    }
  });
  document.addEventListener('atlas:node-selected',e=>{selectedNode=e.detail?.id||null;});
  const nodeName=id=>nodes.find(n=>n.id===id)?.title||id;
  const nodeLabel=id=>{const n=nodes.find(n=>n.id===id);return n?.parent?nodeName(n.parent)+' › '+n.title:nodeName(id);};
  function status(message,error=false){const target=embedded?.status||$('.artifact-status');target.textContent=message;target.classList.toggle('error',error);}
  function renderList(){
    const sortButton=$('[data-sort-added]'),added=sortButton.getAttribute('aria-pressed')==='true';
    sortButton.title=added?'Added time · Switch to artifact time':'Artifact time · Switch to added time';sortButton.setAttribute('aria-label',sortButton.title);
    sortButton.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(added?'<circle cx="10" cy="12" r="7"/><path d="M10 8v4l3 2"/>':'<path d="M3 6h14v14H3ZM6 3v5m8-5v5M3 10h14"/>')+'<path d="M21 8v12m-2-2 2 2 2-2"/></svg>';
    const query=$('.artifact-search').value.trim().toLowerCase();
    const filtered=filterArtifacts(artifacts,{query,read:$('[data-read-filter]').value,starred:$('[data-star-filter]').value==='starred',nodeName});
    $('.artifact-count').textContent=`${filtered.length} / ${artifacts.length}`;
    $('.artifact-list').innerHTML=filtered.length?storeTimelineMarkup(filtered,selected,$('[data-sort-added]').getAttribute('aria-pressed')==='true'?'added':'event'):'<div class="artifact-empty"><h3>No artifacts to show</h3><p>Try changing your search or filters, or add an artifact.</p></div>';
    dialog.querySelectorAll('[data-artifact]').forEach(b=>b.onclick=()=>showArtifact(b.dataset.artifact));
  }
  function detachChat(){if(dialog.classList.contains('artifact-chat')){document.dispatchEvent(new CustomEvent('atlas:discussion-close'));dialog.classList.remove('artifact-chat');}}
  function emptyDetail(){detachChat();dialog.classList.remove('artifact-selected');disposeUpload?.();disposeUpload=null;dialog.classList.remove('artifact-adding');previewToken++;$('.artifact-detail').innerHTML='<div class="artifact-empty"><h3>Keep the source, connect the idea.</h3><p>Select an artifact to preview its local copy and edit its tags or node links.</p></div>';}
  function addForm(){
    if(saving)return;detachChat();selected=null;previewToken++;renderList();disposeUpload?.();dialog.classList.add('artifact-adding');
    disposeUpload=mountArtifactUpload({root:$('.artifact-detail'),onError:message=>status(message,true),onText:async()=>{
      const saved=await newTextArtifact(api);
      if(!saved)return;
      $('[data-trash-filter]').value='active';
      artifacts=[saved,...artifacts.filter(a=>a.id!==saved.id)];
      document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id:saved.id}}));
      status('Text saved.');await showArtifact(saved.id);
    },onCapture:async({mode,file,url,text})=>{
      if(saving)return;
      if(file?.size>256*1024*1024)return status('Choose a file of 256 MB or less.',true);
      setSaving(true);status(mode==='url'?'Saving the source…':'Saving your file…');
      try{
        const artifact=await captureUpload(api,{mode,file,url,text});
        artifacts=[artifact,...artifacts.filter(a=>a.id!==artifact.id)];selected=artifact.id;
        document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id:artifact.id}}));
        status('Saved. Generating title, summary, and suggested topics…');await showArtifact(artifact.id);if(!artifact.topicSuggestions)suggest(artifact);
      }catch(error){status(error.message||'Could not save the artifact.',true);if(error.duplicate&&confirm('This source is already saved. Open the saved artifact?'))await showArtifact(error.artifactId);}
      finally{setSaving(false);}
    }});
    $('.artifact-detail').scrollTop=0;
  }
  function suggest(item,initial=false){const root=$('.artifact-suggestions');if(root)showLinkSuggestions({root,api,item,nodeLabel,initial,trigger:$('[data-suggest]'),onApply:updated=>{artifacts=artifacts.map(a=>a.id===updated.id?updated:a);if(selected===updated.id)showArtifact(updated.id);renderList();document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id:updated.id}}));}});}
  function setSaving(value){saving=value;[...dialog.querySelectorAll('button,input,select,textarea'),...(embedded?.host.querySelectorAll('button,input,select,textarea')||[])].forEach(el=>{if(!el.matches('[data-action="close"]'))el.disabled=value;});}
  function paintSummary(item){
    const shownDate=artifactDate(item);
    $('.artifact-event-date').textContent=shownDate?`${shownDate.label}: ${displayEventDate(shownDate.value)}${shownDate.estimated?' (estimated)':''}`:'Event date: unknown';
    $('.artifact-document-metadata')?.remove();
    const sourceDetails=documentDetails(item);if(sourceDetails){const p=document.createElement('p');p.className='artifact-help artifact-document-metadata';p.textContent=sourceDetails;$('.artifact-event-date').after(p);}
    $('.artifact-event-date').title=[item.eventDate?.evidence,item.eventDate?.sourceUrl].filter(Boolean).join(' — ')||'No supported event date identified yet. Ask artifact chat to set one.';
    if(item.eventDate?.sourceUrl)try{const url=new URL(item.eventDate.sourceUrl);if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password){const link=document.createElement('a');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';link.textContent=' · Date source ↗';$('.artifact-event-date').append(link);}}catch{}
    $('.artifact-summary').innerHTML=summaryView(item);
    $('.artifact-summary [data-analyze]')?.addEventListener('click',async()=>{
      if(saving)return;setSaving(true);
      try{const updated=await api.analyze(item.id);artifacts=artifacts.map(a=>a.id===item.id?updated:a);await showArtifact(item.id);document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id:item.id}}));}
      catch(error){status(error.message,true);}finally{setSaving(false);}
    });
  }
  function watchSummary(id,token,attempt=0){
    if(attempt>=120)return;
    setTimeout(async()=>{
      if(!isOpen()||selected!==id||token!==previewToken)return;
      try{
        const updated=await api.get(id);
        if(!isOpen()||selected!==id||token!==previewToken)return;
        const old=artifacts.find(a=>a.id===id);artifacts=artifacts.map(a=>a.id===id?updated:a);if(old?.pdf?.status!==updated.pdf?.status){await showArtifact(id);return;}renderList();paintSummary(updated);
        $('.artifact-record h3').textContent=updated.title;

        if(summaryPending(updated))watchSummary(id,token,attempt+1);else status('Saved.');
      }catch{}
    },1500);
  }
  async function showArtifact(id){
    detachChat();dialog.classList.add('artifact-selected');
    const item=artifacts.find(a=>a.id===id);if(!item)return;
    disposeUpload?.();disposeUpload=null;dialog.classList.remove('artifact-adding');selected=id;renderList();const token=++previewToken;
    if(item.deletedAt){
      $('.artifact-detail').innerHTML=`<div class="artifact-record"><h3>${escape(item.title)}</h3><p>This artifact is in Trash. Its saved file and topic links are preserved.</p><button class="artifact-button" data-restore>Restore artifact</button></div>`;
      $('[data-restore]').onclick=async()=>{try{await api.restore(id);artifacts=artifacts.filter(a=>a.id!==id);selected=null;emptyDetail();renderList();document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id}}));document.dispatchEvent(new CustomEvent('atlas:artifact-store-shown'));status('Artifact restored.');}catch(error){status(error.message,true);}};return;
    }
    const source=item.source.originalUrl;
    $('.artifact-detail').innerHTML=`<button class="artifact-button artifact-back" data-list>← All artifacts</button><div class="artifact-chat-host" hidden></div><div class="artifact-record"><nav class="artifact-linked-nodes" aria-label="Linked topics">${item.nodeIds.map(id=>`<button class="artifact-button" data-topic="${escape(id)}">${escape(nodeLabel(id))}</button>`).join('')}</nav><span class="artifact-kind">${escape(item.kind)} · ${item.filesAvailable===false?'published text copy':'local copy'}${item.authoredByUser?' · My writing':''}</span><h3>${escape(item.title)}</h3><div class="artifact-info">${escape(item.filename)} · ${escape(item.mimeType)} · ${bytes(item.size)}<br>Captured ${escape(new Date(item.createdAt).toLocaleString())}${item.textEditedAt?'<br>Last edited '+escape(new Date(item.textEditedAt).toLocaleString()):''}</div>${source?`<p class="artifact-source">Original URL: <a href="${escape(source)}" target="_blank" rel="noopener noreferrer">${escape(source)}</a></p>`:''}<span class="artifact-file-actions"><a class="artifact-button" href="/study.html?artifact=${encodeURIComponent(item.id)}" target="_blank" rel="noopener" title="Open Study in a separate window" aria-label="Study artifact"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 5C8 3 5 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-3-1-7-1-10 1v16M15 8h4M15 12h4"/></svg></a>${artifactFlags(item)}${!item.eventDate?`<button class="artifact-button" data-estimate-date data-edit-control title="Estimate date from saved evidence" aria-label="Estimate date from saved evidence"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16m-8 3v4m-2-2h4"/></svg></button>`:''}${/^https?:\/\//i.test(source||'')&&!item.source.note?`<button class="artifact-button" data-refetch data-edit-control title="Refetch source and regenerate summary and date" aria-label="Refetch source and regenerate summary and date"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 7v5h-5M4 17v-5h5M5.5 7a7.5 7.5 0 0 1 12-2L20 8M4 16l2.5 3a7.5 7.5 0 0 0 12-2"/></svg></button>`:''}<button class="artifact-button artifact-remove" data-remove data-edit-control aria-label="Move artifact to Trash" title="Move to Trash"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button><button class="artifact-button artifact-suggest" data-suggest data-edit-control title="Suggest topics" aria-label="Suggest topics"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 4h7l9 9-7 7-9-9Z"/><circle cx="8" cy="8" r="1"/><path d="M18 2v6m-3-3h6"/></svg></button><button class="artifact-button artifact-discuss" data-discuss data-edit-control aria-label="Discuss artifact" title="Discuss artifact"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5 9.5 9.5 0 0 1-4-.9L3 21l1.7-5a8.5 8.5 0 1 1 15.8-4.5Z"/><path d="M8 10h8M8 14h5"/></svg></button>${item.filesAvailable===false?'':`<a class="artifact-button artifact-icon" href="${api.download(item.id)}" download title="Download saved original" aria-label="Download saved original"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg></a>`}${item.filesAvailable!==false&&(item.mimeType==='application/pdf'||item.pdf?.status==='ready')?`<a class="artifact-button" href="${item.pdf?.status==='ready'?api.pdf(item.id):api.content(item.id)}?viewer=1" target="_blank" rel="noopener noreferrer" title="Open PDF in new tab" aria-label="Open PDF in new tab"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M14 3h7v7m0-7L10 14M10 4H4v16h16v-6"/></svg></a>`: ''}${item.mimeType==='text/html'&&item.pdf?.status!=='ready'?`<button class="artifact-button" data-pdf data-edit-control title="${item.pdf?.status==='pending'?'Creating reading PDF…':'Create reading PDF'}" aria-label="Create reading PDF" ${item.pdf?.status==='pending'?'disabled':''}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 3h10l4 4v14H5Z M14 3v5h5M8 13h8M8 17h6"/></svg></button>`:''}</span><section class="artifact-suggestions" aria-label="Suggested node links" hidden></section><p class="artifact-event-date"></p><section class="artifact-summary" aria-label="Artifact summary"></section><div class="artifact-preview" aria-label="Local artifact preview"></div><details class="artifact-integrity"><summary>Preservation details</summary><p>Stable key: <code>${escape(item.id)}</code></p><p>SHA-256: <code>${escape(item.sha256)}</code></p>${item.source.finalUrl?`<p>Captured response URL: ${escape(item.source.finalUrl)}</p>`:''}<p>Original bytes are retained separately from editable metadata. This preview never fetches the source URL.</p></details></div>`;
    if(item.source.editableText&&item.filesAvailable!==false){
      const edit=document.createElement('button');
      edit.className='artifact-button artifact-edit-text';edit.dataset.editControl='';
      edit.innerHTML=writeIcon;edit.title=edit.ariaLabel='Edit text';
      edit.onclick=async()=>{
        const saved=await editText({item,load:async()=>(await api.preview(id)).text,save:value=>api.reviseText(item,value)});
        if(!saved)return;
        artifacts=artifacts.map(a=>a.id===id?saved:a);
        document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id}}));
        if(selected===id){
          const showing=showArtifact(id);
          if(!embedded)$('.artifact-list').scrollTop=0;
          await showing;status('Text updated.');
        }
      };
      $('.artifact-file-actions').prepend(edit);
    }
    if(!item.source.note&&item.inboxState!=='pending'&&(item.source.calibre||item.kind==='book'||['application/pdf','application/epub+zip'].includes(item.mimeType)||/\.(pdf|epub)$/i.test(item.filename))){
      const study=$('.artifact-file-actions a[href^="/study.html"]');
      void integrations.then(flags=>{
        if(!flags.calibre||!study?.isConnected)return;
        const control=document.createElement('button'),linked=!!item.source.calibre;
        control.className='artifact-button artifact-calibre';control.dataset.editControl='';
        control.title=control.ariaLabel=linked?'Manage linked Calibre book':'Link to Calibre';
        control.classList.toggle('is-linked',linked);
        control.innerHTML=calibreIcon;
        control.onclick=()=>showCalibre(item);study.after(control);
      });
    }
    detail.querySelectorAll('[data-topic]').forEach(b=>b.onclick=()=>{if(embedded){embedded.onTopic?.(b.dataset.topic);return;}detachChat();dialog.close();document.dispatchEvent(new CustomEvent('atlas:node-open',{detail:{id:b.dataset.topic}}));});
    if(window.atlasDesktop&&item.inboxState!=='pending'){
      const review=document.createElement('button');review.className='artifact-button artifact-icon artifact-review-later';review.dataset.editControl='';
      let added=false,revision=0;
      const paint=present=>{added=present;review.title=review.ariaLabel=present?'Already in Planning':'Review later';review.setAttribute('aria-pressed',String(present));review.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2${present?'M15 18l3 3 5-6':'M18 14v8m-4-4h8'}"/></svg>`;};
      paint(false);$('[data-discuss]').before(review);
      fetch('/api/planning/review-later?artifactId='+encodeURIComponent(item.id)).then(async response=>{if(!response.ok)return;const value=await response.json();if(!revision&&review.isConnected)paint(value.added===true);}).catch(()=>{});
      review.onclick=async()=>{if(added)return;revision++;review.disabled=true;try{const response=await fetch('/api/planning/review-later',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({artifactId:item.id})});const value=await response.json();if(!response.ok)throw Error(value.error||'Could not add review task.');paint(true);}catch(error){review.title=review.ariaLabel=error.message;alert(error.message);}finally{review.disabled=false;}};
    }
    if(window.atlasDesktop){const plan=document.createElement('button');plan.className='artifact-button artifact-plan';plan.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m7 9 1.5 1.5L11 7M13 9h4m-10 7 1.5 1.5L11 14M13 16h4"/></svg>';plan.title='Plan with this artifact';plan.setAttribute('aria-label',plan.title);$('[data-discuss]').before(plan);plan.onclick=()=>document.dispatchEvent(new CustomEvent('atlas:planning-open',{detail:{source:{type:'artifact',id:item.id,title:item.title}}}));}
    mountArtifactExcerpts({root:$('.artifact-file-actions'),item,getArtifactIds:async()=>(await api.list()).filter(a=>!a.deletedAt&&a.inboxState!=='pending').map(a=>a.id)});
    mountPodcastSupplements({root:$('.artifact-file-actions'),item,api,onSaved:async updated=>{artifacts=artifacts.map(a=>a.id===updated.id?updated:a);renderList();document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id:updated.id}}));if(selected===updated.id)await showArtifact(updated.id);}});
    $('[data-discuss]').onclick=()=>{if(embedded){embedded.onDiscuss?.();return;}document.dispatchEvent(new CustomEvent('atlas:discussion-open',{detail:{owner:{type:'artifact',id:item.id},title:item.title}}));};
    $('[data-list]').onclick=()=>{detachChat();selected=null;emptyDetail();document.dispatchEvent(new CustomEvent('atlas:artifact-store-shown'));};
    bindArtifactFlags($('.artifact-detail'),{api,getItem:id=>artifacts.find(a=>a.id===id),onUpdate:updated=>{artifacts=artifacts.map(a=>a.id===updated.id?updated:a);showArtifact(updated.id);},onError:message=>status(message,true)});
    $('[data-remove]').onclick=async()=>{if(!confirm('Move this artifact to Trash? You can restore it later.'))return;try{await api.remove(id);artifacts=artifacts.filter(a=>a.id!==id);selected=null;emptyDetail();renderList();document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id}}));document.dispatchEvent(new CustomEvent('atlas:artifact-store-shown'));status('Moved to Trash. Use the Trash filter to restore it.');}catch(error){status(error.message,true);}};
    $('[data-estimate-date]')?.addEventListener('click',async event=>{
      const control=event.currentTarget;control.disabled=true;control.setAttribute('aria-busy','true');status('Estimating date from saved evidence…');paintSummary({...item,processing:[...(item.processing||[]),'date']});watchSummary(id,token);
      try{const updated=await api.estimateDate(id);artifacts=artifacts.map(a=>a.id===id?updated:a);renderList();document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id}}));if(selected===id){await showArtifact(id);status(updated.eventDate?'Estimated date saved. Hover over the date to see its supporting evidence.':'No reliable date found. The date remains unknown; refetch may retrieve missing source metadata.');}}
      catch(error){if(selected===id)paintSummary(item);status(error.message,true);}finally{control.disabled=false;control.removeAttribute('aria-busy');}
    });
    const refresh=$('[data-refetch]');
    const plan=item.source.readingPlan;
    if(plan?.status&&plan.status!=='checked'&&$('.artifact-source')){
      const label=document.createElement('span');
      label.textContent=plan.status==='recovered'
        ?'Recovered '+plan.ids.length+' sections · '+plan.before.characters.toLocaleString()+' → '+plan.after.characters.toLocaleString()+' characters'
        :plan.status==='disabled'?'Automatic recovery off':plan.status==='unavailable'?'AI recovery unavailable · original extraction retained':'No additional sections confirmed';
      if(plan.remaining)label.textContent+=' · '+plan.remaining+' possible sections excluded';
      $('.artifact-source').append(' · ',label);
    }
    if(refresh&&item.filesAvailable!==false&&item.source.type==='url'&&item.mimeType==='text/html'&&!item.source.captureMethod&&item.size<=5*1024*1024){
      const repair=document.createElement('button');
      repair.type='button';repair.className='artifact-button';repair.dataset.editControl='';
      repair.ariaLabel='Repair capture';repair.title='Repair capture from saved HTML';
      repair.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M14 2H5v20h14v-8M14 2v6h6l-6-6M8 13h4m-4 4h3m3 1 6-7 2 2-6 7-3 1z"/></svg>';
      refresh.after(repair);
      repair.onclick=async()=>{
        if(!confirm('Repair capture from saved HTML? Atlas may send the title, short headings and layout counts to your configured AI provider. The original source and summary stay unchanged.'))return;
        repair.disabled=refresh.disabled=true;repair.setAttribute('aria-busy','true');
        status('Checking sections and rebuilding the reading PDF…');
        try{
          const updated=await api.repairCapture(id);
          artifacts=artifacts.map(a=>a.id===id?updated:a);renderList();
          document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id}}));
          if(selected===id){await showArtifact(id);status(updated.pdf.partial?'Reading PDF rebuilt. Some content may still be missing.':'Reading PDF rebuilt. Previous copy retained.');}
        }catch(error){if(selected===id)status(error.message,true);}
        finally{repair.disabled=refresh.disabled=false;repair.removeAttribute('aria-busy');}
      };
    }
    if(refresh&&['x-oembed','x-api'].includes(item.source.captureMethod)&&item.filesAvailable!==false){
      const {threadSize,threadExpected,commentCount}=item.source;
      const action=document.createElement('button');
      action.type='button';action.className='artifact-button artifact-x-thread';action.dataset.editControl='';
      action.ariaLabel=threadSize?'Refresh X thread':threadExpected?'Retry X thread':commentCount?'Refresh X replies':'Fetch X thread or replies';
      action.title=action.ariaLabel+(threadSize?' and fetch direct replies':'')+' · Earliest 50 direct replies available in the last 7 days · Uses X API credits';
      action.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path fill-rule="evenodd" d="M18.7 2h3.4l-7.5 8.6L23.4 22h-6.9l-5.4-7.1L4.9 22H1.5l8-9.2L1 2h7.1l4.9 6.5L18.7 2ZM17.3 20h1.9L7.1 3.9H5.05Z"/></svg>';
      action.onclick=()=>refreshSource(action,true);
      if(threadSize||commentCount)refresh.replaceWith(action);
      else refresh.after(action);
      const label=document.createElement('span');
      label.textContent=commentCount?(threadSize?threadSize+' posts and ':'Original post and ')+commentCount+(commentCount===1?' direct reply':' direct replies'):threadSize?threadSize+' posts saved together':
        threadExpected?'Saved 1 of '+threadExpected+' posts · Couldn’t verify the full thread':'One post saved';
      $('.artifact-source').append(' · ',label);
    }
    $('[data-refetch]')?.addEventListener('click',e=>refreshSource(e.currentTarget,!!item.source.threadSize));
    async function refreshSource(control,thread){
      const controls=[control,$('[data-refetch]'),$('.artifact-x-thread')].filter(Boolean);
      for(const button of controls)button.disabled=true;
      control.setAttribute('aria-busy','true');status(thread?'Checking X for a numbered thread or recent direct replies…':'Fetching latest source… Your saved copy is retained until capture succeeds.');
      try{const updated=await api.refetch(id,thread);artifacts=artifacts.map(a=>a.id===id?updated:a);renderList();document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id}}));if(selected===id){await showArtifact(id);status('Source updated. Regenerating summary and estimated date…');}}
      catch(error){if(selected===id)status(error.message,true);}finally{for(const button of controls)button.disabled=false;control.removeAttribute('aria-busy');}
    }
    $('[data-suggest]').onclick=()=>suggest(item);
    if(item.topicSuggestions&&!item.nodeIds.length)suggest(item,true);
    if(item.inboxState==='pending')for(const selector of ['[data-remove]','[data-discuss]']){const control=$(selector);if(control)control.hidden=true;}
    $('[data-pdf]')?.addEventListener('click',async()=>{try{const updated=await api.createPdf(item.id);artifacts=artifacts.map(a=>a.id===item.id?updated:a);await showArtifact(item.id);}catch(error){status(error.message,true);}});
    paintSummary(item);
    if(summaryPending(item))watchSummary(id,token);
    const preview=$('.artifact-preview');
    if(item.source.editableText)preview.classList.add('atlas-prose','artifact-writing-preview');
    if(item.source?.codeviz_url){const open=document.createElement('button');open.className='artifact-button';open.textContent='Open in Codeviz';open.onclick=async()=>{open.disabled=true;try{await api.openCodeviz(item.id); }catch(error){status(error.message);}finally{open.disabled=false;}};preview.before(open);}
    if(item.filesAvailable===false){preview.textContent='Loading saved text…';api.preview(id).then(data=>{if(token!==previewToken)return;preview.innerHTML='<p class="artifact-help"></p><pre></pre>';preview.querySelector('p').textContent=(data.notice||'Text-only published copy.')+(data.limited?' This is a partial text excerpt.':'');if(item.mimeType==='text/markdown')preview.innerHTML=renderMarkdown(data.text);else preview.querySelector('pre').textContent=data.text;}).catch(error=>{if(token===previewToken)preview.textContent=error.message;});}
    else if(item.pdf?.status==='ready'){const incomplete=item.pdf.partial||item.pdf.missingImages||item.pdf.unsupportedEmbeds||item.pdf.missingStylesheets;preview.innerHTML=`<p class="artifact-help">${item.pdf.method==='publisher-original'?'Original publisher PDF saved locally.':item.pdf.method==='arxiv-original'?'Original arXiv PDF saved locally.':'Saved reading PDF · article layout reformatted · '+item.pdf.images+' images embedded.'}${incomplete?' Some sections, images or interactive content may be missing.':''}${item.source.readingPlan?.needsBrowser?' For live diagrams or videos, open the original page. To save the loaded view, use Save to Atlas in Chrome.':''}</p><iframe src="${api.pdf(id)}#navpanes=0" title="Saved reading PDF"></iframe>`;}
    else if(/^image\/(png|jpeg|gif|webp|avif|svg\+xml)$/.test(item.mimeType))preview.innerHTML=`<img src="${api.content(id)}" alt="${escape(item.title)}">`;
    else if(item.mimeType==='application/pdf'){
      const frame=document.createElement('iframe'),url=api.content(id);
      const pages=item.summaryGeneration?.totalPages;
      const longPdf=pages>=100||(!pages&&item.size>=5*1024*1024);
      frame.src=longPdf&&/^\/api\/artifacts\/[a-f0-9-]{36}\/content$/.test(url)?'/artifacts/book.html?id='+encodeURIComponent(id):url+'#navpanes=0';
      frame.title='Saved PDF: '+item.title;
      preview.replaceChildren(frame);
    }
    else if(item.mimeType.startsWith('video/')&&['video/mp4','video/webm'].includes(item.mimeType))preview.innerHTML=`<video controls preload="metadata" src="${api.content(id)}"></video>`;
    else if(['audio/mpeg','audio/mp4','audio/wav','audio/ogg','audio/webm'].includes(item.mimeType))preview.innerHTML=`<audio controls preload="metadata" src="${api.content(id)}"></audio>`;
    else if(item.mimeType==='application/epub+zip')preview.innerHTML='<p class="artifact-help">Open Study to read this EPUB by chapter, highlight passages and add notes.</p>';
    else if((/^(text\/|application\/(json|xml|javascript))/.test(item.mimeType)&&item.size<=2*1024*1024)||(/\.(docx?|rtf)$/i.test(item.filename)&&item.size<=20*1024*1024)){
      preview.innerHTML='<p class="artifact-help">Loading local preview…</p>';
      api.preview(id).then(data=>{if(token!==previewToken)return;preview.innerHTML=(data.limited?'<p class="artifact-help">Text extracted from saved HTML. Scripts, embedded assets, and original formatting are excluded from this preview.</p>':'')+'<pre></pre>';if(item.mimeType==='text/markdown')preview.innerHTML=renderMarkdown(data.text);else preview.querySelector('pre').textContent=data.text;}).catch(error=>{if(token===previewToken)preview.textContent=error.message;});
    }else preview.innerHTML='<p class="artifact-help">This file is preserved. Download the saved original to view it in an appropriate application.</p>';
    if(item.pdf?.status==='pending'||item.pdf?.status==='error'){const note=document.createElement('p');note.className='artifact-help';note.textContent=item.pdf.status==='pending'?'Creating a local PDF with article images…':'PDF capture failed: '+item.pdf.reason;preview.prepend(note);}
    refreshTranscripts=mountSupplements({after:preview,item,api,jobs,onSaved:async updated=>{artifacts=artifacts.map(a=>a.id===id?updated:a);document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id}}));if(selected===id)await showArtifact(id);}});
    $('.artifact-detail').scrollTop=0;if(isOpen()&&!openingChat)document.dispatchEvent(new CustomEvent('atlas:artifact-shown',{detail:{id:item.id,title:item.title}}));
  }
  button.onclick=async()=>{const loadVersion=++mountEpoch;
    if(!isOpen())dialog.showModal();if(!selected)document.dispatchEvent(new CustomEvent('atlas:artifact-store-shown'));status('Loading local artifacts…');setSaving(true);
    try{
      const [saved,graph]=await Promise.allSettled([$('[data-trash-filter]').value==='trash'?api.trash():api.list(),api.nodes()]);
      if(loadVersion!==mountEpoch)return;
      if(saved.status==='rejected')throw saved.reason;
      artifacts=saved.value;if(embedded&&selected&&!artifacts.some(a=>a.id===selected)){const pending=await api.get(selected);if(loadVersion!==mountEpoch)return;artifacts.push(pending);}
      nodesAvailable=graph.status==='fulfilled';nodes=nodesAvailable?graph.value:[];
      status(nodesAvailable?'':'Artifacts loaded. Graph node choices are temporarily unavailable; existing links are preserved.');
      renderList();if(selected&&artifacts.some(a=>a.id===selected))await showArtifact(selected);else emptyDetail();
    }catch(error){status(error.message||'Unable to load the artifact store.',true);}
    finally{setSaving(false);}
  };
  $('[data-sort-added]').onclick=()=>{const b=$('[data-sort-added]');b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));renderList();};
  const calibreButton=$('[data-calibre]');
  void integrations.then(flags=>{calibreButton.hidden=!flags.calibre;});
  calibreButton.onclick=()=>showCalibre();
  async function showCalibre(artifact){
    try{
      const {openCalibre}=await import('./calibre.js');
      openCalibre({artifact,artifacts:artifact?[]:artifacts,nodes:artifact?[]:nodes,onLinked:async id=>{
        if(!isOpen()||artifact&&artifact.id!==selected){document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id}}));return;}
        selected=id;$('[data-trash-filter]').value='active';await button.onclick();
        document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id}}));
      }});
    }catch(error){status(error.message,true);}
  };
  $('[data-excerpts]').onclick=async()=>{try{await openExcerpts({artifactIds:(await api.list()).filter(a=>!a.deletedAt).map(a=>a.id)});}catch(error){status(error.message,true);}};
  $('[data-action="close"]').onclick=()=>dialog.close();$('[data-action="add"]').onclick=()=>{status('');addForm();};$('.artifact-search').oninput=renderList;$('[data-read-filter]').onchange=renderList;$('[data-star-filter]').onchange=renderList;$('[data-trash-filter]').onchange=()=>{selected=null;button.onclick();};
  dialog.addEventListener('close',()=>{detachChat();document.dispatchEvent(new CustomEvent('atlas:artifact-closed',{detail:{navigation:!suppressClose}}));suppressClose=false;previewToken++;dialog.querySelectorAll('audio,video').forEach(el=>el.pause());button.focus({preventScroll:true});});
  document.addEventListener('atlas:discussion-visibility',e=>{if(!e.detail.open){dialog.classList.remove('artifact-chat');const host=$('.artifact-chat-host');if(host)host.hidden=true;}});
  document.addEventListener('atlas:artifact-chat-host',async e=>{releaseDetail();openingChat=true;try{if(selected!==e.detail.id||!isOpen()||!$('.artifact-chat-host')){selected=e.detail.id;await button.onclick();}const host=$('.artifact-chat-host');if(!host)throw Error('Artifact unavailable.');if(!dialog.classList.contains('artifact-chat'))detailScroll=$('.artifact-detail').scrollTop;dialog.classList.add('artifact-chat');host.hidden=false;e.detail.resolve(host);}catch(error){e.detail.reject(error);}finally{openingChat=false;}});
  document.addEventListener('atlas:artifact-return',async e=>{
    const id=e.detail?.id;if(!isOpen()||selected!==id||!$('.artifact-record'))return;
    $('.artifact-detail').scrollTop=detailScroll;
    const previous=artifacts.find(a=>a.id===id);
    try{const updated=await api.get(id);if(selected!==id||!isOpen()||dialog.classList.contains('artifact-chat'))return;
      if(JSON.stringify(previous)!==JSON.stringify(updated)){artifacts=artifacts.map(a=>a.id===id?updated:a);await showArtifact(id);$('.artifact-detail').scrollTop=detailScroll;}
    }catch(error){status(error.message,true);}
  });
  document.addEventListener('atlas:artifact-detail-mount',async e=>{
    releaseDetail();embedded=e.detail;embedded.status=document.createElement('p');embedded.status.className='artifact-status';embedded.status.setAttribute('role','status');embedded.host.append(embedded.status,detail);$('[data-trash-filter]').value='active';selected=e.detail.id;
    await button.onclick();e.detail.resolve?.();
  });
  document.addEventListener('atlas:inbox-kept',({detail:{id}})=>{
    if(embedded&&selected===id&&!dialog.classList.contains('artifact-chat')){status('');void button.onclick();}
  });
  document.addEventListener('atlas:artifact-detail-release',releaseDetail);
  return {close:()=>{if(dialog.open){suppressClose=true;dialog.close();}else suppressClose=false;},open:()=>{releaseDetail();selected=null;button.click();},openArtifact:id=>{releaseDetail();$('[data-trash-filter]').value='active';selected=id;button.click();}};
}

const button=document.querySelector('#artifact-store-button');
if(button){const store=mountArtifactStore({button});document.addEventListener('atlas:artifact-open',event=>store.openArtifact(event.detail?.id));document.addEventListener('atlas:artifact-close',()=>store.close());document.addEventListener('atlas:artifact-store-open',()=>store.open());}
