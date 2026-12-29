import {resizeCamera,rotatePoint,rotateCamera,cameraShowsNodes,fitTileCamera,tileMinimumScale} from './graph-camera.js';
import {createStateClient,preferences,preferencesReady,persistenceError} from './portable-state.js';
// Start independent graph and layout reads while workspace preferences load.
const readOnly=document.documentElement.dataset.readOnly==='true';
const layoutClient=createStateClient('/api/presentation/tiles',{readOnly,publicRead:true,onError:persistenceError});
const graphResponse=fetch('/api/graph',{cache:'no-store'}).catch(()=>null);
const [,initialLayout]=await Promise.all([preferencesReady,layoutClient.load().catch(error=>{persistenceError(error);return null;})]);
import {codebasePreferenceKey} from './graph-codebase-link.js';
import {branchIcon} from './graph-icons.js';
import {mountGraphSearch,mountRecentNodes} from './graph-search.js';
import {relatedNodeIds} from './graph-theme.js';
import {scaleForLevel} from './graph-view.js';
import {createMind,mindView,mindEdges,graphNodeMarkup} from './graph-mind.js';
import {mapView,mapFocus,nextDetailStep} from './graph-map.js';
import {createTileSession} from './graph-layout-session.js';
import {terrainMarkup,cityMarkup,mapColor,riverMarkup,mapBreadcrumb} from './graph-map-render.js';
import {branchIds,dropTarget,edgePanVelocity,dragOffset} from './graph-drag.js';
let topics=[],recentShortcuts=null,pickMode=false,pickedIds=new Set();
let graphLocked=readOnly||preferences.getItem('atlas:graph-read-only')==='true';
const colors={technology:'#4c7b65',product:'#8175aa',investment:'#bb8657',people:'#6589a3',politics:'#ad747c',economy:'#ac9451',world:'#355a43'};
const graph=document.querySelector('#graph'),scene=document.querySelector('#scene'),details=document.querySelector('#details'),scrim=document.querySelector('#scrim');
import {animateRoads} from './presentation/activity.js';
animateRoads(graph);
const byId=id=>topics.find(n=>n.id===id);
const mobile=window.matchMedia('(max-width:700px)');
let canUndo=false;
let editing=null,busy=false,layoutSource=null,layout=null,overviewScale=1;
let presentation='tiles';try{if(preferences.getItem('atlas:graph-view')==='mind')presentation='mind';}catch{}
const cameras=new Map();
const placementKey='atlas:hex-placements:v8';
const savedTileState=initialLayout;
let mapCache=null;
try{if(!savedTileState&&!readOnly&&layoutClient.legacyBrowserImport)mapCache=JSON.parse(localStorage.getItem(placementKey));}catch(error){persistenceError(error);}
const tileSession=createTileSession({state:savedTileState,cache:mapCache,save:value=>layoutClient.save(value)});
let cameraTimer;
let rotation=tileSession.camera?.rotation||0;
const project=p=>presentation==='tiles'?rotatePoint(p,rotation):p;
function saveTileCamera(){clearTimeout(cameraTimer);if(presentation==='tiles'&&topics.length)cameraTimer=setTimeout(()=>tileSession.setCamera({scale,pan:{...pan},overviewScale,rotation}),150);}
function currentLayout(){if(layoutSource!==topics){layout=presentation==='tiles'?tileSession.layout(topics):createMind(topics);layoutSource=topics;}return layout;}

