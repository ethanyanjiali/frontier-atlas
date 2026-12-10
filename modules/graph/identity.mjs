import {randomUUID} from 'node:crypto';
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Add permanent public identities without changing existing cross-feature IDs.
// Every snapshot gets the same UUID for a given node, including the root.
export function ensureNodeUuids(data,create=randomUUID){
  const layers=[data.nodes,...(data.history||[]).map(h=>h.nodes)],ids=new Map(),used=new Map();let changed=false;
  for(const nodes of layers)for(const n of nodes)if(n.uuid){
    if(!UUID.test(n.uuid)||ids.has(n.id)&&ids.get(n.id)!==n.uuid||used.has(n.uuid)&&used.get(n.uuid)!==n.id)throw Error('Invalid node UUID identities. Original file was left unchanged.');
    ids.set(n.id,n.uuid);used.set(n.uuid,n.id);
  }
  for(const nodes of layers)for(const n of nodes){
    if(!ids.has(n.id)){
      const embedded=n.id.startsWith('node-')?n.id.slice(5):n.id;
      const uuid=UUID.test(embedded)&&!used.has(embedded)?embedded:create();
      if(!UUID.test(uuid)||used.has(uuid))throw Error('Could not allocate a unique node UUID.');
      ids.set(n.id,uuid);used.set(uuid,n.id);
    }
    if(!n.uuid){n.uuid=ids.get(n.id);changed=true;}
  }
  return changed;
}
