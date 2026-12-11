// Keep refresh available even when a newer Study module cannot load yet.
async function setupDeveloperRefresh(){
 const api=window.atlasDesktop,button=document.querySelector('#dev-refresh');
 if(!api?.developerStatus||!api.refresh)return;
 const status=await api.developerStatus();if(!status.enabled)return;
 button.hidden=false;button.title='Refresh app — reload UI and backend'+(status.sourceRoot?'\n'+status.sourceRoot:'');
 button.onclick=async()=>{
  button.disabled=true;button.setAttribute('aria-busy','true');
  try{const latest=await api.developerStatus();if(!latest.enabled){button.hidden=true;return;}if(latest.shellAction==='restart'&&api.requestRestart)await api.requestRestart();else await api.refresh();}
  catch(error){const status=document.querySelector('#status');status.hidden=false;status.textContent=error.message||'Could not refresh Atlas.';}
  finally{button.disabled=false;button.removeAttribute('aria-busy');}
 };
}
void setupDeveloperRefresh().catch(()=>{});
// Catch module-load failures too: a development backend may still serve the old asset map.
async function startStudy(){
const [{sourceSelection},{mountPdfReader,normalizePdfZoom,isPdfPageUrl},{readingSections,sectionTree,textMatches},{transcriptTurns},{preferences,preferencesReady},{storedMessageHtml},{readingImages,passageImages}]=await Promise.all([
 import('./selection.js'),import('./pdf-reader.js'),import('./outline.js'),import('./transcript.js'),import('../portable-state.js'),import('../discussions/message-view.js'),import('./source-images.js')
]);
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const params=new URLSearchParams(location.search),id=params.get('artifact'),sourceKey=params.get('source')||'';let pdfMode=false,pdfReader=null,pdfZoom=1;let showThreads=false,pendingJump=null;let study=null,current=null,selection=null,plain=false,lastRender='',busy=false,pendingImages=[],granularity='overview',searchResults=[],searchIndex=-1;
async function api(action='',input){const response=await fetch('/api/studies/'+encodeURIComponent(id)+(action?'/'+action:'')+(sourceKey?'?source='+encodeURIComponent(sourceKey):''),{signal:AbortSignal.timeout(30000),...(input===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})});const value=await response.json();if(!response.ok)throw Error(value.error||'Study request failed');return value;}
function notice(message){$('#status').textContent=message;}
async function safe(fn){try{await fn();}catch(e){notice(e.message);if(!study){$('#preparing-title').textContent='Could not open Study';$('#preparing-message').textContent=e.message;$('.study-spinner').hidden=true;}}}
const rich=storedMessageHtml;
function sourceMarkup(block){
 const spans=study.annotations.filter(a=>a.highlighted===true&&a.end>a.start&&a.start<block.end&&a.end>block.start),cuts=[...new Set([block.start,block.end,...(block.speakerEnd?[block.speakerEnd]:[]),...spans.flatMap(a=>[Math.max(block.start,a.start),Math.min(block.end,a.end)])])].sort((a,b)=>a-b);
 let label='',body='';cuts.slice(0,-1).forEach((start,i)=>{const end=cuts[i+1],a=spans.find(a=>a.start<=start&&a.end>=end),value=esc(study.source.text.slice(start,end));const marked=a?`<mark data-annotation="${a.id}" title="Open annotation">${value}</mark>`:value;if(block.speakerEnd&&end<=block.speakerEnd)label+=marked;else body+=marked;});return (label?`<span class="speaker-label">${label}</span>`:'')+body;
}
function pdfPagesMarkup(ranges){
 const pages=(study.source.pdfPages||[]).filter(p=>Number.isInteger(p.page)&&p.page>0&&isPdfPageUrl(p.url)&&ranges.some(r=>p.start>=study.blocks[r.start].start&&p.start<study.blocks[r.end].end));
 return pages.map(p=>`<figure class="source-pdf-page"><figcaption>Original PDF · page ${p.page}</figcaption><img loading="lazy" decoding="async" src="${esc(p.url)}" alt="Original PDF page ${p.page}, including figures and original formatting"><p class="pdf-page-error" hidden>Page image unavailable. Open the saved PDF to read this page.</p></figure>`).join('');
}
function draw(){if(!study)return;document.title=study.title+' — Study';$('h1').textContent=study.title;
 const working=study.structure.status==='running',failed=study.structure.status==='error',waiting=!pdfMode&&study.structure.status!=='ready';
 $('#pdf-zoom').hidden=!pdfMode;drawPdfZoom();$('#reader-mode').hidden=!study.source.pdfPages?.length;$('#mode-pdf').setAttribute('aria-pressed',String(pdfMode));$('#mode-structured').setAttribute('aria-pressed',String(!pdfMode));$('.layout').classList.toggle('pdf-mode',pdfMode);for(const name of ['organize','regroup','expand','plain'])$('#'+name).hidden=pdfMode;$('.outline-controls').hidden=pdfMode;
 $('#preparing').hidden=!waiting;$('.layout').hidden=waiting;$('header nav').hidden=waiting;$('#status').hidden=waiting;$('.study-spinner').hidden=failed;$('#retry-organize').hidden=!failed;$('#preparing-title').textContent=failed?'Could not organize this source':'Organizing your reading outline…';$('#preparing-message').textContent=failed?study.structure.error:'Preparing topics and short summaries. This only runs when you first open Study, or explicitly reorganize it.';$('#regroup').hidden=pdfMode||study.structure.method==='creator-chapters';$('#organize').disabled=working;$('#organize').setAttribute('aria-busy',String(working));
 notice(study.structure.error?study.structure.error:working?`Organizing topics · ${study.structure.completed||0} / ${study.blocks.length} passages. Original content remains readable.`:(study.source.partial?'Partial extraction — some original content could not be extracted. ':'')+(study.structure.method==='creator-chapters'?'Creator chapters · ':'Saved source snapshot · ')+new Date(study.createdAt).toLocaleDateString()+' · '+study.source.text.length.toLocaleString()+' characters.');
 if(pdfMode){
 if(!pdfReader){$('#outline-links').innerHTML=study.source.pdfPages.map(p=>`<a href="#pdf-page-${p.page}">Page ${p.page}</a>`).join('');pdfReader=mountPdfReader({host:$('#reader'),pages:study.source.pdfPages,source:study.source.text,markup:sourceMarkup,zoom:pdfZoom,onLoaded:()=>{updateSearch(false);if(pendingJump)revealAnnotation(pendingJump);}});}else pdfReader.update();panel();return;
 }
 if(pdfReader){pdfReader.destroy();pdfReader=null;lastRender='';}
 const signature=JSON.stringify([study.sections,study.annotations.map(a=>[a.id,a.highlighted,a.insertions]),plain,granularity,study.source.images,study.imageLayout]);if(signature!==lastRender){lastRender=signature;const scroll=$('#reader').scrollTop,open=new Set([...document.querySelectorAll('#reader details[open]')].map(d=>d.id)),initial=!$('#reader').children.length;
 const sections=plain?[{title:'Original content',ranges:[{start:0,end:study.blocks.length-1}]}]:readingSections(study.source.pdfPages?.length?study.sections.map(s=>({...s,omitted:false})):study.sections,'detailed');
 const tree=sectionTree(sections,!plain);
 const outlineLink=(index,child=false)=>`<a href="#section-${index}" class="${child?'outline-child':''}" title="${esc(sections[index].title)}">${esc(sections[index].title)}</a>`;
 $('#outline-links').innerHTML=tree.map(item=>item.children?`<div class="outline-group"><a href="#${item.id}" class="outline-parent">${esc(item.title)}</a>${granularity==='detailed'?item.children.map(child=>outlineLink(child.index,true)).join(''):''}</div>`:outlineLink(item.index)).join('');
 $('#granularity').value=granularity==='overview'?'0':'1';$('#granularity').disabled=plain;
 $('#granularity-value').textContent=granularity==='overview'?'Broad topics':'Detailed sections';

 const sourceImages=readingImages(study.source,study.imageLayout),usedImages=new Set();
 const imageMarkup=image=>`<figure class="source-image" ${image.method==='contextual'?'title="Image placement matched to this passage by AI"':''}><img loading="lazy" src="${esc(image.url)}" alt="${esc(image.alt||'Source image')}">${image.alt?`<figcaption>${esc(image.alt)}</figcaption>`:''}</figure>`;
 const rendered=sections.map((s,i)=>`<details id="section-${i}" ${plain||open.has('section-'+i)?'open':''}><summary>${esc(s.title)}<small>${esc(s.summary||'')}</small></summary>${s.ranges.flatMap(range=>{
  const start=study.blocks[range.start].start,end=study.blocks[range.end].end;
  return (plain?[{start,end,text:study.source.text.slice(start,end)}]:transcriptTurns(study.source.text.slice(start,end),start,{namedSpeakers:!study.source.basis||study.source.basis==='transcript'})).flatMap(b=>passageImages(b,sourceImages));
 }).map(b=>{
  if(b.image){usedImages.add(b.image.url);return imageMarkup(b.image);}
  const annotations=study.annotations.filter(a=>(a.highlighted||a.messages.length||a.run||a.insertions.length)&&(a.end>b.start&&a.end<=b.end||a.end===0&&b.start===0));
  return `<div class="passage ${b.speaker?'speaker-turn':''}"><div class="source-block" data-block="b${b.start}" data-start="${b.start}">${plain?esc(b.text):sourceMarkup(b)}</div>${!plain?annotations.map(a=>`<button class="annotation-link" data-annotation="${a.id}" title="Open annotation">▤ ${a.highlighted?'Excerpt':a.messages.length?'Conversation':'Note'}</button>${a.insertions.map(v=>`<section class="added"><div class="added-label"><span>${v.kind==='note'?'Your note':'Added context · AI'}</span><button data-remove="${v.id}" data-owner="${a.id}" title="Remove added context">×</button></div>${rich(v)}</section>`).join('')}`).join(''):''}</div>`;
 }).join('')}${pdfPagesMarkup(s.ranges)}${!plain?`<div class="section-note"><button data-insert="${study.blocks[s.ranges.at(-1).end].end}" title="Add a note to this section" aria-label="Add note to ${esc(s.title)}">+ <span>Add note</span></button></div>`:''}</details>`);
 const cover=sourceImages.filter(image=>image.placement==='cover').map(imageMarkup).join(''),gallery=sourceImages.filter(image=>image.placement!=='cover'&&!usedImages.has(image.url));
 const imageStatus=study.imageLayout?.status==='running'?'<p role="status">Placing images…</p>':study.imageLayout?.status==='error'?`<p role="status">${esc(study.imageLayout.error)}</p><button data-place-images>Retry image placement</button>`:'';
 $('#reader').innerHTML=cover+tree.map(item=>item.children?`<details class="topic-group" id="${item.id}" ${open.has(item.id)?'open':''}><summary>${esc(item.title)}<small>${esc(item.summary)}</small></summary>${item.children.map(child=>rendered[child.index]).join('')}</details>`:rendered[item.index]).join('')+(gallery.length?'<section class="source-images"><h2>Other images</h2>'+imageStatus+gallery.map(imageMarkup).join('')+'</section>':'');$('#reader').scrollTop=scroll;
 $('#reader [data-place-images]')?.addEventListener('click',()=>safe(()=>mutate('place-images',{})));
 }
 $('#reader').querySelectorAll('.source-pdf-page img').forEach(img=>{img.onerror=()=>{img.hidden=true;img.nextElementSibling.hidden=false;};});
 updateSearch(false);panel();queueSectionTracking();}
