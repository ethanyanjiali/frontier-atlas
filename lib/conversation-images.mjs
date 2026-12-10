import sharp from 'sharp';
import {HttpError} from './http.mjs';
// Decode and normalize raster attachments before persistence or model access.
export async function conversationImages(value=[]){
 if(!Array.isArray(value)||value.length>4)throw new HttpError('Attach up to four images per message.');
 return Promise.all(value.map(async data=>{
  if(typeof data!=='string'||data.length>5600000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data))throw new HttpError('Use PNG, JPEG or WebP images up to 4 MB each.');
  const bytes=Buffer.from(data.split(',')[1],'base64');if(bytes.length>4*1024*1024)throw new HttpError('Each image must be at most 4 MB.');
  try{const image=await sharp(bytes,{limitInputPixels:25000000}).rotate().resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).webp({quality:88}).toBuffer();return 'data:image/webp;base64,'+image.toString('base64');}catch{throw new HttpError('This image could not be decoded. Use a PNG, JPEG or WebP under 25 megapixels.');}
 }));
}
