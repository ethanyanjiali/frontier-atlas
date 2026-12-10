// A derived layout only: saved node identities, titles, and archives stay unchanged.
export function createLayout(nodes){
  const index=new Map(nodes.map(n=>[n.id,n])),children=new Map();
  for(const n of nodes){if(!children.has(n.parent))children.set(n.parent,[]);children.get(n.parent).push(n);}
  const layers=[],ordered=[],root=nodes.find(n=>!n.parent);
  if(!root)return {nodes:[],index:new Map(),maxDepth:0};
  let frontier=[root],depth=0;
  while(frontier.length){
    const layer=frontier.filter(n=>!n.archivedAt);
    layers.push(layer.map((n,i)=>({...n,depth,
      x:Number.isFinite(n.x)?(n.x-root.x)*3:depth*440,
      y:Number.isFinite(n.y)?(n.y-root.y)*3:(i-(layer.length-1)/2)*260,
      descendants:0})));
    ordered.push(...layers[depth]);
    frontier=layer.flatMap(n=>children.get(n.id)||[]);depth++;
  }
  const positions=new Map(ordered.map(n=>[n.id,n]));
  for(let i=ordered.length-1;i>=0;i--){const n=ordered[i],p=positions.get(n.parent);if(p)p.descendants+=n.descendants+1;}
  return {nodes:ordered,index:positions,maxDepth:Math.max(0,layers.length-1)};
}

export function scaleForLevel(level,overviewScale){
  return overviewScale*(level<=0?.2:level===1?.45:.65+(level-2)*.4);
}

export function detailLevel(scale,overviewScale,maxDepth){
  const ratio=scale/overviewScale;
  const level=ratio<.45?0:ratio<.65?1:2+Math.floor((ratio-.65)/.4+1e-8);
  return Math.min(Math.max(0,maxDepth),level);
}

export function labelLines(title){
  const lines=[];let line='';
  for(const word of title.match(/\S{1,23}/g)||['']){
    if(line.length+word.length+1>23){lines.push(line);line=word;}else line+=(line?' ':'')+word;
  }
  if(line)lines.push(line);return lines;
}

export function screenSize(n){
  const lines=labelLines(n.title),root=!n.parent;
  return {lines,width:Math.max(root?100:166,Math.max(...lines.map(s=>s.length))*9.5+(root?30:46)),height:lines.length*23+26+(n.descendants?25:0)};
}

export function visibleNodes(layout,scale,level){
  // Eligibility is depth-based for the whole layer. Layout/camera clipping must not
  // silently hide an individual sibling just because its label is crowded.
  const visible=layout.nodes.filter(n=>n.depth<=level).map(n=>({...n,...screenSize(n),hiddenCount:n.descendants,shownCount:1}));
  const shown=new Map(visible.map(n=>[n.id,n]));
  for(let i=visible.length-1;i>=0;i--){const n=visible[i],p=shown.get(n.parent);n.hiddenCount=n.descendants-n.shownCount+1;if(p)p.shownCount+=n.shownCount;}
  return separateCards(visible,scale);
}

// Screen-space packing: preserve clear anchors, displace only colliding cards.
// Descendants follow their parent's displacement, keeping branches together.
// A spatial hash keeps dense graphs bounded without dropping any siblings.
export function separateCards(nodes,scale){
  const zoom=Number.isFinite(scale)&&scale>0?scale:1,gap=18,cell=256,buckets=new Map(),placed=new Map();
  const cells=box=>{const keys=[];for(let x=Math.floor(box.left/cell);x<=Math.floor(box.right/cell);x++)for(let y=Math.floor(box.top/cell);y<=Math.floor(box.bottom/cell);y++)keys.push(x+','+y);return keys;};
  const boxAt=(n,x,y)=>({left:x-n.width/2-gap/2,right:x+n.width/2+gap/2,top:y-n.height/2-gap/2,bottom:y+n.height/2+gap/2});
  const free=box=>{const seen=new Set();for(const key of cells(box))for(const other of buckets.get(key)||[]){if(seen.has(other))continue;seen.add(other);if(box.left<other.right&&box.right>other.left&&box.top<other.bottom&&box.bottom>other.top)return false;}return true;};
  return nodes.map(n=>{
    const parent=placed.get(n.parent),anchorX=n.x*zoom+(parent?.dx||0),anchorY=n.y*zoom+(parent?.dy||0);
    let x=anchorX,y=anchorY,box=boxAt(n,x,y);
    if(!free(box)){
      const step=Math.max(80,Math.min(180,n.width*.7));let found=false;
      // Expand in both axes; no single vertical lane for a crowded branch.
      for(let ring=1;!found;ring++){
        const offsets=[];for(let a=-ring;a<=ring;a++)for(const b of [-ring,ring]){offsets.push([b,a]);if(Math.abs(a)!==ring)offsets.push([a,b]);}
        offsets.sort((a,b)=>a[0]*a[0]+a[1]*a[1]-b[0]*b[0]-b[1]*b[1]||Math.abs(b[0])-Math.abs(a[0])||b[0]-a[0]||a[1]-b[1]);
        for(const [dx,dy] of offsets){const candidate=boxAt(n,anchorX+dx*step,anchorY+dy*step);if(free(candidate)){x=anchorX+dx*step;y=anchorY+dy*step;box=candidate;found=true;break;}}
      }
    }
    for(const key of cells(box)){if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(box);}
    placed.set(n.id,{dx:x-n.x*zoom,dy:y-n.y*zoom});return {...n,x:x/zoom,y:y/zoom};
  });
}
