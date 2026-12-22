import {rotatePoint} from './graph-camera.js';
// Pure greedy tile allocation. Capitals grow for connection capacity; roads own land.
export const TILE=84;
const DX=Math.sqrt(3)*TILE,DY=1.5*TILE;
export const directions=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
export const tileKey=(q,r)=>`${q},${r}`;
export const tileCoords=key=>key.split(',').map(Number);
export function tileCenter(q,r){return {x:DX*(q+r/2),y:DY*r};}
export function hexPoints(q,r){const {x,y}=tileCenter(q,r);return Array.from({length:6},(_,i)=>{const a=(i*60-30)*Math.PI/180;return [x+TILE*Math.cos(a),y+TILE*Math.sin(a)];});}
const adjacent=key=>{const [q,r]=tileCoords(key);return directions.map(([dq,dr])=>tileKey(q+dq,r+dr));};
export function territoryPath(tiles){
 const lines=[];for(const key of tiles){const [q,r]=tileCoords(key),points=hexPoints(q,r);adjacent(key).forEach((neighbor,i)=>{if(!tiles.has(neighbor))lines.push(`M${points[i].join(',')}L${points[(i+1)%6].join(',')}`);});}return lines.join('');
}
const distance=(a,b)=>Math.max(Math.abs(a.q-b.q),Math.abs(a.r-b.r),Math.abs(a.q+a.r-b.q-b.r));
export function hubShape(ports,radius=0){
 const cells=new Set();for(let q=-radius;q<=radius;q++)for(let r=-radius;r<=radius;r++)if(distance({q,r},{q:0,r:0})<=radius)cells.add(tileKey(q,r));
 const frontier=()=>new Set([...cells].flatMap(adjacent).filter(k=>!cells.has(k)));
 while(frontier().size<ports){for(const key of frontier())cells.add(key);}
 return cells;
}
function walkPath(start,end,allowed){
 const queue=[start],previous=new Map([[start,null]]);for(let i=0;i<queue.length;i++){const key=queue[i];if(key===end){const path=[];for(let p=key;p!==null;p=previous.get(p))path.unshift(p);return path;}for(const next of adjacent(key))if(allowed.has(next)&&!previous.has(next)){previous.set(next,key);queue.push(next);}}return [];
}
export function placementSnapshot(layout){return {...(layout.compact?{compact:true,...(layout.tight?{tight:true}:{})}:{}),nodes:layout.nodes.map(n=>({id:n.id,parent:n.parent,q:n.q,r:n.r,ownTiles:[...n.ownTiles]}))};}
// Pack complete subtrees around each capital. Keep the west spoke empty
// for the incoming road and the east spoke open until the last placement.
const compactThreshold=150;
function branchPlacement(nodes,compact,variant=0){
 const plans=new Map();
 for(const n of [...nodes].reverse()){
  const own=new Set(n.hubShape),land=new Set(own);
  const radius=Math.max(...[...own].map(k=>tileCoords(k)[0]));
  const children=n.kids.map(id=>plans.get(id)).sort((a,b)=>b.land.size-a.land.size);
  // Vary only the root order. Child plans are independent of the order
  // in which their completed territories join the root.
  if(!n.parent&&variant)children.push(...children.splice(0,variant));
  const slots=[];
  const contacts=new Map();
  function occupy(key){
   for(const next of adjacent(key))contacts.set(next,(contacts.get(next)||0)+1);
  }
  for(const key of land)occupy(key);
  const lengths=new Map([...own].map(k=>{const [q,r]=tileCoords(k);return [k,distance({q,r},{q:0,r:0})];}));
  for(const child of children){
   const shapes=[...child.land].map(tileCoords);
   const rotated=[];
   for(let i=0;i<6;i++){
    rotated.push(shapes.map(([q,r])=>[q,r]));
    for(const p of shapes)[p[0],p[1]]=[-p[1],p[0]+p[1]];
   }
   // Evaluate the projected screen-space envelope of each rotation.
   function bounds(points){
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for(const [x,y] of points){
     const u=x+y/2,v=y*Math.sqrt(3)/2;
     l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);b=Math.max(b,v);
    }
    return {l,r,t,b};
   }
   const base=bounds([...land].map(tileCoords)),boxes=rotated.map(bounds);
   function spread(i,x,y){
    const box=boxes[i],u=x+y/2,v=y*Math.sqrt(3)/2;
    const w=Math.max(base.r,box.r+u)-Math.min(base.l,box.l+u);
    const h=Math.max(base.b,box.b+v)-Math.min(base.t,box.t+v);
    return (w+h+Math.max(w,h)*1.5)+Math.max(Math.abs(box.l+u),Math.abs(box.r+u),Math.abs(box.t+v),Math.abs(box.b+v))*2;
   }
   const prior=new Map([...own].map(k=>[k,null])),queue=[...own];
   let best;
   for(let j=0;j<queue.length;j++){
    const k=queue[j],[q,r]=tileCoords(k);
    const depth=prior.get(k)?.depth||0;
    if(best&&depth>best.depth+2)break;
    for(let i=0;i<6;i++){
     const [u,v]=directions[i],a=q+u,b=r+v,key=tileKey(a,b);
     if(land.has(key)||(n.parent&&!b&&a<0))continue;
     if(!prior.has(key)){prior.set(key,{from:k,depth:depth+1,length:(prior.get(k)?.length??lengths.get(k))+1});queue.push(key);}
     const x=q+u*(child.radius+1),y=r+v*(child.radius+1);
     const length=(prior.get(k)?.length??lengths.get(k))+child.radius+1;
     // Penalize long routes, including any previously shared road segments.
     const cost=length+depth+Math.max(0,length-6)**2*.5;
     // A subtree can turn independently of the direction of its approach.
     for(let turn=0;turn<(compact&&child.land.size>1?6:1);turn++){
      const rotation=(i+turn)%6;
      const score=cost+spread(rotation,x,y)*.8+(n.parent?Math.max(0,-x-y/2-boxes[rotation].l-radius):0);
      if(best&&score>=best.score+12)continue;
      if(rotated[rotation].some(([s,t])=>(y+t===0&&((n.parent&&x+s<0)||(x+s>0&&slots.length+1<children.length)))||land.has(tileKey(x+s,y+t))))continue;
      const road=[];
      for(let p=k;prior.get(p);p=prior.get(p).from)road.push(p);
      const cells=rotated[rotation].map(([s,t])=>tileKey(x+s,y+t));
      if(road.some(p=>cells.includes(p)))continue;
      // Each shared edge removes two exposed edges. Limit this reward
      // so an extra contact cannot justify an arbitrarily long connector.
      let shared=0;
      for(const cell of cells)shared+=contacts.get(cell)||0;
      const adjusted=score-Math.min(12,shared*.65);
      if(!best||adjusted<best.score)best={score:adjusted,depth,x,y,i:rotation,child,road,cells};
     }
    }
   }
   for(const key of best.road){own.add(key);land.add(key);occupy(key);lengths.set(key,prior.get(key).length);}
   for(const key of best.cells){land.add(key);occupy(key);}
   slots.push(best);
  }
  plans.set(n.id,{n,own,land,slots,radius});
 }
 function place(plan,q,r,turn){
  function transform(x,y){
   for(let i=0;i<turn;i++)[x,y]=[-y,x+y];
   return [q+x,r+y];
  }
  Object.assign(plan.n,{q,r,ownTiles:new Set([...plan.own].map(k=>tileKey(...transform(...tileCoords(k)))))});
  for(const slot of plan.slots)place(slot.child,...transform(slot.x,slot.y),(turn+slot.i)%6);
 }
 place(plans.get(nodes[0].id),0,0,0);
 return placementSnapshot({nodes,compact,tight:compact});
}
export function createMap(input,previous=null,clearance={},attempt=0,options={}){
 const children=new Map();for(const n of input){if(!children.has(n.parent))children.set(n.parent,[]);children.get(n.parent).push(n);}
 const sourceRoot=input.find(n=>!n.parent&&!n.archivedAt);if(!sourceRoot)return {nodes:[],index:new Map(),maxDepth:0};
 const nodes=[];function visit(source,depth){if(source.archivedAt)return;nodes.push({...source,depth,kids:[],ownTiles:new Set(),tiles:new Set(),width:148,height:56});for(const child of children.get(source.id)||[])visit(child,depth+1);}visit(sourceRoot,0);
 const index=new Map(nodes.map(n=>[n.id,n])),root=nodes[0];for(const n of nodes)if(n.parent)index.get(n.parent).kids.push(n.id);
 for(const n of [...nodes].reverse())n.branchHeight=n.kids.length?1+Math.max(...n.kids.map(id=>index.get(id).branchHeight)):0;
 // Legacy snapshots retain their original hubs until an explicit Re-layout,
 // including when restoring an undo entry. New dense maps need fewer spare ports.
 const dense=previous?.nodes?.length?previous.compact===true:nodes.length>=compactThreshold;
 const tight=dense&&(!previous?.nodes?.length||previous.tight===true);
 for(const n of nodes){
  const count=n.kids.length;
  const radius=tight?(n.depth<=1?1:0):
   dense?(n.depth<=1?Math.max(1,Math.min(2,Math.ceil(n.branchHeight/4))):count>2?1:0):
   n.depth<=1?Math.max(1,Math.min(3,Math.ceil(n.branchHeight/3)),count>6?3:1):count>6?2:count?1:0;
  n.hubShape=hubShape((tight?count:dense?count+Math.ceil(count/4):count*2)+(n.parent?1:0),radius);
  n.width=148+Math.min(72,Math.round(Math.log2(n.hubShape.size)*13));n.height=56+Math.min(24,Math.round(Math.log2(n.hubShape.size)*5));}
 if(!previous&&dense)return createMap(input,branchPlacement(nodes,dense,options.variant??Math.ceil(root.kids.length/2)));
 const occupied=new Map(),saved=new Map((Array.isArray(previous?.nodes)?previous.nodes:[]).filter(n=>n&&typeof n.id==='string').map(n=>[n.id,n]));
 function claim(n,key){occupied.set(key,n.id);n.ownTiles.add(key);for(let p=n;p;p=index.get(p.parent))p.tiles.add(key);}
 // Preserve a moved subtree if the new parent already touches it or a
 // short road fits in unused cells. Never route through a later cached city.
 const reconnected=new Set();
 let reserved;
 function reconnect(old,parent){
  if(!Array.isArray(old.ownTiles)||old.ownTiles.length>10000)return false;
  reserved??=new Set([...saved.values()].flatMap(c=>Array.isArray(c.ownTiles)?c.ownTiles:[]));
  const target=new Set(old.ownTiles),seen=new Set(parent.ownTiles);
  let frontier=[...parent.ownTiles].map(key=>({key,route:[]}));
  for(let gap=0;gap<=3;gap++){
   const next=[];
   for(const {key,route} of frontier)for(const cell of adjacent(key)){
    if(target.has(cell)){for(const k of route)claim(parent,k);return true;}
    if(seen.has(cell)||occupied.has(cell)||reserved.has(cell))continue;
    seen.add(cell);next.push({key:cell,route:[...route,cell]});
   }
   frontier=next;
  }
  return false;
 }
 const retained=new Set();let validCache=true;
 for(const n of nodes){const old=saved.get(n.id);if(!old||(n.parent&&!retained.has(n.parent)))continue;
   if(old.parent!==n.parent){
    if(!n.parent||!reconnect(old,index.get(n.parent)))continue;
    reconnected.add(n.id);
   }
   if(!Number.isInteger(old.q)||!Number.isInteger(old.r)||Math.abs(old.q)>10000||Math.abs(old.r)>10000||!Array.isArray(old.ownTiles)||old.ownTiles.length>10000){validCache=false;break;}
   if(!old.ownTiles.includes(tileKey(old.q,old.r))){validCache=false;break;}
   for(const key of old.ownTiles){if(!/^-?\d+,-?\d+$/.test(key)||occupied.has(key)){validCache=false;break;}claim(n,key);}if(!validCache)break;
   n.q=old.q;n.r=old.r;retained.add(n.id);
 }
 if(!validCache)return createMap(input,null,{},0,options);
 if(!retained.has(root.id)){root.q=0;root.r=0;}
 const hubAt=(n,q,r)=>[...n.hubShape].map(k=>{const [dq,dr]=tileCoords(k);return tileKey(q+dq,r+dr);});
 // A deeper hierarchy can request a larger capital than the cached neighborhood
 // permits. Keep the largest complete ring that fits instead of discarding every
 // saved position. Explicit Re-layout still allocates the full requested hubs.
 for(const n of nodes.filter(n=>retained.has(n.id))){
  if(hubAt(n,n.q,n.r).some(k=>occupied.has(k)&&occupied.get(k)!==n.id)){
   for(let radius=3;radius>=0;radius--){
    const shape=hubShape(0,radius);
    if([...shape].every(k=>{const [q,r]=tileCoords(k),owner=occupied.get(tileKey(n.q+q,n.r+r));return !owner||owner===n.id;})){n.hubShape=shape;break;}
   }
  }
 }
 for(const n of nodes.filter(n=>n===root||retained.has(n.id))){n.hubTiles=new Set(hubAt(n,n.q,n.r));for(const key of n.hubTiles){if(occupied.has(key)&&occupied.get(key)!==n.id)return createMap(input,null,{},0,options);if(!occupied.has(key))claim(n,key);}}

 const variation=key=>{let hash=options.seed>>>0;for(const c of key)hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;hash^=hash>>>16;hash=Math.imul(hash,2246822507)>>>0;return (hash>>>0)/4294967296;};
 function allocate(n){
   // Screen-space extents avoid axial-coordinate bias. A soft 1.25:1 allowance
   // penalizes only added stretch; it never rewards extra land just to fill a box.
   const centers=[...occupied.keys()].map(key=>tileCenter(...tileCoords(key)));
   const left=Math.min(...centers.map(p=>p.x))-DX/2,right=Math.max(...centers.map(p=>p.x))+DX/2;
   const top=Math.min(...centers.map(p=>p.y))-TILE,bottom=Math.max(...centers.map(p=>p.y))+TILE;
   const offsets=[...n.hubShape].map(key=>tileCenter(...tileCoords(key)));
   const halfWidth=Math.max(...offsets.map(p=>Math.abs(p.x)))+DX/2,halfHeight=Math.max(...offsets.map(p=>Math.abs(p.y)))+TILE;
   const excess=(w,h)=>Math.max(0,Math.max(w,h)-1.25*Math.min(w,h));
   const existingExcess=excess(right-left,bottom-top);
   const stretchCost=p=>{const {x,y}=tileCenter(p.q,p.r);return 3*Math.max(0,excess(Math.max(right,x+halfWidth)-Math.min(left,x-halfWidth),Math.max(bottom,y+halfHeight)-Math.min(top,y-halfHeight))-existingExcess)/TILE;};
   const parent=index.get(n.parent),visited=new Set(parent.ownTiles),prior=new Map();let frontier=[...parent.ownTiles];
   for(let layer=0;layer<(options.keepEscape?15:100)&&visited.size<40000;layer++){
     const next=[];for(const from of frontier)for(const key of adjacent(from))if(!visited.has(key)&&!occupied.has(key)){visited.add(key);prior.set(key,from);next.push(key);}
     const choices=next.map(key=>{const [q,r]=tileCoords(key);return {key,q,r};}).filter(p=>{
       const hint=options.directions?.[n.id];if(!hint||n.depth!==1)return true;
       const point=tileCenter(p.q-root.q,p.r-root.r),length=Math.hypot(point.x,point.y)*Math.hypot(hint.x,hint.y);
       return length>0&&(point.x*hint.x+point.y*hint.y)/length>=Math.cos(Math.PI/6);
     }).filter(p=>hubAt(n,p.q,p.r).every(k=>!occupied.has(k))&&nodes.filter(c=>Number.isInteger(c.q)).every(c=>distance(p,c)>=Math.max(clearance[n.id]||1,clearance[c.id]||1)));
     const grandparent=index.get(parent.parent);
     const siblings=nodes.filter(c=>c.parent===n.parent&&Number.isInteger(c.q));
     const score=p=>(options.seed?variation(n.id+":"+p.key)*6:0)+stretchCost(p)+distance(p,parent)*10-(siblings.length?Math.min(...siblings.map(c=>distance(p,c))):0)*2+(grandparent?Math.max(0,distance(parent,grandparent)-distance(p,grandparent))*20:0)-hubAt(n,p.q,p.r).flatMap(adjacent).filter(k=>!occupied.has(k)).length*.01;
     for(const p of choices)p.cost=score(p);
     choices.sort((a,b)=>a.cost-b.cost||a.key.localeCompare(b.key));
     // A legal empty capital can still seal another parent's last exit. Check
     // the prospective capital AND its connecting road, without claiming cells.
     // Only the fallback uses this lookahead; valid saved layouts stay unchanged.
     const safeChoice=options.keepEscape?choices.find(p=>{
       const used=new Set(occupied.keys()),added=hubAt(n,p.q,p.r);for(const key of added)used.add(key);
       const route=[];let cursor=prior.get(p.key);while(cursor&&!parent.ownTiles.has(cursor)){used.add(cursor);route.push(cursor);cursor=prior.get(cursor);}
       const coords=[...used].map(tileCoords),minQ=Math.min(...coords.map(p=>p[0]))-1,maxQ=Math.max(...coords.map(p=>p[0]))+1,minR=Math.min(...coords.map(p=>p[1]))-1,maxR=Math.max(...coords.map(p=>p[1]))+1;
       const outside=new Set([tileKey(minQ,minR)]),queue=[tileKey(minQ,minR)];
       for(const key of queue)for(const next of adjacent(key)){const [q,r]=tileCoords(next);if(q<minQ||q>maxQ||r<minR||r>maxR||used.has(next)||outside.has(next))continue;outside.add(next);queue.push(next);}
       return nodes.filter(c=>(Number.isInteger(c.q)||c===n)&&c.kids.some(id=>id!==n.id&&!Number.isInteger(index.get(id).q))).every(c=>{
         const land=c===n?added:c===parent?[...c.ownTiles,...route.filter(key=>!added.includes(key))]:c.ownTiles;
         return [...land].some(key=>adjacent(key).some(next=>outside.has(next)));
       });
     }):choices[0];
     if(safeChoice){const chosen=safeChoice,previousLand=new Set(parent.ownTiles);n.q=chosen.q;n.r=chosen.r;n.hubTiles=new Set(hubAt(n,n.q,n.r));for(const key of n.hubTiles)claim(n,key);let cursor=prior.get(chosen.key);while(cursor&&!previousLand.has(cursor)){if(!occupied.has(cursor))claim(parent,cursor);cursor=prior.get(cursor);}return true;}
     frontier=next;if(!frontier.length)break;
   }return false;
 }
 // A recently expanded child can occupy its parent's last free edge.
 // Release just that branch first. Ancestry validation releases its descendants.
 const order=[...nodes].sort((a,b)=>a.depth-b.depth||(options.seed?variation(a.id)-variation(b.id):0));
 for(const n of order)if(n.parent&&!retained.has(n.id)&&!allocate(n)){
   if(options.localOnly)return null;
   // A shortcut must never take away the last free edge needed by an edit.
   if(reconnected.size)return createMap(input,{compact:dense,tight,nodes:previous.nodes.filter(c=>c&&!reconnected.has(c.id))},clearance,attempt,options);
   if(previous&&attempt<3){
     const parent=index.get(n.parent);
     const changed=parent.kids.filter(id=>retained.has(id)&&index.get(id).kids.some(k=>!retained.has(k)));
     const release=new Set(attempt===0&&changed.length?changed:parent.parent?[parent.id]:parent.kids);
     const remaining=previous.nodes.filter(c=>c&&!release.has(c.id));
     if(remaining.length<previous.nodes.length)return createMap(input,{compact:dense,tight,nodes:remaining},{},attempt+1,options);
   }
   if(!options.keepEscape)return createMap(input,null,{},0,{...options,keepEscape:true});
   if(attempt<3)return createMap(input,null,{...clearance,[n.parent]:(clearance[n.parent]||1)+1},attempt+1,options);
   // A finite search horizon cannot guarantee an exit for every future hub.
   // Pack whole branches with a reserved route to each parent.
   return createMap(input,branchPlacement(nodes,dense),{},0,options);
 }
 // Compact hub cells are reserved before children; no post-layout filler.
 // Gate joins the parent's own land directly to the child's own land.
 for(const n of nodes)if(n.parent){
   const parent=index.get(n.parent),contacts=[];
   for(const key of parent.ownTiles)for(const next of adjacent(key))if(n.ownTiles.has(next))contacts.push([key,next]);
   const routeCost=pair=>walkPath(tileKey(parent.q,parent.r),pair[0],parent.ownTiles).length+walkPath(pair[1],tileKey(n.q,n.r),n.ownTiles).length;
   contacts.sort((a,b)=>routeCost(a)-routeCost(b));
   if(!contacts.length){if(previous)return createMap(input,null,{},0,options);throw Error('No shared parent boundary: '+n.title);}
   n.gate=contacts[0].map(key=>tileCenter(...tileCoords(key)));
   n.roadTiles=[...walkPath(tileKey(parent.q,parent.r),contacts[0][0],parent.ownTiles),...walkPath(contacts[0][1],tileKey(n.q,n.r),n.ownTiles)];
   n.road=n.roadTiles.map(key=>tileCenter(...tileCoords(key)));
 }
 // Discard obsolete route land from cached edits/archives, preserving active paths and capitals.
 const required=new Set(nodes.flatMap(n=>[...n.hubTiles,...(n.roadTiles||[]),...(n.kids.length?adjacent(tileKey(n.q,n.r)).filter(k=>n.ownTiles.has(k)):[])]));
 for(const n of nodes){n.ownTiles=new Set([...n.ownTiles].filter(k=>required.has(k)));n.tiles=new Set(n.ownTiles);}
 for(const n of [...nodes].reverse())if(n.parent)for(const key of n.tiles)index.get(n.parent).tiles.add(key);
 // Validate reused connectivity; a corrupt cache falls back to a fresh deterministic layout.
 for(const n of nodes){if(previous&&[...n.ownTiles].some(key=>!walkPath(tileKey(n.q,n.r),key,n.ownTiles).length))return createMap(input,null,{},0,options);Object.assign(n,tileCenter(n.q,n.r));n.descendants=nodes.filter(other=>{let p=index.get(other.parent);while(p){if(p.id===n.id)return true;p=index.get(p.parent);}return false;}).length;n.border=territoryPath(n.tiles);}
 // A group is revealed together only when ALL its labels and already visible cities fit.
 const pairScale=(a,b)=>Math.min(Math.abs(a.x-b.x)>0?((a.width+b.width)/2+10)/Math.abs(a.x-b.x):Infinity,Math.abs(a.y-b.y)>0?((a.height+b.height)/2+20)/Math.abs(a.y-b.y):Infinity);
 for(const n of nodes){const peers=nodes.filter(p=>p.id!==n.id&&p.depth<=n.depth);n.minScale=n.parent?Math.max(0,...peers.map(p=>pairScale(n,p))):0;}
 for(const n of nodes)n.revealScale=n.kids.length?Math.max(...n.kids.map(id=>index.get(id).minScale)):Infinity;
 function thresholds(n,scale=0){n.showScale=scale;n.revealScale=Math.max(n.revealScale,scale);for(const id of n.kids)thresholds(index.get(id),n.revealScale);}thresholds(root);
 const centers=[...root.tiles].map(key=>tileCenter(...tileCoords(key))),minX=Math.min(...centers.map(p=>p.x))-DX/2,minY=Math.min(...centers.map(p=>p.y))-TILE,maxX=Math.max(...centers.map(p=>p.x))+DX/2,maxY=Math.max(...centers.map(p=>p.y))+TILE;
 return {nodes,index,compact:dense,tight,maxDepth:Math.max(...nodes.map(n=>n.depth)),bounds:{x:minX,y:minY,width:maxX-minX,height:maxY-minY},tileCount:root.tiles.size};
}
// Label placement is derived from the currently represented territory, never saved geometry.
export function collapsedAnchor(node){
 if(!node.tiles?.size)return {x:node.x,y:node.y};
 const cells=[...node.tiles].map(key=>({key,...tileCenter(...tileCoords(key))}));
 const center={x:cells.reduce((s,p)=>s+p.x,0)/cells.length,y:cells.reduce((s,p)=>s+p.y,0)/cells.length};
 return cells.reduce((best,p)=>Math.hypot(p.x-center.x,p.y-center.y)<Math.hypot(best.x-center.x,best.y-center.y)?p:best);
}
export function mapView(layout,scale,rotation=0,detail=1){
 const revealScale=scale*Math.max(2**-20,Math.min(2**20,Number(detail)||1));
 const project=p=>rotatePoint(p,rotation);
 const anchors=new Map(layout.nodes.filter(n=>n.kids.length).map(n=>[n.id,project(collapsedAnchor(n))]));
 const nodes=layout.nodes.map(n=>({...project(n),road:n.road?.map(project)}));
 layout={...layout,nodes,index:new Map(nodes.map(n=>[n.id,n]))};
 const shown=new Set(layout.nodes.filter(n=>n.depth<=1).map(n=>n.id));

 const placed=new Map();
 const compose=ids=>layout.nodes.filter(n=>ids.has(n.id)).map(n=>{const collapsed=n.kids.some(id=>!ids.has(id)),anchor=collapsed?anchors.get(n.id):n,position=placed.get(n.id)||anchor;return {...n,x:position.x,y:position.y,labelScale:1,hiddenCount:collapsed?n.descendants:0,capitalX:n.x,capitalY:n.y,anchorKey:collapsed?anchor.key:null};});
 const overlaps=(a,b)=>Math.abs(a.x-b.x)*revealScale<(a.width+b.width)/2+8&&Math.abs(a.y-b.y)*revealScale<(a.height+b.height)/2+12;
 for(const parent of layout.nodes){if(!shown.has(parent.id))continue;const kids=parent.kids.filter(id=>!shown.has(id));if(!kids.length)continue;
  const proposal=new Set([...shown,...kids]),changed=new Set([parent.id,...kids]);
  // The expanding parent returns to its capital; previously revealed groups keep their anchors.
  const previousPosition=placed.get(parent.id);placed.delete(parent.id);
  const trial=compose(proposal);
  const movable=trial.filter(n=>changed.has(n.id)&&n.ownTiles?.size),origins=new Map(movable.map(n=>[n.id,{x:n.x,y:n.y}]));
  const offsets=[0,-TILE*.5,TILE*.5];
  const cost=(n,x,y)=>trial.reduce((sum,v)=>{if(v.id===n.id)return sum;const ox=(n.width+v.width)/2+8-Math.abs(x-v.x)*revealScale,oy=(n.height+v.height)/2+12-Math.abs(y-v.y)*revealScale;return sum+(ox>0&&oy>0?ox*oy:0);},0);
  for(let pass=0;pass<6;pass++){
   let moved=false;
   for(const n of movable){const origin=origins.get(n.id);let best={x:n.x,y:n.y,cost:cost(n,n.x,n.y)+Math.hypot(n.x-origin.x,n.y-origin.y)*.001};
    for(const dx of offsets)for(const dy of offsets){const x=origin.x+dx,y=origin.y+dy,score=cost(n,x,y)+Math.hypot(dx,dy)*.001;if(score<best.cost-.00001)best={x,y,cost:score};}
    if(best.x!==n.x||best.y!==n.y){n.x=best.x;n.y=best.y;moved=true;}
   }if(!moved)break;
  }
  if(trial.some((n,i)=>trial.slice(i+1).some(v=>(changed.has(n.id)||changed.has(v.id))&&overlaps(n,v)))){if(previousPosition)placed.set(parent.id,previousPosition);continue;}
  for(const n of trial)placed.set(n.id,{x:n.x,y:n.y});
  for(const id of kids)shown.add(id);
 }
 const visible=compose(shown);
 // Only compact the overview when fixed-size cards actually conflict after centering.
 let labelScale=1;
 for(let i=0;i<visible.length;i++)for(let j=i+1;j<visible.length;j++){
  const a=visible[i],b=visible[j];labelScale=Math.min(labelScale,Math.max(Math.abs(a.x-b.x)*scale/((a.width+b.width)/2+12),Math.abs(a.y-b.y)*scale/((a.height+b.height)/2+20)));
 }
 for(const n of visible){n.labelScale=Math.max(Number.EPSILON,labelScale);if(n.anchorKey&&n.road?.length){const original=layout.index.get(n.id),extension=walkPath(tileKey(original.q,original.r),n.anchorKey,original.tiles).slice(1).map(k=>project(tileCenter(...tileCoords(k))));n.road=[...n.road,...extension];}if(n.road?.length&&(n.road.at(-1).x!==n.x||n.road.at(-1).y!==n.y))n.road=[...n.road,{x:n.x,y:n.y}];}
 return visible;
}

