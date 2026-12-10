// Graph-scoped bounded queues. Identical keys reuse the same in-flight job.
export class Jobs {
 constructor(limit){this.limit=limit;this.active=0;this.pending=[];this.running=new Map();}
 run(key,work){if(this.running.has(key))return this.running.get(key);let resolve,reject;const result=new Promise((a,b)=>{resolve=a;reject=b;});this.running.set(key,result);this.pending.push({key,work,resolve,reject});this.pump();return result;}
 pump(){while(this.active<this.limit&&this.pending.length){const job=this.pending.shift();this.active++;Promise.resolve().then(job.work).then(job.resolve,job.reject).finally(()=>{this.active--;this.running.delete(job.key);this.pump();});}}
 busy(){return this.running.size>0;}
 async settled(){await Promise.allSettled([...this.running.values()]);}
}
export async function deadline(work,ms=60000){const controller=new AbortController();let timer;try{return await Promise.race([Promise.resolve().then(()=>work(controller.signal)),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Operation timed out. Last successful data was retained.'));},ms);})]);}finally{clearTimeout(timer);}}
