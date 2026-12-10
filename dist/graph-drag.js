export function branchIds(nodes,id){
  const children=new Map();for(const n of nodes){if(!children.has(n.parent))children.set(n.parent,[]);children.get(n.parent).push(n.id);}
  const ids=new Set(),pending=[id];while(pending.length){const next=pending.pop();if(ids.has(next))continue;ids.add(next);pending.push(...children.get(next)||[]);}return ids;
}
export function dropTarget(nodes,excluded,point,{scale,pan,width,height}){
  if(width!==undefined&&(point.x<0||point.x>width||point.y<0||point.y>height))return null;
  let target=null,distance=Infinity;
  for(const n of nodes){
    if(excluded.has(n.id))continue;
    const dx=point.x-(n.x*scale+pan.x),dy=point.y-(n.y*scale+pan.y);
    if(Math.abs(dx)<=n.width/2&&Math.abs(dy)<=n.height/2&&Math.hypot(dx,dy)<distance){target=n;distance=Math.hypot(dx,dy);}
  }return target;
}
