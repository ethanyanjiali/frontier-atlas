import {rotatePoint} from './graph-camera.js';
import {hexPoints,tileCoords,tileCenter,TILE,territoryPath,mapAncestry} from './graph-map.js';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
import {mapTheme,mapColor,relatedNodeIds} from './graph-theme.js';
export {mapTheme,mapColor} from './graph-theme.js';
export {cityMarkup} from './graph-city.js';
export function clippedRoad(points,parent,child,scale){
 const trim=(path,node)=>{
   const x=(node.width/2+9)*(node.labelScale||1)/scale,y=(node.height/2+9)*(node.labelScale||1)/scale;
   const inside=p=>Math.abs(p.x-node.x)<=x&&Math.abs(p.y-node.y)<=y;
   for(let i=1;i<path.length;i++)if(!inside(path[i])){const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y;
     const tx=dx?((node.x+(dx>0?x:-x))-a.x)/dx:Infinity,ty=dy?((node.y+(dy>0?y:-y))-a.y)/dy:Infinity,t=Math.min(tx,ty);
     return [{x:a.x+dx*t,y:a.y+dy*t},...path.slice(i)];
   }return [];
 };
 return trim(trim(points,parent).reverse(),child).reverse();
}
export function roadsMarkup(visible,scale,selected){
 const index=new Map(visible.map(n=>[n.id,n]));
 const paths=visible.filter(n=>n.parent&&index.has(n.parent)).map(n=>{
   const parent=index.get(n.parent),points=clippedRoad(n.road||[],parent,n,scale);if(points.length<2)return '';
   const d=points.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' '),active=n.id===selected||parent.id===selected;
   return `<g aria-label="${escape(parent.title)} → ${escape(n.title)}" class="map-connection"><title>${escape(parent.title)} → ${escape(n.title)}</title><path class="map-road-halo" vector-effect="non-scaling-stroke" d="${d}"/><path class="map-road ${active?'active':''}" vector-effect="non-scaling-stroke" marker-end="url(#map-road-arrow)" d="${d}"/></g>`;
 }).join('');
 return `<defs><marker id="map-road-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${10/scale}" markerHeight="${10/scale}" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10Z" fill="var(--ui-secondary)"/></marker></defs>${paths}`;
}
// Terrain detail depends on tile size, independently of card reveal/collision decisions.
export function terrainNodes(layout,scale){const pixels=TILE*scale,depth=pixels<8?1:pixels<14?2:Infinity;return layout.nodes.filter(n=>n.depth<=depth);}
export function terrainMarkup(layout,visible,scale,{pan,width,height,selected,rotation=0}) {
  const root=layout.nodes[0];if(!root)return '';
  const regions=terrainNodes(layout,scale),owners=new Map();for(const n of regions)for(const key of n.tiles)owners.set(key,n);
  const related=relatedNodeIds(layout,selected);
  const tiles=[];
  for(const key of root.tiles){const [q,r]=tileCoords(key),center=rotatePoint(tileCenter(q,r),rotation),x=center.x*scale+pan.x,y=center.y*scale+pan.y;
    if(x< -TILE*scale||y< -TILE*scale||x>width+TILE*scale||y>height+TILE*scale)continue;
    const owner=owners.get(key)||root,color=mapTheme(owner,layout).fill;
    tiles.push(`<polygon points="${hexPoints(q,r).map(p=>p.join(',')).join(' ')}" fill="${color}" fill-opacity="${related&&!related.has(owner.id)?.16:1}" stroke="var(--ui-tile-edge)" stroke-width="${.8/scale}"/>`);
  }
  const borders=regions.filter(n=>n.parent).map(n=>`<path d="${n.border}" fill="none" stroke="${mapColor(n,layout)}" stroke-opacity="${related&&!related.has(n.id)?.12:.65}" stroke-width="${(n.depth===1?4.5:n.depth===2?3:1.5)/scale}"/>`).join('');
  const hubs=visible.filter(n=>n.hubTiles.size>1).map(n=>`<path d="${territoryPath(n.hubTiles)}" fill="none" stroke="${mapColor(n,layout)}" stroke-opacity="${related&&!related.has(n.id)?.16:1}" stroke-width="${2.6/scale}"/>`).join('');
  return `<g class="map-terrain" transform="rotate(${rotation})" pointer-events="none">${tiles.join('')}${borders}${hubs}</g>`;
}

export function gatesMarkup(visible,scale,selected){
 const ids=new Set(visible.map(n=>n.id));
 return visible.filter(n=>n.gate&&ids.has(n.parent)).map(n=>{
   const [a,b]=n.gate,angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
   return `<g class="map-gate ${n.id===selected||n.parent===selected?'active':''}" transform="translate(${(a.x+b.x)/2},${(a.y+b.y)/2}) rotate(${angle}) scale(${1/scale})" aria-label="Parent to ${escape(n.title)}"><title>Parent → ${escape(n.title)}</title><path d="M-9 0H9M3 -6L9 0L3 6"/></g>`;
 }).join('');
}

