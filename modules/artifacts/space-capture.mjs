import {Readable} from 'node:stream';
import {load} from 'cheerio';
import {HttpError} from '../../lib/http.mjs';
export function isHuggingFaceSpace(input){try{const u=new URL(input);return u.protocol==='https:'&&u.hostname==='huggingface.co'&&!u.username&&!u.password&&/^\/spaces\/[^/]+\/[^/]+\/?$/.test(u.pathname);}catch{return false;}}
export async function captureSpace(input,capture){
 const wrapper=await capture(input);if(wrapper.mimeType!=='text/html'){wrapper.stream.destroy?.();throw new HttpError('Hugging Face did not return a Space page.',502);}
 const chunks=[];let size=0;for await(const chunk of wrapper.stream){size+=chunk.length;if(size>2*1024*1024){wrapper.stream.destroy?.();throw new HttpError('Space wrapper exceeds the capture limit.',413);}chunks.push(Buffer.from(chunk));}
 const $=load(Buffer.concat(chunks).toString('utf8'));
 const urls=[...new Set($('iframe[src]').map((_,el)=>{try{const u=new URL($(el).attr('src'),wrapper.finalUrl||input);return u.protocol==='https:'&&/^[a-z0-9-]+\.hf\.space$/.test(u.hostname)&&!u.username&&!u.password&&!u.port?u.href:null;}catch{return null;}}).get().filter(Boolean))];
 if(urls.length!==1)throw new HttpError('Could not identify the embedded Space article. Open its direct page and capture that instead.',422);
 const result=await capture(urls[0]);
 let publisherPdfUrl;
 if(result.mimeType==='text/html'){
  const chunks=[];let size=0;for await(const chunk of result.stream){size+=chunk.length;if(size>5*1024*1024){result.stream.destroy?.();throw new HttpError('Space article exceeds the capture limit.',413);}chunks.push(Buffer.from(chunk));}
  const bytes=Buffer.concat(chunks),article=load(bytes.toString('utf8')),base=result.finalUrl||urls[0];
  const pdfs=[...new Set(article('a[href]').map((_,el)=>{try{const u=new URL(article(el).attr('href'),base);return u.origin===new URL(base).origin&&u.protocol==='https:'&&!u.username&&!u.password&&/\.pdf$/i.test(u.pathname)?u.href:null;}catch{return null;}}).get().filter(Boolean))];
  if(pdfs.length===1)publisherPdfUrl=pdfs[0];result.stream=Readable.from([bytes]);
 }
 return {...result,originalUrl:input,captureMethod:'huggingface-space',sourceMetadata:{wrapperUrl:input,embeddedUrl:urls[0],...(publisherPdfUrl?{publisherPdfUrl}:{})}};
}
