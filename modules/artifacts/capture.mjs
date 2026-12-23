import {isHuggingFaceSpace,captureSpace} from './space-capture.mjs';
import {workSource,captureGitHub,captureSlack} from './work-sources.mjs';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import http from 'node:http';
import https from 'node:https';
import {createGunzip,createInflate,createBrotliDecompress} from 'node:zlib';
import {HttpError} from '../../lib/http.mjs';
import {Readable} from 'node:stream';

export function publicAddress(address){
  if(isIP(address)===4){
    const [a,b]=address.split('.').map(Number);
    return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&b===168||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19));
  }
  if(isIP(address)===6){
    const a=address.toLowerCase();
    // Global unicast only. In particular, deny loopback and IPv4-mapped bypasses.
    return /^[23][0-9a-f]{0,3}:/.test(a)&&!a.startsWith('2001:db8:');
  }
  return false;
}

export async function resolvePublicUrl(input,resolver=lookup){
  let url;try{url=new URL(input);}catch{throw new HttpError('Enter a valid http or https URL.');}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new HttpError('Use a public http or https URL without embedded credentials.');
  const host=url.hostname.replace(/^\[|\]$/g,'');
  const addresses=isIP(host)?[{address:host,family:isIP(host)}]:await resolver(host,{all:true});
  if(!addresses.length||addresses.some(a=>!publicAddress(a.address)))throw new HttpError('URL capture supports public internet addresses only.');
  return {url,addresses};
}

export async function captureUrl(input,{resolver=lookup,openRequest,signal,exact=false}={}){
  let current=input;
  for(let hop=0;hop<6;hop++){
    const {url,addresses}=await resolvePublicUrl(current,resolver);
    const response=await (openRequest?openRequest(url,addresses):new Promise((resolve,reject)=>{
      const transport=url.protocol==='https:'?https:http;
      const req=transport.get(url,{
        signal:signal?AbortSignal.any([signal,AbortSignal.timeout(45000)]):AbortSignal.timeout(45000),
        headers:{'User-Agent':'FrontierAtlas/1.0 (personal archival capture)','Accept-Encoding':'identity'},
        lookup:(host,options,callback)=>options.all?callback(null,addresses):callback(null,addresses[0].address,addresses[0].family)
      },resolve);
      req.on('error',reject);
    }));
    if([301,302,303,307,308].includes(response.statusCode)){
      response.resume();
      if(exact)throw new HttpError('The requested source redirected.',502);
      if(!response.headers.location)throw new HttpError('The source returned a redirect without a destination.',502);
      current=new URL(response.headers.location,url).href;continue;
    }
    if(response.statusCode<200||response.statusCode>=300){
      response.resume();
      const challenge=response.headers['cf-mitigated']==='challenge';
      if([401,403].includes(response.statusCode)&&url.hostname.endsWith('.chatgpt.site'))throw new HttpError('This ChatGPT Site requires browser sign-in. Open it in your signed-in Chrome profile and use Save to Atlas to capture the loaded page. Atlas cannot access your Chrome sign-in from a pasted URL. No artifact was saved.',502);
      if(challenge||[401,403].includes(response.statusCode))throw new HttpError(`${url.hostname} ${challenge?'requires browser verification':'refused automatic access'} (HTTP ${response.statusCode}). No artifact was saved. Upload a saved PDF/file or paste article text in the Artifact store instead.`,502);
      throw new HttpError(`Source returned HTTP ${response.statusCode}. No artifact was saved.`,502);
    }
    const mimeType=(response.headers['content-type']||'application/octet-stream').split(';')[0].trim().toLowerCase();
    const encoding=response.headers['content-encoding'];
    let stream=response;
    if(encoding&&encoding!=='identity'){
      const decoder=encoding==='gzip'?createGunzip():encoding==='deflate'?createInflate():encoding==='br'?createBrotliDecompress():null;
      if(!decoder){response.destroy();throw new HttpError('The source used an unsupported content encoding.',502);}
      response.on('error',e=>decoder.destroy(e));stream=response.pipe(decoder);
    }
    let filename;try{filename=decodeURIComponent(url.pathname.split('/').pop()||'captured-page');}catch{filename='captured-file';}
    return {stream,mimeType,filename,originalUrl:input,finalUrl:url.href};
  }
  throw new HttpError('The source redirected too many times. No artifact was saved.',502);
}

