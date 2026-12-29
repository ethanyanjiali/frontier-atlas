import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {HttpError} from '../../lib/http.mjs';

const run=promisify(execFile);
const inputOptions=['-v','error','-protocol_whitelist','file','-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpeg,mpegts,flv,mp3,wav,ogg,flac,aac,aiff,caf,amr'];
async function mediaTool(name,args){
 for(const dir of ['/opt/homebrew/bin','/usr/local/bin','/usr/bin']){
  try{return (await run(join(dir,name),args,{timeout:180000,maxBuffer:65536})).stdout;}
  catch(error){
   if(error.code==='ENOENT')continue;
   throw new HttpError('Could not read this audio track. Check that the file is downloaded and plays locally.',422);
  }
 }
 throw new HttpError('Install FFmpeg with ffprobe to transcribe recordings on this Mac.',503);
}

export async function duration(path){
 const data=JSON.parse(await mediaTool('ffprobe',[...inputOptions,'-select_streams','a:0','-show_entries','stream=index,duration:format=duration','-of','json',path]));
 const track=data.streams?.[0];
 if(!track)throw new HttpError('This file has no audio track.',422);
 const seconds=Math.ceil(Number(track.duration??data.format?.duration));
 if(!Number.isSafeInteger(seconds)||seconds<1)throw new HttpError('Could not measure the audio duration.',422);
 return seconds;
}

export const chunkSeconds=600;
export async function extractAudio(path,seconds,consume){
 const dir=await mkdtemp(join(tmpdir(),'atlas-audio-'));
 try{
  // Ten minutes of 16 kHz mono PCM is about 19.2 MB, below the 25 MB request limit.
  const part=join(dir,'part.wav');
  for(let start=0;start<seconds;start+=chunkSeconds){
   await mediaTool('ffmpeg',['-y','-nostdin',...inputOptions,'-ss',String(start),'-i',path,'-map','0:a:0','-map_metadata','-1','-vn','-ac','1','-ar','16000','-c:a','pcm_s16le','-t',String(Math.min(chunkSeconds,seconds-start)),part]);
   const {size}=await stat(part);
   if(size<=78||size>25000000)throw new HttpError('Could not prepare this audio for transcription.',422);
   await consume(await readFile(part));
  }
 }finally{await rm(dir,{recursive:true,force:true});}
}
