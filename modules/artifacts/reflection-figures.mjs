// Render only Reflection's self-contained chart documents. Never navigate Chrome
// to the article, or give publisher code Atlas credentials or a local file URL.
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';

export function reflectionFigure(base,src){
 try{
  const page=new URL(base);
  return page.origin==='https://reflection.ai'&&page.pathname.startsWith('/blog/')&&
   /^\/api\/interactive-app\/file-[a-f0-9]{40}-html$/.test(src);
 }catch{return false;}
}

async function chromeSession(profile){
 const child=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
  '--headless','--no-first-run','--no-default-browser-check','--disable-background-networking',
  '--disable-sync','--disable-extensions','--disable-component-update','--disable-gpu',
  '--host-resolver-rules=MAP * ~NOTFOUND','--remote-debugging-pipe','--user-data-dir='+profile
 ],{stdio:['ignore','ignore','ignore','pipe','pipe']});
 let seq=0,buffer='',dead=false;
 const pending=new Map();
 function stop(){
  dead=true;
  for(const p of pending.values())p.reject(Error('Chart renderer unavailable'));
  pending.clear();
 }
 child.on('error',stop);child.on('exit',stop);child.stdio[3].on('error',stop);
 child.stdio[4].setEncoding('utf8').on('data',chunk=>{
  const messages=(buffer+chunk).split('\0');buffer=messages.pop();
  for(const message of messages){
   const {id,result,error}=JSON.parse(message),p=pending.get(id);
   if(!p)continue;
   pending.delete(id);
   if(error)p.reject(Error('Chart rendering failed'));else p.resolve(result);
  }
 });
 function send(method,params={},sessionId){
  return new Promise((resolve,reject)=>{
   if(dead)return reject(Error('Chart renderer unavailable'));
   const id=++seq;
   pending.set(id,{resolve,reject});
   child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
  });
 }
 const timer=setTimeout(()=>child.kill('SIGKILL'),30000);
 async function close(){
  if(!dead)await new Promise(resolve=>{
   const fallback=setTimeout(()=>child.kill('SIGKILL'),2000);
   child.once('exit',()=>{clearTimeout(fallback);resolve();});
   void send('Browser.close').catch(()=>{});
  });
  clearTimeout(timer);
 }
 async function render(html,height){
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  try{
   const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
   const call=(method,params)=>send(method,params,sessionId);
   await call('Network.enable');
   await call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
   await call('Network.setBlockedURLs',{urls:['http://*','https://*','file://*','ws://*','wss://*']});
   await call('Emulation.setDeviceMetricsOverride',{width:940,height,deviceScaleFactor:1,mobile:false});

   const src=html.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
   const wrapper=`<!doctype html>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src about:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
    <style>body{margin:0}iframe{width:100%;height:100vh;border:0;display:block}</style>
    <iframe sandbox="allow-scripts" srcdoc="${src}"></iframe>`;
   await call('Page.navigate',{url:'data:text/html;base64,'+Buffer.from(wrapper).toString('base64')});
   await new Promise(resolve=>setTimeout(resolve,450));
   const {data}=await call('Page.captureScreenshot',{format:'png'});
   const png=Buffer.from(data,'base64');
   const stats=await sharp(png).resize(300).greyscale().stats();
   if(stats.channels[0].stdev<3)throw Error('Empty figure');
   return png;
  }finally{await send('Target.closeTarget',{targetId}).catch(()=>{});}
 }
 return {render,close};
}

export async function reflectionFigures(blocks,base,capture,readBytes,open=chromeSession){
 const frames=blocks.filter(b=>b.frame&&reflectionFigure(base,b.src)).slice(0,16);
 const images=new Map();
 if(!frames.length)return images;
 const documents=new Map();
 let total=0;
 for(let i=0;i<frames.length&&total<16000000;i+=3){
  await Promise.all(frames.slice(i,i+3).map(async block=>{
   try{
    const url=new URL(block.src,base).href,response=await capture(url);
    if(response.mimeType!=='text/html'||response.finalUrl!==url){response.stream.destroy();return;}
    const bytes=await readBytes(response.stream,2000000);
    total+=bytes.length;
    if(total<=16000000)documents.set(block,bytes.toString('utf8'));
   }catch{/* Missing figures are reported by the reading PDF. */}
  }));
 }
 if(!documents.size)return images;
 const profile=await mkdtemp(join(tmpdir(),'atlas-figures-'));
 let browser;
 try{
  browser=await open(profile);
  for(const [block,html] of documents){
   try{images.set(block.src,await browser.render(html,block.height));}catch{}
  }
 }finally{
  await browser?.close();
  await rm(profile,{recursive:true,force:true,maxRetries:3});
 }
 return images;
}
