import https from 'node:https';
import {Readable} from 'node:stream';
import {fetchTranscript} from 'youtube-transcript-plus';
import {captureUrl,resolvePublicUrl} from './capture.mjs';
import {HttpError} from '../../lib/http.mjs';
import {decodeCaptionText} from '../../lib/text-entities.mjs';
import {descriptionChapters} from './youtube-chapters.mjs';

export function youtubeVideoId(input){
  try{
    const url=new URL(input);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return null;
    let id;
    if(['youtu.be','www.youtu.be'].includes(url.hostname))id=url.pathname.split('/')[1];
    else if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','www.youtube-nocookie.com'].includes(url.hostname))id=url.searchParams.get('v')||url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
    return /^[\w-]{11}$/.test(id||'')?id:null;
  }catch{return null;}
}

async function responseBytes(stream,limit){const chunks=[];let size=0;for await(const chunk of stream){size+=chunk.length;if(size>limit){stream.destroy();throw Error('YouTube response too large');}chunks.push(Buffer.from(chunk));}return Buffer.concat(chunks);}
function playerMetadata(html){
  const marker=html.match(/(?:var\s+)?ytInitialPlayerResponse\s*=\s*/);if(!marker)return {};
  const start=marker.index+marker[0].length;let depth=0,quoted=false,escaped=false;
  for(let i=start;i<html.length;i++){
    const c=html[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;}
    if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){try{return JSON.parse(html.slice(start,i+1)).videoDetails||{};}catch{return {};}}
  }return {};
}

// YouTube may list translated/dubbed captions before the original language.
export function preferOriginalCaptions(player){
 const list=player.captions?.playerCaptionsTracklistRenderer||player.playerCaptionsTracklistRenderer;
 const tracks=list?.captionTracks;if(!tracks?.length)return player;
 const audio=list.audioTracks?.[list.defaultAudioTrackIndex??0];
 const preferred=tracks[audio?.defaultCaptionTrackIndex]||tracks.find(t=>audio?.audioTrackId?.split('.')[0]?.split('-')[0]===t.languageCode)||tracks[audio?.captionTrackIndices?.[0]]||tracks.find(t=>t.kind==='asr')||tracks.find(t=>t.languageCode==='en')||tracks[0];
 list.captionTracks=[preferred,...tracks.filter(t=>t!==preferred)];return player;
}

export async function captureYouTube(input,{capture=captureUrl,transcript=fetchTranscript,requestFetcher}={}){
  const id=youtubeVideoId(input);if(!id)throw new HttpError('Use a YouTube video URL.');
  const canonical=`https://www.youtube.com/watch?v=${id}`;let metadata={},observed={};
  try{const result=await capture('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent(canonical));const value=JSON.parse((await responseBytes(result.stream,1024*1024)).toString('utf8'));metadata={title:value.title,author:value.author_name};}catch{}
  const request=async params=>{
    if(requestFetcher)return requestFetcher(params);
    const {url,addresses}=await resolvePublicUrl(params.url);
    if(url.protocol!=='https:'||!['youtube.com','www.youtube.com','m.youtube.com'].includes(url.hostname)||!/^\/(watch|youtubei\/v1\/player|api\/timedtext)(?:\/|$)/.test(url.pathname))throw Error('Unexpected YouTube endpoint');
    const response=await new Promise((resolve,reject)=>{
      const req=https.request(url,{method:params.method||'GET',headers:{'User-Agent':params.userAgent||'Mozilla/5.0','Accept-Encoding':'identity',...(params.headers||{})},signal:params.signal||AbortSignal.timeout(15000),lookup:(host,options,cb)=>options.all?cb(null,addresses):cb(null,addresses[0].address,addresses[0].family)},resolve);
      req.on('error',reject);req.end(params.body);
    });
    let bytes=await responseBytes(response,8*1024*1024);const text=bytes.toString('utf8');
    if(url.pathname==='/watch')observed={...observed,...playerMetadata(text)};
    if(url.pathname.startsWith('/youtubei/')){try{const player=preferOriginalCaptions(JSON.parse(text));observed={...observed,...player.videoDetails};bytes=Buffer.from(JSON.stringify(player));}catch{}}
    return new Response(bytes,{status:response.statusCode,headers:{'Content-Type':response.headers['content-type']||'text/plain'}});
  };
  let segments=[],language='',reason='transcript-unavailable',partial=false;
  try{
    const result=await transcript(id,{videoDetails:true,signal:AbortSignal.timeout(30000),videoFetch:request,playerFetch:request,transcriptFetch:request,retries:0});
    observed={...observed,...(result.videoDetails||{})};let chars=0;
    for(const segment of result.segments||result){const text=decodeCaptionText(String(segment.text||''));if(chars+text.length>1000000){partial=true;break;}chars+=text.length;segments.push({text,offset:Number(segment.offset)||0,duration:Number(segment.duration)||0});language=segment.lang||language;}
    if(segments.length)reason='';
  }catch(e){reason=/TooMany|429|rate/i.test(e.name||'')?'transcript-rate-limited':'transcript-unavailable';}
  metadata={title:String(observed.title||metadata.title||''),author:String(observed.author||metadata.author||''),description:String(observed.description||observed.shortDescription||'').slice(0,64000)};
  if(!metadata.title)throw new HttpError('YouTube could not provide this video. Upload notes or a transcript instead.',502);
  const chapters=descriptionChapters(metadata.description);
  const snapshot={schema:'atlas.youtube.v1',videoId:id,url:canonical,metadata,...(chapters.length?{chapters,chapterSource:'creator-description'}:{}),transcript:{status:segments.length?'available':'unavailable',textEncoding:'plain',language,reason,partial,segments},capturedAt:new Date().toISOString()};
  return {stream:Readable.from([Buffer.from(JSON.stringify(snapshot))]),mimeType:'application/json',filename:`youtube-${id}.json`,originalUrl:input,finalUrl:canonical,captureMethod:'youtube'};
}
