import test from 'node:test';
import assert from 'node:assert/strict';
import {embeddingProvider} from './index.mjs';

test('nonremote choices never call the API even with a key present',()=>{
 const config={key:'synthetic',platform:'linux',transport:()=>assert.fail('Network request')};
 for(const mode of ['local','unknown','keywords',undefined]){
  assert.deepEqual(embeddingProvider({...config,mode}),{id:'keywords'});
 }
 assert.equal(embeddingProvider({...config,platform:'darwin'}).id,'local');
 assert.equal(embeddingProvider({...config,mode:'openai',key:''}).id,'keywords');
});
test('the remote adapter keeps the key private and reconstructs input order',async()=>{
 const controller=new AbortController();
 const row=index=>({index,embedding:new Array(512).fill(index+1)});
 let data=[row(1),row(0)];
 const provider=embeddingProvider({mode:'openai',key:'synthetic',transport:async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/embeddings');
  assert.equal(options.headers.Authorization,'Bearer synthetic');
  assert.equal(options.redirect,'error');
  assert.ok(options.signal);
  assert.deepEqual(JSON.parse(options.body),{input:['旧办法','new method'],model:'text-embedding-3-small',dimensions:512,encoding_format:'float'});
  return {ok:true,json:async()=>({data})};
 }});
 assert.doesNotMatch(JSON.stringify(provider),/synthetic/);
 const call=()=>provider.encode(['旧办法','new method'],controller.signal);
 assert.deepEqual((await call()).map(v=>v.vector[0]),[1,2]);
 for(const malformed of [[row(0)],[row(0),row(0)],[row(1),row(2)],[row(0),{index:1,embedding:[1]}]]){
  data=malformed;
  await assert.rejects(call);
 }
});

test('E5 needs a complete local installation and isolates input, model space and failures',async t=>{
 const {installedE5}=await import('./index.mjs');
 const {mkdtemp,mkdir,writeFile,rm}=await import('node:fs/promises');
 const {join}=await import('node:path');
 const {tmpdir}=await import('node:os');
 const root=await mkdtemp(join(tmpdir(),'e5-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 assert.equal(await installedE5(root),undefined);
 const dir=join(root,'models','e5-small-v1');
 await mkdir(join(dir,'runtime','bin'),{recursive:true});
 await writeFile(join(dir,'ready'),'761b726dd34fb83930e26aab4e9ac3899aa1fa78');
 assert.equal(await installedE5(root),undefined);
 for(const file of ['runtime/bin/python','model.onnx','tokenizer.json'])await writeFile(join(dir,file),'',{mode:0o700});
 const privateText=['冬季补给','winter supplies'];
 let output=privateText.map(()=>Array(384).fill(1));
 const adapter=await installedE5(root,(bin,args,opts,finish)=>{
  assert.ok(bin.startsWith(dir));assert.equal(opts.cwd,dir);
  assert.equal(opts.env.HF_HUB_OFFLINE,'1');
  assert.doesNotMatch(JSON.stringify([args,opts.env]),/冬季补给|winter supplies/);
  return {stdin:{on(){},end(input){assert.deepEqual(JSON.parse(input),privateText);finish(null,JSON.stringify(output));}}};
 });
 const rows=await adapter.encode(privateText);
 assert.equal(rows[0].space,rows[1].space);
 assert.match(rows[0].space,/multilingual-e5-small/);
 for(output of [[],[[1],[2]],privateText.map(()=>Array(384).fill(0))])await assert.rejects(adapter.encode(privateText));
});
