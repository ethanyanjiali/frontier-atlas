import {Readable} from 'node:stream';
import {HttpError} from '../../lib/http.mjs';
import {objectFile} from './object-file.mjs';
import {duration,extractAudio} from './media-audio.mjs';

export function mediaTranscripts(transcriber,{probe=duration,extract=extractAudio}={}){
 const running=new Set();
 const {rate,label}=transcriber;
 return async function handle(store,id,key,input){
  const item=await store.get(id),files=item.source.attachments||[];
  const file=key===(item.contentKey||id)?item:files.find(f=>f.key===key);
  if(!file||!(/^(audio|video)\//i.test(file.mimeType)||/\.(mp3|wav|m4a|aac|flac|ogg|opus|aiff?|caf|amr|mp4|mov|webm|mkv|avi|m4v|mpeg|mpg|flv|ts)$/i.test(file.filename)))throw new HttpError('Media file not found.',404);
  if(files.length>=24)throw new HttpError('Remove a supplemental file to make room for the transcript.',409);
  const path=objectFile(store.directory,key,file.mimeType);
  if(running.has(key))throw new HttpError('Transcription is already in progress.',409);
  const seconds=await probe(path);
  const name=lang=>file.filename.replace(/\.[^.]+$/,'').slice(0,240)+' · '+(lang==='zh'?'Mandarin':'English')+' transcript.txt';
  const attached=['en','zh'].filter(lang=>files.some(f=>f.transcriptOf===key&&f.transcriptLanguage===lang));
  if(!input)return {seconds,rate,label,attached,configured:await transcriber.available()};
  const {language}=input;
  if(!['en','zh'].includes(language)||input.confirmed!==true||input.seconds!==seconds||input.rate!==rate||input.label!==label)throw new HttpError('Review the duration, price and language before transcribing.',409);
  if(attached.includes(language)||running.has(key))throw new HttpError('A transcript is already attached or in progress.',409);
  running.add(key);
  try{
   const latest=await store.get(id),current=latest.source.attachments||[];
   if((key!==(latest.contentKey||id)&&!current.some(f=>f.key===key))||current.some(f=>f.transcriptOf===key&&f.transcriptLanguage===language))throw new HttpError('Attachments changed. Reopen the artifact.',409);
   if(!await transcriber.available())throw new HttpError('Add the OpenAI transcription key in Settings → LLM provider → Source credentials.',503);
   const text=[];
   await extract(path,seconds,async bytes=>{
    const result=await transcriber.extract(bytes,'audio/wav','audio.wav',[],language);
    text.push(result.text.trim());
   });
   if(!text.length)throw new HttpError('No speech was recognized.',422);
   return {artifact:await store.addSupplement(id,Readable.from([text.join('\n\n')+'\n']),{filename:name(language),mimeType:'text/plain',deduplicate:true},{mediaKey:key,language})};
  }finally{running.delete(key);}
 };
}
