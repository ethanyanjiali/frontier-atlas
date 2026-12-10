import {Worker} from 'node:worker_threads';
// Decode JSON transport only. Never evaluate a publisher's JavaScript.
export function savedCharts($){
 const charts=new Map();let visited=0;
 const walk=value=>{if(++visited>50000||!value||typeof value!=='object')return;
  if(value.vegaLiteSpec&&typeof value.dotcomConfig?.linkId==='string')charts.set(value.dotcomConfig.linkId,{spec:value.vegaLiteSpec,theme:value.dotcomConfig.theme});
  for(const v of Object.values(value))walk(v);
 };
 for(const script of $('script').toArray()){
  const text=$(script).text();if(text.length>2000000||!text.includes('vegaLiteSpec'))continue;
  const match=text.match(/^self\.__next_f\.push\((\[.*\])\)\s*;?$/s);if(!match)continue;
  try{const payload=JSON.parse(match[1])[1];if(typeof payload!=='string')continue;
   for(const line of payload.split('\n')){const colon=line.indexOf(':');if(colon<0)continue;try{walk(JSON.parse(line.slice(colon+1)));}catch{}}
  }catch{}
 }
 return charts;
}
export function chartSvg(chart){return new Promise((resolve,reject)=>{
 if(JSON.stringify(chart).length>500000)return reject(Error('Chart exceeds capture limit.'));
 const worker=new Worker(new URL('./chart-worker.mjs',import.meta.url),{workerData:chart,execArgv:[],resourceLimits:{maxOldGenerationSizeMb:128}});
 let finished=false;const finish=(error,svg)=>{if(finished)return;finished=true;clearTimeout(timer);worker.terminate();error?reject(error):resolve(Buffer.from(svg));};
 const timer=setTimeout(()=>finish(Error('Chart rendering timed out.')),10000);
 worker.once('message',result=>finish(result.error?Error(result.error):null,result.svg));worker.once('error',error=>finish(error));worker.once('exit',code=>{if(code!==0)finish(Error('Chart renderer stopped.'));});
});}
