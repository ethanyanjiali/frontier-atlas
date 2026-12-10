import {hexPolygon,tileAncestry} from './graph-tiles.js';
import {mapTheme,mapColor} from './graph-theme.js';
export {mapColor};
export {cityMarkup} from './graph-city.js';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const borderWidth=depth=>depth===0?6:depth===1?4.5:depth===2?3:Math.max(1.2,3-(depth-2)*.5);
export function tileTerrain(layout,visible,scale,{selected}){
 const chain=new Set(tileAncestry(layout,selected).map(n=>n.id));
 const related=n=>!selected||chain.has(n.id)||tileAncestry(layout,n.id).some(p=>p.id===selected);
 return visible.map(n=>{const theme=mapTheme(n,layout),points=hexPolygon(n.x,n.y,n.radius).map(p=>p.join(',')).join(' ');
 return `<polygon class="subdivision-region" points="${points}" fill="${theme.fill}" fill-opacity="${related(n)?.83:.25}" stroke="${theme.border}" stroke-opacity="${related(n)?1:.45}" stroke-width="${borderWidth(n.depth)+(selected===n.id?1:0)}" vector-effect="non-scaling-stroke"><title>${escape(tileAncestry(layout,n.id).map(p=>p.title).join(' → '))}</title></polygon>`;
 }).join('');
}
function edgeEndpoints(parent,child,scale){
 const dx=child.x-parent.x,dy=child.y-parent.y;
 const trim=n=>Math.min(dx?(n.width/2+8)/scale/Math.abs(dx):Infinity,dy?(n.height/2+8)/scale/Math.abs(dy):Infinity);
 const a=trim(parent),b=trim(child);if(a+b>=1)return null;
 return [{x:parent.x+dx*a,y:parent.y+dy*a},{x:child.x-dx*b,y:child.y-dy*b}];
}
// Shortest visible polyline around other cards; no fixed old direction survives a layout change.
export function roadRoute(parent,child,visible,scale){
 const ends=edgeEndpoints(parent,child,scale);if(!ends)return [];
 const boxes=visible.filter(n=>n.id!==parent.id&&n.id!==child.id).map(n=>({left:n.x-(n.width/2+7)/scale,right:n.x+(n.width/2+7)/scale,top:n.y-(n.height/2+7)/scale,bottom:n.y+(n.height/2+7)/scale}));
 const blocked=(a,b)=>boxes.some(box=>{
   let lo=0,hi=1;for(const [axis,min,max] of [['x',box.left+1e-6,box.right-1e-6],['y',box.top+1e-6,box.bottom-1e-6]]){
     const delta=b[axis]-a[axis];if(Math.abs(delta)<1e-12){if(a[axis]<=min||a[axis]>=max)return false;continue;}
     const first=(min-a[axis])/delta,last=(max-a[axis])/delta;lo=Math.max(lo,Math.min(first,last));hi=Math.min(hi,Math.max(first,last));if(lo>=hi)return false;
   }return lo<hi;
 });
 if(!blocked(...ends))return ends;
 const points=[...ends,...boxes.flatMap(b=>[{x:b.left,y:b.top},{x:b.right,y:b.top},{x:b.right,y:b.bottom},{x:b.left,y:b.bottom}])],cost=points.map(()=>Infinity),prev=new Map(),done=new Set();cost[0]=0;
 while(done.size<points.length){let u=-1;for(let i=0;i<points.length;i++)if(!done.has(i)&&(u<0||cost[i]<cost[u]))u=i;if(u<0||!Number.isFinite(cost[u]))break;if(u===1){const path=[];for(let k=1;k!==undefined;k=prev.get(k))path.unshift(points[k]);return path;}done.add(u);
   for(let v=0;v<points.length;v++)if(!done.has(v)&&!blocked(points[u],points[v])){const next=cost[u]+Math.hypot(points[u].x-points[v].x,points[u].y-points[v].y);if(next<cost[v]){cost[v]=next;prev.set(v,u);}}
 }return [];
}
export function tileRoads(visible,scale,selected){
 const index=new Map(visible.map(n=>[n.id,n]));
 return `<defs><marker id="subdivision-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${8/scale}" markerHeight="${8/scale}" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10Z" fill="var(--ui-secondary)"/></marker></defs>`+visible.filter(n=>index.has(n.parent)).map(n=>{
 const p=index.get(n.parent),ends=roadRoute(p,n,visible,scale);if(ends.length<2)return '';const d=ends.map((point,i)=>`${i?'L':'M'}${point.x},${point.y}`).join(' '),active=n.id===selected||p.id===selected;
 return `<g class="subdivision-road ${active?'active':''}" aria-label="${escape(p.title)} → ${escape(n.title)}"><title>${escape(p.title)} → ${escape(n.title)}</title><path class="road-ground" d="${d}" vector-effect="non-scaling-stroke"/><path class="road-flow" d="${d}" vector-effect="non-scaling-stroke" marker-end="url(#subdivision-arrow)"/></g>`;
 }).join('');
}
export function tileBreadcrumb(layout,id){return tileAncestry(layout,id).map(n=>`<button type="button" data-map-ancestor="${escape(n.id)}">${escape(n.title)}</button>`).join('<span aria-hidden="true">›</span>');}
