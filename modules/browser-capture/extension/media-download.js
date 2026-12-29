import {bilibiliVideo,resolveBilibiliVideo} from './bilibili-media.js';
import {xPost,resolveXVideo} from './x-media.js';
// Runs only in the explicitly selected tab. No cookie or page-state export.
export function inspectMedia(){
 const candidates=[],seen=new Set();
 const elements=Array.from(document.querySelectorAll('video,audio'));
 if(elements.some(e=>e.mediaKeys))return {title:document.title,candidates:[]};
 const add=(url,kind)=>{if(typeof url!=='string'||seen.has(url))return;seen.add(url);candidates.push({url,kind});};
 const id=location.pathname.match(/\/(?:discovery\/item|explore)\/([a-f0-9]+)/)?.[1];
 const map=window.__INITIAL_STATE__?.note?.noteDetailMap;
 const entry=id&&map?.[id],note=entry?.note||entry;
 const video=note?.video;
 for(const streams of Object.values(video?.media?.stream||{}))for(const stream of Array.isArray(streams)?streams:[])add(stream.masterUrl,'video');
 add(video?.url,'video');
 for(const el of elements){
  if(el.mediaKeys)continue;
  if(el.paused&&candidates.length)continue;
  add(el.currentSrc||el.src,el.tagName.toLowerCase());
  for(const source of el.querySelectorAll('source'))add(source.src,el.tagName.toLowerCase());
 }
 // MSE players expose blob URLs; their already-requested MP4 remains in Resource Timing.
 if(elements.length===1&&!candidates.some(c=>/^https?:/.test(c.url))){
  const resources=[...new Set(performance.getEntriesByType('resource').map(r=>r.name).filter(u=>/\.(mp4|m4a|mp3|webm|ogg|wav)(?:[?#]|$)/i.test(u)))];
  if(resources.length===1)add(resources[0],elements[0].tagName.toLowerCase());
 }
 // Keep the post footer separate from body/comment dates and share-link timestamps.
 const publicationLabel=id?document.querySelector('.note-content .bottom-container .date')?.textContent?.trim().slice(0,200):'';
 const timestamp=note?.time;
 const publishedAt=typeof timestamp==='number'&&Number.isFinite(timestamp)&&timestamp>=946684800000&&timestamp<=Date.now()?new Date(timestamp).toISOString():'';
 const evidence=[publicationLabel&&`Post publication label: ${publicationLabel}`,publishedAt&&`Post published time (note.time): ${publishedAt}`].filter(Boolean).join('\n');
 const description=note?.desc||document.querySelector('#detail-desc')?.textContent||'';
 return {title:note?.title||document.title,text:[evidence,description].filter(Boolean).join('\n\n'),hasMedia:!!video||elements.length>0,candidates};
}
export function mediaCandidate(candidates){
 for(const c of candidates||[]){
  let u;try{u=new URL(c.url);}catch{continue;}
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password)continue;
  if(/\.(m3u8|mpd)(?:$|[/?])/i.test(u.pathname))continue;
  const host=u.hostname.toLowerCase();if(host==='localhost'||host==='::1'||host.startsWith('[')||/^\d+\.\d+\.\d+\.\d+$/.test(host)||host.endsWith('.local'))continue;
  if(!['video','audio'].includes(c.kind))continue;
  return {...c,url:u.href};
 }
 throw Error('No direct video or audio file found. Open the video and press Play briefly, then retry. Atlas cannot save segmented streams or protected media.');
}
export async function downloadMedia(chrome,tab,{fetcher=fetch}={}){
 if(!tab?.id||!/^https?:\/\//.test(tab.url||''))throw Error('Open a video or audio webpage first.');
 const post=xPost(tab.url),bili=bilibiliVideo(tab.url);
 const found=post?await resolveXVideo(post,{fetcher}):
  bili?await resolveBilibiliVideo(chrome,tab,bili):
  (await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',func:inspectMedia}))[0]?.result;
 if(!found)throw Error('Could not inspect media on this page.');
 const candidate=mediaCandidate(found.candidates);
 if((await chrome.tabs.get(tab.id)).url!==tab.url)throw Error('The page changed. Retry on the intended video.');
 const title=String(found.title||'media').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/^\.+/,'').trim().slice(0,120)||'media';
 const ext=new URL(candidate.url).pathname.match(/\.(mp4|m4a|mp3|webm|ogg|wav|mov)$/i)?.[1]?.toLowerCase();
 // Let Chrome infer the suffix for extensionless CDN URLs instead of inventing a format.
 const downloadId=await chrome.downloads.download({url:candidate.url,filename:title+(ext?'.'+ext:''),saveAs:true,conflictAction:'uniquify'});
 if(!Number.isInteger(downloadId))throw Error('Chrome did not start the download.');
 return downloadId;
}
