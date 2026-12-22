import {decodeScreenshot} from './scroll-capture.js';

// Executed in Chrome's isolated world. Retain element identities while lazy
// charts mount, and restore the reader's position even on an interrupted save.
export function measureVoyager(action,index){
 const key='__atlasVoyagerFigures';
 if(action==='start'){
  const figures=[...document.querySelectorAll('main figure [data-figure-content]')].filter(el=>el.getBoundingClientRect().width>100);
  globalThis[key]={figures,x:scrollX,y:scrollY};
  return figures.length;
 }
 const state=globalThis[key];
 if(!state)return null;
 if(action==='restore'){
  scrollTo({left:state.x,top:state.y,behavior:'instant'});delete globalThis[key];return true;
 }
 const el=state.figures[index];
 if(!el?.isConnected)return null;
 if(action==='move')el.scrollIntoView({behavior:'instant',block:'center'});
 const {left:x,top:y,width:w,height:h}=el.getBoundingClientRect();
 const ready=[...el.querySelectorAll('canvas,svg,iframe')].some(m=>m.getBoundingClientRect().width>100)||
  el.querySelectorAll('[role="img"],[data-chart]').length>0||
  [...el.querySelectorAll('img,video')].some(m=>m.naturalWidth||m.readyState>=2);
 const visible=w>100&&h>40&&x>=0&&y>=0&&x+w<=innerWidth+1&&y+h<=innerHeight+1&&
  [.15,.5,.85].every(a=>[.1,.5,.9].every(b=>el.contains(document.elementFromPoint(x+w*a,y+h*b))));
 return {x,y,w,h,vw:innerWidth,vh:innerHeight,ready,visible};
}

async function crop(data,box){
 const image=await decodeScreenshot(data);
 try{
  const {x,y,w,h,vw,vh}=box,sx=image.width/vw,sy=image.height/vh;
  const scale=Math.min(sx,sy,1400/w,1100/h);
  const canvas=new OffscreenCanvas(Math.round(w*scale),Math.round(h*scale));
  canvas.getContext('2d').drawImage(image,x*sx,y*sy,w*sx,h*sy,0,0,canvas.width,canvas.height);
  const bytes=new Uint8Array(await (await canvas.convertToBlob({type:'image/jpeg',quality:.88})).arrayBuffer());
  let binary='';
  for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return 'data:image/jpeg;base64,'+btoa(binary);
 }finally{image.close();}
}

export async function voyagerSnapshot(chrome,tab,snapshot,{wait=ms=>new Promise(r=>setTimeout(r,ms)),cropImage=crop}={}){
 const target={tabId:tab.id};
 const execute=async(func,args)=>(await chrome.scripting.executeScript({target,func,args}))[0]?.result;
 const check=async()=>{
  const current=await chrome.tabs.get(tab.id);
  if(!current.active||current.url!==tab.url||current.windowId!==tab.windowId)throw Error('Keep Voyager selected in its original window while Atlas saves the figures.');
 };
 await check();
 try{
  const count=await execute(measureVoyager,['start']);
  if(!count)throw Error('Voyager figures are not ready. Wait for the article to load and retry.');
  const images=Array(count).fill(null);let remaining=6*1024*1024;
  for(let i=0;i<Math.min(count,30);i++){
   await check();
   let box=await execute(measureVoyager,['move',i]);
   for(let n=0;n<5&&box;n++){
    await wait(n?300:700);
    box=await execute(measureVoyager,['measure',i]);
    if(box?.ready&&box.visible)break;
   }
   if(!box?.ready||!box.visible)continue;
   await check();
   const data=await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'});
   await check();
   const after=await execute(measureVoyager,['measure',i]);
   if(!after?.visible||['x','y','w','h','vw','vh'].some(k=>Math.abs(box[k]-after[k])>1))continue;
   const image=await cropImage(data,after);
   if(image.length<=remaining){images[i]=image;remaining-=image.length;}
  }
  if(!images.some(Boolean))throw Error('No Voyager figures were visible. Maximize the window, dismiss overlays and retry.');
  await check();
  return await execute(snapshot,[null,images]);
 }finally{await execute(measureVoyager,['restore']).catch(()=>{});}
}
