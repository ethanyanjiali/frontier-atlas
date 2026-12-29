import {mountProjectGraphPicker} from './graph-picker.js';
export function mountProjects({document:doc=document,window:win=window}={}){
 let dialog,frame,previousTitle,opener,ready=false,pendingProject=null,loading,timer;
 const style=doc.createElement('link');style.rel='stylesheet';style.href='/projects/host.css';doc.head.append(style);
 const picker=mountProjectGraphPicker({document:doc,onDone:id=>open({projectId:id}),onCancel:id=>open({projectId:id})});
 const showProject=()=>{if(ready&&pendingProject){frame.contentWindow.postMessage({type:'atlas-projects-show',...pendingProject},win.location.origin);pendingProject=null;}};
 const active=()=>frame?.contentWindow?.postMessage({type:'atlas-projects-active',active:dialog.open},win.location.origin);
 function restore(){if(dialog?.open)return;active();doc.title=previousTitle;opener?.focus();}
 function close(){if(dialog?.open){dialog.close();restore();}}
 // The frame cannot handle Escape or its own close button if any import fails.
 // Keep dismissal in the host until the frame has installed its event handlers.
 function start(){
  clearTimeout(timer);
  ready=false;
  loading.hidden=false;
  loading.querySelector('p').textContent='Opening Projects…';
  loading.querySelector('[data-retry]').hidden=true;
  frame?.remove();
  frame=doc.createElement('iframe');
  frame.inert=true;frame.title='Projects';frame.src='/projects.html?embedded=1';
  dialog.append(frame);
  timer=setTimeout(()=>{
   loading.querySelector('p').textContent='Projects is taking longer than expected.';
   loading.querySelector('[data-retry]').hidden=false;
  },5000);
 }
 function mounted(){
  if(loading.hidden)return;
  clearTimeout(timer);
  loading.hidden=true;frame.inert=false;
  if(dialog.open)frame.focus();
  active();
 }
 function message(e){
  if(e.origin!==win.location.origin||e.source!==frame.contentWindow)return;
  switch(e.data?.type){
   case 'atlas-projects-close':close();break;
   case 'atlas-projects-mounted':mounted();break;
   case 'atlas-projects-ready':mounted();ready=true;active();showProject();break;
   case 'atlas-projects-navigate':
    if(!/^[-\w]{1,160}$/.test(e.data.artifactId||''))return;
    close();doc.dispatchEvent(new CustomEvent('atlas:artifact-open',{detail:{id:e.data.artifactId}}));break;
   case 'atlas-projects-pick':{
    const id=e.data.projectId;
    if(!/^[0-9a-f-]{36}$/.test(id||''))return;
    picker.start(id).then(close).catch(error=>frame.contentWindow.postMessage({type:'atlas-projects-error',message:error.message},win.location.origin));break;
   }
  }
 }
 function open({projectId,tab}={}){
  if(projectId)pendingProject={projectId,tab};
  picker.stop();
  if(!dialog){
   dialog=doc.createElement('dialog');dialog.setAttribute('data-full-view','');dialog.className='projects-host';dialog.setAttribute('aria-label','Projects');
   loading=doc.createElement('div');loading.className='projects-start';
   loading.innerHTML='<p role="status"></p><button type="button" data-retry hidden>Retry</button><button type="button" data-close>Close Projects</button>';
   loading.querySelector('[data-close]').onclick=close;
   loading.querySelector('[data-retry]').onclick=start;
   dialog.append(loading);doc.body.append(dialog);
   dialog.addEventListener('cancel',e=>{
    e.preventDefault();
    if(!loading.hidden)close();
    else frame.contentWindow?.postMessage({type:'atlas-projects-escape'},win.location.origin);
   });
   dialog.addEventListener('close',restore);
   win.addEventListener('message',message);
   start();
  }
  else if(!dialog.open&&!loading.hidden)start();
  if(!dialog.open){previousTitle=doc.title;opener=doc.activeElement;dialog.showModal();doc.title='Atlas Projects';}
  active();showProject();
  if(loading.hidden)frame.focus();
 }
 doc.addEventListener('atlas:projects-open',e=>open(e.detail||{}));return {open,close,addBranch:source=>picker.choose(source)};
}
