// One host clock drives opted-in memory schedules. It never polls agents.
export class DreamClock {
 constructor({canWrite,onIdle,report=()=>{}}){Object.assign(this,{canWrite,onIdle,report});}
 start(){
  if(this.timer||this.stopped)return;
  const tick=()=>void this.tick().catch(()=>{});
  this.timer=setInterval(tick,60000);
  this.timer.unref?.();
  tick();
 }
 tick(){
  if(this.stopped)return Promise.resolve();
  if(!this.pending)this.pending=this.run().finally(()=>{this.pending=null;});
  return this.pending;
 }
 async run(){
  try{
   const writable=await this.canWrite();
   if(this.stopped)return;
   if(!writable){this.report('read-only');return;}
   this.report('checking');
   const result=await this.onIdle();
   if(!this.stopped)this.report(result==='scanned'?'scanned':'ready');
  }catch(error){
   if(!this.stopped)this.report('unavailable');
   throw error;
  }
 }
 async close(){this.stopped=true;clearInterval(this.timer);await this.pending?.catch(()=>{});}
}
