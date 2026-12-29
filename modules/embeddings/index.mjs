export {installedE5} from './e5.mjs';
import {release} from 'node:os';
import {execFile} from 'node:child_process';

// Fixed program only. Private text passes over stdin, never argv or disk.
// Resolve installed Apple models lazily. Never request model downloads.
const script=String.raw`ObjC.import("Foundation");
ObjC.import("NaturalLanguage");
var texts=JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding($.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile,$.NSUTF8StringEncoding)));
var models={};
JSON.stringify(texts.map(function(text){
 var lang=/[\u3400-\u9fff]/.test(text)?"zh-Hans":"en";
 try {
  var model=models[lang]||(models[lang]=$.NLEmbedding.sentenceEmbeddingForLanguage(lang));
  if(model.isNil())return null;
  var vector=ObjC.deepUnwrap(model.vectorForString(text));
  return vector?{space:lang+"-"+String(model.revision),vector:vector}:null;
 }catch(e){return null;}
}));`;
function apple(texts,signal){
 return new Promise((resolve,reject)=>{
  const proc=execFile('/usr/bin/osascript',['-l','JavaScript','-e',script],
   {signal,timeout:8000,maxBuffer:8*1024*1024,env:{PATH:'/usr/bin:/bin'}},(error,out)=>{
    if(error)return reject(Error('Local embedding unavailable.'));
    try{resolve(JSON.parse(out));}catch{reject(Error('Invalid local vectors.'));}
   });
  proc.stdin.on('error',()=>{}); // early exit is handled by execFile
  proc.stdin.end(JSON.stringify(texts));
 });
}

const model='text-embedding-3-small';
async function remote(texts,signal,key,transport){
 const response=await transport('https://api.openai.com/v1/embeddings',{
  method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
  body:JSON.stringify({model,dimensions:512,input:texts,encoding_format:'float'})
 });
 if(!response.ok)throw Error('Remote embedding unavailable.');
 const {data}=await response.json();
 const results=Array(texts.length).fill(null);
 if(!Array.isArray(data)||data.length!==texts.length)throw Error('Missing vectors.');
 for(const {index,embedding} of data){
  if(!Number.isInteger(index)||index<0||index>=texts.length||results[index]||
     !Array.isArray(embedding)||embedding.length!==512||!embedding.every(Number.isFinite))throw Error('Invalid vector.');
  results[index]={space:model,vector:embedding};
 }
 return results;
}

// Atlas owns the choice. A local failure can never route private text online.
export function embeddingProvider({mode='local',key='',platform=process.platform,transport=fetch}={}){
 if(mode==='openai'&&key.trim())return {id:'openai',model,revision:'512-v1',encode:(texts,signal)=>remote(texts,signal,key,transport)};
 if(mode==='local'&&platform==='darwin')return {id:'local',model:'apple-sentence',revision:release(),encode:apple};
 return {id:'keywords'};
}
