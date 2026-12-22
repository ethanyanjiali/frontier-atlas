// Use the owning window for embedded panels. Older shells use conservative intervals.
let battery=true;
if(typeof window!=='undefined'){
 try{
  const bridge=window.atlasDesktop||window.parent.atlasDesktop;
  if(bridge?.onBattery){
   bridge.onBattery().then(value=>{battery=value;}).catch(()=>{});
   const off=bridge.onPowerChanged(value=>{battery=value;});
   window.addEventListener('pagehide',()=>off(),{once:true});
  }else if(!bridge&&navigator.getBattery){
   navigator.getBattery().then(b=>{const update=()=>{battery=!b.charging;};update();b.addEventListener('chargingchange',update);}).catch(()=>{});
  }
 }catch{}
}

export function animateRoads(graph,win=window){
 const doc=win.document;
 let timer;
 function stop(){win.clearTimeout(timer);graph.classList.remove('flowing');}
 function wake(){
  if(doc.hidden||!doc.hasFocus())return;
  win.clearTimeout(timer);graph.classList.add('flowing');
  timer=win.setTimeout(stop,battery?1500:3500);
 }
 for(const name of ['pointerdown','wheel','keydown'])graph.addEventListener(name,wake,{passive:true,capture:true});
 win.addEventListener('blur',stop);
 doc.addEventListener('visibilitychange',stop);
 wake();
}

export function pollView(callback,interval,{active=()=>true,busy=()=>false}={},win=window){
 const doc=win.document;
 let owner=win;
 try{if(win.parent?.document)owner=win.parent;}catch{}
 let timer,disposed=false;
 function schedule(){
  win.clearTimeout(timer);
  if(disposed||doc.hidden)return;
  const factor=!active()?15:!owner.document.hasFocus()?6:!busy()&&battery?3:1;
  timer=win.setTimeout(tick,interval*factor);
 }
 function tick(){
  if(disposed||doc.hidden)return;
  schedule();
  if(active())callback();
 }
 function resume(){if(!doc.hidden&&owner.document.hasFocus())tick();else schedule();}
 doc.addEventListener('visibilitychange',resume);
 owner.addEventListener('focus',resume);
 owner.addEventListener('blur',schedule);
 schedule();
 function activation(event){
  if(event.source===owner&&event.origin===win.location.origin&&/^atlas-[a-z-]+-active$/.test(event.data?.type))schedule();
 }
 win.addEventListener('message',activation);
 function dispose(){disposed=true;win.removeEventListener('message',activation);win.removeEventListener('pagehide',dispose);win.clearTimeout(timer);doc.removeEventListener('visibilitychange',resume);owner.removeEventListener('focus',resume);owner.removeEventListener('blur',schedule);}
 win.addEventListener('pagehide',dispose);
 return dispose;
}
