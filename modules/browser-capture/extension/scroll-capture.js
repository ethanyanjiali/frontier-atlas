// Decode screenshot bytes locally; extension CSP intentionally excludes data: from connect-src.
export async function decodeScreenshot(data){
 if(typeof data!=='string'||!data.startsWith('data:image/png;base64,')||data.length>128*1024*1024)throw Error('Chrome returned an invalid or oversized screenshot.');
 let bytes;try{bytes=Uint8Array.from(atob(data.slice(22)),c=>c.charCodeAt(0));}catch{throw Error('Chrome returned an invalid screenshot.');}
 return createImageBitmap(new Blob([bytes],{type:'image/png'}));
}
// Captures the currently rendered vertical surface; never claims hidden tabs/slides/columns.
export function scrollSurface(action,token,top){
 const key='__atlasScrollCapture',root=document.scrollingElement;
 if(action==='begin'){
  if(globalThis[key])throw Error('A scrolling capture is already running.');
  let target=root,score=0;
  for(const el of document.querySelectorAll('body *')){
   const r=el.getBoundingClientRect(),style=getComputedStyle(el),w=Math.max(0,Math.min(innerWidth,r.right)-Math.max(0,r.left)),h=Math.max(0,Math.min(innerHeight,r.bottom)-Math.max(0,r.top));
   if(el.scrollHeight>el.clientHeight+40&&/(auto|scroll)/.test(style.overflowY)&&w>innerWidth*.35&&h>innerHeight*.35&&w*h>score){target=el;score=w*h;}
  }
  const state={token,target,top:target.scrollTop,left:target.scrollLeft,styles:[]};globalThis[key]=state;
  const set=(el,prop,value)=>{state.styles.push([el,prop,el.style.getPropertyValue(prop),el.style.getPropertyPriority(prop)]);el.style.setProperty(prop,value,'important');};
  set(target,'scroll-behavior','auto');set(target,'scroll-snap-type','none');
  for(const el of (target===root?document:target).querySelectorAll('*')){const p=getComputedStyle(el).position,r=el.getBoundingClientRect();if((p==='fixed'||p==='sticky')&&r.width*r.height<innerWidth*innerHeight*.35)set(el,'visibility','hidden');}
  target.scrollTop=0;
 }
 const state=globalThis[key];if(!state||state.token!==token)throw Error('Scrolling capture session expired.');
 if(action==='restore'){
  state.target.scrollTop=state.top;state.target.scrollLeft=state.left;
  for(const [el,p,v,priority] of state.styles.reverse()){if(v)el.style.setProperty(p,v,priority);else el.style.removeProperty(p);}
  delete globalThis[key];return true;
 }
 if(action==='move')state.target.scrollTop=top;
 const el=state.target,r=el===root?{left:0,top:0}:el.getBoundingClientRect();
 const x=Math.max(0,r.left+(el===root?0:el.clientLeft)),y=Math.max(0,r.top+(el===root?0:el.clientTop));
 return {x,y,width:Math.min(el===root?innerWidth:el.clientWidth,innerWidth-x),height:Math.min(el===root?innerHeight:el.clientHeight,innerHeight-y),total:el.scrollHeight,top:el.scrollTop,viewportWidth:innerWidth,viewportHeight:innerHeight,dpr:devicePixelRatio};
}
export function stitchPlan(g){
 if(!g||![g.width,g.height,g.total,g.viewportWidth,g.viewportHeight].every(n=>Number.isFinite(n)&&n>0))throw Error('No visible scrollable area found.');
 const height=Math.min(g.total,16000,g.height*24),scale=Math.min(g.dpr||1,2,Math.sqrt(32000000/(g.width*height)));
 return {width:g.width,height,scale,pixelWidth:Math.ceil(g.width*scale),pixelHeight:Math.ceil(height*scale),partial:height<g.total};
}
export async function scrollingScreenshot(chrome,tab,{wait=ms=>new Promise(r=>setTimeout(r,ms)),makeCanvas=(w,h)=>new OffscreenCanvas(w,h),decode=decodeScreenshot}={}){
 const token=crypto.randomUUID(),call=async(action,top)=>{const r=await chrome.scripting.executeScript({target:{tabId:tab.id},func:scrollSurface,args:top===undefined?[action,token]:[action,token,top]});if(!r[0]?.result)throw Error('Could not access the scrollable page.');return r[0].result;};
 const check=async()=>{const t=await chrome.tabs.get(tab.id);if(!t.active||t.url!==tab.url)throw Error('Keep the source tab selected during scrolling capture.');};
 let started=false;
 try{
  await check();started=true;const initial=await call('begin'),plan=stitchPlan(initial),canvas=makeCanvas(plan.pixelWidth,plan.pixelHeight),ctx=canvas.getContext('2d');if(!ctx)throw Error('Could not create the screenshot.');
  let end=0,frames=0;
  while(end<plan.height&&frames<40){
   await check();await call('move',Math.max(0,end-(frames?Math.min(80,initial.height/5):0)));await wait(650);await check();const g=await call('measure');
   if(g.width!==initial.width||g.height!==initial.height||g.viewportWidth!==initial.viewportWidth||g.viewportHeight!==initial.viewportHeight)throw Error('Page size changed during capture. Retry without resizing the window.');
   if(g.top>end+1)throw Error('The page scrolled unexpectedly. Retry without scrolling manually.');
   const next=Math.min(plan.height,g.top+g.height),offset=end-g.top;if(next<=end)throw Error('This page cannot be scrolled further. Use visible screenshot or Custom capture.');
   const data=await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'});await check();const after=await call('measure');if(Math.abs(after.top-g.top)>1)throw Error('Page moved while taking a screenshot. Retry without scrolling.');
   const bitmap=await decode(data);try{const sx=bitmap.width/g.viewportWidth,sy=bitmap.height/g.viewportHeight;ctx.drawImage(bitmap,g.x*sx,(g.y+offset)*sy,g.width*sx,(next-end)*sy,0,end*plan.scale,plan.pixelWidth,(next-end)*plan.scale);}finally{bitmap.close?.();}
   end=next;frames++;
  }
  if(end<plan.height)throw Error('Scrolling capture exceeded its frame limit.');
  const blob=await canvas.convertToBlob({type:'image/png'});if(blob.size>30*1024*1024)throw Error('Screenshot is too large. Capture a smaller region.');
  const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return {data:btoa(binary),partial:plan.partial||initial.total!==(await call('measure')).total,frames};
 }finally{if(started)await call('restore').catch(()=>{});}
}