export function mapAncestry(layout,id){const path=[];for(let n=layout.index.get(id);n;n=layout.index.get(n.parent))path.unshift(n);return path;}
export function mapFocus(layout,id){const n=layout.index.get(id);if(!n)return null;const group=[n,...n.kids.map(k=>layout.index.get(k))];return {scale:Math.max(n.showScale,n.kids.length?n.revealScale:0)+.02,x:(Math.min(...group.map(c=>c.x))+Math.max(...group.map(c=>c.x)))/2,y:(Math.min(...group.map(c=>c.y))+Math.max(...group.map(c=>c.y)))/2};}

// Skip zoom-dependent visibility plateaus; only commit a preference when nodes change.
export function nextDetailStep(step,direction,view){
 const ids=nodes=>nodes.map(n=>n.id).sort().join('\0'),before=ids(view(2**(step/2)));
 for(let candidate=step+direction;Math.abs(candidate)<=40;candidate+=direction){
  if(ids(view(2**(candidate/2)))!==before)return candidate;
 }
 return step;
}

// Try alternative placements without risking a much larger fit-to-screen scale.
export function stretchedMap(map){
 if(!map.bounds||map.nodes.length<20)return false;
 const root=map.nodes[0];
 // The retired shelf fallback placed every other capital below and to
 // the axial right of the root hub's upper left corner.
 const radius=Math.max(...[...root.hubTiles].map(k=>tileCoords(k)[0]-root.q));
 if(root.kids.length>=2&&map.nodes.slice(1).every(n=>n.r>root.r+radius&&n.q>root.q-radius))return true;
 const {width,height}=map.bounds;
 return Math.max(width,height)>3.5*Math.min(width,height)&&map.nodes.some(n=>n.roadTiles?.length>24);
}
// Count gaps on the occupied hex grid, independent of zoom and label size.
// A concave empty cell touches at least three occupied edges. Perimeter
// also catches wider channels where no individual cell is nearly enclosed.
export function packingMetrics(map){
 const land=map.nodes[0].tiles,empty=new Map();
 let perimeter=0,gaps=0,total=0,longest=0;
 for(const k of land)for(const next of adjacent(k)){
  if(land.has(next))continue;
  perimeter++;
  const count=(empty.get(next)||0)+1;
  empty.set(next,count);
  if(count===3)gaps++;
 }
 for(const n of map.nodes)if(n.parent){
  const steps=n.roadTiles.length-1;
  total+=steps;longest=Math.max(longest,steps);
 }
 return {perimeter,gaps,total,longest};
}