export function mapBreadcrumb(layout,id){return mapAncestry(layout,id).map(n=>`<button type="button" data-map-ancestor="${escape(n.id)}">${escape(n.title)}</button>`).join('<span aria-hidden="true">›</span>');}
// mapView has already rotated the roads. Convert the viewport just once per
// draw, allowing for the non-scaling SVG strokes in style.css.
function roadBounds({pan,width,height},scale,pad){
 return {left:(-pan.x-pad)/scale,right:(width-pan.x+pad)/scale,
  top:(-pan.y-pad)/scale,bottom:(height-pan.y+pad)/scale};
}
function outside(p,r){
 return (p.x<r.left?1:p.x>r.right?2:0)|(p.y<r.top?4:p.y>r.bottom?8:0);
}
function mayReach(points,r){
 let common=15;
 for(const point of points){common&=outside(point,r);if(!common)return true;}
 return false;
}
function crosses(a,b,r){
 const first=outside(a,r),last=outside(b,r);
 if(!first||!last)return true;
 if(first&last)return false;
 // The projections on both axes overlap. Test the segment normal too
 // so a diagonal passing outside a corner doesn't start an animation.
 const dx=b.x-a.x,dy=b.y-a.y;
 return Math.abs(dx*(r.top+r.bottom-2*a.y)-dy*(r.left+r.right-2*a.x))
  <=Math.abs(dx)*(r.bottom-r.top)+Math.abs(dy)*(r.right-r.left);
}
const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
function bendCrosses(a,b,c,r,tolerance,depth=0){
 const first=outside(a,r),last=outside(c,r);
 if(!first||!last)return true;
 if(first&last&outside(b,r))return false;
 // Subdivide only at ambiguous corners, stopping at subpixel precision.
 if(depth>=12||Math.max(Math.abs(a.x+c.x-2*b.x),Math.abs(a.y+c.y-2*b.y))<=tolerance)return crosses(a,c,r);
 const ab=midpoint(a,b),bc=midpoint(b,c),mid=midpoint(ab,bc);
 return bendCrosses(a,ab,mid,r,tolerance,depth+1)||bendCrosses(mid,bc,c,r,tolerance,depth+1);
}
export function riverMarkup(visible,scale,selected,onScreen=()=>true,related=null,viewport=null){
 const index=new Map(visible.map(n=>[n.id,n])),routes=[];
 const bank=viewport&&roadBounds(viewport,scale,5),ripple=viewport&&roadBounds(viewport,scale,.8);
 for(const n of visible){
  const p=index.get(n.parent);
  if(!p||!n.road?.length)continue;
  const keep=onScreen(n)||onScreen(p);
  if(!keep&&(!bank||!mayReach(n.road,bank)))continue;
  const points=clippedRoad(n.road,p,n,scale);
  if(points.length<2)continue;
  let from=points[0],d=`M${from.x},${from.y}`,flow=!ripple,paint=keep;
  for(let i=1;i<points.length-1;i++){
   const a=points[i-1],b=points[i],c=points[i+1],t=.18;
   const enter={x:b.x+(a.x-b.x)*t,y:b.y+(a.y-b.y)*t},exit={x:b.x+(c.x-b.x)*t,y:b.y+(c.y-b.y)*t};
   flow ||= crosses(from,enter,ripple)||bendCrosses(enter,b,exit,ripple,.4/scale);
   paint ||= flow||crosses(from,enter,bank)||bendCrosses(enter,b,exit,bank,.4/scale);
   d+=`L${enter.x},${enter.y}Q${b.x},${b.y} ${exit.x},${exit.y}`;
   from=exit;
  }
  const end=points.at(-1);
  flow ||= crosses(from,end,ripple);
  if(!paint&&!flow&&!crosses(from,end,bank))continue;
  d+=`L${end.x},${end.y}`;
  routes.push({d,flow,dimmed:related&&!related.has(n.id),active:selected===n.id||selected===p.id,label:escape(p.title)+' → '+escape(n.title)});
 }
 // Paint the network in layers: a later branch bank must never cover another road bed.
 return ['river-bank','river-bed','river-ripple'].map(layer=>routes.map(r=>layer==='river-ripple'&&!r.flow?'':`<g opacity="${r.dimmed?.15:1}" class="${layer==='river-bed'?'map-river ':''}${r.active?'active':''}" aria-label="${r.label}"><title>${r.label}</title><path class="${layer}" d="${r.d}" vector-effect="non-scaling-stroke"/></g>`).join('')).join('');
}
