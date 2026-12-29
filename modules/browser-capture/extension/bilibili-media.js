// Explicit Chrome download only. Use the public progressive rendition, never
// concatenate DASH fragments or take a URL from a related video on the page.
export function bilibiliVideo(url){
 const u=new URL(url);
 if(u.origin!=='https://www.bilibili.com'||u.username||u.password)return null;
 const match=u.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?video\/(BV[a-zA-Z0-9]{10})\/?$/i);
 if(!match)return null;
 const part=u.searchParams.get('p')??'1';
 if(!/^[1-9]\d{0,4}$/.test(part)||u.searchParams.getAll('p').length>1)throw Error('Open one Bilibili video part and retry.');
 return {bvid:match[1],part:Number(part)};
}

// MAIN world. Return only metadata for the selected part. Keep all account
// data and the rest of the player state in the tab.
export function selectedBilibiliPart({bvid,part}){
 const state=window.__INITIAL_STATE__,video=state?.videoData;
 if(!video||video.bvid!==bvid||state.bvid!==bvid||Number(state.p||1)!==part)return null;
 const page=video.pages?.find(p=>p.page===part);
 if(!page||page.cid!==state.cid)return null;
 const rights=video.rights;
 if(rights?.download!==1||rights.pay||rights.ugc_pay||rights.arc_pay||rights.ugc_pay_preview||
    video.is_upower_exclusive||video.is_upower_preview||video.is_drm||
    [...document.querySelectorAll('video,audio')].some(el=>el.mediaKeys))return {restricted:true};
 const title=String(video.title||document.title||bvid).slice(0,110);
 return {cid:page.cid,duration:page.duration,title:video.pages.length>1?title+' - P'+part:title};
}

// Injected in the same document's isolated world. The API and CDN permit
// requests from the page origin. Neither request needs account credentials.
export async function publicBilibiliFile(bvid,cid,duration){
 const params=new URLSearchParams({bvid,cid,qn:64,fnver:0,fnval:1});
 const options={credentials:'omit',referrerPolicy:'origin',redirect:'error',signal:AbortSignal.timeout(20000)};
 async function read(response,limit){
  const reader=response.body?.getReader();
  if(!reader)throw Error();
  const bytes=new Uint8Array(limit);
  let offset=0;
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done)return bytes.subarray(0,offset);
    if(offset+value.length>limit)throw Error();
    bytes.set(value,offset);offset+=value.length;
   }
  }finally{await reader.cancel().catch(()=>{});}
 }
 try{
  const response=await fetch('https://api.bilibili.com/x/player/playurl?'+params,options);
  if(!response.ok||!/^application\/json\b/i.test(response.headers.get('content-type')||''))return {error:'lookup'};
  const {code,data}=JSON.parse(new TextDecoder().decode(await read(response,512*1024)));
  if(code!==0||!data||data.is_drm||data.is_preview||data.has_paid===false||data.need_pay)return {error:'restricted'};
  const file=data.durl?.[0];
  if(!Array.isArray(data.durl)||data.durl.length!==1||file?.order!==1||!/^mp4/i.test(data.format)||
     !Number.isSafeInteger(file.size)||file.size<32||!Number.isSafeInteger(file.length)||
     Math.abs(file.length-duration*1000)>2000)return {error:'incomplete'};
  const backups=Array.isArray(file.backup_url)?file.backup_url.slice(0,2):[];
  for(const address of new Set([file.url,...backups])){
   try{
    const u=new URL(address);
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||
       !(u.hostname.endsWith('.bilivideo.com')||u.hostname==='upos-hz-mirrorakam.akamaized.net')||
       !u.pathname.startsWith('/upgcxcode/')||!u.pathname.includes('/'+cid+'/'+cid+'-')||!u.pathname.endsWith('.mp4'))continue;
    const check=await fetch(u.href,{...options,headers:{Range:'bytes=0-31'}});
    if(check.status!==206||check.headers.get('content-range')!=='bytes 0-31/'+file.size||
       !/^video\/mp4\b/i.test(check.headers.get('content-type')||'')){
     await check.body?.cancel();continue;
    }
    const prefix=await read(check,32);
    if(prefix.length===32&&String.fromCharCode(...prefix.slice(4,8))==='ftyp')return {url:u.href};
   }catch{/* Try only the published mirrors for this same file. */}
  }
  return {error:'file'};
 }catch{return {error:'lookup'};}
}

export async function resolveBilibiliVideo(chrome,tab,selection){
 const tabId=tab.id;
 const [page]=await chrome.scripting.executeScript({target:{tabId},world:'MAIN',func:selectedBilibiliPart,args:[selection]});
 const info=page?.result;
 const restricted='Bilibili does not offer a public download for this video. Atlas cannot save restricted playback.';
 if(info?.restricted)throw Error(restricted);
 if(!page?.documentId||!Number.isSafeInteger(info?.cid)||info.cid<=0||!Number.isFinite(info.duration)||info.duration<=0)
  throw Error('Reload the selected Bilibili video or part, then retry once the player is ready.');
 const [lookup]=await chrome.scripting.executeScript({target:{tabId,documentIds:[page.documentId]},world:'ISOLATED',
  func:publicBilibiliFile,args:[selection.bvid,info.cid,info.duration]});
 const file=lookup?.result;
 if(file?.error==='restricted')throw Error(restricted);
 if(file?.error==='incomplete')throw Error('Bilibili did not offer a complete single MP4 for this part. Previews and separate tracks cannot be downloaded.');
 if(!file?.url)throw Error('Could not verify the Bilibili MP4. Reload the video and retry.');
 return {title:info.title,candidates:[{kind:'video',url:file.url}]};
}
