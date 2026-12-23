// Dashboard presentation only: keep the graph/workspace DOM and its URL intact.
export function mountDashboard({document:doc=document,window:win=window}={}){
 let dialog,frame,previousTitle,opener;
 const setActive=active=>frame?.contentWindow?.postMessage({type:'atlas-dashboard-active',active},win.location.origin);
 function close(){if(dialog?.open)dialog.close();}
 function open(){
  if(dialog?.open){frame.focus();return;}
  if(!dialog){dialog=doc.createElement('dialog');dialog.setAttribute('data-full-view','');dialog.className='dashboard-host';dialog.setAttribute('aria-label','Dashboard');
   frame=doc.createElement('iframe');frame.title='Dashboard';frame.src='/dashboard.html?embedded=1';dialog.append(frame);doc.body.append(dialog);
   frame.addEventListener('load',()=>setActive(dialog.open));
   dialog.addEventListener('close',()=>{setActive(false);doc.title=previousTitle;opener?.focus();});
   win.addEventListener('message',e=>{if(e.origin!==win.location.origin||e.source!==frame.contentWindow)return;if(e.data?.type==='atlas-dashboard-close')close();if(e.data?.type==='atlas-dashboard-ready')setActive(dialog.open);});
  }
  previousTitle=doc.title;opener=doc.activeElement;dialog.showModal();doc.title='Atlas Dashboard';setActive(true);frame.focus();
 }
 return {open,close};
}