let displayedNodes=[];
let detailStep=Math.max(-40,Math.min(40,Number(preferences.getItem('atlas:graph-detail'))||0));
let highlightCleared=false;
let selected=null,scale=1,pan={x:0,y:0},width=1000,height=760,lastFocus=null;
function group(n){while(n.parent&&n.parent!=='world')n=byId(n.parent);return n.id;}
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function active(n){while(n){if(n.archivedAt)return false;n=byId(n.parent);}return true;}
function renderGraphLock(){
 document.body.classList.toggle('graph-locked',graphLocked);
 const button=document.querySelector('#graph-lock');button.hidden=readOnly;button.disabled=busy;
 button.setAttribute('aria-pressed',String(graphLocked));
 button.title=graphLocked?'Graph and content read-only — click to enable editing':'Lock graph and all content (remembered for this graph)';
 button.setAttribute('aria-label',graphLocked?'Enable graph editing':'Make graph and content read-only');
 button.querySelector('path').setAttribute('d',graphLocked?'M7 10V7a5 5 0 0 1 10 0v3M12 14v3':'M7 10V7a5 5 0 0 1 9-3M12 14v3');
}
function render(){
  renderGraphLock();
  recentShortcuts?.render();
  const layout=currentLayout();
  document.querySelectorAll('[data-graph-undo]').forEach(button=>{button.disabled=graphLocked||busy||!(canUndo||(presentation==='tiles'&&tileSession.canUndo));button.title=presentation==='tiles'&&tileSession.canUndo?'Undo tile re-layout':'Undo graph edit';});
  displayedNodes=presentation==='tiles'?mapView(layout,scale,rotation,2**(detailStep/2)):mindView(layout,scale,overviewScale,2**(detailStep/2));
  document.querySelectorAll('[data-graph-detail]').forEach(b=>{b.disabled=Number(b.dataset.graphDetail)>0?displayedNodes.length===layout.nodes.length:displayedNodes.every(n=>n.depth<=(presentation==='tiles'?1:0));});
  graph.dataset.presentation=presentation;
  document.querySelectorAll('[data-rotate-map]').forEach(b=>b.hidden=presentation!=='tiles');
  const context=document.querySelector('#map-context');context.hidden=presentation!=='tiles';
  context.innerHTML=presentation==='tiles'?mapBreadcrumb(layout,selected||layout.nodes[0]?.id):'';
  context.querySelectorAll('[data-map-ancestor]').forEach(b=>b.onclick=()=>select(b.dataset.mapAncestor));
  document.querySelector('#relayout').title=presentation==='tiles'?'Re-layout territories and fit map':'Compact graph layout';
  document.querySelectorAll('[data-graph-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.graphView===presentation)));
  const highlighted=pickMode||highlightCleared?null:selected;
  document.querySelector('#reset-highlight').disabled=!highlighted;
  const related=relatedNodeIds(layout,highlighted);
  const visible=displayedNodes.map(n=>drag?.moving&&drag.branch.has(n.id)?{...n,x:n.x+drag.dx/scale,y:n.y+drag.dy/scale}:n),index=new Map(visible.map(n=>[n.id,n]));
  const onScreen=n=>n.x*scale+pan.x+n.width/2>-30&&n.x*scale+pan.x-n.width/2<width+30&&n.y*scale+pan.y+n.height/2>-60&&n.y*scale+pan.y-n.height/2<height+60;
  if(!drag?.moving)document.querySelector('#territories').innerHTML=presentation==='tiles'?terrainMarkup(layout,displayedNodes,scale,{pan,width,height,selected:highlighted,rotation}):'';
  document.querySelector('#edges').innerHTML=drag?.moving?'':presentation==='tiles'?riverMarkup(visible,scale,highlighted,onScreen,related,{pan,width,height}):mindEdges(visible,scale,highlighted);
  document.querySelector('#nodes').innerHTML=visible.filter(onScreen).map(n=>(presentation==='tiles'?cityMarkup:graphNodeMarkup)(n,{scale,codebase:!readOnly&&!!preferences.getItem(codebasePreferenceKey(n.uuid)),selected:presentation==='tiles'?highlighted===n.id:highlighted,target:drag?.target===n.id,moving:drag?.moving&&drag.branch.has(n.id),color:mapColor(n,layout),icon:branchIcon(n,layout),dimmed:presentation==='tiles'&&related&&!related.has(n.id)})).join('');
  document.querySelectorAll('.node').forEach(el=>{
    let n=byId(el.dataset.id),picked=false;while(n){if(pickedIds.has(n.uuid||n.id)){picked=true;break;}n=byId(n.parent);}el.classList.toggle('context-picked',pickMode&&picked);el.setAttribute('aria-pressed',String(pickMode?picked:el.dataset.id===selected));
    el.addEventListener('click',e=>{if(e.detail===0&&!e.target.closest('.cluster'))select(el.dataset.id);});
    el.addEventListener('keydown',e=>{if(e.target.closest('.cluster'))return;if(e.key==='Enter'||e.key===' '){e.preventDefault();select(el.dataset.id);}});
  });
  document.querySelectorAll('.cluster').forEach(el=>{
    el.addEventListener('click',e=>{if(e.detail===0){e.stopPropagation();focusBranch(el.dataset.expand);}});
    el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();focusBranch(el.dataset.expand);}});
  });
}
document.addEventListener('atlas:codebase-changed',()=>render());
function revealNode(id){
  const layout=currentLayout(),raw=layout.index.get(id);if(!raw)return;const n=project(raw);
  scale=Math.max(scale,(presentation==='tiles'?n.showScale:scaleForLevel(n.depth,overviewScale))+.02,.5);
  const target=presentation==='mind'?mindView(layout,scale,overviewScale,2**(detailStep/2)).find(item=>item.id===id)||n:n;
  pan={x:width/2-target.x*scale,y:height/2-target.y*scale};transform();
}
function focusBranch(id){
  const layout=currentLayout(),raw=layout.index.get(id);if(!raw)return;const n=project(raw);
  let children=layout.nodes.filter(c=>c.parent===id).map(project);if(!children.length)return;
  scale=Math.max(scale*1.2,(presentation==='tiles'?n.revealScale:scaleForLevel(n.depth+1,overviewScale))+.02);
  if(presentation==='mind')children=mindView(layout,scale,overviewScale,2**(detailStep/2)).filter(c=>c.parent===id);
  const minX=Math.min(...children.map(c=>c.x)),maxX=Math.max(...children.map(c=>c.x));
  const minY=Math.min(...children.map(c=>c.y)),maxY=Math.max(...children.map(c=>c.y));
  pan={x:width/2-(minX+maxX)/2*scale,y:height/2-(minY+maxY)/2*scale};close();transform();
}