function annotationRow(a){
 const discussion=!!(a.threadId||a.messages.length||a.run),note=a.insertions.find(v=>v.kind==='note');
 const kind=discussion?'discussion':'note',label=discussion?(note?'Discussion with note':'Discussion'):'Note';
 const title=discussion?(a.title||a.messages.find(m=>m.role==='user')?.text||a.quote||'Discussion'):(note?.text||a.insertions[0]?.text||a.quote||'Note');
 const icon=path=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
 const noteIcon=icon('<path d="M14 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9Z"/><path d="M14 3v7h7M7 14h10M7 17h6"/>');
 const chatIcon=icon('<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/><path d="M8 9h8M8 13h5"/>');
 return `<button class="annotation-row annotation-${kind}" data-annotation="${a.id}" title="${label}" aria-label="${esc(label+': '+title)}" aria-busy="${a.run?.status==='running'}"><span class="annotation-kind">${discussion?chatIcon:noteIcon}</span><span class="annotation-title">${esc(title.slice(0,100))}</span>${discussion&&note?`<span class="annotation-note-mark" title="Contains a note">${noteIcon}</span>`:''}${a.run?.status==='running'?'<span class="study-spinner thread-spinner" role="status" aria-label="Working"></span>':''}</button>`;
}
function panel(){$('#hint').textContent=pdfMode?'Select text to highlight, add a note, or ask AI.':'Select text to highlight, add a note, or ask AI.';$('#note').textContent=pdfMode?'Save note':'Insert note';$('#generate').hidden=pdfMode;const a=study.annotations.find(a=>a.id===current);if(a)showThreads=false;$('#close-panel').hidden=showThreads||(!a&&!study.annotations.length);$('#new-discussion').hidden=!showThreads;$('.panel-heading h2').textContent=showThreads?'Notes & discussions':'Discussion';$('#composer').hidden=showThreads;$('#hint').hidden=!!a||showThreads;$('#anchor').textContent=a?.quote||'';$('#unhighlight').hidden=!a?.highlighted||showThreads;$('#threads').innerHTML=showThreads?study.annotations.filter(v=>v.messages.length||v.run||v.insertions.length).map(annotationRow).join(''):'';
 const markup=a?(pdfMode?a.insertions.map(v=>`<div class="message user"><small>Saved note</small>${rich(v)}</div>`).join(''):'')+a.messages.filter(m=>m.role!=='tool').map(m=>`<div class="message ${m.role}"><small>${m.role==='user'?(m.delivery==='queued'?'You · Queued':m.delivery==='delivered'?'You · Delivered':'You'):esc(m.model||'AI')}</small>${(m.images||[]).map(src=>`<img class="message-image" src="${esc(src)}" alt="Attached image">`).join('')}${rich(m)}</div>`).join('')+(a.run?.status==='running'?'<p class="loading" role="status">Working… You can keep reading.</p>':a.run?.status==='error'?`<p role="alert">${esc(a.run.error)}</p>`:''):'';
 if($('#messages').innerHTML!==markup)$('#messages').innerHTML=markup;$('#ask').disabled=busy;$('#generate').disabled=busy||a?.run?.status==='running';}
