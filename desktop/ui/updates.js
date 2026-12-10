// Settings-owned view; all update I/O stays in the main process.
let stopPrevious=()=>{};
export function mountUpdates(api,document){
 stopPrevious();const el=id=>document.getElementById(id);let stopped=false,timer;
 const render=s=>{if(stopped)return;const active=['checking','downloading','installing'].includes(s.phase),disabled=s.phase==='disabled';
 el('update-status').textContent='Installed '+s.currentVersion+' · '+(s.phase==='available'?'Atlas '+s.release.version+' is available.':s.phase==='downloaded'?'Atlas '+s.release.version+' is ready to install.':s.phase==='installing'?'Verifying and preparing installation…':s.phase==='ready'?(s.message||'Update ready. Install and restart when your work has finished.'):s.phase==='checking'?'Checking for updates…':s.phase==='downloading'?'Downloading '+Math.round(100*(s.received||0)/s.total)+'%':s.message||'Check for a newer version.');
 el('update-check').disabled=disabled||active;el('update-download').hidden=!s.release||disabled||active||['downloaded','ready'].includes(s.phase);el('update-reveal').hidden=s.phase!=='downloaded';el('update-cancel').hidden=s.phase!=='downloading';el('update-notes').hidden=!s.release||disabled;el('update-install').hidden=!api.installUpdate||!['downloaded','ready'].includes(s.phase);el('update-progress').hidden=s.phase!=='downloading';el('update-progress').value=s.total?100*(s.received||0)/s.total:0;el('update-error').hidden=!s.error||disabled;el('update-error').textContent=s.error||'';
 };
 const poll=async()=>{try{render(await api.updateStatus());}catch(e){if(!stopped)el('update-status').textContent=e.message;}if(!stopped)timer=setTimeout(poll,1000);};
 const action=fn=>async()=>{try{const result=await fn();if(result?.phase)render(result);}catch(e){el('update-error').hidden=false;el('update-error').textContent=e.message;}};
 if(!api.updateStatus){el('update-status').textContent='Restart the updated Atlas app to enable update checks.';el('update-check').disabled=true;return;}
 el('update-check').onclick=action(()=>api.checkUpdates());el('update-download').onclick=action(()=>api.installUpdate?api.installUpdate():api.downloadUpdate());el('update-install').onclick=action(()=>api.installUpdate());el('update-cancel').onclick=action(()=>api.cancelUpdate());el('update-reveal').onclick=action(()=>api.revealUpdate());el('update-notes').onclick=action(()=>api.updateNotes());void poll();stopPrevious=()=>{stopped=true;clearTimeout(timer);};
}
