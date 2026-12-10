import {balanceGraphBranches} from './graph-radial.js';
// Conservative local compaction, not a fresh tree layout. Never mutates its input.
export function relayoutNodes(input){
  const nodes=structuredClone(input),index=new Map(nodes.map(n=>[n.id,n]));
  const active=nodes.filter(n=>{let current=n;const seen=new Set();while(current&&!seen.has(current.id)){seen.add(current.id);if(current.archivedAt)return false;current=index.get(current.parent);}return true;});
  const root=active.find(n=>!n.parent);if(!root)return nodes;
  const original=new Map(active.map(n=>[n.id,{x:n.x,y:n.y}]));
  const children=new Map();for(const n of active){if(!children.has(n.parent))children.set(n.parent,[]);children.get(n.parent).push(n);}
  const branch=new Map();
  function subtree(n){if(branch.has(n.id))return branch.get(n.id);const result=[n];branch.set(n.id,result);for(const child of children.get(n.id)||[])result.push(...subtree(child));return result;}
  subtree(root);
  const width=n=>Math.max(n.parent?110:100,Math.min(210,n.title.length*6.7+42));
  function compactAxis(axis,half,maxGap){
    const sorted=[...active].sort((a,b)=>a[axis]-b[axis]);let edge=-Infinity,removed=0;
    const before=root[axis];
    for(const n of sorted){const left=n[axis]-half(n),right=n[axis]+half(n);if(left-edge>maxGap&&Number.isFinite(edge))removed+=left-edge-maxGap;n[axis]-=removed;edge=Math.max(edge,right);}
    const offset=before-root[axis];for(const n of active)n[axis]+=offset;
  }
  // Remove empty horizontal/vertical bands without disturbing relative order within occupied bands.
  compactAxis('x',n=>width(n)/2,140);compactAxis('y',()=>30,100);
  function translate(n,dx,dy){if(n===root)return;for(const child of branch.get(n.id)||[n]){child.x+=dx;child.y+=dy;}}
  const pairs=()=>{
    const grid=new Map(),found=[],seen=new Set(),cell=220;
    for(const n of active){
      const keys=[];for(let x=Math.floor((n.x-width(n)/2-8)/cell);x<=Math.floor((n.x+width(n)/2+8)/cell);x++)for(let y=Math.floor((n.y-38)/cell);y<=Math.floor((n.y+38)/cell);y++)keys.push(x+','+y);
      for(const key of keys){for(const other of grid.get(key)||[]){const pair=[n.id,other.id].sort().join('\0');if(!seen.has(pair)){seen.add(pair);found.push([other,n]);}}if(!grid.has(key))grid.set(key,[]);grid.get(key).push(n);}
    }return found;
  };
  function separate(){
    let largest=0;
    for(const [a,b] of pairs()){
      const dx=b.x-a.x,dy=b.y-a.y,overlapX=(width(a)+width(b))/2+12-Math.abs(dx),overlapY=72-Math.abs(dy);
      if(overlapX<=0||overlapY<=0)continue;
      const horizontal=overlapX<overlapY,amount=(horizontal?overlapX:overlapY)+.5;
      const direction=Math.sign(horizontal?dx:dy)||Math.sign(horizontal?original.get(b.id).x-original.get(a.id).x:original.get(b.id).y-original.get(a.id).y)||1;
      const mx=horizontal?amount*direction:0,my=horizontal?0:amount*direction;
      const aContainsB=branch.get(a.id)?.some(n=>n.id===b.id),bContainsA=branch.get(b.id)?.some(n=>n.id===a.id);
      if(a===root||aContainsB)translate(b,mx,my);
      else if(b===root||bContainsA)translate(a,-mx,-my);
      else{translate(a,-mx/2,-my/2);translate(b,mx/2,my/2);}
      largest=Math.max(largest,amount);
    }
    return largest;
  }
  for(let iteration=0;iteration<60;iteration++){
    let largest=0;
    for(const n of active){
      const parent=index.get(n.parent);if(!parent||parent.archivedAt)continue;
      const dx=n.x-parent.x,dy=n.y-parent.y,distance=Math.hypot(dx,dy),maximum=parent===root?270:180;
      if(distance>maximum+.5){const amount=(distance-maximum)*.4;translate(n,-dx/distance*amount,-dy/distance*amount);largest=Math.max(largest,amount);}
    }
    largest=Math.max(largest,separate());
    if(largest<.5)break;
  }
  // Collision resolution has priority over soft edge-length targets in dense regions.
  for(let i=0;i<80;i++)if(separate()<.1)break;
  // A short edge can still run back through an ancestor or a sibling branch.
  // Keep each top-level branch's side, then give its sibling subtrees separate
  // vertical lanes. Move whole subtrees so unrelated local geometry survives.
  function orient(parent,direction){
    for(const child of children.get(parent.id)||[]){
      const outward=parent===root?(Math.sign(child.x-root.x)||direction):direction;
      if(parent!==root){
        const minimum=(width(parent)+width(child))/2+24;
        const advance=(child.x-parent.x)*outward;
        if(advance<minimum)translate(child,(minimum-advance)*outward,0);
      }
      orient(child,outward);
    }
  }
  function lanes(parent){
    const siblings=children.get(parent.id)||[];
    for(const child of siblings)lanes(child);
    if(siblings.length<2)return;
    const groups=parent===root?[-1,1].map(direction=>siblings.filter(n=>(Math.sign(n.x-root.x)||1)===direction)):[siblings];
    for(const group of groups)pack(group);
  }
  function pack(siblings){
    if(siblings.length<2)return;
    const bands=siblings.map(n=>{
      const members=branch.get(n.id);
      return {n,low:Math.min(...members.map(m=>m.y-36)),high:Math.max(...members.map(m=>m.y+36)),dy:0};
    }).sort((a,b)=>a.n.y-b.n.y||a.n.id.localeCompare(b.n.id));
    let edge=-Infinity;
    for(const band of bands){band.dy=Math.max(0,edge+16-band.low);edge=band.high+band.dy;}
    // Center the necessary expansion on the existing sibling group.
    const offset=bands.reduce((sum,b)=>sum+b.dy,0)/bands.length;
    for(const b of bands)translate(b.n,0,b.dy-offset);
  }
  for(let i=0;i<12;i++){
    orient(root,1);lanes(root);
    if(separate()<.1)break;
  }
  balanceGraphBranches(active,root,width);
  // Keep unchanged coordinates exact and round only moved points for stable persistence.
  for(const n of active){const before=original.get(n.id);if(Math.hypot(n.x-before.x,n.y-before.y)<.5){n.x=before.x;n.y=before.y;}else{n.x=Math.round(n.x*10)/10;n.y=Math.round(n.y*10)/10;}}
  root.x=original.get(root.id).x;root.y=original.get(root.id).y;
  return nodes;
}