async function mutate(action,input){const value=await api(action,input);study=value.study;draw();return study;}
async function ensureAnchor(highlighted=false){if(current)return current;const start=selection?.start??0,end=selection?.end??start;const previous=new Set(study.annotations.map(a=>a.id));await mutate('annotations',{start,end,highlighted});current=study.annotations.find(a=>!previous.has(a.id)).id;selection=null;panel();return current;}
function updateSearch(jump=true){
 const query=$('#study-search').value,previous=searchResults[searchIndex]?.offset;searchResults=[];
 for(const block of document.querySelectorAll('#reader .source-block')){
  const nodes=[];const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);let node,length=0;
  while(node=walker.nextNode()){nodes.push({node,start:length,end:length+node.length});length+=node.length;}
  for(const match of textMatches(block.textContent,query)){
   const first=nodes.find(n=>n.end>match.start),last=nodes.find(n=>n.end>=match.end);if(!first||!last)continue;
   const range=document.createRange();range.setStart(first.node,match.start-first.start);range.setEnd(last.node,match.end-last.start);
   searchResults.push({range,block,offset:Number(block.dataset.start)+match.start});
  }
 }
 searchIndex=searchResults.length?Math.max(0,searchResults.findIndex(r=>r.offset===previous)):-1;
 CSS.highlights.set('study-search',new Highlight(...searchResults.map(r=>r.range)));
 showSearchMatch(jump);
}
function showSearchMatch(jump){
 const result=searchResults[searchIndex];CSS.highlights.set('study-search-current',new Highlight(...(result?[result.range]:[])));
 $('#search-count').textContent=$('#study-search').value.trim()?(result?`${searchIndex+1} / ${searchResults.length}`:'No matches'):'';
 $('#search-prev').disabled=$('#search-next').disabled=!result;
 if(result&&jump){let parent=result.block.parentElement;while(parent){if(parent.tagName==='DETAILS')parent.open=true;parent=parent.parentElement;}
 const reader=$('#reader');reader.scrollBy({top:result.range.getBoundingClientRect().top-reader.getBoundingClientRect().top-70,behavior:'auto'});}
}
function stepSearch(direction){if(!searchResults.length)return;searchIndex=(searchIndex+direction+searchResults.length)%searchResults.length;showSearchMatch(true);}
$('#study-search').oninput=()=>{searchIndex=-1;updateSearch();};
$('#study-search').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();stepSearch(e.shiftKey?-1:1);}if(e.key==='Escape'){$('#study-search').value='';updateSearch(false);$('#study-search').blur();}};
$('#search-prev').onclick=()=>stepSearch(-1);$('#search-next').onclick=()=>stepSearch(1);
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'){e.preventDefault();$('#study-search').focus();$('#study-search').select();}});
function showSelection(){const value=sourceSelection($('#reader'),getSelection());if(!value){$('#selection-bar').hidden=true;return;}$('#highlight-menu').hidden=true;selection={start:value.start,end:value.end};const box=value.rect;$('#selection-bar').hidden=false;$('#selection-bar').style.left=Math.max(8,Math.min(innerWidth-180,box.left))+'px';$('#selection-bar').style.top=Math.max(8,Math.min(innerHeight-50,box.top-42))+'px';}
let selectionFrame;function scheduleSelection(){cancelAnimationFrame(selectionFrame);selectionFrame=requestAnimationFrame(showSelection);}
document.addEventListener('mouseup',scheduleSelection);
document.addEventListener('selectionchange',scheduleSelection);
$('#reader').addEventListener('mouseup',showSelection);
$('#selection-bar').addEventListener('pointerdown',e=>e.preventDefault());
function showHighlightMenu(element){const box=element.getBoundingClientRect(),menu=$('#highlight-menu');menu.hidden=false;menu.style.left=Math.max(8,Math.min(innerWidth-180,box.left))+'px';menu.style.top=Math.max(8,Math.min(innerHeight-50,box.top-42))+'px';$('#selection-bar').hidden=true;}
async function removeHighlight(){if(!current)return;const button=$('#remove-highlight');button.disabled=$('#unhighlight').disabled=true;try{await mutate('unhighlight',{annotationId:current});$('#highlight-menu').hidden=true;}finally{button.disabled=$('#unhighlight').disabled=false;}}
$('#remove-highlight').onclick=$('#unhighlight').onclick=()=>safe(removeHighlight);
$('#highlight-menu').addEventListener('pointerdown',e=>e.preventDefault());
$('#reader').addEventListener('scroll',()=>{$('#highlight-menu').hidden=true;});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#highlight-menu').hidden=true;});
$('#highlight').onclick=()=>safe(async()=>{if(!selection||selection.end<=selection.start)return;const {start,end}=selection,previous=new Set(study.annotations.map(a=>a.id));await mutate('annotations',{start,end,highlighted:true});current=study.annotations.find(a=>!previous.has(a.id)).id;selection=null;getSelection()?.removeAllRanges();$('#selection-bar').hidden=true;panel();const mark=$('#reader mark[data-annotation="'+current+'"]');if(mark)showHighlightMenu(mark);});
let noteRange=null;
function openNote(range){noteRange=range;$('#note-text').value='';$('#selection-bar').hidden=true;$('#note-dialog').showModal();$('#note-text').focus();}
$('#selection-note').onclick=()=>openNote(selection);
$('#note-cancel').onclick=()=>$('#note-dialog').close();
$('#note-form').onsubmit=e=>{e.preventDefault();safe(async()=>{const note=$('#note-text').value.trim();if(!note)return;await mutate('annotations',{start:noteRange?.start??0,end:noteRange?.end??0,note});$('#note-dialog').close();});};
$('#annotate').onclick=()=>safe(async()=>{current=null;await ensureAnchor();$('#selection-bar').hidden=true;$('#input').focus();});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#highlight-menu')&&!e.target.closest('mark[data-annotation]'))$('#highlight-menu').hidden=true;if(!e.target.closest('#selection-bar')&&!e.target.closest('.source-block')){$('#selection-bar').hidden=true;if(sourceSelection($('#reader'),getSelection()))getSelection().removeAllRanges();}});
document.addEventListener('click',e=>{const a=e.target.closest('[data-annotation]');if(a&&(a.closest('#threads')||getSelection()?.isCollapsed)){current=a.dataset.annotation;selection=null;panel();if(a.matches('mark'))showHighlightMenu(a);else $('#input').focus();}const add=e.target.closest('[data-insert]');if(add)openNote({start:Number(add.dataset.insert),end:Number(add.dataset.insert)});const remove=e.target.closest('[data-remove]');if(remove)safe(()=>mutate('remove-insertion',{annotationId:remove.dataset.owner,insertionId:remove.dataset.remove}));});
$('#note').onclick=()=>{const a=study.annotations.find(a=>a.id===current);openNote(a?{start:a.start,end:a.end}:selection);};
async function ask(insert){const value=$('#input').value;if(!value.trim()&&!pendingImages.length)return;busy=true;panel();try{const annotationId=await ensureAnchor();await mutate('ask',{annotationId,text:value,images:pendingImages.map(i=>i.data),insert});if($('#input').value===value)$('#input').value='';pendingImages=[];drawAttachments();}finally{busy=false;panel();}}
$('#input').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!$('#ask').disabled)$('#composer').requestSubmit();}};
$('#composer').onsubmit=e=>{e.preventDefault();safe(()=>ask(false));};$('#generate').onclick=()=>safe(()=>ask(true));
// Keep navigation synchronized with the innermost visible reading section.
let sectionFrame=0;
function queueSectionTracking(){if(sectionFrame)return;sectionFrame=requestAnimationFrame(()=>{sectionFrame=0;trackSection();});}
function trackSection(){
 const reader=$('#reader'),top=reader.getBoundingClientRect().top+24;
 const sections=[...reader.querySelectorAll('details[id]')].filter(el=>{let parent=el.parentElement;while(parent&&parent!==reader){if(parent.tagName==='DETAILS'&&!parent.open)return false;parent=parent.parentElement;}return true;});
 const active=sections.filter(el=>{const box=el.getBoundingClientRect();return box.top<=top&&box.bottom>top;}).at(-1)||sections.find(el=>el.getBoundingClientRect().bottom>top);
 const link=active&&($('#outline-links').querySelector(`a[href="#${active.id}"]`)||$('#outline-links').querySelector(`a[href="#${active.closest('.topic-group')?.id}"]`));
 if(!link){$('#outline-links').querySelectorAll('[aria-current]').forEach(a=>a.removeAttribute('aria-current'));return;}
 if(link.hasAttribute('aria-current'))return;
 $('#outline-links').querySelectorAll('[aria-current]').forEach(a=>a.removeAttribute('aria-current'));link.setAttribute('aria-current','location');
 const outline=$('#outline'),bounds=outline.getBoundingClientRect(),box=link.getBoundingClientRect(),controls=$('.outline-controls').getBoundingClientRect();
 if(box.top<controls.bottom)outline.scrollTop-=controls.bottom-box.top+8;else if(box.bottom>bounds.bottom)outline.scrollTop+=box.bottom-bounds.bottom+8;
}
$('#reader').addEventListener('scroll',queueSectionTracking,{passive:true});
$('#reader').addEventListener('toggle',queueSectionTracking,true);
window.addEventListener('resize',queueSectionTracking);
$('#outline').onclick=e=>{const link=e.target.closest('a');if(!link)return;const section=document.querySelector(link.getAttribute('href'));if(section){section.open=true;document.querySelectorAll('#outline a[aria-current]').forEach(a=>a.removeAttribute('aria-current'));link.setAttribute('aria-current','location');let parent=section.parentElement;while(parent){if(parent.tagName==='DETAILS')parent.open=true;parent=parent.parentElement;}section.scrollIntoView({block:'start',behavior:'smooth'});e.preventDefault();}};
$('#granularity').oninput=()=>{granularity=$('#granularity').value==='0'?'overview':'detailed';$('#reader').innerHTML='';draw();savePreference();};
function drawPdfZoom(){$('#pdf-fit').textContent=Math.round(pdfZoom*100)+'%';$('#pdf-zoom-out').disabled=pdfZoom<=.5;$('#pdf-zoom-in').disabled=pdfZoom>=3;}
function changePdfZoom(value){pdfZoom=normalizePdfZoom(value);pdfReader?.setZoom(pdfZoom);$('#selection-bar').hidden=true;drawPdfZoom();savePreference();}
$('#pdf-zoom-out').onclick=()=>changePdfZoom(pdfZoom-.25);$('#pdf-zoom-in').onclick=()=>changePdfZoom(pdfZoom+.25);$('#pdf-fit').onclick=()=>changePdfZoom(1);
$('#mode-pdf').onclick=()=>{pdfMode=true;lastRender='';draw();savePreference();};$('#mode-structured').onclick=()=>safe(async()=>{pdfMode=false;draw();savePreference();if(study.structure.status==='idle')await mutate('organize',{});});
$('#retry-organize').onclick=()=>safe(()=>mutate('organize',{}));
$('#regroup').onclick=()=>safe(()=>mutate('regroup',{}));
$('#organize').onclick=()=>safe(()=>mutate('organize',{}));$('#expand').onclick=()=>{$('#reader').querySelectorAll('details').forEach(d=>d.open=true);};$('#plain').onclick=()=>{plain=!plain;$('#plain').setAttribute('aria-pressed',String(plain));draw();};$('#close-panel').onclick=()=>{current=null;selection=null;showThreads=true;getSelection()?.removeAllRanges();$('#selection-bar').hidden=true;panel();};$('#new-discussion').onclick=()=>{current=null;selection=null;showThreads=false;panel();$('#input').focus();};
$('#export').onclick=()=>safe(async()=>{const result=await api('export',{});notice('Saved “'+result.artifact.title+'” to this graph’s Artifact Store.');});
const sourcePicker=$('#study-source');
await safe(async()=>{
 const {sources}=await api('sources');
 sourcePicker.hidden=sources.length<2&&!sourceKey;
 const chosen=sources.find(s=>s.key===sourceKey);$('#study-source-label').textContent=chosen?.title||'PDF supplement';
 $('#study-source-label').title=chosen?.title||'Saved PDF supplement';
 $('#study-source-options').innerHTML=sources.map(s=>`<a href="/study.html?artifact=${encodeURIComponent(id)}${s.key?'&amp;source='+encodeURIComponent(s.key):''}" ${s.key===sourceKey?'aria-current="true"':''}><span class="source-kind">${s.key?'PDF':'Text'}</span><span>${esc(s.title)}</span>${s.key===sourceKey?'<span aria-hidden="true">✓</span>':''}</a>`).join('');
});
document.addEventListener('click',e=>{if(!sourcePicker.contains(e.target))sourcePicker.open=false;});
sourcePicker.addEventListener('keydown',e=>{if(e.key==='Escape'){sourcePicker.open=false;sourcePicker.querySelector('summary').focus();e.stopPropagation();}});
await safe(async()=>{if(!/^[0-9a-f-]{36}$/.test(id||''))throw Error('Open Study from an Atlas artifact.');study=(await api()).study;pdfMode=!!sourceKey&&!!study?.source.pdfPages?.length;if(study&&(study.structure.status==='error'||study.source.basis==='transcript'||!study.source.pdfPages?.length&&study.source.basis==='document'))study=(await api('open',{})).study;if(!study){study=(await api('open',{})).study;pdfMode=!!sourceKey&&!!study.source.pdfPages?.length;draw();if(study.structure.status==='idle'&&!pdfMode)await mutate('organize',{});}else if(study.structure.status==='idle'&&!pdfMode){await mutate('organize',{});}draw();});
const navigationChannel=new BroadcastChannel('atlas.study.navigation');navigationChannel.onmessage=({data})=>{if(data?.type==='study'&&data.artifactId===id){if((data.sourceKey||'')!==sourceKey){const target=new URL(location.href);target.searchParams.set('source',data.sourceKey||'');target.hash='annotation='+encodeURIComponent(data.annotationId);location.assign(target);return;}safe(async()=>{study=(await api()).study;if(study?.annotations.some(a=>a.id===data.annotationId)){current=data.annotationId;draw();panel();revealAnnotation(current);}});}};window.addEventListener('pagehide',()=>navigationChannel.close(),{once:true});
let polling=false;setInterval(()=>{if(!study||polling||document.hidden)return;polling=true;safe(async()=>{const next=(await api()).study;if(next&&next.updatedAt!==study.updatedAt){study=next;draw();}}).finally(()=>{polling=false;});},2000);

