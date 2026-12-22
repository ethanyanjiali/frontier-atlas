import {collectComments,collectThread,threadLength} from './x-thread.mjs';
import sharp from 'sharp';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {Readable} from 'node:stream';
import {HttpError} from '../../lib/http.mjs';
export function localXToken(file,{env=process.env}={}){return async()=>{let local={};try{local=parseEnv(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}return env.X_BEARER_TOKEN??local.X_BEARER_TOKEN??'';};}
export async function captureXPost(input,id,token,{fetcher=fetch,captureMedia,thread=false,savedThreadSize,autoThread=false}={}){
 const endpoint=new URL('https://api.x.com/2/tweets/'+id);endpoint.searchParams.set('tweet.fields','article,note_tweet,created_at,author_id,attachments,entities');endpoint.searchParams.set('expansions','author_id,attachments.media_keys,article.cover_media,article.media_entities');endpoint.searchParams.set('user.fields','name,username');endpoint.searchParams.set('media.fields','type,url,preview_image_url,alt_text');
 if(thread||autoThread)endpoint.searchParams.set('tweet.fields',endpoint.searchParams.get('tweet.fields')+',conversation_id');
 async function request(endpoint){
  let response;try{response=await fetcher(endpoint,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(45000)});}catch{throw new HttpError('X API could not be reached. No embed fallback was used.',502);}
  if(!response.ok){await response.body?.cancel();throw new HttpError(response.status===401||response.status===403?'X API access was rejected. Check X_BEARER_TOKEN and developer access. No embed fallback was used.':response.status===402?'X API credits are required. No embed fallback was used.':response.status===429?'X API rate limit reached. Retry later. No embed fallback was used.':`X API returned HTTP ${response.status}. No embed fallback was used.`,502);}
  const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;if(size>2*1024*1024)throw new HttpError('X API response exceeded the capture limit.',502);chunks.push(Buffer.from(chunk));}
  let payload;try{payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new HttpError('X API returned invalid data.',502);}
  return payload;
 }
 const payload=await request(endpoint);
 if(payload.data?.id!==id||typeof payload.data?.text!=='string')throw new HttpError('X API did not return the requested post.',502);
 const save=data=>prepareCapture(input,id,endpoint,data,captureMedia);
 if(thread){
  const count=threadLength(payload.data);
  if(!count&&!savedThreadSize)return save(await collectComments(payload,request));
  const verified=await collectThread(payload,request);
  return save(savedThreadSize===count?await collectComments(verified,request):verified);
 }
 const expected=autoThread&&threadLength(payload.data);
 if(!expected)return save(payload);
 // Keep automatic discovery best-effort. Never reduce a previously verified
 // thread on refresh (the explicit path above must succeed in full).
 const published=Date.parse(payload.data.created_at);
 const expired=Number.isFinite(published)&&published<Date.now()-7*86400000;
 if(!expired){
  try{return await save(await collectThread(payload,request));}
  catch{/* The root is already available. Only retain a safe retry indicator. */}
 }
 return {...await save(payload),threadExpected:expected};
}

async function prepareCapture(input,id,endpoint,payload,captureMedia){
 const thread=payload.thread?.length>0;
 const attachments=[];
 const article=payload.data.article;
 const keys=new Set([...(article?.cover_media?[article.cover_media]:[]),...(article?.media_entities||[]),...(payload.data.attachments?.media_keys||[]),...(payload.thread||[]).flatMap(p=>p.attachments?.media_keys||[])]);
 if([...keys].some(key=>!(payload.includes?.media||[]).some(m=>m.media_key===key)))throw new HttpError('X did not return the attached media metadata. Retry capture.',502);
 const photos=[...keys].map(key=>payload.includes?.media?.find(m=>m.media_key===key)).filter(m=>m?.type==='photo');
 if(photos.length>40)throw new HttpError(`X source contains ${photos.length} images; Atlas supports up to 40 per capture.`,502);
 let totalBytes=0;
 for(const photo of photos){try{
  if(!captureMedia)throw Error('Photo downloader unavailable');const url=new URL(photo.url);if(url.protocol!=='https:'||url.hostname!=='pbs.twimg.com'||url.username||url.password)throw Error('Invalid photo URL');
  const response=await captureMedia(url.href),chunks=[];let size=0;
  for await(const chunk of response.stream){size+=chunk.length;if(size>8*1024*1024){response.stream.destroy?.();throw Error('Photo too large');}chunks.push(Buffer.from(chunk));}
  const bytes=Buffer.concat(chunks);totalBytes+=bytes.length;if(totalBytes>64*1024*1024)throw Error('Article image budget exceeded');const metadata=await sharp(bytes,{limitInputPixels:25000000}).metadata();if(!['jpeg','png','webp'].includes(metadata.format))throw Error('Unsupported photo format');
  attachments.push({bytes,mimeType:'image/'+metadata.format,filename:'x-photo-'+(attachments.length+1)+'.'+(metadata.format==='jpeg'?'jpg':metadata.format),sourceUrl:url.href,alt:photo.alt_text||'',mediaKey:photo.media_key,placement:photo.media_key===article?.cover_media?'cover':article?'unpositioned':'post'});
 }catch{throw new HttpError('The X post was found, but an attached photo could not be saved. Retry capture; the previous saved copy is unchanged.',502);}}
 const body=Buffer.from(JSON.stringify({schema:'atlas.x.v1',...payload}));
 if((thread||payload.comments)&&body.length>2*1024*1024)throw new HttpError('The discussion is too large to preview safely. Saved post unchanged.',413);
 return {...(payload.comments?{commentCount:payload.comments.length}:{}),...(thread?{threadSize:payload.thread.length+1}:{}),stream:Readable.from([body]),mimeType:'application/json',filename:`x-post-${id}.json`,originalUrl:input,finalUrl:endpoint.href,captureMethod:'x-api',attachments};
}
