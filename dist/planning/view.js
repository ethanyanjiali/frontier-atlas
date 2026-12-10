// Pure projections: no persistence, DOM, provider or cross-feature state.
export function archivePage(items,{query='',kind='',status='',section='',page=0,pageSize=20}={}){
 const q=query.trim().toLocaleLowerCase(),size=Math.max(1,Math.min(50,Math.floor(pageSize)||20));
 const matches=items.filter(i=>['completed','abandoned'].includes(i.status)&&(!kind||i.kind===kind)&&(!status||i.status===status)&&(!section||(i.kind==='task'&&i.section===section))&&(!q||[i.title,i.summary,i.lastReference].join(' ').toLocaleLowerCase().includes(q))).sort((a,b)=>(b.closedAt||b.updatedAt).localeCompare(a.closedAt||a.updatedAt)||a.id.localeCompare(b.id));
 const pages=Math.max(1,Math.ceil(matches.length/size)),current=Math.max(0,Math.min(pages-1,Math.floor(page)||0));
 return {items:matches.slice(current*size,(current+1)*size),total:matches.length,page:current,pages};
}
export function itemSources(item,graphId){const found=new Map();for(const entry of item.timeline||[])for(const source of entry.sources||[])if(['node','artifact','project'].includes(source.type)&&source.graphId===graphId)found.set(source.type+':'+source.id,source);return [...found.values()];}

// Four bars describe recency, independently of importance and urgency.
export function freshness(updatedAt,now=Date.now()){
 const at=Date.parse(updatedAt);if(!Number.isFinite(at))return {bars:0,days:null};
 const days=Math.floor(Math.max(0,now-at)/86400000);
 return {bars:days<1?4:days<7?3:days<30?2:1,days};
}

// Frame-driven scrolling keeps moving even when the dragged pointer is stationary.
export function taskDragScrollSpeed(y,top,bottom){
 const edge=Math.min(64,(bottom-top)/3);if(edge<=0)return 0;
 if(y<top+edge)return -600*Math.min(1,Math.max(0,(top+edge-y)/edge));
 if(y>bottom-edge)return 600*Math.min(1,Math.max(0,(y-bottom+edge)/edge));
 return 0;
}
export function taskDragScroller(element,{request=requestAnimationFrame,cancel=cancelAnimationFrame}={}){
 let frame=null,speed=0,last=null;
 function stop(){if(frame!==null)cancel(frame);frame=null;speed=0;last=null;}
 function tick(time){frame=null;if(!speed)return;const dt=last===null?16:Math.min(40,time-last);last=time;
  const before=element.scrollTop;element.scrollTop=Math.max(0,Math.min(element.scrollHeight-element.clientHeight,before+speed*dt/1000));
  if(element.scrollTop!==before)frame=request(tick);else last=null;
 }
 return {stop,update(x,y){const r=element.getBoundingClientRect();if(x<r.left||x>r.right||y<r.top-24||y>r.bottom+24){stop();return;}speed=taskDragScrollSpeed(y,r.top,r.bottom);if(!speed){stop();return;}if(frame===null)frame=request(tick);}};
}