export function alternativeMap(input,before,seed){
 const snapshot=placementSnapshot(before),root=before.nodes[0];
 const directions=Object.fromEntries(before.nodes.filter(n=>n.depth===1).map(n=>[n.id,{x:n.x-root.x,y:n.y-root.y}]));
 const span=m=>Math.max(m.bounds.width,m.bounds.height);
 const longest=m=>Math.max(...m.nodes.map(n=>n.roadTiles?.length||0));
 const limits=before.compact?packingMetrics(before):null;
 function withinLimits(map){
  if(!limits)return true;
  const metrics=packingMetrics(map);
  return Object.keys(limits).every(key=>metrics[key]<=limits[key]);
 }
 const acceptable=m=>m&&withinLimits(m)&&(!before.compact||m.bounds.width*m.bounds.height<=before.bounds.width*before.bounds.height)&&!stretchedMap(m)&&Math.max(m.bounds.width/m.bounds.height,m.bounds.height/m.bounds.width)<=Math.max(2.4,span(before)/Math.min(before.bounds.width,before.bounds.height))&&span(m)<=span(before)*1.2&&m.tileCount<=before.tileCount*1.25&&longest(m)<=Math.max(12,longest(before)*1.35);
 // Keep the main branches on dense maps. Repack small terminal branches first,
 // then individual leaves if their parent hubs need to stay where they are.
 function local(variationSeed){
  for(const height of [1,0,-1]){
   const nodes=snapshot.nodes.filter(n=>{
    const city=before.index.get(n.id);
    if(height===-1)return city.depth<=1||city.kids.length||city.ownTiles.size!==1||
      adjacent(tileKey(city.q,city.r)).every(k=>root.tiles.has(k));
    return city.depth<=1||city.branchHeight>height;
   });
   if(nodes.length===snapshot.nodes.length)continue;
   const trial=createMap(input,{compact:before.compact,tight:before.tight,nodes},{},0,{seed:variationSeed,localOnly:true});
   if(acceptable(trial))return trial;
  }
 }
 if(before.nodes.length>=80){
  if(before.nodes.length>=compactThreshold){
   // Compare complete routes after pruning. Only move major hubs for
   // a measurable improvement, retaining the previous map on ties.
   const area=m=>m.bounds.width*m.bounds.height;
   const cost=m=>{
    const {gaps,perimeter,total,longest}=packingMetrics(m);
    return gaps*3+perimeter+total+longest**2;
   };
   const baseline=cost(before);
   let best=null,score=Infinity;
   const count=root.kids.length;
   for(const variant of new Set([Math.ceil(count/2),0,1,Math.floor(count/2)])){
    const trial=createMap(input,null,{},0,{variant});
    if(!acceptable(trial)||span(trial)>span(before))continue;
    const value=cost(trial);
    if(value<score&&(value<baseline*.95||area(trial)<area(before)*.9)){
     best=trial;score=value;
    }
   }
   if(best)return best;
  }
  for(let attempt=0;attempt<4;attempt++){
   const nearby=local((seed+Math.imul(attempt,0x9e3779b9))>>>0);
   if(nearby)return nearby;
  }
 }
 const fresh=before.nodes.length<compactThreshold?createMap(input,null,{},0,{seed,directions,localOnly:true}):null;
 if(acceptable(fresh))return fresh;
 if(before.nodes.length<80)return local(seed)||before;
 // A completely packed neighborhood has no free cells. Sibling leaves can
 // exchange positions while preserving every existing route and hub.
 const byId=new Map(snapshot.nodes.map(n=>[n.id,n]));
 for(const p of before.nodes){
  const siblings=p.kids.filter(id=>!before.index.get(id).kids.length&&before.index.get(id).depth>1);
  if(siblings.length<2)continue;
  const step=1+((seed>>>0)%(siblings.length-1));
  const cells=siblings.map(id=>byId.get(id));
  siblings.forEach((id,i)=>byId.set(id,{...cells[(i+step)%cells.length],id}));
 }
 const swapped=createMap(input,{compact:before.compact,tight:before.tight,nodes:[...byId.values()]});
 return acceptable(swapped)?swapped:before;
}
