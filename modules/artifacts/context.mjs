import {open,readFile} from 'node:fs/promises';
import {sourceContent} from './content.mjs';

export async function artifactContext(item,path){
  const file=await open(path,'r');let raw;try{const buffer=Buffer.alloc(Math.min(item.size,65536));const {bytesRead}=await file.read(buffer,0,buffer.length,0);raw=buffer.subarray(0,bytesRead).toString('utf8');}finally{await file.close();}
  const content=sourceContent(raw,item.mimeType,item.source?.readingPlan);
  const cleaned=item.filename.replace(/\.[a-z0-9]{1,8}$/i,'').replace(/[_-]+/g,' ').trim();
  let fallback=content.title||content.text.split('\n').map(s=>s.trim()).find(Boolean)?.slice(0,120)||cleaned||'Saved artifact';
  if(['captured page','note','artifact'].includes(fallback.toLowerCase())&&item.source.originalUrl){try{const u=new URL(item.source.originalUrl);fallback=u.hostname+u.pathname;}catch{}}
  return {...content,fallback:fallback.replace(/\s+/g,' ').slice(0,160),images:/^image\/(png|jpeg|webp)$/.test(item.mimeType)&&item.size<=4*1024*1024?[`data:${item.mimeType};base64,${(await readFile(path)).toString('base64')}`]:[]};
}
