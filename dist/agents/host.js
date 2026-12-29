export function mountAgents(){
 let dialog,frame,previous;
 const close=()=>{if(dialog?.open){dialog.close();dialog.remove();dialog=frame=null;document.title=previous;}};
 window.addEventListener('message',e=>{
  if(!frame||e.source!==frame.contentWindow||e.origin!==location.origin)return;
  if(e.data?.type==='atlas-agents-close')close();
  if(e.data?.type==='atlas-agents-project'&&/^[a-f0-9-]{36}$/.test(e.data.id)){
   close();
   document.dispatchEvent(new CustomEvent('atlas:projects-open',{detail:{projectId:e.data.id,tab:'memory'}}));
  }
 });
 return ()=>{
  if(dialog?.open)return;
  previous=document.title;
  dialog=document.createElement('dialog');
  dialog.dataset.fullView='';
  dialog.setAttribute('aria-label','Agents');
  frame=document.createElement('iframe');
  frame.src='/agents.html';frame.title='Agents';
  dialog.append(frame);
  document.body.append(dialog);
  dialog.oncancel=e=>{e.preventDefault();close();};
  dialog.showModal();document.title='Atlas Agents';frame.focus();
 };
}
