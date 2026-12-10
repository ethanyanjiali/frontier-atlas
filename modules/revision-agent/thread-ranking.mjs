// Pure hierarchy-distance ranking shared by Understanding's discussion picker.
export function rankedDiscussions(nodeId,{nodes,artifacts,threads}){
 const byId=new Map(nodes.map(n=>[n.id,n])),byArtifact=new Map(artifacts.map(a=>[a.id,a])),neighbors=new Map(nodes.map(n=>[n.id,[]]));
 for(const n of nodes)if(byId.has(n.parent)){neighbors.get(n.id).push(n.parent);neighbors.get(n.parent).push(n.id);}
 const distances=new Map(),queue=byId.has(nodeId)?[nodeId]:[];
 if(queue.length)distances.set(nodeId,0);
 for(const id of queue)for(const neighbor of neighbors.get(id))if(!distances.has(neighbor)){distances.set(neighbor,distances.get(id)+1);queue.push(neighbor);}
 const timestamp=value=>{const time=Date.parse(value);return Number.isFinite(time)?time:0;};
 return Object.values(threads).filter(t=>!t.archivedAt&&t.messages.some(m=>m.role==='user'||m.role==='assistant')).map(t=>{
  const artifact=t.owner.type==='artifact'?byArtifact.get(t.owner.id):null;
  const links=t.owner.type==='node'?[t.owner.id]:artifact?.deletedAt?[]:artifact?.nodeIds||[];
  const distance=Math.min(Infinity,...links.map(id=>distances.get(id)??Infinity));
  const messages=t.messages.filter(m=>m.role==='user'||m.role==='assistant');
  const activity=Math.max(0,...messages.map(m=>timestamp(m.createdAt)))||timestamp(t.updatedAt)||timestamp(t.createdAt);
  return {id:t.id,title:t.title,ownerTitle:t.owner.type==='node'?byId.get(t.owner.id)?.title:artifact?.title,related:distance===0,distance,activity};
 }).sort((a,b)=>(a.distance===b.distance?0:a.distance-b.distance)||b.activity-a.activity||a.id.localeCompare(b.id)).map(({activity,distance,...thread})=>({...thread,distance:Number.isFinite(distance)?distance:null}));
}