await preferencesReady;
const preferenceKey='atlas.workspace.study.'+id+(sourceKey?'.'+sourceKey:'');let saved;try{saved=JSON.parse(preferences.getItem(preferenceKey)||'{}');}catch{saved={};}
pdfZoom=normalizePdfZoom(saved.pdfZoom);
if(study?.source.pdfPages?.length){pdfMode=saved.pdfMode??!!sourceKey;draw();if(!pdfMode&&study.structure.status==='idle')await safe(()=>mutate('organize',{}));}
if(['overview','detailed'].includes(saved.granularity)){granularity=saved.granularity;draw();}
const requestedAnnotation=new URLSearchParams(location.hash.slice(1)).get('annotation');if(requestedAnnotation)saved.annotation=requestedAnnotation;
if(study){if(study.annotations.some(a=>a.id===saved.annotation)){current=saved.annotation;panel();}$('#reader').scrollTop=Number(saved.scroll)||0;}
function revealAnnotation(annotationId){
 const a=study?.annotations.find(a=>a.id===annotationId);if(!a)return;
 const mark=$('#reader').querySelector('[data-annotation="'+a.id+'"]');
 if(mark){pendingJump=null;let parent=mark.parentElement;while(parent){if(parent.tagName==='DETAILS')parent.open=true;parent=parent.parentElement;}mark.scrollIntoView({block:'center'});}
 else if(pdfMode){pendingJump=a.id;const page=study.source.pdfPages.find(p=>p.start<=a.start&&p.end>a.start);if(page)document.getElementById('pdf-page-'+page.page)?.scrollIntoView({block:'start'});}
}
if(requestedAnnotation)requestAnimationFrame(()=>revealAnnotation(requestedAnnotation));
window.addEventListener('pagehide',()=>{clearTimeout(saveTimer);savePreference();},{once:true});
window.addEventListener('hashchange',()=>{const annotationId=new URLSearchParams(location.hash.slice(1)).get('annotation');if(study?.annotations.some(a=>a.id===annotationId)){current=annotationId;panel();revealAnnotation(annotationId);}});
function savePreference(){return preferences.setItem(preferenceKey,JSON.stringify({scroll:$('#reader').scrollTop,annotation:current,granularity,pdfMode,pdfZoom}));}
sourcePicker.addEventListener('click',e=>{const link=e.target.closest('a');if(!link)return;e.preventDefault();safe(async()=>{await savePreference();location.assign(link.href);});});
let saveTimer;$('#reader').addEventListener('scroll',()=>{clearTimeout(saveTimer);saveTimer=setTimeout(savePreference,400);});