function openDetails(){if(mobile.matches){details.classList.add('open');details.setAttribute('role','dialog');details.setAttribute('aria-modal','true');scrim.hidden=false;document.querySelector('#close').focus({preventScroll:true});}}
function centerTileSelection(){const raw=mapFocus(currentLayout(),selected),focus=raw&&project(raw);if(focus){scale=Math.max(scale,focus.scale);pan={x:width/2-focus.x*scale,y:height/2-focus.y*scale};scene.setAttribute('transform',`translate(${pan.x} ${pan.y}) scale(${scale})`);}}
function select(id){const n=byId(id);if(!n||!active(n))return;if(pickMode){document.dispatchEvent(new CustomEvent('atlas:graph-picked',{detail:{id:n.id,uuid:n.uuid,title:n.title}}));return;}document.dispatchEvent(new CustomEvent('atlas:node-selected',{detail:{id:n.id,uuid:n.uuid,title:n.title}}));document.dispatchEvent(new CustomEvent('atlas:node-details-request',{detail:{id:n.id}}));selected=id;highlightCleared=false;lastFocus=id;if(presentation==='tiles')centerTileSelection();render();renderDetails();openDetails();}
function renderDetails(){
  const n=byId(selected);
  document.querySelector('#node-title').hidden=!n;
  document.querySelector('#node-title').textContent=n?.title||'';
  document.querySelector('#empty-selection').hidden=!!n;
  document.querySelector('#add-top').hidden=!!n;
  document.querySelector('#node-actions').hidden=!n;
  document.querySelector('#archive').hidden=!n?.parent;
  details.classList.toggle('graph-root-details',n?.id==='world');
  document.querySelector('#delete-graph').hidden=n?.id!=='world'||!window.atlasDesktop?.deleteGraph;
  document.querySelector('#move-node').hidden=!n?.parent;
  const addChild=document.querySelector('#add-child'),addLabel=n?.id==='world'?'Add top-level node':'Add child';
  addChild.setAttribute('aria-label',addLabel);addChild.title=addLabel;
  document.querySelector('#node-editor').hidden=true;
  document.querySelector('#archive-confirm').hidden=true;
  editing=null;
  renderArchives();
}
function renderArchives(){
  const archived=topics.filter(n=>n.archivedAt);
  document.querySelector('#archived').hidden=!archived.length;
  document.querySelector('#archive-summary').textContent=`Archived nodes (${archived.length})`;
  document.querySelector('#archive-list').innerHTML=archived.map(n=>{
    let p=byId(n.parent),blocked=false;while(p){if(p.archivedAt)blocked=true;p=byId(p.parent);}
    return `<div class="archived-row"><span>${escape(n.title)}${blocked?'<small>Restore its parent first</small>':''}</span><button class="action" data-edit-control data-restore="${escape(n.id)}" ${blocked?'disabled':''}>Restore</button></div>`;
  }).join('');
  document.querySelectorAll('[data-restore]').forEach(b=>b.onclick=async()=>{
    await mutate(`/api/nodes/${encodeURIComponent(b.dataset.restore)}/restore`,{},'POST',data=>{revealNode(data.node.id);select(data.node.id);},'Node restored.');
  });
}
function status(message,error=false){const el=document.querySelector('#save-status');el.textContent=message;el.classList.toggle('error',error);}
async function request(path,body,method='POST'){
  const response=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not save the change.');return data;
}
async function mutate(path,body,method,onSuccess,message){
  if(graphLocked||busy)return;busy=true;
  details.querySelectorAll('button,input,select').forEach(el=>{if(el.id!=='close')el.disabled=true;});
  status('Saving…');
  try{const data=await request(path,body,method);topics=data.graph.nodes;canUndo=!!data.graph.canUndo;render();document.dispatchEvent(new Event('atlas:graph-changed'));onSuccess(data);status(message+' Saved on this computer.');}
  catch(error){status(error.message==='Failed to fetch'?'Local server unavailable. Your change was not saved.':error.message,true);}
  finally{busy=false;details.querySelectorAll('button,input,select').forEach(el=>el.disabled=false);renderArchives();render();}
}
function edit(kind){
  if(graphLocked||busy)return;
  editing={kind,parent:selected};
  document.querySelector('#archive-confirm').hidden=true;
  document.querySelector('#node-editor').hidden=false;
  const moving=kind==='move',name=document.querySelector('#node-name'),parent=document.querySelector('#node-parent');
  document.querySelector('#editor-label').textContent=moving?'New parent':kind==='rename'?'Rename node':selected==='world'?'New top-level node':'New child node';
  document.querySelector('#editor-label').htmlFor=moving?'node-parent':'node-name';
  name.hidden=moving;name.required=!moving;parent.hidden=!moving;parent.required=moving;
  name.value=kind==='rename'?byId(selected).title:'';
  if(moving){
    const excluded=new Set([selected,...descendants(selected).map(n=>n.id)]);
    parent.innerHTML=topics.filter(n=>active(n)&&!excluded.has(n.id)).map(n=>`<option value="${escape(n.id)}">${escape(n.title)}</option>`).join('');
    parent.value=byId(selected).parent;
  }
  document.querySelector('#save-node').textContent=moving?'Move branch':kind==='rename'?'Save name':'Add node';
  (moving?parent:name).focus();
}
function cancelEdit(){document.querySelector('#node-editor').hidden=true;editing=null;}
function descendants(id){return topics.filter(n=>{let p=byId(n.parent);while(p){if(p.id===id)return true;p=byId(p.parent);}return false;});}
document.querySelector('#add-top').onclick=()=>{select('world');edit('add');};
document.querySelector('#add-child').onclick=()=>edit('add');
document.querySelector('#rename').onclick=()=>edit('rename');
document.querySelector('#delete-graph').onclick=async()=>{if(selected!=='world'||graphLocked||readOnly)return;const button=document.querySelector('#delete-graph');button.disabled=true;try{await window.atlasDesktop.deleteGraph();}catch(error){document.querySelector('#save-status').textContent=error.message;}finally{button.disabled=false;}};
document.querySelector('#move-node').onclick=()=>edit('move');
document.querySelector('#cancel-edit').onclick=cancelEdit;
document.querySelector('#node-editor').onsubmit=async e=>{
  e.preventDefault();if(!editing)return;
  if(editing.kind==='move'){await mutate(`/api/nodes/${encodeURIComponent(selected)}`,{parent:document.querySelector('#node-parent').value},'PATCH',data=>{revealNode(data.node.id);select(data.node.id);},'Branch moved.');return;}
  const name=document.querySelector('#node-name').value.trim();if(!name)return;
  const action=editing;
  await mutate(action.kind==='rename'?`/api/nodes/${encodeURIComponent(selected)}`:'/api/nodes',action.kind==='rename'?{title:name}:{title:name,parent:action.parent},action.kind==='rename'?'PATCH':'POST',data=>{if(action.kind==='add')revealNode(data.node.id);select(data.node.id);},action.kind==='rename'?'Node renamed.':'Node added.');
};
document.querySelector('#archive').onclick=()=>{
  cancelEdit();const n=byId(selected);if(!n?.parent)return;
  const count=descendants(n.id).filter(active).length;
  document.querySelector('#archive-message').textContent=`Archive “${n.title}”${count?` and hide its ${count} descendant${count===1?'':'s'}`:''}? You can restore it below.`;
  document.querySelector('#archive-confirm').hidden=false;
};
document.querySelector('#cancel-archive').onclick=()=>document.querySelector('#archive-confirm').hidden=true;
document.querySelector('#confirm-archive').onclick=async()=>{
  const n=byId(selected);if(!n?.parent)return;
  await mutate(`/api/nodes/${encodeURIComponent(n.id)}/archive`,{},'POST',()=>{select(n.parent);fit();},'Branch archived.');
};
function close(){details.classList.remove('open');details.removeAttribute('role');details.removeAttribute('aria-modal');scrim.hidden=true;if(mobile.matches&&lastFocus)document.querySelector(`[data-id="${lastFocus}"]`)?.focus({preventScroll:true});}
document.querySelector('#close').onclick=()=>{close();document.dispatchEvent(new Event('atlas:details-dismiss'));};scrim.onclick=close;
document.addEventListener('keydown',e=>{if(pickMode||document.querySelector('dialog[open]')||!mobile.matches||!details.classList.contains('open'))return;if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){
  const controls=[...details.querySelectorAll('button,input,select,summary')].filter(el=>!el.disabled&&el.getClientRects().length);
  const first=controls[0],last=controls[controls.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
}});
mobile.addEventListener('change',()=>{close();fit();});
let touchStart=0;document.querySelector('#sheet-handle').addEventListener('pointerdown',e=>{touchStart=e.clientY;e.target.setPointerCapture(e.pointerId);});document.querySelector('#sheet-handle').addEventListener('pointerup',e=>{if(e.clientY-touchStart>40)close();});
function transform(){saveTileCamera();scene.setAttribute('transform',`translate(${pan.x} ${pan.y}) scale(${scale})`);render();}
function fit(){
  const bounds=graph.getBoundingClientRect();width=bounds.width;height=bounds.height;
  graph.setAttribute('viewBox',`0 0 ${width} ${height}`);
  const overview=currentLayout().nodes.filter(n=>n.depth<=1).map(project);if(!overview.length)return;
  if(presentation==='mind'){
    const minX=Math.min(...overview.map(n=>n.x)),maxX=Math.max(...overview.map(n=>n.x)),minY=Math.min(...overview.map(n=>n.y)),maxY=Math.max(...overview.map(n=>n.y));
    overviewScale=Math.max(.1,Math.min((width-220)/Math.max(1,maxX-minX),(height-220)/Math.max(1,maxY-minY),1.2));scale=overviewScale;
    const shown=mindView(currentLayout(),scale,overviewScale,2**(detailStep/2)).filter(n=>n.depth<=1),xs=shown.map(n=>n.x),ys=shown.map(n=>n.y);
    pan={x:width/2-(Math.min(...xs)+Math.max(...xs))/2*scale,y:height/2+10-(Math.min(...ys)+Math.max(...ys))/2*scale};transform();return;
  }
  const camera=fitTileCamera(currentLayout().bounds,{width,height},rotation);if(!camera)return;
  ({scale,pan,overviewScale}=camera);transform();
}

