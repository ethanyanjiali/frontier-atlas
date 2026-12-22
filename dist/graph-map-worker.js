import {createMap,placementSnapshot,alternativeMap} from './graph-map.js';
self.onmessage=({data:{input,cache,seed}})=>{try{
 const before=createMap(input,cache);
 self.postMessage({snapshot:placementSnapshot(before),layout:alternativeMap(input,before,seed)});
}catch(error){self.postMessage({error:error.message});}};
