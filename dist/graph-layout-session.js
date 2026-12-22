// Tile presentation history only. No graph API calls or durable node mutations.
import {createMap,placementSnapshot,alternativeMap,stretchedMap} from './graph-map.js';
export function createTileSession({cache=null,state=null,save=()=>{}}={}){
 let history=structuredClone(state?.history||[]),signature=state?.signature??null,camera=state?.camera??null;cache=state?.cache??cache;
 const persist=()=>save({schema:1,cache,history,signature,camera});
 let current=null,structure=null;
 const topology=input=>JSON.stringify(input.map(n=>[n.id,n.parent,!!n.archivedAt]));
 const remember=(layout,input)=>{cache=placementSnapshot(layout);current=layout;structure=topology(input);persist();return layout;};
 const sync=input=>{const next=JSON.stringify(input);if(signature!==null&&signature!==next)history=[];signature=next;};
 return {
  layout(input){
   // ResizeObserver can run before /api/graph resolves. Never erase a valid cache.
   if(!input.length)return createMap(input);
   const previous=signature;
   sync(input);
   if(current&&structure===topology(input)){
    if(previous===signature)return current;
    // Metadata edits need fresh records, but no new hubs, borders or roads.
    const sources=new Map(input.map(n=>[n.id,n]));
    const nodes=current.nodes.map(n=>{
     const updated={...sources.get(n.id)};
     for(const key of ['depth','kids','ownTiles','tiles','width','height','branchHeight','hubShape','q','r','hubTiles','gate','roadTiles','road','x','y','descendants','border','minScale','revealScale','showScale']){
      if(Object.hasOwn(n,key))updated[key]=n[key];
     }
     return updated;
    });
    current={...current,nodes,index:new Map(nodes.map(n=>[n.id,n]))};
    persist();return current;
   }
   let next=createMap(input,cache);
   if(cache&&stretchedMap(next)){
    // Recover the last compact placement from old long-spine re-layouts.
    const prior=history.findLast(entry=>entry.snapshot?.nodes?.length===next.nodes.length);
    const restored=prior&&createMap(input,prior.snapshot);
    next=restored&&!stretchedMap(restored)?restored:createMap(input);
    history=[];camera=null;
   }
   return remember(next,input);
  },
  setCamera(next){camera=structuredClone(next);persist();},
  get camera(){return structuredClone(camera);},
  get canUndo(){return history.length>0;},
  relayout(input,previousCamera,seed){
   sync(input);const before=createMap(input,cache);
   const snapshot=placementSnapshot(before),next=alternativeMap(input,before,seed);
   history.push({snapshot,camera:structuredClone(previousCamera)});if(history.length>20)history.shift();
   return remember(next,input);
  },
  async relayoutAsync(input,previousCamera,seed,compute=computeTileLayout){
   sync(input);const requested=signature;
   const result=await compute({input:structuredClone(input),cache:structuredClone(cache),seed});
   if(signature!==requested)throw Error('Graph changed during re-layout. Try again.');
   history.push({snapshot:result.snapshot,camera:structuredClone(previousCamera)});if(history.length>20)history.shift();
   return remember(result.layout,input);
  },
  undo(input){sync(input);const previous=history.at(-1);if(!previous)return null;
   const layout=createMap(input,previous.snapshot);history.pop();camera=structuredClone(previous.camera);remember(layout,input);
   return {layout,camera:structuredClone(previous.camera)};
  }
 };
}

export function computeTileLayout(data){return new Promise((resolve,reject)=>{
 const worker=new Worker(new URL('./graph-map-worker.js',import.meta.url),{type:'module'});
 const finish=(error,result)=>{clearTimeout(timer);worker.terminate();error?reject(error):resolve(result);};
 const timer=setTimeout(()=>finish(Error('Re-layout timed out. The previous layout is unchanged.')),60000);
 worker.onmessage=({data})=>finish(data.error?Error(data.error):null,data);
 worker.onerror=event=>finish(Error(event.message||'Could not load layout worker. Refresh Atlas and retry.'));
 worker.postMessage(data);
});}
