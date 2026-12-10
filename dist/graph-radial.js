// Graph-only fallback for crowded, one-sided layouts. Tile geometry never uses this.
export function balanceGraphBranches(nodes,root,width){
 const children=new Map();for(const n of nodes){if(!children.has(n.parent))children.set(n.parent,[]);children.get(n.parent).push(n);}
 const top=children.get(root.id)||[];if(top.length<4)return false;
 const extent={w:Math.max(...nodes.map(n=>n.x))-Math.min(...nodes.map(n=>n.x))+200,h:Math.max(...nodes.map(n=>n.y))-Math.min(...nodes.map(n=>n.y))+72};
 const oneSide=Math.max(top.filter(n=>n.x>=root.x).length,top.filter(n=>n.x<=root.x).length)/top.length;
 if(extent.h<=extent.w*1.45&&oneSide<.8)return false;
 const weight=new Map();function measure(n){const kids=children.get(n.id)||[];const v=kids.length?kids.reduce((s,c)=>s+measure(c),0):1;weight.set(n.id,v);return v;}measure(root);
 // Preserve clockwise branch order and choose a rotation closest to current directions.
 top.sort((a,b)=>Math.atan2(a.y-root.y,a.x-root.x)-Math.atan2(b.y-root.y,b.x-root.x)||a.id.localeCompare(b.id));
 const total=top.reduce((s,n)=>s+Math.sqrt(weight.get(n.id)),0);let cursor=0;const sectors=top.map(n=>{const span=2*Math.PI*Math.sqrt(weight.get(n.id))/total,sector={n,start:cursor,span};cursor+=span;return sector;});
 let sx=0,sy=0;for(const s of sectors){const delta=Math.atan2(s.n.y-root.y,s.n.x-root.x)-(s.start+s.span/2);sx+=Math.cos(delta);sy+=Math.sin(delta);}const rotation=Math.atan2(sy,sx);
 const positions=[];
 function place(n,start,span,depth){const angle=start+span/2;positions.push({n,x:Math.cos(angle)*depth*230,y:Math.sin(angle)*depth*230});const kids=children.get(n.id)||[],sum=kids.reduce((s,c)=>s+weight.get(c.id),0);let next=start;for(const c of kids){const slice=span*weight.get(c.id)/sum;place(c,next,slice,depth+1);next+=slice;}}
 for(const s of sectors)place(s.n,s.start+rotation,s.span*.92,1);
 // Relax individual cards rather than scaling the entire map for one crowded sector.
 const all=[{n:root,x:0,y:0},...positions],byId=new Map(all.map(p=>[p.n.id,p]));
 for(let iteration=0;iteration<240;iteration++){
  if(iteration<180)for(const p of positions){const parent=byId.get(p.n.parent);if(!parent)continue;const dx=p.x-parent.x,dy=p.y-parent.y,d=Math.hypot(dx,dy);if(d>230){const pull=(d-230)*.035;p.x-=dx/d*pull;p.y-=dy/d*pull;}}
  let largest=0;
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
   const a=all[i],b=all[j],dx=b.x-a.x,dy=b.y-a.y,ox=(width(a.n)+width(b.n))/2+20-Math.abs(dx),oy=88-Math.abs(dy);if(ox<=0||oy<=0)continue;
   const horizontal=ox<oy,amount=(horizontal?ox:oy)+.1,sign=Math.sign(horizontal?dx:dy)||1,mx=horizontal?amount*sign:0,my=horizontal?0:amount*sign;
   if(a.n===root){b.x+=mx;b.y+=my;}else{a.x-=mx/2;a.y-=my/2;b.x+=mx/2;b.y+=my/2;}largest=Math.max(largest,amount);
  }
  if(iteration>=180&&largest<.01)break;
 }
 for(const p of positions){p.n.x=root.x+p.x;p.n.y=root.y+p.y;}
 return true;
}
