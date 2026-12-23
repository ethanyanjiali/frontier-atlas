// Presentation only. The current window's authenticated origin owns its graph.
export function mountPlanning({document:doc=document,window:win=window}={}){
 let dialog,frame,previousTitle,opener,ready=false;const pending=[];
 const post=value=>frame?.contentWindow?.postMessage(value,win.location.origin);
 const flush=()=>{if(!ready)return;post({type:'atlas-planning-active',active:dialog.open});while(pending.length)post({type:'atlas-planning-source',source:pending.shift()});};
 function close(){if(dialog?.open)dialog.close();}
 function open({source}={}){
  if(source)pending.push(source);
  if(!dialog){dialog=doc.createElement('dialog');dialog.setAttribute('data-full-view','');dialog.className='dashboard-host';dialog.setAttribute('aria-label','Planning');frame=doc.createElement('iframe');frame.title='Planning';frame.src='/planning.html?embedded=1';dialog.append(frame);doc.body.append(dialog);
   dialog.addEventListener('cancel',e=>{e.preventDefault();post({type:'atlas-planning-escape'});});
   dialog.addEventListener('close',()=>{post({type:'atlas-planning-active',active:false});doc.title=previousTitle;opener?.focus();});
   win.addEventListener('message',e=>{if(e.origin!==win.location.origin||e.source!==frame.contentWindow)return;if(e.data?.type==='atlas-planning-close')close();if(e.data?.type==='atlas-planning-navigate'){const source=e.data.source;if(!['node','artifact','project'].includes(source?.type)||typeof source.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(source.id))return;close();if(source.type==='project'){doc.dispatchEvent(new win.CustomEvent('atlas:projects-open',{detail:{projectId:source.id}}));return;}win.history.pushState({},'', '/'+source.type+'/'+encodeURIComponent(source.id));win.dispatchEvent(new win.PopStateEvent('popstate'));}if(e.data?.type==='atlas-planning-ready'){ready=true;flush();}});
  }
  if(!dialog.open){previousTitle=doc.title;opener=doc.activeElement;dialog.showModal();doc.title='Atlas Planning';}flush();frame.focus();
 }
 doc.addEventListener('atlas:planning-open',e=>open(e.detail||{}));return {open,close};
}
