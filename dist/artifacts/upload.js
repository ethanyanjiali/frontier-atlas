import {transferInputs,urlsFromText} from './intake.js';
export function captureUpload(api,{mode,file,url,text}){
  const metadata={autoTitle:true,autoSummary:true,nodeIds:[]};
  if(mode==='file')return api.upload(file,metadata);
  return api.create({...metadata,mode,...(mode==='url'?{url}:{text})});
}
// Upload owns only its intake DOM. The host owns saving and navigation.
export function mountArtifactUpload({root,onCapture,onError}){
  root.innerHTML=`<div class="artifact-upload"><h3>Add an artifact</h3><p>Save a source. AI will create its title, summary, and suggested topics.</p><div class="artifact-upload-tabs" role="tablist" aria-label="Artifact source"><button type="button" role="tab" id="capture-source-tab" aria-controls="capture-source" aria-selected="true" data-intake="source"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/></svg>Link / file</button><button type="button" role="tab" id="capture-media-tab" aria-controls="capture-media" aria-selected="false" tabindex="-1" data-intake="media"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1"/><path d="m3 17 5-5 4 4 4-7 5 8"/></svg>Photos / audio</button></div><section id="capture-source" role="tabpanel" aria-labelledby="capture-source-tab"><form class="artifact-upload-url"><input name="url" type="url" required aria-label="Artifact URL" placeholder="Paste a URL" autocomplete="off"><button class="artifact-button primary" type="submit">Add</button></form><span class="artifact-upload-or">or</span><button type="button" class="artifact-upload-drop"><span aria-hidden="true">↑</span><strong>Drop a file or choose one</strong><small>PDF, Word, images, text, and other documents</small></button><input type="file" hidden><details class="artifact-upload-note"><summary>Paste text instead</summary><form><textarea aria-label="Artifact text" placeholder="Paste your notes or article text…" required></textarea><button class="artifact-button" type="submit">Add text</button></form></details></section><section id="capture-media" role="tabpanel" aria-labelledby="capture-media-tab" hidden><div data-review-host></div></section></div>`;
  const upload=root.querySelector('.artifact-upload'),source=root.querySelector('#capture-source'),media=root.querySelector('#capture-media'),host=root.querySelector('[data-review-host]'),tabs=[...root.querySelectorAll('[data-intake]')];
  let mounted=false;
  const emit=(name,detail={})=>document.dispatchEvent(new CustomEvent('atlas:import-review-'+name,{detail:{host,...detail}}));
  function select(tab){const isMedia=tab.dataset.intake==='media';source.hidden=isMedia;media.hidden=!isMedia;upload.classList.toggle('artifact-upload-media',isMedia);tabs.forEach(b=>{b.setAttribute('aria-selected',String(b===tab));b.tabIndex=b===tab?0:-1;});if(isMedia&&!mounted){mounted=true;emit('mount');}else if(mounted)emit('visibility',{visible:isMedia});}
  tabs.forEach(tab=>{tab.onclick=()=>select(tab);tab.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?tabs[0]:e.key==='End'?tabs[1]:tabs.find(b=>b!==tab);select(next);next.focus();}};});
  // Handle drops across the complete active tab, including its surrounding whitespace.
  const mediaDrag=e=>{if(media.hidden||!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;e.preventDefault();e.stopPropagation();upload.classList.add('media-drag-over');if(e.dataTransfer)e.dataTransfer.dropEffect='copy';};
  const mediaLeave=e=>{if(!root.contains(e.relatedTarget))upload.classList.remove('media-drag-over');};
  const mediaDrop=e=>{if(media.hidden)return;const files=Array.from(e.dataTransfer?.files||[]),entries=Array.from(e.dataTransfer?.items||[]).filter(i=>i.kind==='file').map(i=>i.webkitGetAsEntry?.()).filter(Boolean);if(!files.length&&!entries.length)return;e.preventDefault();e.stopPropagation();upload.classList.remove('media-drag-over');emit('files',{files,entries});};
  root.addEventListener('dragover',mediaDrag,true);root.addEventListener('dragleave',mediaLeave,true);root.addEventListener('drop',mediaDrop,true);
  const parentDialog=root.closest('dialog'),onClose=()=>{if(mounted)emit('visibility',{visible:false});};parentDialog?.addEventListener('close',onClose);
  const url=root.querySelector('[name="url"]'),file=root.querySelector('[type="file"]'),drop=root.querySelector('.artifact-upload-drop');
  root.querySelector('.artifact-upload-url').onsubmit=e=>{e.preventDefault();onCapture({mode:'url',url:url.value.trim()});};
  drop.onclick=()=>file.click();file.onchange=()=>{const selected=file.files[0];file.value='';if(selected)onCapture({mode:'file',file:selected});};
  root.querySelector('.artifact-upload-note form').onsubmit=e=>{e.preventDefault();onCapture({mode:'text',text:e.target.querySelector('textarea').value});};
  source.ondragover=e=>{e.preventDefault();drop.classList.add('drag-over');};
  source.ondragleave=e=>{if(!source.contains(e.relatedTarget))drop.classList.remove('drag-over');};
  source.ondrop=e=>{e.preventDefault();drop.classList.remove('drag-over');const data=transferInputs(e.dataTransfer);if(data.files.length>1)return onError('Add one file at a time.');if(data.files[0])onCapture({mode:'file',file:data.files[0]});else if(data.urls[0]){url.value=data.urls[0];url.focus();}else onError('Drop a file or a complete URL.');};
  url.onpaste=e=>{const urls=urlsFromText(e.clipboardData.getData('text/plain'));if(urls[0]){e.preventDefault();url.value=urls[0];}};
  url.focus();
  return ()=>{root.removeEventListener('dragover',mediaDrag,true);root.removeEventListener('dragleave',mediaLeave,true);root.removeEventListener('drop',mediaDrop,true);if(mounted)emit('release');parentDialog?.removeEventListener('close',onClose);source.ondragover=source.ondragleave=source.ondrop=null;};
}
