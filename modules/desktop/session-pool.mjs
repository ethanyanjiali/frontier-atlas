// One backend per graph; concurrent windows share the same startup promise/writer.
export class SessionPool{
 constructor(){this.entries=new Map();}
 has(key){return this.entries.has(key);}
 async activity(libraryPath){
  const sessions=(await this.all()).filter(s=>s.libraryPath===libraryPath);
  const ids=await Promise.all(sessions.map(async s=>await s.agentActive?.()?s.graphId:null));
  return ids.filter(Boolean);
 }
 get(key,start){if(!this.entries.has(key)){const pending=Promise.resolve().then(start).catch(error=>{if(this.entries.get(key)===pending)this.entries.delete(key);throw error;});this.entries.set(key,pending);}return this.entries.get(key);}
 async all(){return (await Promise.allSettled(this.entries.values())).filter(x=>x.status==='fulfilled').map(x=>x.value);}
 async busy(){return (await Promise.all((await this.all()).map(s=>s.busy()))).some(Boolean);}
 async remove(key,options){const pending=this.entries.get(key);if(!pending)return;const session=await pending;await session.stop(options);if(this.entries.get(key)===pending)this.entries.delete(key);}
 async close(options){await Promise.all([...this.entries.keys()].map(key=>this.remove(key,options)));}
}
