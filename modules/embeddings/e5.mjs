import {execFile} from 'node:child_process';
import {readFile,access} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';

const revision='761b726dd34fb83930e26aab4e9ac3899aa1fa78';
const space='multilingual-e5-small-q8-'+revision+'-symmetric-v1';

// Both memories and extracted claims are short statements, so both sides
// use the symmetric query prefix. Never pass project text on the command line.
const program=String.raw`
import json,sys
import numpy as np
from tokenizers import Tokenizer
import onnxruntime as ort
texts=json.load(sys.stdin)
tokenizer=Tokenizer.from_file('tokenizer.json')
tokenizer.enable_truncation(max_length=512)
tokenizer.enable_padding(pad_id=1,pad_token='<pad>')
settings=ort.SessionOptions()
settings.intra_op_num_threads=4
settings.inter_op_num_threads=1
model=ort.InferenceSession('model.onnx',sess_options=settings,providers=['CPUExecutionProvider'])
vectors=[]
for start in range(0,len(texts),8):
    batch=tokenizer.encode_batch(['query: '+s for s in texts[start:start+8]])
    ids=np.asarray([t.ids for t in batch],dtype=np.int64)
    mask=np.asarray([t.attention_mask for t in batch],dtype=np.int64)
    hidden=model.run(None,dict(input_ids=ids,attention_mask=mask,token_type_ids=np.zeros_like(ids)))[0]
    pooled=(hidden*mask[:,:,None]).sum(axis=1)/mask.sum(axis=1,keepdims=True)
    vectors.extend((pooled/np.linalg.norm(pooled,axis=1,keepdims=True)).tolist())
json.dump(vectors,sys.stdout,allow_nan=False)
`;

export async function installedE5(configDirectory,launch=execFile){
 const cwd=join(configDirectory,'models','e5-small-v1');
 const python=join(cwd,'runtime','bin','python');
 try{
  if((await readFile(join(cwd,'ready'),'utf8')).trim()!==revision)return;
  await Promise.all([access(python,constants.X_OK),access(join(cwd,'tokenizer.json')),access(join(cwd,'model.onnx'))]);
 }catch{return;}
 return {id:'e5',model:'multilingual-e5-small',revision:space,encode(texts,signal){
  signal?.throwIfAborted();
  return new Promise((resolve,reject)=>{
   const child=launch(python,['-I','-B','-c',program],{cwd,signal,timeout:45000,maxBuffer:8*1024*1024,
    env:{PATH:'/usr/bin:/bin',TOKENIZERS_PARALLELISM:'false',HF_HUB_OFFLINE:'1'}},(error,stdout)=>{
     if(error)return reject(Error('Local E5 embedding unavailable.'));
     try{
      const rows=JSON.parse(stdout);
      if(!Array.isArray(rows)||rows.length!==texts.length||rows.some(v=>!Array.isArray(v)||v.length!==384||!v.every(Number.isFinite)||!v.some(Boolean)))throw Error();
      resolve(rows.map(vector=>({space,vector})));
     }catch{reject(Error('Invalid local E5 vectors.'));}
    });
   child.stdin.on('error',()=>{});
   child.stdin.end(JSON.stringify(texts));
  });
 }};
}
