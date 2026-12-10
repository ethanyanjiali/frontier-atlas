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
 const add=(label,path,action)=>{const b=document.createElement('button');b.className='artifact-float';b.style.order='0';b.title=label;b.setAttribute('aria-label',label);b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>Refresh';b.onclick=async()=>{b.disabled=true;try{await action();}catch(e){window.alert(e.message.replace(/^Error invoking remote method '[^']+': Error: /,''));}finally{b.disabled=false;}};group?.append(b);};
 void api.developerStatus().then(status=>{if(!status.enabled)return;add('Refresh app — reload UI and backend\n'+status.sourceRoot+(status.refreshedAt?'\nLast refreshed: '+new Date(status.refreshedAt).toLocaleTimeString():''),'M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6',async()=>{const latest=await api.developerStatus();if(latest.shellAction==='restart'&&api.requestRestart)await api.requestRestart();else await api.refresh();});
 if(status.refreshedAt){const notice=document.createElement('p');notice.className='desktop-refresh-notice';notice.setAttribute('role','status');notice.textContent='UI refreshed at '+new Date(status.refreshedAt).toLocaleTimeString();document.body.append(notice);setTimeout(()=>notice.remove(),5000);}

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
