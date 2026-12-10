import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {xPost,xVideo,resolveXVideo} from './extension/x-media.js';
import {downloadMedia} from './extension/media-download.js';

// Reduced public embed response observed on 2026-12-05. No live fetches in tests.
const fixture=JSON.parse(await readFile(new URL('./fixtures/x-public-video.json',import.meta.url)));
const page='https://x.com/repthomasmassie/status/2128264430538621403?a=5j9wW8ZslHs0_8D6f_Q&s=12';
const post=xPost(page),best=fixture.mediaDetails[0].video_info.variants.at(-1).url;
const json=(data=fixture)=>Response.json(data);
const withVariants=variants=>({...fixture,mediaDetails:[{type:'video',video_info:{variants}}]});

test('X status routing preserves the exact ID and selected media index',()=>{
 assert.deepEqual(post,{id:'2128264430538621403',mediaIndex:null});
 for(const host of ['x.com','www.x.com','mobile.x.com','twitter.com','mobile.twitter.com']){
  assert.deepEqual(xPost(`https://${host}/person/status/${post.id}/video/2`),{...post,mediaIndex:1});
 }
 assert.deepEqual(xPost(`https://x.com/i/web/status/${post.id}`),post);
 for(const url of ['https://x.com/home','https://notx.com/p/status/123','https://x.com.evil.test/p/status/123','https://u:p@x.com/p/status/123','http://x.com/p/status/123','https://x.com:444/p/status/123','https://x.com/p/status/123/video/9'])assert.equal(xPost(url),null);
});

test('reported X post resolves its 1080p MP4, not the first HLS variant or original uploader ID',()=>{
 assert.equal(fixture.mediaDetails[0].video_info.duration_millis,300433);
 assert.deepEqual(xVideo(fixture,post),{title:'Public video fixture',candidates:[{url:best,kind:'video'}]});
 assert.notEqual(fixture.mediaDetails[0].expanded_url.split('/')[5],post.id);
});

test('legacy progressive URLs and embed variants without bitrate retain signed queries',()=>{
 const url='https://video.twimg.com/ext_tw_video/123/pu/vid/1280x720/clip.mp4?signature=fixture&tag=16';
 const metadata={id_str:post.id,video:{mediaAvailability:{status:'available'},variants:[
  {type:'video/mp4',src:'https://video.twimg.com/ext_tw_video/123/pu/vid/320x180/clip.mp4'},
  {type:'video/mp4',src:url}
 ]}};
 assert.equal(xVideo(metadata,post).candidates[0].url,url);
});

test('multiple videos need explicit selection; photos and unrelated quoted videos are never substituted',()=>{
 const video=fixture.mediaDetails[0],second={type:'animated_gif',video_info:{variants:[{content_type:'video/mp4',url:'https://video.twimg.com/tweet_video/second.mp4'}]}};
 const data={...fixture,mediaDetails:[video,second]};
 assert.throws(()=>xVideo(data,post),/multiple videos/);
 assert.match(xVideo(data,{...post,mediaIndex:1}).candidates[0].url,/second.mp4/);
 assert.throws(()=>xVideo({...fixture,mediaDetails:[{type:'photo'},video]},{...post,mediaIndex:0}),/does not expose/);
 assert.throws(()=>xVideo({id_str:post.id,quoted_tweet:fixture,conversation:[fixture]},post),/did not expose a direct MP4/);
 assert.throws(()=>xVideo({...fixture,id_str:'999'},post),/selected post/);
 assert.throws(()=>xVideo({...fixture,mediaDetails:[{...video,ext_media_availability:{status:'Unavailable'}}]},post),/unavailable/);
});

test('X rejects playlists, segment paths, foreign media hosts, credentials and malformed variants',()=>{
 for(const url of ['https://video.twimg.com/a.m3u8','https://video.twimg.com/pl/segment.mp4','https://video.twimg.com/segments/a.mp4','https://video.twimg.com.evil.test/a.mp4','https://other.example/a.mp4','http://video.twimg.com/a.mp4','https://u:p@video.twimg.com/a.mp4','https://video.twimg.com:444/a.mp4','blob:https://x.com/a']){
  assert.throws(()=>xVideo(withVariants([{content_type:'video/mp4',url}]),post),/direct MP4/);
 }
 assert.throws(()=>xVideo(withVariants([null,{},'bad',{content_type:'application/x-mpegURL',url:best}]),post),/direct MP4/);
});

test('X lookup uses only the fixed public embed endpoint and no account credentials',async()=>{
 const found=await resolveXVideo(post,{fetcher:async(url,options)=>{
  const target=new URL(url);
  assert.equal(target.origin,'https://cdn.syndication.twimg.com');
  assert.equal(target.pathname,'/tweet-result');
  assert.equal(target.searchParams.get('id'),post.id);
  assert.equal(target.searchParams.size,3);
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  assert.ok(options.signal instanceof AbortSignal);assert.equal(options.headers,undefined);
  return json();
 }});
 assert.equal(found.candidates[0].url,best);
});

test('X lookup reports unavailable, blocked and invalid responses without a play-video hint',async()=>{
 for(const [fetcher,pattern] of [
  [async()=>{throw Error('Network failure');},/Could not retrieve X video details/],
  [async()=>new Response('',{status:429}),/HTTP 429/],
  [async()=>new Response('',{status:404}),/HTTP 404/],
  [async()=>new Response('<html>Sign in</html>',{headers:{'content-type':'text/html'}}),/unreadable video response/],
  [async()=>new Response('{broken',{headers:{'content-type':'application/json'}}),/unreadable video details/],
  [async()=>json({}),/selected post/]
 ])await assert.rejects(resolveXVideo(post,{fetcher}),pattern);
});

test('X metadata is bounded both by response header and actual streamed bytes',async()=>{
 const headers={'content-type':'application/json'};
 await assert.rejects(resolveXVideo(post,{fetcher:async()=>new Response('{}',{headers:{...headers,'content-length':String(512*1024+1)}})}),/response limit/);
 let cancelled=false;
 const body=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(512*1024+1));},cancel(){cancelled=true;}});
 await assert.rejects(resolveXVideo(post,{fetcher:async()=>new Response(body,{headers})}),/response limit/);
 assert.equal(cancelled,true);
 const broken=new ReadableStream({start(controller){controller.error(new Error('connection lost'));}});
 await assert.rejects(resolveXVideo(post,{fetcher:async()=>new Response(broken,{headers})}),/Could not finish/);
});

test('Chrome X download works without a playing video and aborts if the selected tab navigates',async()=>{
 const tab={id:7,url:page};let saved=[],current=tab;
 const chrome={scripting:{executeScript:async()=>{throw Error('X must not guess from player or replies');}},tabs:{get:async id=>{assert.equal(id,tab.id);return current;}},downloads:{download:async options=>{saved.push(options);return 10;}}};
 assert.equal(await downloadMedia(chrome,tab,{fetcher:async()=>json()}),10);
 assert.deepEqual(saved,[{url:best,filename:'Public video fixture.mp4',saveAs:true,conflictAction:'uniquify'}]);
 current={...tab,url:'https://x.com/home'};
 await assert.rejects(downloadMedia(chrome,tab,{fetcher:async()=>json()}),/page changed/);
 assert.equal(saved.length,1);
 current=tab;
 await assert.rejects(downloadMedia(chrome,tab,{fetcher:async()=>json({id_str:'wrong'})}),/selected post/);
 assert.equal(saved.length,1);
});
