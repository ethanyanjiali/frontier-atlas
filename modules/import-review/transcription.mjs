import {HttpError} from '../../lib/http.mjs';

// Draft review consumes timestamped segments. Artifact supplements need only text.
export const audioTranscriber=options=>openAI(options,false);
export const recordingTranscriber=options=>openAI(options,true);
function openAI({readKey,fetchImpl=fetch},recording){
 const model=recording?'gpt-transcribe':'whisper-1';
 return {
 ...(recording?{rate:0.0045,label:'OpenAI GPT-Transcribe'}:{}),
 async available(){return !!await readKey();},
 async extract(bytes,mimeType,filename,glossary,language,signal){
 const key=await readKey();if(!key)throw new HttpError('Add an OpenAI transcription key in Settings → LLM provider → Source credentials, then refresh Atlas.',503);
 const form=new FormData();form.set('file',new Blob([bytes],{type:mimeType}),filename);form.set('model',model);
 if(recording){
  if(!['en','zh'].includes(language))throw new HttpError('Choose Mandarin or English.');
  form.set('languages[]',language==='zh'?'cmn':'en');
 }else{
  form.set('response_format','verbose_json');
  form.set('timestamp_granularities[]','segment');
 }
 const prompt=glossary.map(g=>g.term).join(', ').slice(0,1500);if(prompt)form.set('prompt',prompt);
 let response;try{response=await fetchImpl('https://api.openai.com/v1/audio/transcriptions',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+key},body:form,signal:signal?AbortSignal.any([signal,AbortSignal.timeout(180000)]):AbortSignal.timeout(180000)});}catch{throw new HttpError('Transcription request failed or timed out. The saved audio remains available to retry.',502);}
 if(!response.ok)throw new HttpError('Audio transcription failed (HTTP '+response.status+'). Check the transcription key, quota and audio format.',502);
 const raw=await response.text();if(raw.length>2000000)throw new HttpError('Transcription response exceeds the review limit.',413);
 let data;try{data=JSON.parse(raw);}catch{throw new HttpError('Invalid transcription response.',502);}
 if(typeof data.text!=='string'||!data.text.trim())throw new HttpError('No speech was recognized.',422);
 return {text:data.text,segments:Array.isArray(data.segments)?data.segments.filter(s=>Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.start>=0&&s.end>=s.start&&typeof s.text==='string').map(({start,end,text})=>({start,end,text})):[],provider:'openai',model};
 }};}
