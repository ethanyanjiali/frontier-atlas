import {mountAgents} from './agents/host.js';
import {mountProjects} from './projects/host.js';
import {mountPlanning} from './planning/host.js';
import {mountDashboard} from './dashboard/host.js';
// Desktop bridge only. Public/web snapshots never expose a nonfunctional settings control.
if(window.atlasDesktop?.openSettings){
 const button=document.createElement('button');button.className='artifact-float';button.style.order='1';button.title='Settings';button.setAttribute('aria-label','Settings');button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 3-.7 3-2 .9-2.8-.9-2 3.4 2.2 2.1v2.2l-2.2 2.1 2 3.4 2.8-.9 2 .9.7 3h4l.7-3 2-.9 2.8.9 2-3.4-2.2-2.1v-2.2l2.2-2.1-2-3.4-2.8.9-2-.9L14 3Z"/><circle cx="12" cy="12" r="3"/></svg>Settings';
 button.onclick=()=>window.atlasDesktop.openSettings();document.querySelector('.graph-library-actions')?.append(button);
}

if(window.atlasDesktop?.developerStatus){
 const api=window.atlasDesktop,group=document.querySelector('.graph-library-actions');
 let notice;
 function showStatus(message){
  notice?.remove();
  notice=document.createElement('p');
  notice.className='desktop-refresh-notice';
  notice.setAttribute('role','status');
  notice.textContent=message;
  document.body.append(notice);
  return notice;
 }
 void api.developerStatus().then(status=>{
  if(!status.enabled)return;
  const button=document.createElement('button');
  button.className='artifact-float desktop-refresh';
  button.style.order='0';
  const label='Refresh app — reload UI and backend\n'+status.sourceRoot+(status.refreshedAt?'\nLast refreshed: '+new Date(status.refreshedAt).toLocaleTimeString():'');
  button.title=label;
  button.setAttribute('aria-label','Refresh app');
  button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6"/></svg>Refresh';
  button.onclick=async()=>{
   if(button.disabled)return;
   button.disabled=true;
   button.setAttribute('aria-busy','true');
   const pending=showStatus('Preparing to refresh Atlas…');
   button.title=pending.textContent;
   let timer;
   try{
    const latest=await api.developerStatus();
    if(latest.shellAction==='restart'&&api.requestRestart){
     button.title=pending.textContent='Restarting Atlas…';
     await api.requestRestart();
    }else{
     button.title=pending.textContent='Refreshing Atlas…';
     timer=setTimeout(()=>{button.title=pending.textContent='Still refreshing Atlas. This window will reload automatically.';},5000);
     await api.refresh();
    }
   }catch(error){
    pending.remove();
    window.alert(error.message.replace(/^Error invoking remote method '[^']+': Error: /,''));
   }finally{
    clearTimeout(timer);
    pending.remove();
    button.title=label;
    button.setAttribute('aria-busy','false');
    button.disabled=false;
   }
  };
  group?.append(button);
  if(status.refreshedAt&&performance.getEntriesByType('navigation')[0]?.type!=='reload'){
   const done=showStatus('UI refreshed at '+new Date(status.refreshedAt).toLocaleTimeString());
   setTimeout(()=>done.remove(),5000);
  }
 }).catch(()=>{});
}

// Dashboard shares this window; hosted snapshots omit its launcher.
if(window.atlasDesktop){const dashboard=mountDashboard();const button=document.createElement('button');button.className='artifact-float';button.style.order='2';button.title='Open Dashboard';button.setAttribute('aria-label','Open Dashboard');button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="7" rx="1"/><rect x="14" y="3" width="7" height="11" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="14" y="17" width="7" height="4" rx="1"/></svg>Dashboard';button.onclick=()=>dashboard.open();document.querySelector('.graph-library-actions')?.prepend(button);}

// Planning uses only public node-selection events and stages sources without mutation.
if(window.atlasDesktop){
 const planning=mountPlanning(),button=document.createElement('button');button.className='artifact-float';button.style.order='3';button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m7 9 1.5 1.5L11 7M13 9h4m-10 7 1.5 1.5L11 14M13 16h4"/></svg>Planning';button.title='Open Planning for this graph';button.onclick=()=>planning.open();document.querySelector('.graph-library-actions')?.prepend(button);
 let selectedNode;const shortcut=document.getElementById('plan-node');
 document.addEventListener('atlas:node-selected',e=>{selectedNode=e.detail;if(shortcut)shortcut.hidden=!selectedNode;});
 if(shortcut)shortcut.onclick=()=>{if(selectedNode)planning.open({source:{type:'node',id:selectedNode.uuid||selectedNode.id,title:selectedNode.title}});};
}

if(window.atlasDesktop){const projects=mountProjects();let node;const shortcut=document.getElementById('project-node');document.addEventListener('atlas:node-selected',e=>{node=e.detail;if(shortcut)shortcut.hidden=!node;});if(shortcut)shortcut.onclick=()=>{if(node)projects.addBranch(node);};const button=document.createElement('button');button.className='artifact-float';button.style.order='3';button.title='Open Projects';button.setAttribute('aria-label','Open Projects');button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h7l2 3h9v11H3Z M3 6V4h7l2 2h9v3"/></svg>Projects';button.onclick=()=>projects.open();document.querySelector('.graph-library-actions')?.prepend(button);}

if(window.atlasDesktop){
 const button=document.createElement('button');
 button.className='artifact-float';button.style.order='3';button.title='Open Agents';
 button.setAttribute('aria-label','Open Agents');
 button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="14" rx="4"/><path d="M12 3v3M2 12v3m20-3v3M9 11v2m6-2v2m-5 3h4"/></svg>Agents';
 button.onclick=mountAgents();
 document.querySelector('.graph-library-actions')?.append(button);
}
