import {Worker} from 'node:worker_threads';
// On-demand page images, two workers maximum; bounded, source-version keyed LRU.
export function pdfPageRenderer(){
 const cache=new Map(),pending=new Map(),waiting=[];let active=0,total=0;
 const acquire=async()=>{if(active>=2)await new Promise(r=>waiting.push(r));else active++;};
 const release=()=>{const next=waiting.shift();if(next)next();else active--;};
 return async(path,hash,page,mode='image',requestedWidth=1400)=>{
  if(!Number.isInteger(page)||page<1||page>200)throw Error('Invalid PDF page.');
  const width=mode==='text'?1400:Math.min(5600,Math.max(1400,Math.ceil((Number(requestedWidth)||1400)/200)*200));
  const key=path+':'+hash+':'+page+':'+mode+':'+width;
  if(cache.has(key)){const b=cache.get(key);cache.delete(key);cache.set(key,b);return b;}
  if(pending.has(key))return pending.get(key);
  const job=(async()=>{await acquire();try{
   const bytes=await new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./pdf-page-worker.mjs',import.meta.url),{workerData:{path,page,mode,width},resourceLimits:{maxOldGenerationSizeMb:192},execArgv:[]});let done=false;
    const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);worker.terminate();error?reject(error):resolve(Buffer.from(value));};
    const timer=setTimeout(()=>finish(Error('PDF page rendering timed out.')),30000);
    worker.once('message',v=>finish(v.error?Error(v.error):null,v.bytes));worker.once('error',error=>finish(Error('PDF page could not be rendered: '+error.message)));worker.once('exit',()=>{if(!done)finish(Error('PDF page renderer stopped.'));});
   });
   cache.set(key,bytes);total+=bytes.length;while(total>32*1024*1024&&cache.size){const oldest=cache.keys().next().value;total-=cache.get(oldest).length;cache.delete(oldest);}return bytes;
  }finally{release();}})().finally(()=>pending.delete(key));pending.set(key,job);return job;
 };
}
