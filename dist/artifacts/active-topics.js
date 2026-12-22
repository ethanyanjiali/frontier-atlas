// A selectable topic must have a complete, active path to a root.
// Follow only reachable edges so orphaned or cyclic records stay out.
export function activeTopics(nodes){
 const children=new Map(),pending=[];
 for(const node of nodes){
  if(node.archivedAt||node.archived||node.deletedAt||node.deleted)continue;
  if(!node.parent){pending.push(node);continue;}
  if(!children.has(node.parent))children.set(node.parent,[]);
  children.get(node.parent).push(node);
 }
 const active=new Set();
 for(const node of pending){
  if(active.has(node.id))continue;
  active.add(node.id);
  for(const child of children.get(node.id)||[])pending.push(child);
 }
 return nodes.filter(node=>active.has(node.id));
}