function constrainZoom(value){
  const layout=currentLayout(),maximum=Math.max(4,...layout.nodes.map(n=>n.showScale*1.5));
  const minimum=presentation==='tiles'?tileMinimumScale(layout.bounds,{width,height},rotation):overviewScale*.35;
  return Math.max(minimum,Math.min(maximum,value));
}
function zoom(factor,cx=width/2,cy=height/2){
  const next=constrainZoom(scale*factor),ratio=next/scale;
  pan={x:cx-(cx-pan.x)*ratio,y:cy-(cy-pan.y)*ratio};scale=next;transform();
}
document.querySelectorAll('[data-rotate-map]').forEach(button=>button.onclick=()=>{if(presentation!=='tiles'||drag?.moving)return;({pan,rotation}=rotateCamera({scale,pan,rotation},Number(button.dataset.rotateMap),{width,height}));transform();});
document.querySelector('#graph-lock').onclick=async()=>{if(readOnly||busy)return;const previous=graphLocked;graphLocked=!graphLocked;busy=true;renderGraphLock();const saved=await preferences.setItem('atlas:graph-read-only',String(graphLocked));if(saved===false){graphLocked=previous;preferences.values['atlas:graph-read-only']=String(previous);}busy=false;cancelEdit();document.querySelector('#archive-confirm').hidden=true;finishDrag();render();};
document.querySelector('#zoom-out').onclick=()=>zoom(1/1.25);document.querySelector('#zoom-in').onclick=()=>zoom(1.25);document.querySelector('#fit').onclick=fit;
graph.addEventListener('wheel',e=>{e.preventDefault();if(drag?.moving)return;const r=graph.getBoundingClientRect();zoom(e.deltaY>0?1/1.1:1.1,e.clientX-r.left,e.clientY-r.top);},{passive:false});
const pointers=new Map();let drag=null,pinch=null;
const hint=document.querySelector('#graph-drop-hint');
let dragPanFrame=null,dragPanTime=null;
function stopDragPan(){if(dragPanFrame!==null)cancelAnimationFrame(dragPanFrame);dragPanFrame=null;dragPanTime=null;}
function updateDragTarget(){
 if(!drag?.moving||!drag.point)return;
 Object.assign(drag,dragOffset(drag,drag.point,pan));
 const r=graph.getBoundingClientRect(),target=dropTarget(displayedNodes,drag.branch,{x:drag.point.x-r.left,y:drag.point.y-r.top},{scale,pan,width,height});
 drag.target=target?.id||null;hint.hidden=false;hint.textContent=target?`Move “${byId(drag.id).title}” under “${target.title}”`:'Drop on a node · Hold near an edge to pan · Esc cancels';
}
function panDraggedBranch(time){
 dragPanFrame=null;
 if(!drag?.moving||pointers.size!==1||graphLocked||pickMode){stopDragPan();return;}
 const r=graph.getBoundingClientRect(),velocity=edgePanVelocity({x:drag.point.x-r.left,y:drag.point.y-r.top},{width:r.width,height:r.height});
 if(!velocity.x&&!velocity.y){stopDragPan();return;}
 const elapsed=dragPanTime===null?1/60:Math.min(32,Math.max(0,time-dragPanTime))/1000;dragPanTime=time;
 pan={x:pan.x+velocity.x*elapsed,y:pan.y+velocity.y*elapsed};updateDragTarget();
 // Refresh viewport-culling when the camera moves; no layout or hierarchy mutation.
 if(presentation==='tiles')document.querySelector('#territories').innerHTML=terrainMarkup(currentLayout(),displayedNodes,scale,{pan,width,height,selected:highlightCleared?null:selected,rotation});
 transform();dragPanFrame=requestAnimationFrame(panDraggedBranch);
}
function finishDrag(){stopDragPan();drag=null;pinch=null;graph.classList.remove('dragging');hint.hidden=true;render();}
graph.addEventListener('pointerdown',e=>{
  if(busy||(e.button!==0&&e.pointerType==='mouse'))return;
  e.preventDefault();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});graph.setPointerCapture(e.pointerId);
  if(pointers.size===1){const id=e.target.closest('.node')?.dataset.id;drag={expand:e.target.closest('.cluster')?.dataset.expand,id,x:e.clientX,y:e.clientY,px:pan.x,py:pan.y,dx:0,dy:0,moved:false,moving:false,target:null,branch:id?branchIds(topics,id):new Set()};}
  if(pointers.size===2){stopDragPan();drag=null;hint.hidden=true;const[a,b]=[...pointers.values()],r=graph.getBoundingClientRect(),cx=(a.x+b.x)/2-r.left,cy=(a.y+b.y)/2-r.top;pinch={distance:Math.hypot(a.x-b.x,a.y-b.y),scale,worldX:(cx-pan.x)/scale,worldY:(cy-pan.y)/scale};render();}
  graph.classList.add('dragging');
});
graph.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2&&pinch){const[a,b]=[...pointers.values()],r=graph.getBoundingClientRect();scale=constrainZoom(pinch.scale*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(pinch.distance,1));pan={x:(a.x+b.x)/2-r.left-pinch.worldX*scale,y:(a.y+b.y)/2-r.top-pinch.worldY*scale};transform();return;}
  if(!drag)return;drag.dx=e.clientX-drag.x;drag.dy=e.clientY-drag.y;
  if(Math.hypot(drag.dx,drag.dy)>6)drag.moved=true;if(!drag.moved)return;
  if(!pickMode&&!graphLocked&&drag.id&&byId(drag.id)?.parent&&!drag.expand){
    drag.moving=true;drag.point={x:e.clientX,y:e.clientY};updateDragTarget();render();
    if(dragPanFrame===null)dragPanFrame=requestAnimationFrame(panDraggedBranch);
  }else{pan={x:drag.px+drag.dx,y:drag.py+drag.dy};transform();}
});
graph.addEventListener('pointerup',async e=>{
  if(drag?.moving){drag.point={x:e.clientX,y:e.clientY};updateDragTarget();}pointers.delete(e.pointerId);const completed=drag;finishDrag();
  if(completed?.moving){
    // Dropping changes hierarchy only; selection and panel visibility belong to clicks.
    if(completed.target&&byId(completed.id)?.parent!==completed.target)await mutate(`/api/nodes/${encodeURIComponent(completed.id)}`,{parent:completed.target},'PATCH',()=>{},'Branch moved.');
    return;
  }
  if(completed&&!completed.moved){if(completed.expand)focusBranch(completed.expand);else if(completed.id)select(completed.id);}
});
window.addEventListener('blur',()=>{if(drag){pointers.clear();finishDrag();}});
graph.addEventListener('lostpointercapture',e=>{if(pointers.has(e.pointerId)){pointers.clear();finishDrag();}});
graph.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);finishDrag();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag?.moving){e.preventDefault();pointers.clear();finishDrag();}});
async function loadGraph(){
  try{
    const response=await graphResponse;if(!response?.ok)throw Error('Unable to load the local graph.');
    const data=await response.json();topics=data.nodes;canUndo=!!data.canUndo;render();renderDetails();if(tileSession.camera&&presentation==='tiles'){({scale,pan,overviewScale}=tileSession.camera);if(cameraShowsNodes({...tileSession.camera,rotation},currentLayout().nodes,graph.getBoundingClientRect()))transform();else fit();}else fit();document.dispatchEvent(new CustomEvent('atlas:graph-ready',{detail:{nodes:topics.map(n=>({id:n.id,uuid:n.uuid}))}}));
  }catch(error){status(readOnly?'Unable to load this published snapshot. Try reloading.':'Unable to load the graph. Start the local server with npm run dev.',true);openDetails();}
}
new ResizeObserver(()=>{const bounds=graph.getBoundingClientRect();const next=resizeCamera({scale,pan,overviewScale},{width,height},bounds);if(!next)return;({scale,pan,overviewScale}=next);width=bounds.width;height=bounds.height;graph.setAttribute('viewBox',`0 0 ${width} ${height}`);if(topics.length)transform();}).observe(graph);loadGraph();
window.addEventListener('focus',async()=>{if(busy||editing)return;try{const response=await fetch('/api/graph',{cache:'no-store'});if(!response.ok)return;const data=await response.json();topics=data.nodes;canUndo=!!data.canUndo;if(selected&&!active(byId(selected)))selected=null;render();renderDetails();}catch{}});

