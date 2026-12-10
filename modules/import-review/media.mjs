import sharp from 'sharp';
import PDFDocument from 'pdfkit';
import {HttpError} from '../../lib/http.mjs';
export async function normalizeImage(bytes){try{const result=await sharp(bytes,{limitInputPixels:40000000}).rotate().resize({width:2400,height:3200,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:88,chromaSubsampling:'4:4:4',mozjpeg:true}).toBuffer();if(result.length>12*1024*1024)throw Error('large normalized image');return result;}catch{throw new HttpError('This image could not be decoded. Use a PNG, JPEG or WebP image under 40 megapixels.',415);}}
export async function combinePdf(images){
 const doc=new PDFDocument({autoFirstPage:false}),chunks=[];const done=new Promise((resolve,reject)=>{doc.on('data',b=>chunks.push(b));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);});
 for(const bytes of images){const {width,height}=await sharp(bytes).metadata();const scale=Math.min(1,1440/Math.max(width,height));doc.addPage({size:[width*scale,height*scale],margin:0});doc.image(bytes,0,0,{width:width*scale,height:height*scale});}doc.end();return done;
}
export function audioMime(bytes){
 if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WAVE')return 'audio/wav';
 if(bytes.subarray(0,3).toString()==='ID3'||bytes[0]===255&&(bytes[1]&224)===224)return 'audio/mpeg';
 if(bytes.subarray(4,8).toString()==='ftyp')return 'audio/mp4';
 if(bytes.subarray(0,4).toString()==='OggS')return 'audio/ogg';
 if(bytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])))return 'audio/webm';
 throw new HttpError('Unsupported audio. Use MP3, M4A, WAV, OGG or WebM.',415);
}

// OCR gets the original pixel dimensions, never the reduced archival preview.
export async function extractionImage(bytes){
 const metadata=await sharp(bytes,{limitInputPixels:40000000}).metadata();
 if(['jpeg','png','webp'].includes(metadata.format))return {bytes,mimeType:'image/'+metadata.format};
 return {bytes:await sharp(bytes,{limitInputPixels:40000000}).rotate().png().toBuffer(),mimeType:'image/png'};
}
