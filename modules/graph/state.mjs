import {UUID} from './identity.mjs';
// Validate saved state before any traversal or write. Never repair/reseed bad data.
export function validateGraphNodes(nodes){
  const invalid=()=>{throw new Error('The saved graph is invalid. Original file was left unchanged.');};
  if(!Array.isArray(nodes)||!nodes.length)invalid();
  const index=new Map(),uuids=new Set();
  for(const n of nodes){
    if(!n||typeof n!=='object'||typeof n.id!=='string'||!/^[-\w]{1,150}$/.test(n.id)||index.has(n.id)||typeof n.title!=='string'||!n.title.trim()||n.title.length>80||!Number.isFinite(n.x)||!Number.isFinite(n.y))invalid();
    index.set(n.id,n);
    if(n.uuid!==undefined){if(!UUID.test(n.uuid)||uuids.has(n.uuid))invalid();uuids.add(n.uuid);}
  }
  const root=index.get('world');
  if(!root||root.parent!==null||root.archivedAt)invalid();
  const complete=new Set(['world']);
  for(const n of nodes){
    const visiting=new Set();let current=n;
    while(!complete.has(current.id)){
      if(visiting.has(current.id)||typeof current.parent!=='string'||!index.has(current.parent))invalid();
      visiting.add(current.id);current=index.get(current.parent);
    }
    for(const id of visiting)complete.add(id);
  }
  return nodes;
}

export function validateGraphData(data){
  if(!data||data.schema!==1||!Number.isSafeInteger(data.revision)||data.revision<0||data.history!==undefined&&(!Array.isArray(data.history)||data.history.length>30))throw new Error('The saved graph is invalid. Original file was left unchanged.');
  validateGraphNodes(data.nodes);
  for(const entry of data.history||[])validateGraphNodes(entry?.nodes);
  return data;
}