async function undoGraph(){if(pickMode||graphLocked||busy)return;if(presentation==='tiles'&&tileSession.canUndo){const previous=tileSession.undo(topics);if(previous){layout=previous.layout;layoutSource=topics;({scale,pan,overviewScale,rotation=0}=previous.camera);transform();status('Tile re-layout undone.');return;}}if(!canUndo)return;await mutate('/api/graph/undo',{},'POST',()=>{const id=selected&&byId(selected)&&active(byId(selected))?selected:'world';revealNode(id);select(id);},'Graph change undone.');}
document.querySelectorAll('[data-graph-undo]').forEach(button=>button.onclick=undoGraph);
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'&&!e.shiftKey&&!e.target.closest?.('input,textarea,select,[contenteditable="true"]')&&!document.querySelector('dialog[open]')&&(canUndo||(presentation==='tiles'&&tileSession.canUndo))&&!busy){e.preventDefault();undoGraph();}});

document.querySelector('#relayout').onclick=async()=>{if(graphLocked)return;if(presentation==='mind'){if(busy)return;await mutate('/api/graph/relayout',{},'POST',()=>fit(),'Layout compacted.');}else{if(busy)return;const button=document.querySelector('#relayout');busy=true;button.disabled=true;button.classList.add('is-working');button.setAttribute('aria-busy','true');status('Re-arranging tiles…');try{layout=await tileSession.relayoutAsync(topics,{scale,pan:{...pan},overviewScale,rotation},crypto.getRandomValues(new Uint32Array(1))[0]||1);layoutSource=topics;fit();status('Alternative tile layout. Undo restores the previous layout.');}catch(error){status(error.message,true);}finally{busy=false;button.disabled=false;button.classList.remove('is-working');button.removeAttribute('aria-busy');render();}}};

