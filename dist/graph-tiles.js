// Semantic hex subdivision: hidden descendants consume no visible tile geometry.
const SQRT3=Math.sqrt(3);
export function hexPolygon(x,y,radius){return Array.from({length:6},(_,i)=>{const a=(60*i-30)*Math.PI/180;return [x+radius*Math.cos(a),y+radius*Math.sin(a)];});}
function ringCells(radius){
 const cells=[];for(let q=-radius;q<=radius;q++)for(let r=-radius;r<=radius;r++)if(Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r))===radius)cells.push({q,r,x:SQRT3*(q+r/2),y:1.5*r});
 return cells.sort((a,b)=>Math.atan2(a.y,a.x)-Math.atan2(b.y,b.x));
}
export function createTiles(input){
 const children=new Map();for(const source of input){if(!children.has(source.parent))children.set(source.parent,[]);children.get(source.parent).push(source);}
 const sourceRoot=input.find(n=>!n.parent&&!n.archivedAt),nodes=[],index=new Map();if(!sourceRoot)return {nodes,index,maxDepth:0};
 function visit(source,depth,x,y,radius){
   const n={...source,x,y,radius,depth,width:160,height:56,kids:[],descendants:0};nodes.push(n);index.set(n.id,n);
   const kids=(children.get(n.id)||[]).filter(c=>!c.archivedAt),ring=Math.max(1,Math.ceil(kids.length/6)),cells=ringCells(ring);
   // Every child polygon lies inside its parent's incircle, with room for its border.
   const childRadius=radius*.82/(SQRT3*ring+1);
   kids.forEach((child,i)=>{const cell=cells[Math.floor(i*cells.length/kids.length)],c=visit(child,depth+1,x+cell.x*childRadius,y+cell.y*childRadius,childRadius);n.kids.push(c.id);n.descendants+=c.descendants+1;});
   return n;
 }
 const root=visit(sourceRoot,0,0,0,1800);
 const pair=(a,b)=>Math.min(a.x!==b.x?((a.width+b.width)/2+18)/Math.abs(a.x-b.x):Infinity,a.y!==b.y?88/Math.abs(a.y-b.y):Infinity);
 for(const n of nodes)n.minimum=n.parent?Math.max(0,...nodes.filter(p=>p.id!==n.id&&p.depth<=n.depth).map(p=>pair(n,p))):0;
 function thresholds(n,inherited=0){n.showScale=inherited;n.revealScale=n.kids.length?Math.max(inherited,...n.kids.map(id=>index.get(id).minimum)):Infinity;for(const id of n.kids)thresholds(index.get(id),n.revealScale);}
 thresholds(root);
 return {nodes,index,maxDepth:Math.max(...nodes.map(n=>n.depth)),bounds:{x:-root.radius,y:-root.radius,width:2*root.radius,height:2*root.radius}};
}
export function tileView(layout,scale){
 const visible=layout.nodes.filter(n=>scale+1e-8>=n.showScale),shown=new Set(visible.map(n=>n.id));
 return visible.map(n=>({...n,expanded:n.kids.length>0&&n.kids.every(id=>shown.has(id)),hiddenCount:n.kids.some(id=>!shown.has(id))?n.descendants:0}));
}
export function tileAncestry(layout,id){const path=[];for(let n=layout.index.get(id);n;n=layout.index.get(n.parent))path.unshift(n);return path;}
export function tileFocus(layout,id){const n=layout.index.get(id);if(!n)return null;const targets=[n,...n.kids.map(k=>layout.index.get(k))];return {scale:Math.max(n.showScale,n.kids.length?n.revealScale:0)+.02,x:(Math.min(...targets.map(c=>c.x))+Math.max(...targets.map(c=>c.x)))/2,y:(Math.min(...targets.map(c=>c.y))+Math.max(...targets.map(c=>c.y)))/2};}
