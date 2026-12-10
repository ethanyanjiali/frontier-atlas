import {createMap,placementSnapshot} from './graph-map.js';
self.onmessage=({data:{input,cache,seed}})=>{try{
 const before=createMap(input,cache),root=before.nodes[0];
 const directions=Object.fromEntries(before.nodes.filter(n=>n.depth===1).map(n=>[n.id,{x:n.x-root.x,y:n.y-root.y}]));
 self.postMessage({snapshot:placementSnapshot(before),layout:createMap(input,null,{},0,{seed,directions})});
}catch(error){self.postMessage({error:error.message});}};