// Public navigation entry for conversation source badges; data ownership stays here.
document.addEventListener('atlas:graph-pick-mode',e=>{pickMode=!!e.detail?.active;pickedIds=new Set(e.detail?.ids||[]);graph.classList.toggle('picking-context',pickMode);render();});
document.addEventListener('atlas:node-open',e=>{const id=e.detail?.id;if(byId(id)&&active(byId(id))){select(id);revealNode(id);}});

document.addEventListener('atlas:node-clear',()=>{selected=null;render();renderDetails();close();document.dispatchEvent(new CustomEvent('atlas:node-selected',{detail:null}));});

// Presentation state is independent of graph records and of the other view's camera.
document.querySelectorAll('[data-graph-view]').forEach(button=>button.onclick=()=>{
 if(drag?.moving||presentation===button.dataset.graphView)return;
 cameras.set(presentation,{scale,pan:{...pan},overviewScale,rotation});presentation=button.dataset.graphView;layoutSource=null;
 try{preferences.setItem('atlas:graph-view',presentation);}catch{}
 const camera=cameras.get(presentation);if(camera){scale=camera.scale;pan={...camera.pan};overviewScale=camera.overviewScale;}else fit();
 if(selected)revealNode(selected);else transform();
});

function navigateToNode(id){
 select(id);revealNode(id);
 if(presentation==='tiles'){
  // Reveal the whole sibling group at a scale where the searched card fits.
  for(let i=0;i<20&&!displayedNodes.some(n=>n.id===id);i++){scale*=1.3;transform();}
  const n=displayedNodes.find(n=>n.id===id);if(n){pan={x:width/2-n.x*scale,y:height/2-n.y*scale};transform();}
 }
}
mountGraphSearch({root:document.querySelector('#graph-search'),getNodes:()=>topics,onSelect:navigateToNode});
const recentStorage=preferences;
recentShortcuts=mountRecentNodes({root:document.querySelector('#recent-nodes'),getNodes:()=>topics,onSelect:navigateToNode,storage:recentStorage});

