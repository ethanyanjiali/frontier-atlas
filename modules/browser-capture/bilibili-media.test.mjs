import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {downloadMedia} from './extension/media-download.js';
import {bilibiliVideo} from './extension/bilibili-media.js';

const bvid='BV1ojSezAEgx',cid=44751457159;
const page='https://www.bilibili.com/en/video/'+bvid+'/?share_session_id=private';
const cdn='https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/59/71/'+cid+'/'+cid+'-1-192.mp4?signature=fixture';
const mirror=cdn.replace('upos-sz-mirrorcosov.bilivideo.com','upos-hz-mirrorakam.akamaized.net');

function fixture(){
 const videoData={bvid,title:'Galaxy TALK | SGLang-Omni',pages:[{page:1,cid,duration:6238}],rights:{download:1}};
 const state={videoData,bvid,cid,p:1};
 const file={order:1,length:6237280,size:155710638,url:cdn,backup_url:[mirror]};
 const data={format:'mp4720',timelength:6237280,durl:[file]};
 const tab={id:42,url:page};
 const f={tab,state,videoData,data,file,requests:[],saves:[],players:[],current:tab};
 const fetch=async(url,options)=>{
  f.requests.push({url,options});
  if(url.startsWith('https://api.bilibili.com/'))return Response.json({code:f.code??0,data});
  if(f.deny||url===f.blocked)return new Response('Access denied',{status:403});
  const bytes=Buffer.alloc(32);bytes.write(f.type||'ftyp',4);
  return new Response(bytes,{status:206,headers:{'Content-Type':'video/mp4','Content-Range':'bytes 0-31/'+(f.reported||file.size)}});
 };
 const chrome={
  scripting:{async executeScript({func,target,world,args}){
   assert.equal(target.tabId,tab.id);
   if(world==='ISOLATED')assert.deepEqual(target.documentIds,['source']);
   const scope=world==='MAIN'?{window:{__INITIAL_STATE__:state},document:{querySelectorAll:()=>f.players}}:
    {fetch,URL,URLSearchParams,AbortSignal,TextDecoder};
   const result=await runInNewContext('('+func+')(...'+JSON.stringify(args)+')',scope);
   return [{documentId:'source',result}];
  }},
  tabs:{get:async()=>f.current},downloads:{download:async options=>{f.saves.push(options);return 9;}}
 };
 f.download=()=>downloadMedia(chrome,tab);
 return f;
}

test('localized Bilibili link selects the complete MP4, drops share metadata, and preserves signed media parameters',async()=>{
 const f=fixture();
 assert.equal(await f.download(),9);
 assert.equal(f.requests.length,2);
 const [play,header]=f.requests;
 assert.equal(play.url,'https://api.bilibili.com/x/player/playurl?bvid='+bvid+'&cid='+cid+'&qn=64&fnver=0&fnval=1');
 for(const {options} of f.requests){
  assert.equal(options.credentials,'omit');
  assert.equal(options.referrerPolicy,'origin');
  assert.equal(options.redirect,'error');
 }
 assert.equal(header.options.headers.Range,'bytes=0-31');
 assert.deepEqual(f.saves,[{url:cdn,filename:'Galaxy TALK _ SGLang-Omni.mp4',saveAs:true,conflictAction:'uniquify'}]);
 assert.equal(bilibiliVideo(page.replace('www.bilibili.com','www.bilibili.com.example.org')),null);
 assert.throws(()=>bilibiliVideo(page+'&p=1&p=2'),/one Bilibili/);
});

test('part selection uses the active CID and only the matching published mirror',async()=>{
 const f=fixture();
 f.tab.url='https://www.bilibili.com/video/'+bvid+'?p=2';
 f.videoData.pages[0].page=2;
 f.videoData.pages.unshift({page:1,cid:345,duration:25});
 f.state.p=2;f.blocked=cdn;
 await f.download();
 assert.equal(f.saves[0].url,mirror);
 assert.match(f.saves[0].filename,/P2\.mp4$/);
 f.current={...f.tab,url:page};
 await assert.rejects(f.download(),/page changed/);
 assert.equal(f.saves.length,1);
});

test('restricted or stale players stop before any request',async()=>{
 for(const change of [f=>f.state.bvid='other',f=>f.state.cid++,f=>f.videoData.rights.download=0,
  f=>f.videoData.rights.pay=1,f=>f.players.push({mediaKeys:{}}),f=>f.tab.url+='&p=2']){
  const f=fixture();change(f);
  await assert.rejects(f.download(),/Bilibili/);
  assert.equal(f.requests.length,0);assert.equal(f.saves.length,0);
 }
});

test('previews, fragments, unrelated hosts and wrong media IDs cannot trigger downloads',async()=>{
 for(const change of [f=>f.data.is_drm=true,f=>f.code=-1,f=>f.file.length=30000,f=>f.data.durl.push(f.file),
  f=>f.data.durl=[],f=>f.file.url=cdn.replace('.mp4','.m4s'),f=>f.file.url=cdn.replaceAll(String(cid),'123'),
  f=>f.file.url=cdn.replace('bilivideo.com','bilivideo.com.example'),f=>f.file.url=cdn.replace('https:','http:')]){
  const f=fixture();f.file.backup_url=[];change(f);
  await assert.rejects(f.download(),/Bilibili/);
  assert.equal(f.requests.length,1);assert.equal(f.saves.length,0);
 }
});

test('refused CDN responses, unexpected lengths and non-media bodies fail before Chrome save',async()=>{
 for(const change of [f=>f.deny=true,f=>f.type='html',f=>f.reported=20]){
  const f=fixture();change(f);
  await assert.rejects(f.download(),/verify the Bilibili MP4/);
  assert.equal(f.saves.length,0);
 }
});

test('standalone extension includes its Bilibili adapter',async()=>{
 assert.match(await readFile(new URL('./release.mjs',import.meta.url),'utf8'),/'bilibili-media.js'/);
});
