import {inboxFolderName} from '../../modules/inbox/folder-name.mjs';
// Settings-owned guide: no file writes, capture jobs or native permissions.
export function renderPhoneSharing(state,document=globalThis.document){
 const get=id=>document.getElementById(id),graphs=state.graphCatalog?.graphs||[];
 get('phone-sharing-settings').hidden=!state.library||!graphs.length;
 if(!state.library||!graphs.length)return;
 const select=get('phone-sharing-graph'),previous=select.value;
 select.replaceChildren();
 for(const graph of graphs){const option=document.createElement('option');option.value=graph.id;option.textContent=graph.name;select.append(option);}
 select.value=graphs.some(graph=>graph.id===previous)?previous:state.graphCatalog.currentGraphId||graphs[0].id;
 const update=()=>{
  const root=state.library.path.replace(/[\\/]+$/,''),separator=root.includes('\\')?'\\':'/';
  const graph=graphs.find(g=>g.id===select.value);
  const path=root+separator+'Inbox'+separator+inboxFolderName(graph.name,graph.id);
  get('phone-sharing-path').textContent=path;
  const marker='/com~apple~CloudDocs/',index=path.indexOf(marker);
  get('phone-sharing-cloud-path').textContent=index>=0?'On iPhone: iCloud Drive → '+path.slice(index+marker.length).split('/').join(' → '):'This library is outside the standard iCloud Drive folder. iPhone sharing requires the intake folder to be accessible through iCloud Drive.';
 };
 select.onchange=update;update();
};