// Server-owned capability selection; the extension never duplicates provider logic.
export async function dedicatedCapture(input){
 let url;try{url=new URL(input);}catch{return false;}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return false;
 if(isHuggingFaceSpace(input)||workSource(input))return true;
 if(/\.pdf$/i.test(url.pathname))return true;
 if(['x.com','www.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(url.hostname)&&/^\/(?:[^/]+\/status|i\/web\/status)\/\d+\/?$/.test(url.pathname))return true;
 const {arxivPdfUrl}=await import('./article.mjs');if(arxivPdfUrl(input))return true;
 const {youtubeVideoId}=await import('./youtube.mjs');return !!youtubeVideoId(input);
}

export async function captureArtifactUrl(input,{capture=captureUrl,readXToken=async()=>'',readSourceTokens=async()=>({}),sourceFetch,xFetch,pluginFetch,readerOnly=false,thread=false,savedThreadSize,autoFetchXThreads=async()=>false}={}){
  if(readerOnly){
    const result=await pluginFetch?.(input);
    if(!result)throw new HttpError('Source reader unavailable. Saved copy unchanged.',409);
    return result;
  }
  let url;try{url=new URL(input);}catch{return capture(input);}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return capture(input);
  const post=['x.com','www.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(url.hostname)&&url.pathname.match(/\/(?:[^/]+\/status|i\/web\/status)\/(\d+)/);
  if(thread){
    if(!post)throw new HttpError('Open a saved X post to fetch its thread.');
    const token=(await readXToken()).trim();
    if(!token)throw new HttpError('Thread and reply lookup requires X_BEARER_TOKEN. Use Add text to attach the remaining posts manually.');
    const {captureXPost}=await import('./x-api.mjs');
    return captureXPost(input,post[1],token,{fetcher:xFetch,captureMedia:capture,thread:true,savedThreadSize});
  }
  if(pluginFetch){const result=await pluginFetch(input);if(result)return result;}
  if(isHuggingFaceSpace(input))return captureSpace(input,capture);
  const work=workSource(input);if(work){const tokens=await readSourceTokens();return work.service==='github'?captureGitHub(input,work,tokens.github,{fetcher:sourceFetch}):captureSlack(input,work,tokens.slack,{fetcher:sourceFetch});}
  if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be','www.youtu.be','www.youtube-nocookie.com'].includes(url.hostname)){
    const {youtubeVideoId,captureYouTube}=await import('./youtube.mjs');
    if(youtubeVideoId(input))return captureYouTube(input,{capture});
  }
  const {arxivPdfUrl}=await import('./article.mjs');const pdfUrl=arxivPdfUrl(input);
  if(pdfUrl){const result=await capture(pdfUrl);if(result.mimeType!=='application/pdf'){result.stream.destroy?.();throw new HttpError('arXiv did not return a PDF. No artifact was saved.',502);}return {...result,originalUrl:input,filename:pdfUrl.split('/').pop()+'.pdf',captureMethod:'arxiv-pdf'};}
  if(/\.pdf$/i.test(url.pathname)){
    const result=await capture(input),iterator=result.stream[Symbol.asyncIterator]();
    const prefix=[];let length=0;
    try{
      while(length<5){const chunk=await iterator.next();if(chunk.done)break;const bytes=Buffer.from(chunk.value);prefix.push(bytes);length+=bytes.length;}
      if(Buffer.concat(prefix).subarray(0,5).toString()!=='%PDF-')throw new HttpError('The source did not return a PDF. No artifact was saved. Download the PDF in Chrome and upload the saved file instead.',502);
    }catch(error){result.stream.destroy?.();throw error;}
    // Preserve the exact source bytes, including the sniffed prefix. Storage still enforces its size limit.
    const stream=Readable.from((async function*(){try{yield* prefix;while(true){const chunk=await iterator.next();if(chunk.done)break;yield chunk.value;}}finally{await iterator.return?.();result.stream.destroy?.();}})());
    return {...result,stream,mimeType:'application/pdf',captureMethod:'original-pdf'};
  }
  if(!post)return capture(input);
  const token=(await readXToken()).trim();
  if(token){
    const {captureXPost}=await import('./x-api.mjs');
    return captureXPost(input,post[1],token,{fetcher:xFetch,captureMedia:capture,autoThread:await autoFetchXThreads()});
  }
  const endpoint=new URL('https://publish.x.com/oembed');endpoint.searchParams.set('url',input);endpoint.searchParams.set('omit_script','true');endpoint.searchParams.set('dnt','true');
  let result;
  try{
    result=await capture(endpoint.href);const chunks=[];let size=0;
    for await(const chunk of result.stream){size+=chunk.length;if(size>1024*1024){result.stream.destroy();throw Error('Oversized post');}chunks.push(Buffer.from(chunk));}
    const body=Buffer.concat(chunks),value=JSON.parse(body.toString('utf8'));
    if(typeof value.html!=='string'||!value.html.includes('blockquote'))throw Error('No post content');
    return {...result,stream:Readable.from([body]),originalUrl:input,mimeType:'application/json',filename:`x-post-${post[1]}.json`,captureMethod:'x-oembed'};
  }catch{throw new HttpError('X could not provide this post. Drop a screenshot or upload a saved copy instead.',502);}
}
