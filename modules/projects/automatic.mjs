// One host clock drives opted-in memory schedules. It never polls agents.
export class DreamClock {
 constructor({canWrite,onIdle}){Object.assign(this,{canWrite,onIdle});}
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
  if(await this.canWrite()&&!this.stopped)await this.onIdle();
 }
 async close(){this.stopped=true;clearInterval(this.timer);await this.pending;}
}
