import {ICONS,defaultIcon} from './dist/graph-icons.js';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {seedNodes} from './seed.mjs';
import {relayoutNodes} from './modules/graph/layout.mjs';
import {validateGraphData} from './modules/graph/state.mjs';
import {ensureNodeUuids} from './modules/graph/identity.mjs';

export class GraphError extends Error {
  constructor(message,status=400){super(message);this.status=status;}
}
const publicGraph=data=>{const {history=[],...graph}=data;return {...structuredClone(graph),canUndo:history.length>0};};

export function activeNodes(nodes){
  const index=new Map(nodes.map(n=>[n.id,n]));
  return nodes.filter(n=>{
    let current=n;
    while(current){if(current.archivedAt)return false;current=index.get(current.parent);}
    return true;
  });
}

function title(value){
  if(typeof value!=='string'||!value.trim()||value.trim().length>80)throw new GraphError('Use a name between 1 and 80 characters.');
  return value.trim();
}

function position(nodes,parent,name){
  const width=n=>Math.max(n.parent==='world'?138:90,n.title.length*6.7+34);
  const current=activeNodes(nodes);
  const direction=parent.x<450?Math.PI:0;
  for(let ring=0;ring<50;ring++){
    const radius=160+ring*65;
    for(let step=0;step<24;step++){
      const angle=direction+(step%2===0?1:-1)*Math.ceil(step/2)*Math.PI/12;
      const candidate={x:Math.round(parent.x+Math.cos(angle)*radius),y:Math.round(parent.y+Math.sin(angle)*radius*.7)};
      if(current.every(n=>Math.abs(n.x-candidate.x)>(width(n)+width({title:name,parent:parent.id}))/2+26||Math.abs(n.y-candidate.y)>64))return candidate;
    }
  }
  return {x:parent.x+200,y:Math.max(...nodes.map(n=>n.y))+100};
}