function drawAttachments(){$('#attachments').innerHTML=pendingImages.map((image,i)=>`<div><img src="${esc(image.data)}" alt="${esc(image.name)}"><button type="button" data-remove-image="${i}" aria-label="Remove ${esc(image.name)}">×</button></div>`).join('');}
async function addImages(files){for(const file of files){if(pendingImages.length>=4)throw Error('Attach up to four images per message.');if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>4*1024*1024)throw Error('Use PNG, JPEG or WebP images up to 4 MB each.');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not read image.'));reader.readAsDataURL(file);});pendingImages.push({name:file.name||'Pasted image',data});drawAttachments();}}
$('#attach').onclick=()=>$('#image-files').click();$('#image-files').onchange=()=>safe(async()=>{try{await addImages($('#image-files').files);}finally{$('#image-files').value='';}});
$('#attachments').onclick=e=>{const button=e.target.closest('[data-remove-image]');if(button){pendingImages.splice(Number(button.dataset.removeImage),1);drawAttachments();}};
$('#composer').addEventListener('paste',e=>{const files=[...(e.clipboardData?.files||[])];if(files.length){e.preventDefault();safe(()=>addImages(files));}});
$('#composer').addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();});
$('#composer').addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();safe(()=>addImages(e.dataTransfer.files));}});

}
startStudy().catch(()=>{
 document.querySelector('#preparing').hidden=false;
 document.querySelector('.layout').hidden=true;
 document.querySelector('.study-spinner').hidden=true;
 document.querySelector('#preparing-title').textContent='Study could not load';
 document.querySelector('#preparing-message').textContent='The Study page and running app may be out of sync. Refresh Atlas from the graph window, then reopen Study. Your source and notes are unchanged.';
 const retry=document.querySelector('#retry-organize');retry.hidden=false;retry.textContent='Retry opening';retry.onclick=()=>location.reload();
});
