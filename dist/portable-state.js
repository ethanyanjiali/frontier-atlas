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
  flush(){return queue;}
 };
}
const notify=error=>{if(typeof document!=='undefined')document.dispatchEvent(new CustomEvent('atlas:persistence-error',{detail:{message:error.message}}));};
const readOnly=typeof document!=='undefined'&&document.documentElement.dataset.readOnly==='true';
export const preferences={values:{},getItem(k){return this.values[k]??null;},setItem(k,v){this.values[k]=String(v);return preferenceClient.save(this.values);}};
const preferenceClient=createStateClient('/api/presentation/workspace',{readOnly,onError:notify});
export const preferencesReady=typeof document==='undefined'?Promise.resolve():preferenceClient.load().then(value=>{
 preferences.values=value||{};
 if(value===null&&!readOnly&&preferenceClient.legacyBrowserImport){try{for(const k of Object.keys(localStorage))if(k==='atlas:graph-view'||k==='atlas:recent-nodes:v1'||k.startsWith('atlas.workspace.')||k.startsWith('atlas:revision-instruction:'))preferences.values[k]=localStorage.getItem(k);}catch{}return preferenceClient.save(preferences.values);}
}).catch(notify);
export const persistenceError=notify;
