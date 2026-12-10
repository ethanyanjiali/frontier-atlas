// Public X embed metadata, scoped to the selected status. No login/cookie extraction.
export function xPost(url){
 let u;try{u=new URL(url);}catch{return null;}
 if(u.protocol!=='https:'||u.port||u.username||u.password||!/^(?:(?:www|mobile)\.)?(?:x|twitter)\.com$/i.test(u.hostname))return null;
 const match=u.pathname.match(/^\/(?:[^/]+\/status|i\/web\/status)\/(\d{1,22})(?:\/(video|photo)\/([1-4]))?\/?$/);
 return match?{id:match[1],mediaIndex:match[3]?Number(match[3])-1:null}:null;
}
export function xVideo(metadata,post){
 if(metadata?.id_str!==post.id)throw Error('X did not return the selected post. It may be unavailable or require sign-in.');
 const items=Array.isArray(metadata.mediaDetails)?metadata.mediaDetails:[];
 const videos=items.filter(m=>['video','animated_gif'].includes(m?.type));
 let variants,availability;
 if(items.length){
  const selected=post.mediaIndex===null?(videos.length===1?videos[0]:null):items[post.mediaIndex];
  if(post.mediaIndex===null&&videos.length>1)throw Error('This X post has multiple videos. Open the intended video, then retry.');
  if(!selected||!['video','animated_gif'].includes(selected.type))throw Error('The selected X post does not expose a downloadable video.');
  variants=selected.video_info?.variants;availability=selected.ext_media_availability?.status;
 }else{
  if(post.mediaIndex!==null&&post.mediaIndex!==0)throw Error('X did not return the selected video.');
  variants=metadata.video?.variants;availability=metadata.video?.mediaAvailability?.status;
 }
 if(availability&&String(availability).toLowerCase()!=='available')throw Error('X reports this video is unavailable for download.');
 const candidates=(Array.isArray(variants)?variants:[]).flatMap(v=>{
  if(!v||(v.content_type||v.type)!=='video/mp4')return [];
  let u;try{u=new URL(v.url||v.src);}catch{return [];}
  if(u.protocol!=='https:'||u.hostname!=='video.twimg.com'||u.port||u.username||u.password||!u.pathname.endsWith('.mp4'))return [];
  // Reject playlist/segment paths, but retain legacy progressive /pu/vid/ URLs.
  if(/\/(?:pl|segment|segments)\//i.test(u.pathname))return [];
  const size=u.pathname.match(/\/(\d+)x(\d+)\//),pixels=size?Number(size[1])*Number(size[2]):0;
  return [{url:u.href,kind:'video',bitrate:Number.isFinite(v.bitrate)?v.bitrate:0,pixels}];
 }).sort((a,b)=>b.bitrate-a.bitrate||b.pixels-a.pixels);
 if(!candidates.length)throw Error('X did not expose a direct MP4 for this video. Stream-only or restricted playback is not supported.');
 return {title:String(metadata.text||'X video').slice(0,160),candidates:[{url:candidates[0].url,kind:'video'}]};
}
export async function resolveXVideo(post,{fetcher=fetch}={}){
 const url=new URL('https://cdn.syndication.twimg.com/tweet-result');
 // Public embed cache parameter used by X; it is not an account/API credential.
 url.search=new URLSearchParams({id:post.id,lang:'en',token:((Number(post.id)/1e15)*Math.PI).toString(36).replace(/(0+|\.)/g,'')});
 let response;try{response=await fetcher(url.href,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});}catch{throw Error('Could not retrieve X video details. Reload Save to Atlas and allow its X media permission, then retry.');}
 if(!response.ok)throw Error(`X video lookup failed (HTTP ${response.status}). Try again later.`);
 if(!/application\/json/i.test(response.headers.get('content-type')||''))throw Error('X returned an unreadable video response.');
 const limit=512*1024;if(Number(response.headers.get('content-length'))>limit)throw Error('X video details exceeded the response limit.');
 const reader=response.body?.getReader();if(!reader)throw Error('X returned no video details.');
 const chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('X video details exceeded the response limit.');chunks.push(value);}}catch(error){await reader.cancel().catch(()=>{});throw Error(error.message.includes('response limit')?error.message:'Could not finish retrieving X video details.');}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 let data;try{data=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Error('X returned unreadable video details.');}
 return xVideo(data,post);
}
