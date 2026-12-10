// Tile presentation history only. No graph API calls or durable node mutations.
import {createMap,placementSnapshot} from './graph-map.js';
export function createTileSession({cache=null,state=null,save=()=>{}}={}){
 let history=structuredClone(state?.history||[]),signature=state?.signature??null,camera=state?.camera??null;cache=state?.cache??cache;
 const persist=()=>save({schema:1,cache,history,signature,camera});
 const remember=layout=>{cache=placementSnapshot(layout);persist();return layout;};
 const sync=input=>{const next=JSON.stringify(input);if(signature!==null&&signature!==next)history=[];signature=next;};
 return {
  layout(input){
   // ResizeObserver can run before /api/graph resolves. Never erase a valid cache.
   if(!input.length)return createMap(input);
   sync(input);return remember(createMap(input,cache));
  },
  setCamera(next){camera=structuredClone(next);persist();},
  get camera(){return structuredClone(camera);},
  get canUndo(){return history.length>0;},
  relayout(input,previousCamera,seed){
   sync(input);const before=createMap(input,cache);
   const snapshot=placementSnapshot(before),root=before.nodes[0];
   const directions=Object.fromEntries(before.nodes.filter(n=>n.depth===1).map(n=>[n.id,{x:n.x-root.x,y:n.y-root.y}]));
   const next=createMap(input,null,{},0,{seed,directions});
   history.push({snapshot,camera:structuredClone(previousCamera)});if(history.length>20)history.shift();
   return remember(next);
  },
  async relayoutAsync(input,previousCamera,seed,compute=computeTileLayout){
   sync(input);const requested=signature;
   const result=await compute({input:structuredClone(input),cache:structuredClone(cache),seed});
   if(signature!==requested)throw Error('Graph changed during re-layout. Try again.');
   history.push({snapshot:result.snapshot,camera:structuredClone(previousCamera)});if(history.length>20)history.shift();
   return remember(result.layout);
  },
  undo(input){sync(input);const previous=history.at(-1);if(!previous)return null;
   const layout=createMap(input,previous.snapshot);history.pop();camera=structuredClone(previous.camera);remember(layout);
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
