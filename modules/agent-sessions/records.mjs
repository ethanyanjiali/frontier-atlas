import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import * as zlib from 'node:zlib';

// An archived Codex rollout keeps the original JSONL byte positions.
// Decompress through a stream, without writing a plaintext copy to disk.
export async function* compressedRange(file,start=0,end=Infinity){
 const raw=file.createReadStream({autoClose:false});
 const decoded=zlib.createZstdDecompress();
 raw.on('error',error=>decoded.destroy(error));
 raw.pipe(decoded);
 let position=0;
 try{
  for await(const part of decoded){
   const from=position;
   position+=part.length;
   if(position>start)yield part.subarray(Math.max(0,start-from),end-from);
   if(position>=end)break;
  }
  if(end!==Infinity&&position<end)throw Error('Incomplete archived conversation');
 }finally{raw.destroy();decoded.destroy();}
}

export async function archivedSize(path){
 const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const info=await file.stat();
  if(!info.isFile()||info.nlink!==1)throw Error('Invalid session file');
  let size=0;
  for await(const part of compressedRange(file))size+=part.length;
  return size;
 }finally{await file.close();}
}

// On overflow, discard only inline image bytes. Keep the URL prefix so a
// multi-chunk image can be reduced again. Latin-1 round-trips raw bytes even
// when the chunk ends inside a UTF-8 character. Never rewrite message text.
function compactImages(pieces,part){
 const raw=Buffer.concat([...pieces,part]).toString('latin1');
 if(!raw.includes('"input_image"'))return null;
 const small=raw.replace(/("image_url"\s*:\s*"data:image\/[\w.+-]+;base64,)[A-Za-z0-9+/=]+(?="|$)/g,'$1');
 return small.length<raw.length?Buffer.from(small,'latin1'):null;
}

export async function* records(path,{offset=0,end:until,maxLine=4*1024*1024,images=false,skipOversized,acceptFinal=false}={}){
 const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const info=await file.stat();
  if(!info.isFile()||info.nlink!==1)throw Error('Invalid session file');
  if(!info.size)return;
  const stream=path.endsWith('.jsonl.zst')?compressedRange(file,offset,until):file.createReadStream({autoClose:false,start:offset,end:(until??info.size)-1,highWaterMark:256*1024});
  let pieces=[],length=0,position=offset,reduced=false,skip=false;
  for await(const bytes of stream){
   let start=0;
   while(start<bytes.length){
    const end=bytes.indexOf(10,start),part=bytes.subarray(start,end<0?bytes.length:end);
    position+=part.length+(end<0?0:1);
    if(length+part.length<=maxLine){
     pieces.push(part);length+=part.length;
    }else if(length<=maxLine){
     // Only the caller can recognize redundant, non-message records.
     skip=!!skipOversized?.(Buffer.concat([...pieces,part],512).toString('utf8'));
     const small=images&&!skip&&compactImages(pieces,part);
     pieces=small?[small]:[];
     length=small?small.length:maxLine+1;
     reduced=!!small;
    }
    if(end<0)break;
    if(length&&!skip){
     let row=null;
     if(length<=maxLine)try{row=JSON.parse(Buffer.concat(pieces).toString('utf8'));}catch{}
     if(reduced&&(row?.type!=='response_item'||row.payload?.type!=='message'||
       !Array.isArray(row.payload.content)||!row.payload.content.some(p=>p?.type==='input_image')))row=null;
     yield {row,position};
    }
    pieces=[];length=0;reduced=false;skip=false;start=end+1;
   }
  }
  if(length){
   // Codex byte cursors must stop before an unterminated record. A one-shot
   // Claude export can retain the last message when it is valid JSON.
   let row=null;
   if(acceptFinal&&length<=maxLine)try{row=JSON.parse(Buffer.concat(pieces).toString('utf8'));}catch{}
   yield {row,position};
  }
 }finally{await file.close();}
}
