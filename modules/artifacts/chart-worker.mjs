import {parentPort,workerData} from 'node:worker_threads';
import {compile} from 'vega-lite';
import {parse,View} from 'vega';
try{
 const colors={theme1:'#173d75',theme2:'#285ea8',theme3:'#4a85ce',theme4:'#9db9df',theme5:'#dce8f6'};
 const spec=JSON.parse(JSON.stringify(workerData.spec),(_key,value)=>typeof value==='string'&&colors[value]?colors[value]:value);
 spec.width=1000;spec.height=580;spec.background='#ffffff';
 const check=value=>{if(!value||typeof value!=='object')return;for(const [key,v] of Object.entries(value)){if(key==='url'||key==='href')throw Error('Remote chart resources are not permitted.');check(v);}};check(spec);
 const runtime=compile(spec).spec;
 const view=new View(parse(runtime),{renderer:'none',loader:{load:async()=>{throw Error('Remote chart resources are not permitted.');},sanitize:async()=>{throw Error('Remote chart resources are not permitted.');}}});
 try{await view.runAsync();const svg=await view.toSVG();if(svg.length>4000000)throw Error('Rendered chart exceeds capture limit.');parentPort.postMessage({svg});}finally{view.finalize();}
}catch(e){parentPort.postMessage({error:e.message});}
