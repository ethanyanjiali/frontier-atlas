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

// Screen-space packing only; never write these positions back to graph records.
// Reserve whole sibling footprints so later branches cannot interleave their cards.
export function separateCards(nodes,scale){
  const zoom=Number.isFinite(scale)&&scale>0?scale:1,gap=72,cell=256,buckets=new Map(),placed=new Map();
  const cells=box=>{const keys=[];for(let x=Math.floor(box.left/cell);x<=Math.floor(box.right/cell);x++)for(let y=Math.floor(box.top/cell);y<=Math.floor(box.bottom/cell);y++)keys.push(x+','+y);return keys;};
  const boxAt=(n,x,y)=>({left:x-n.width/2-gap/2,right:x+n.width/2+gap/2,top:y-n.height/2-gap/2,bottom:y+n.height/2+gap/2});
  const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  const free=box=>{const seen=new Set();for(const key of cells(box))for(const other of buckets.get(key)||[]){if(seen.has(other))continue;seen.add(other);if(overlaps(box,other))return false;}return true;};
  const bounds=items=>{const boxes=items.map(n=>boxAt(n,n.x,n.y));return {left:Math.min(...boxes.map(b=>b.left)),right:Math.max(...boxes.map(b=>b.right)),top:Math.min(...boxes.map(b=>b.top)),bottom:Math.max(...boxes.map(b=>b.bottom))};};
  const shift=(box,x,y)=>({left:box.left+x,right:box.right+x,top:box.top+y,bottom:box.bottom+y});
  const groups=[],siblings=new Map();
  for(const n of nodes){
    // Root branches retain their broad free-form anchors. Their descendants are
    // packed as families, rather than individually around those anchors.
    if(n.depth<2){groups.push([n]);continue;}
    if(!siblings.has(n.parent)){const group=[];siblings.set(n.parent,group);groups.push(group);}
    siblings.get(n.parent).push(n);
  }
  for(const group of groups){
    const parent=placed.get(group[0].parent);
    let items=group.map(n=>({...n,x:n.x*zoom+(parent?.dx||0),y:n.y*zoom+(parent?.dy||0)}));
    let box=bounds(items);
    if(items.length>1){
      const width=Math.max(...items.map(n=>n.width))+gap,height=Math.max(...items.map(n=>n.height))+gap;
      const cols=Math.ceil(Math.sqrt(items.length*height/width)),rows=Math.ceil(items.length/cols);
      const scattered=box.right-box.left>cols*width*1.5||box.bottom-box.top>rows*height*1.5;
      const colliding=items.some((n,i)=>items.slice(0,i).some(other=>overlaps(boxAt(n,n.x,n.y),boxAt(other,other.x,other.y))));
      if(scattered||colliding||!free(box)){
        const cx=items.reduce((v,n)=>v+n.x,0)/items.length,cy=items.reduce((v,n)=>v+n.y,0)/items.length;
        let vx=cx-(parent?.x||0),vy=cy-(parent?.y||0),length=Math.hypot(vx,vy);
        if(length<1){vx=1;vy=0;length=1;}
        vx/=length;vy/=length;
        const distance=Math.max(cols*width,rows*height)/2+Math.max(parent?.width||0,parent?.height||0)/2+gap;
        const centerX=(parent?.x||0)+vx*distance,centerY=(parent?.y||0)+vy*distance;
        items=items.map((n,i)=>({...n,x:centerX+(i%cols-(cols-1)/2)*width,y:centerY+(Math.floor(i/cols)-(rows-1)/2)*height}));
        box=bounds(items);
      }
    }
    let dx=0,dy=0;
    if(!free(box)){
      const step=160;let found=false;
      for(let ring=1;!found;ring++){
        const offsets=[];for(let a=-ring;a<=ring;a++)for(const b of [-ring,ring]){offsets.push([b,a]);if(Math.abs(a)!==ring)offsets.push([a,b]);}
        offsets.sort((a,b)=>a[0]*a[0]+a[1]*a[1]-b[0]*b[0]-b[1]*b[1]||Math.abs(b[0])-Math.abs(a[0])||b[0]-a[0]||a[1]-b[1]);
        for(const [x,y] of offsets)if(free(shift(box,x*step,y*step))){dx=x*step;dy=y*step;found=true;break;}
      }
    }
    const reserved=shift(box,dx,dy);
    for(const key of cells(reserved)){if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(reserved);}
    for(let i=0;i<items.length;i++){
      const n=items[i],x=n.x+dx,y=n.y+dy;
      placed.set(n.id,{...n,x,y,dx:x-group[i].x*zoom,dy:y-group[i].y*zoom});
    }
  }
  return nodes.map(n=>({...n,x:placed.get(n.id).x/zoom,y:placed.get(n.id).y/zoom}));
}
