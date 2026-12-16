// The same modal is used from Add artifact, topic timelines and supplements.
// Load the editor only on demand. The caller owns persistence and navigation.
export const writeIcon='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h14M5 10h10M5 15h5M5 20h3m4 0 1-4 7-7 3 3-7 7z"/></svg>';
export async function editText({item,file,node,supplement=false,load,save}){
 if(document.querySelector('.artifact-writing[open]')||document.documentElement.dataset.readOnly==='true'||document.body.classList.contains('graph-locked'))return;
 const editing=!!load,creating=!editing&&!supplement;
 const dialog=document.createElement('dialog');
 dialog.className='artifact-writing';
 dialog.setAttribute('aria-labelledby','writing-heading');
 dialog.innerHTML=`<header><div><h2 id="writing-heading"></h2><small></small></div><button type="button" data-close aria-label="Close editor">×</button></header>
  <input data-title maxlength="300" aria-label="Title" placeholder="Title (optional)" autocomplete="off">
  <div class="writing-frame">
   <div data-tools role="group" aria-label="Text formatting"><select data-block aria-label="Paragraph style"><option value="0">Paragraph</option><option value="1">Heading 1</option><option value="2">Heading 2</option><option value="3">Heading 3</option></select></div>
   <form data-link-form hidden><input aria-label="Web address" placeholder="https://" required><button type="submit">Apply</button><button type="button">Cancel</button></form>
   <div data-page></div>
  </div>
  <div data-status role="status">Loading editor…</div>
  <footer><label ${creating?'':'hidden'}><input type="checkbox" data-own checked> My writing</label>
   <button type="button" data-cancel>Cancel</button><button type="button" data-save disabled></button></footer>`;
 const $=s=>dialog.querySelector(s),title=$('[data-title]'),send=$('[data-save]'),status=$('[data-status]');
 $('#writing-heading').textContent=supplement?(editing?'Edit text supplement':'Add text supplement'):(editing?'Edit text artifact':'New text artifact');
 $('small').textContent=supplement?'Attached to '+item.title:node?'Linked to '+node.title:editing?'Updates this artifact in linked projects':'Available in Artifact Store and Projects';
 const initial=file?file.filename.replace(/\.md$/i,''):editing?item.title:'';
 title.value=initial;
 send.textContent=editing?'Save changes':supplement?'Add text':'Save artifact';
 document.body.append(dialog);
 let editor,dirty=false,working=false,result=null;
 function cancel(){
  if(working)return;
  if(!$('[data-link-form]').hidden){$('[data-link-form] button[type=button]').click();return;}
  if((dirty||title.value!==initial)&&!window.confirm('Discard your unsaved text?'))return;
  dialog.close();
 }
 dialog.oncancel=e=>{e.preventDefault();cancel();};
 $('[data-close]').onclick=$('[data-cancel]').onclick=cancel;
 dialog.addEventListener('keydown',e=>{
  e.stopPropagation();
  if(e.key==='Escape'&&!e.isComposing){e.preventDefault();cancel();}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'&&!e.defaultPrevented){e.preventDefault();send.click();}
 });
 const closed=new Promise(resolve=>dialog.onclose=()=>{editor?.destroy();dialog.remove();resolve(result);});
 dialog.showModal();
 try{
  const [{mountEditor},markdown]=await Promise.all([import('./vendor/editor.mjs'),load?.()??'']);
  if(!dialog.open)return closed;
  editor=mountEditor(dialog,{markdown,onChange(empty,changed){send.disabled=empty;dirty=changed;},save:()=>send.click()});
  status.textContent=creating?'AI will summarize the saved text and suggest topics.':'Saving updates the artifact summary.';
  title.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();editor.focus();}};
  if(editing)editor.focus();else title.focus();
  send.onclick=async()=>{
   if(working||send.disabled)return;
   const text=editor.text(),name=title.value.trim()||editor.firstLine();
   if(new Blob([text]).size>1024*1024){status.textContent='Text exceeds 1 MB. Shorten it or upload a file.';return;}
   working=true;dialog.setAttribute('aria-busy','true');dialog.querySelector('.writing-frame').inert=true;
   title.disabled=send.disabled=$('[data-own]').disabled=true;status.textContent='Saving…';
   try{
    result=await save({title:name,text,...(creating?{authoredByUser:$('[data-own]').checked}:{})});
    dialog.close();
   }catch(error){
    working=false;dialog.removeAttribute('aria-busy');dialog.querySelector('.writing-frame').inert=false;
    title.disabled=send.disabled=$('[data-own]').disabled=false;status.textContent=error.message||'Could not save. Your draft is still here.';
   }
  };
 }catch(error){status.textContent=error.message||'Unable to open the editor.';}
 return closed;
}

export function newTextArtifact(api,node){
 return editText({node,save:value=>api.create({...value,mode:'text',format:'markdown',nodeIds:node?[node.id]:[],autoSummary:true,autoSuggestTopics:true})});
}
