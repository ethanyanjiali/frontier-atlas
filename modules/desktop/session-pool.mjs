// One backend per graph; concurrent windows share the same startup promise/writer.
export class SessionPool{
 constructor(onLoss=()=>{}){this.entries=new Map();this.ready=new Map();this.onLoss=onLoss;}
 has(key){return this.entries.has(key);}
 async activity(libraryPath){
  const sessions=[...this.ready.values()].filter(s=>s.libraryPath===libraryPath);
  const ids=await Promise.all(sessions.map(async s=>await s.agentActive?.()?s.graphId:null));
  return ids.filter(Boolean);
 }
 get(key,start){
  if(this.entries.has(key))return this.entries.get(key);
  const pending=Promise.resolve().then(start).then(session=>{
   if(this.entries.get(key)===pending)this.ready.set(key,session);
   session.closed?.then(({expected})=>{
    if(this.entries.get(key)!==pending)return;
    this.entries.delete(key);this.ready.delete(key);
    if(!expected)this.onLoss(session);
   });
   return session;
  }).catch(error=>{
   if(this.entries.get(key)===pending)this.entries.delete(key);
   throw error;
  });
  this.entries.set(key,pending);
  return pending;
 }
 async all(){return (await Promise.allSettled(this.entries.values())).filter(x=>x.status==='fulfilled').map(x=>x.value);}
 async busy(){return this.entries.size!==this.ready.size||(await Promise.all([...this.ready.values()].map(s=>s.busy()))).some(Boolean);}
 // A quit prompt must also cover graphs without an open window.
 async quitWork(){
  const opening=this.entries.size-this.ready.size;
  const groups=await Promise.all([...this.ready.values()].map(async session=>{
   const graph=session.name||'Graph';
   const rows=await session.busy(false,true).catch(()=>true);
   if(!Array.isArray(rows))return rows?[{graph,label:'Work details unavailable'}]:[];
   return rows.map(row=>({...row,graph}));
  }));
  if(opening)groups.push([{label:opening===1?'Opening a graph':'Opening '+opening+' graphs'}]);
  return groups.flat();
 }
 async remove(key,options){const pending=this.entries.get(key);if(!pending)return;const session=await pending.catch(()=>null);if(session)await session.stop(options);if(this.entries.get(key)===pending){this.entries.delete(key);this.ready.delete(key);}}
 async close(options){await Promise.all([...this.entries.keys()].map(key=>this.remove(key,options)));}
}
