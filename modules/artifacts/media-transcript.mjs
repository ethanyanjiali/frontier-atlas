import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {HttpError} from '../../lib/http.mjs';
import {objectFile} from './object-file.mjs';
import {duration,extractAudio,chunkSeconds} from './media-audio.mjs';

export function mediaTranscripts(transcriber,{probe=duration,extract=extractAudio,canStart=()=>true}={}){
 const running=new Map(),recent=new Map(),stop=new AbortController();
 function prune(){
  for(const [id,job] of recent)if(recent.size>32||Date.now()-job.finishedAt>30*60*1000)recent.delete(id);
 }
 function jobs(){
  prune();
  return [...running.values()].map(entry=>entry.job).concat([...recent.values()]).map(job=>({...job}));
 }
 function finish(job,status,error){
  job.status=status;job.finishedAt=Date.now();
  if(error)job.error=error;
  running.delete(job.key);
  recent.set(job.id,job);prune();
 }
 const {rate,label}=transcriber;
 async function handle(store,id,key,input){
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
  async function checkSource(){
   const latest=await store.get(id),current=latest.source.attachments||[];
   if((key!==(latest.contentKey||id)&&!current.some(f=>f.key===key))||current.length>=24||current.some(f=>f.transcriptOf===key&&f.transcriptLanguage===language))throw new HttpError('Attachments changed. Reopen the artifact.',409);
   stop.signal.throwIfAborted();
  }
  if(!await transcriber.available())throw new HttpError('Add the OpenAI transcription key in Settings → LLM provider → Source credentials.',503);
  await checkSource();
  if(!canStart(id))throw new HttpError('The recording moved. Reopen the artifact.',409);
  if(running.has(key))throw new HttpError('Transcription is already in progress.',409);
  const job={id:randomUUID(),artifactId:id,key,filename:file.filename,language,completed:0,total:Math.ceil(seconds/chunkSeconds),status:'transcribing'};
  async function run(){
   const text=[];
   await extract(path,seconds,async bytes=>{
    await checkSource();
    const result=await transcriber.extract(bytes,'audio/wav','audio.wav',[],language,stop.signal);
    stop.signal.throwIfAborted();
    if(!result.text?.trim())throw new HttpError('No speech was recognized.',422);
    text.push(result.text.trim());job.completed++;
   });
   if(text.length!==job.total)throw new HttpError('Could not transcribe all audio parts.',422);
   await checkSource();
   job.status='saving';
   return {artifact:await store.addSupplement(id,Readable.from([text.join('\n\n')+'\n']),{filename:name(language),mimeType:'text/plain',deduplicate:true},{mediaKey:key,language})};
  }
  // Reserve before starting conversion. The graph owns the work even if the client leaves.
  const task=Promise.resolve().then(run);
  running.set(key,{job,task});
  task.then(()=>finish(job,'completed'),error=>finish(job,'failed',
   error instanceof HttpError?error.message:'Could not finish transcription.'));
  return input.background===true?{job:{...job}}:task;
 }
 return Object.assign(handle,{jobs,busy:id=>id?[...running.values()].some(entry=>entry.job.artifactId===id):running.size>0,stop:()=>stop.abort(),
  settled:()=>Promise.allSettled([...running.values()].map(entry=>entry.task))});
}
