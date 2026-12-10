import {captureUrl} from './capture.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {HttpError} from '../../lib/http.mjs';
const LIMIT=32*1024*1024;
export const MEDIA_LIMIT=256*1024*1024;
export function rednoteMediaUrl(value){
 const media=new URL(value);
 if(!['https:','http:'].includes(media.protocol)||media.username||media.password||!/(^|\.)(rednotecdn\.com|xhscdn\.com)$/.test(media.hostname))throw new HttpError('Unsupported RedNote media host.');
 media.protocol='https:';return media.href;
}
export async function customCapture(store,input,{capture=captureUrl}={}){
 let url;try{url=new URL(input.url);}catch{throw new HttpError('Enter a valid source URL.');}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.href.length>4096)throw new HttpError('Invalid source URL.');
 if(typeof input.title!=='string'||input.title.length>300||typeof input.text!=='string'||Buffer.byteLength(input.text)>1024*1024)throw new HttpError('Use a title under 300 characters and text under 1 MB.');
 if(!Array.isArray(input.files)||input.files.length>8)throw new HttpError('Attach up to eight files.');
 let capturedMedia=false,mediaFile;
 if(input.mode==='rednote-media'){
  if(!/(^|\.)(rednote\.com|xiaohongshu\.com)$/.test(url.hostname)||input.files.length!==1||!input.text.trim())throw new HttpError('Invalid RedNote media capture.');
  const response=await capture(rednoteMediaUrl(input.files[0].url));let size=0;const chunks=[];
  try{for await(const chunk of response.stream){size+=chunk.length;if(size>MEDIA_LIMIT)throw new HttpError('Media exceeds the 256 MB capture limit.',413);chunks.push(Buffer.from(chunk));}}finally{response.stream.destroy();}
  const bytes=Buffer.concat(chunks),mime=response.mimeType.split(';')[0];
  const mp4=bytes.length>12&&bytes.toString('ascii',4,8)==='ftyp';
  const mp3=bytes.toString('ascii',0,3)==='ID3'||bytes[0]===255&&(bytes[1]&224)===224;
  if(!size||!((mp4&&['video/mp4','audio/mp4','application/octet-stream'].includes(mime))||(mp3&&mime==='audio/mpeg')))throw new HttpError('Source did not return a supported media file. No artifact was saved.');
  const type=mp4?(input.files[0].kind==='audio'?'audio/mp4':'video/mp4'):'audio/mpeg';
  mediaFile={name:type.startsWith('video')?'video.mp4':mp4?'audio.m4a':'audio.mp3',mimeType:type,bytes};capturedMedia=true;
 }
 let total=Buffer.byteLength(input.text);const files=capturedMedia?[mediaFile]:input.files.map(file=>{if(typeof file.name!=='string'||!file.name.trim()||file.name.length>300||typeof file.mimeType!=='string'||!/^[\w.+-]+\/[\w.+-]+$/.test(file.mimeType)||typeof file.data!=='string'||file.data.length>44739244||(file.data.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(file.data)))throw new HttpError('Invalid attachment.');const bytes=Buffer.from(file.data,'base64');total+=bytes.length;if(!bytes.length||total>LIMIT)throw new HttpError('Custom capture is limited to 32 MB.',413);if(!capturedMedia&&/^(audio|video)\//.test(file.mimeType))throw new HttpError('Audio/video uploads are not supported.');return {...file,bytes};});
 if(!input.text.trim()&&!files.length)throw new HttpError('Paste content or attach a file.');
 const primary=input.text.trim()?{name:'capture.md',mimeType:'text/markdown',bytes:Buffer.from(input.text)}:files.shift();
 const attachments=[],written=[];
 try{for(const f of files){const key=randomUUID(),path=join(store.directory,'objects',key);await writeFile(path,f.bytes,{mode:0o600,flag:'wx'});written.push(path);attachments.push({key,filename:f.name,mimeType:f.mimeType,size:f.bytes.length,sha256:createHash('sha256').update(f.bytes).digest('hex')});}
 return await store.put(Readable.from([primary.bytes]),{title:input.title.trim()||undefined,autoTitle:!input.title.trim(),autoSummary:true,nodeIds:[]},{filename:primary.name,mimeType:primary.mimeType,source:{type:'upload',captureMethod:capturedMedia?'chrome-rednote-media':input.mode==='scrolling-screenshot'?'chrome-scrolling-screenshot':input.mode==='screenshot'?'chrome-screenshot':input.mode==='selection'?'chrome-selection':'chrome-custom',originalUrl:url.href,pageTitle:input.title,coverage:capturedMedia?'Post text and original media; transcript not yet generated.':input.mode==='scrolling-screenshot'?'Stitched rendered vertical area, bounded to 24 viewports or 16000 CSS pixels; hidden slides, sheets, horizontal columns and unloaded content may be omitted.':input.mode==='screenshot'?'Visible browser viewport only.':'User-selected text and files; not a full-page capture.',attachments}});
 }catch(e){await Promise.all(written.map(path=>unlink(path).catch(()=>{})));throw e;}
}
