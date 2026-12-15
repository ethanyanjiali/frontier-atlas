import {dirname,join} from 'node:path';
import {open} from 'node:fs/promises';
import sharp from 'sharp';

// Model-sized copies only. Never overwrite or re-fetch the saved source.
export async function summaryImage(path){
 const file=await open(path,'r');let bytes;
 try{
  const size=(await file.stat()).size;
  if(size>32*1024*1024)throw Object.assign(Error('Image exceeds 32 MB'),{code:'image-too-large'});
  const buffer=Buffer.alloc(size),{bytesRead}=await file.read(buffer,0,size,0);bytes=buffer.subarray(0,bytesRead);
 }finally{await file.close();}
 const image=await sharp(bytes,{limitInputPixels:64000000}).rotate()
  .resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).webp({quality:88}).toBuffer();
 return 'data:image/webp;base64,'+image.toString('base64');
}

// Metadata only: each file is decoded just before its bounded vision request.
export function summaryImageSources(item,path){
 const isImage=entry=>/^image\/(png|jpeg|webp)$/.test(entry.mimeType);
 return [...(isImage(item)?[{filename:item.filename,path}]:[]),...(item.source?.attachments||[]).filter(isImage).map(a=>({filename:a.filename,path:join(dirname(path),a.key)}))];
}
