// Shared persistence transport; feature values stay owned by their modules.
export function createStateClient(path,{fetcher=fetch,onError=()=>{},readOnly=false,publicRead=false}={}){
 let revision=0,graphId=null,value=null,legacyBrowserImport=false,queue=Promise.resolve(),blocked=false,lastQueued=null;
 return {
  async load(){if(readOnly&&!publicRead)return null;const r=await fetcher(path,{cache:'no-store'}),data=await r.json();if(!r.ok)throw Error(data.error||'Saved view state is unavailable.');revision=data.revision;graphId=data.graphId;legacyBrowserImport=data.legacyBrowserImport===true;value=data.value;lastQueued=JSON.stringify(value);return structuredClone(value);},
  get legacyBrowserImport(){return legacyBrowserImport;},
  get graphId(){return graphId;},
  save(next){if(readOnly||!graphId||blocked)return Promise.resolve();const snapshot=structuredClone(next),serialized=JSON.stringify(snapshot);if(serialized===lastQueued)return queue;lastQueued=serialized;queue=queue.then(async()=>{
   if(blocked)return;const r=await fetcher(path,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({graphId,revision,value:snapshot})}),data=await r.json();
   if(!r.ok){if(r.status===409)blocked=true;throw Error(data.error||'Could not save view state.');}revision=data.revision;value=data.value;return true;
  }).catch(error=>{lastQueued=null;onError(error);return false;});return queue;},
  // Workspace preferences are independent keys. Rebase only the user's explicit
  // changes; never apply this merge policy to layout snapshots or Undo history.
  saveKeys(changes){if(readOnly||!graphId)return Promise.resolve();const patch=structuredClone(changes),owner=graphId;
   queue=queue.then(async()=>{
    for(let attempt=0;attempt<4;attempt++){
     const latest=await fetcher(path,{cache:'no-store'}),base=await latest.json();
     if(!latest.ok)throw Error(base.error||'Saved preferences are unavailable.');
     if(base.graphId!==owner)throw Error('This tab belongs to another graph. Reload before saving.');
     const merged={...(base.value||{}),...patch};
     if(JSON.stringify(merged)===JSON.stringify(base.value)){revision=base.revision;value=base.value;return true;}
     const response=await fetcher(path,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({graphId:owner,revision:base.revision,value:merged})}),data=await response.json();
     if(response.ok){revision=data.revision;value=data.value;lastQueued=JSON.stringify(value);return true;}
     if(response.status!==409||attempt===3)throw Error(data.error||'Could not save preferences.');
     // A 409 can also be a business-rule rejection (for example active work
     // preventing read-only mode). Only a changed revision permits a retry.
     const check=await fetcher(path,{cache:'no-store'}),current=await check.json();
     if(!check.ok||current.graphId!==owner||current.revision===base.revision)throw Error(data.error||'Could not save preferences.');
    }
   }).catch(error=>{onError(error);return false;});return queue;
  },
  flush(){return queue;}
 };
}
const notify=error=>{if(typeof document!=='undefined')document.dispatchEvent(new CustomEvent('atlas:persistence-error',{detail:{message:error.message}}));};
const readOnly=typeof document!=='undefined'&&document.documentElement.dataset.readOnly==='true';
export const preferences={values:{},getItem(k){return this.values[k]??null;},setItem(k,v){this.values[k]=String(v);return preferenceClient.saveKeys({[k]:String(v)});}};
const preferenceClient=createStateClient('/api/presentation/workspace',{readOnly,onError:notify});
export const preferencesReady=typeof document==='undefined'?Promise.resolve():preferenceClient.load().then(value=>{
 preferences.values=value||{};
 if(value===null&&!readOnly&&preferenceClient.legacyBrowserImport){try{for(const k of Object.keys(localStorage))if(k==='atlas:graph-view'||k==='atlas:recent-nodes:v1'||k.startsWith('atlas.workspace.')||k.startsWith('atlas:revision-instruction:'))preferences.values[k]=localStorage.getItem(k);}catch{}return preferenceClient.saveKeys(preferences.values);}
}).catch(notify);
export const persistenceError=notify;
