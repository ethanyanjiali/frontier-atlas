import {mediaKind,transcribeButton,transcribeMedia} from './media-transcript.js';
import {editText,writeIcon} from './writing.js';
import {renderMarkdown} from '../discussions/vendor/markdown.js';
// Supplemental files share one artifact; uploading never creates another card.
export function mountSupplements({after,item,api,onSaved,jobs}){
 if(item.filesAvailable===false)return;
 const root=document.createElement('section');root.className='artifact-supplements';after.after(root);
 let busy=false;const mutations=[];
 const readOnly=()=>document.documentElement.dataset.readOnly==='true'||document.body.classList.contains('graph-locked');
 function setBusy(value){busy=value;for(const control of mutations)control.disabled=value;}
 async function compose(file,load){
  if(busy||readOnly())return;
  setBusy(true);
  try{
   const saved=await editText({item,file,load,supplement:true,save:({title,text})=>{
    const name=title.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').replace(/\.md$/i,'').slice(0,290).trim()||'Notes';
    return api.supplement(item.id,new File([text],name+'.md',{type:'text/markdown'}),{replaceKey:file?.key});
   }});
   if(saved)await onSaved(saved);
  }finally{setBusy(false);}
 }
 function addTranscribe(container,file){
  const button=transcribeButton(file,async()=>{
   if(busy||readOnly())return;
   setBusy(true);
   try{await transcribeMedia({file,item,api,onSaved,readOnly,jobs});}finally{setBusy(false);}
  });
  jobs?.syncButton(button);
  mutations.push(button);container.append(button);
 }
 if(mediaKind(item))addTranscribe(root,{...item,key:item.contentKey||item.id});
 const heading=document.createElement('h4');heading.textContent=(item.source.attachments||[]).some(file=>!file.supplemental)?'Saved images & files':'Supplemental files';root.append(heading);if((item.source.attachments||[]).some(f=>f.placement==='unpositioned')){const note=document.createElement('p');note.className='artifact-help';note.textContent='X supplied article images without inline positions. They are preserved here; paragraph placement is not inferred.';root.append(note);}
 const mounted=new Set();
 function appendFile(file){
  mounted.add(file.key);
  const section=document.createElement('section');section.className='artifact-supplement';
  if(file.supplemental){
   const remove=document.createElement('button');remove.type='button';remove.className='artifact-button artifact-supplement-remove';remove.dataset.editControl='';remove.title='Delete supplemental file';remove.setAttribute('aria-label','Delete '+file.filename);
   remove.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
   const error=document.createElement('p');error.className='artifact-help';error.setAttribute('role','alert');error.hidden=true;
   remove.onclick=async()=>{
    if(busy||readOnly()||!confirm('Delete “'+file.filename+'”? This cannot be undone.'))return;
    setBusy(true);error.hidden=true;
    try{const saved=await api.removeSupplement(item.id,file.key);await onSaved(saved);}
    catch(e){error.textContent=e.message||'Could not delete supplemental file.';error.hidden=false;}
    finally{setBusy(false);}
   };
   mutations.push(remove);section.append(remove,error);
  }
  const url='/api/artifacts/'+encodeURIComponent(item.id)+'/attachment/'+encodeURIComponent(file.key);
  const label=document.createElement('a');label.href=url+'?download';label.textContent=file.filename;label.className='artifact-supplement-name';section.append(label);
  if(file.sourceUrl){const source=document.createElement('a');source.href=file.sourceUrl;source.textContent='Source ↗';source.target='_blank';source.rel='noopener noreferrer';section.append(source);}
  if(mediaKind(file))addTranscribe(section,file);
  if(file.mimeType==='application/pdf'){const frame=document.createElement('iframe');frame.src=url+'#navpanes=0';frame.title='Supplement: '+file.filename;frame.loading='lazy';section.append(frame);}
  else if(/^image\/(png|jpeg|gif|webp|avif)$/.test(file.mimeType)){const img=document.createElement('img');img.src=url;img.alt=file.alt||file.filename;img.loading='lazy';section.append(img);}
  else if(/^audio\//.test(file.mimeType)){const audio=document.createElement('audio');audio.controls=true;audio.preload='metadata';audio.src=url;audio.style.width='100%';section.append(audio);}
  else if(/^text\/(plain|markdown)(?:;|$)/.test(file.mimeType)){
   const reader=document.createElement('details');reader.className='artifact-text-reader';
   const toggle=document.createElement('summary');toggle.textContent=/transcript/i.test(file.filename)?'Read transcript':'Read text';
   const content=document.createElement('div');content.className='artifact-transcript-text';content.tabIndex=0;content.setAttribute('aria-label',file.filename);
   reader.append(toggle,content);section.append(reader);let loaded=false,loading=false;
   async function readText(){
    const response=await fetch(url,{cache:'no-store'});
    if(!response.ok)throw Error('Could not load the saved text. Reopen the artifact to retry.');
    return response.text();
   }
   if(file.editableText){
    const edit=document.createElement('button');edit.type='button';edit.className='artifact-button';edit.dataset.editControl='';
    edit.textContent='Edit text';edit.onclick=()=>compose(file,readText);section.append(edit);mutations.push(edit);
   }
   reader.addEventListener('toggle',async()=>{
    if(!reader.open||loaded||loading)return;loading=true;content.textContent='Loading…';content.setAttribute('aria-busy','true');
    try{
     const text=await readText();
     if(file.editableText){content.classList.add('atlas-prose','artifact-writing-preview');content.innerHTML=renderMarkdown(text);}
     else content.textContent=text;
     loaded=true;content.removeAttribute('role');}
    catch(error){content.textContent=error.message||'Could not load transcript.';content.setAttribute('role','alert');}
    finally{loading=false;content.removeAttribute('aria-busy');}
   });
   label.textContent='Download';label.setAttribute('aria-label','Download '+file.filename);
   const title=document.createElement('h5');title.textContent=file.filename;section.prepend(title);
  }
  else{const note=document.createElement('p');note.className='artifact-help';note.textContent='Saved original · download to open';section.append(note);}
  if(file.placement==='cover')after.prepend(section);else root.insertBefore(section,root.querySelector('.artifact-supplement-drop'));
 }
 for(const file of item.source.attachments||[])appendFile(file);
 const control=document.createElement('div');control.dataset.editControl='';control.className='artifact-supplement-drop';
 const input=document.createElement('input');input.type='file';input.multiple=true;input.hidden=true;
 const button=document.createElement('button');button.type='button';button.className='artifact-button';button.textContent='＋ Add supplemental files';button.onclick=()=>input.click();
 const addText=document.createElement('button');addText.type='button';addText.className='artifact-button artifact-add-text';
 addText.innerHTML=writeIcon+' Add text';addText.onclick=()=>compose();
 const hint=document.createElement('p');hint.className='artifact-help';hint.textContent=item.source?.calibre?'Drop PDFs, images, or other files here. The book description stays unchanged.':'Drop PDFs, images, or other files here. Summary updates with the original and supplemental content.';
 const status=document.createElement('p');status.setAttribute('role','status');control.append(button,addText,input,hint,status);root.append(control);mutations.push(button,addText);
 async function upload(files){
  if(busy||readOnly())return;
  setBusy(true);let saved=null,error=null;
  try{for(const file of files){status.textContent='Uploading '+file.name+'…';saved=await api.supplement(item.id,file);}}
  catch(e){error=e;}
  finally{setBusy(false);input.value='';}
  if(saved)await onSaved(saved);
  if(error){const note=document.createElement('p');note.className='artifact-help';note.setAttribute('role','alert');note.textContent=error.message;if(after.isConnected)root.append(note);else alert(error.message);}
 }
 input.onchange=()=>void upload([...input.files]);
 for(const type of ['dragenter','dragover'])control.addEventListener(type,event=>{event.preventDefault();event.stopPropagation();control.classList.add('drag-over');});
 control.addEventListener('dragleave',()=>control.classList.remove('drag-over'));
 control.addEventListener('drop',event=>{event.preventDefault();event.stopPropagation();control.classList.remove('drag-over');void upload([...event.dataTransfer.files]);});
 // Append in place so a playing recording, open reader or unsaved edit survives completion.
 return updated=>{
  if(!root.isConnected||updated.id!==item.id)return false;
  for(const file of updated.source.attachments||[])if(file.transcriptOf&&!mounted.has(file.key))appendFile(file);
  return true;
 };
}