// Presentation-only reset: retain details, conversation, camera and URL.
function clearHighlight(){highlightCleared=true;render();}
document.querySelector('#reset-highlight').onclick=clearHighlight;
document.querySelectorAll('[data-graph-detail]').forEach(button=>button.onclick=()=>{const layout=currentLayout();detailStep=nextDetailStep(detailStep,Number(button.dataset.graphDetail),detail=>presentation==='tiles'?mapView(layout,scale,rotation,detail):mindView(layout,scale,overviewScale,detail));preferences.setItem('atlas:graph-detail',String(detailStep));render();});
document.addEventListener('keydown',e=>{
 if(pickMode||e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.repeat||drag||!selected||highlightCleared||document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select,[contenteditable]')||!graph.checkVisibility()||(mobile.matches?details.classList.contains('open'):details.checkVisibility()))return;
 e.preventDefault();e.stopImmediatePropagation();clearHighlight();
},true);

// The graph module owns this live detail surface; Workspace only supplies a host.
const detailPane=document.querySelector('#details');
const detailAnchor=document.createComment('node-detail-home');detailPane.before(detailAnchor);
document.addEventListener('atlas:node-detail-mount',e=>{
 const n=byId(e.detail.id);if(!n||!active(n))return;
 e.detail.host.append(detailPane);selected=n.id;
 document.dispatchEvent(new CustomEvent('atlas:node-selected',{detail:{id:n.id,uuid:n.uuid,title:n.title}}));
 renderDetails();
 document.dispatchEvent(new CustomEvent('atlas:node-view',{detail:{view:e.detail.view,revision:e.detail.revision,threadId:e.detail.threadId}}));
});
document.addEventListener('atlas:node-detail-release',()=>{detailAnchor.after(detailPane);});

document.addEventListener('atlas:persistence-error',e=>status(e.detail.message+' Your current view remains open.',true));