export class GraphStore {
  constructor(file){this.file=file;this.queue=Promise.resolve();this.data=null;}
  async init({requireExisting=false}={}){
    try{this.data=JSON.parse(await readFile(this.file,'utf8'));}
    catch(error){
      if(error.code!=='ENOENT'||requireExisting)throw error;
      this.data={schema:1,revision:0,nodes:structuredClone(seedNodes)};
      ensureNodeUuids(this.data);
      await this.persist(this.data);
    }
    validateGraphData(this.data);
    const upgraded=structuredClone(this.data);
    if(ensureNodeUuids(upgraded)){
      // Preserve the original saved graph before this additive identity migration.
      await writeFile(this.file+'.before-url-uuids.bak',await readFile(this.file),{flag:'wx',mode:0o600}).catch(e=>{if(e.code!=='EEXIST')throw e;});
      await this.persist(upgraded);this.data=upgraded;
    }
    return this;
  }
  async persist(data){
    await mkdir(dirname(this.file),{recursive:true});
    const temp=this.file+'.'+randomUUID()+'.tmp';
    await writeFile(temp,JSON.stringify(data,null,2)+'\n',{mode:0o600});
    await rename(temp,this.file);
  }
  async read(){await this.queue;return publicGraph(this.data);}
  mutate(change){
    const operation=this.queue.then(async()=>{
      const next=structuredClone(this.data);
      const result=change(next.nodes);
      if(JSON.stringify(next.nodes)===JSON.stringify(this.data.nodes))return {graph:publicGraph(this.data),node:structuredClone(result)};
      next.history=[...(this.data.history||[]),{nodes:structuredClone(this.data.nodes)}].slice(-30);
      next.revision++;
      await this.persist(next);
      this.data=next;
      return {graph:publicGraph(next),node:structuredClone(result)};
    });
    this.queue=operation.catch(()=>{});
    return operation;
  }
  undo(){
    const operation=this.queue.then(async()=>{
      const next=structuredClone(this.data),previous=next.history?.pop();
      if(!previous)throw new GraphError('There is no graph change to undo.');
      // Retain identities created after the snapshot as archived nodes: artifact references remain valid.
      const ids=new Set(previous.nodes.map(n=>n.id)),now=new Date().toISOString();
      next.nodes=[...previous.nodes,...next.nodes.filter(n=>!ids.has(n.id)).map(n=>({...n,archivedAt:n.archivedAt||now}))];
      next.revision++;await this.persist(next);this.data=next;return {graph:publicGraph(next),node:null};
    });this.queue=operation.catch(()=>{});return operation;
  }
  add(input){return this.mutate(nodes=>{
    const name=title(input.title),parent=nodes.find(n=>n.id===input.parent);
    if(!parent)throw new GraphError('Choose an existing parent node.');
    if(!activeNodes(nodes).some(n=>n.id===parent.id))throw new GraphError('Restore the parent before adding a child.');
    const now=new Date().toISOString(),uuid=randomUUID(),n={id:'node-'+uuid,uuid,title:name,parent:parent.id,...(parent.id==='world'?{icon:Object.hasOwn(ICONS,input.icon)?input.icon:defaultIcon(name)}:{}),...position(nodes,parent,name),createdAt:now,updatedAt:now};
    nodes.push(n);return n;
  });}
  rename(id,input){return this.mutate(nodes=>{
    const n=nodes.find(n=>n.id===id);if(!n)throw new GraphError('Node not found.',404);
    const name=title(input.title);if(n.title===name)return n;
    n.title=name;if(n.parent===null)n.icon=defaultIcon(name);n.updatedAt=new Date().toISOString();return n;
  });}
  move(id,input){return this.mutate(nodes=>{
    const node=nodes.find(n=>n.id===id),parent=nodes.find(n=>n.id===input.parent);
    if(!node||!parent)throw new GraphError('Choose an existing node and parent.',404);
    if(!node.parent)throw new GraphError('The root node cannot be moved.');
    const active=new Set(activeNodes(nodes).map(n=>n.id));
    if(!active.has(id)||!active.has(parent.id))throw new GraphError('Restore archived branches before moving them.');
    for(let ancestor=parent;ancestor;ancestor=nodes.find(n=>n.id===ancestor.parent))if(ancestor.id===id)throw new GraphError('A node cannot be moved into itself or one of its descendants.');
    if(node.parent===parent.id)return node;
    const subtree=new Set([id]);let changed=true;
    while(changed){changed=false;for(const n of nodes)if(subtree.has(n.parent)&&!subtree.has(n.id)){subtree.add(n.id);changed=true;}}
    const next=position(nodes.filter(n=>!subtree.has(n.id)),parent,node.title),dx=next.x-node.x,dy=next.y-node.y,now=new Date().toISOString();
    node.parent=parent.id;
    for(const n of nodes)if(subtree.has(n.id)){n.x+=dx;n.y+=dy;n.updatedAt=now;}
    return node;
  });}
  relayout(){return this.mutate(nodes=>{
    const compacted=relayoutNodes(nodes),now=new Date().toISOString();
    compacted.forEach((n,i)=>{if(n.x!==nodes[i].x||n.y!==nodes[i].y){nodes[i].x=n.x;nodes[i].y=n.y;nodes[i].updatedAt=now;}});
    return null;
  });}
  archive(id){return this.mutate(nodes=>{
    const n=nodes.find(n=>n.id===id);if(!n)throw new GraphError('Node not found.',404);
    if(!n.parent)throw new GraphError('The root node cannot be archived.');
    if(n.archivedAt)return n;
    n.archivedAt=new Date().toISOString();n.updatedAt=n.archivedAt;return n;
  });}
  restore(id){return this.mutate(nodes=>{
    const n=nodes.find(n=>n.id===id);if(!n)throw new GraphError('Node not found.',404);
    if(!n.archivedAt)return n;
    delete n.archivedAt;n.updatedAt=new Date().toISOString();return n;
  });}
}
