import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {publicAddress,resolvePublicUrl,captureUrl} from './capture.mjs';

test('captures public addresses, checks every redirect, and rejects local/credential destinations',async()=>{
  for(const ip of ['127.0.0.1','10.0.0.1','169.254.169.254','172.16.0.1','192.168.1.1','100.64.0.1','::1','::ffff:127.0.0.1','fc00::1'])assert.equal(publicAddress(ip),false,ip);
  assert.equal(publicAddress('93.184.216.34'),true);
  await assert.rejects(resolvePublicUrl('file:///etc/passwd'),/http/);
  await assert.rejects(resolvePublicUrl('https://user:pass@example.com'),/credentials/);
  const resolver=async()=>[{address:'93.184.216.34',family:4}];let calls=0;
  await assert.rejects(captureUrl('https://example.com',{resolver,openRequest:async()=>{calls++;return Object.assign(Readable.from([]),{statusCode:302,headers:{location:'http://127.0.0.1/private'}});}}),/public internet/);
  assert.equal(calls,1);
  const capture=await captureUrl('https://example.com/start',{resolver,openRequest:async(url,addresses)=>{
    assert.equal(addresses[0].address,'93.184.216.34');
    return url.pathname==='/start'?Object.assign(Readable.from([]),{statusCode:302,headers:{location:'/paper.pdf'}}):Object.assign(Readable.from(['%PDF fixture']),{statusCode:200,headers:{'content-type':'application/pdf'}});
  }});
  assert.equal(capture.finalUrl,'https://example.com/paper.pdf');assert.equal(capture.mimeType,'application/pdf');
  let body='';for await(const chunk of capture.stream)body+=chunk;assert.equal(body,'%PDF fixture');
});

test('publisher challenge and forbidden responses explain manual capture without saving an error body',async()=>{
 for(const headers of [{'cf-mitigated':'challenge'},{}]){
  const response=Object.assign(Readable.from(['not article content']),{statusCode:403,headers});
  await assert.rejects(captureUrl('https://www.ft.com/content/example',{resolver:async()=>[{address:'93.184.216.34',family:4}],openRequest:async()=>response}),error=>error.status===502&&/No artifact was saved/.test(error.message)&&/Upload a saved PDF/.test(error.message));
 }
});

test('dedicated capture accepts supported resource URLs, not lookalikes or arbitrary pages',async()=>{
 const {dedicatedCapture}=await import('./capture.mjs');
 for(const url of ['https://x.com/user/status/123456','https://arxiv.org/abs/2501.12345','https://www.youtube.com/watch?v=abcdefghijk','https://example.com/report.PDF?download=1#page=3'])assert.equal(await dedicatedCapture(url),true,url);
 for(const url of ['https://x.com/user','https://x.com.evil.test/user/status/123','https://example.com/article','https://user:secret@x.com/user/status/123'])assert.equal(await dedicatedCapture(url),false,url);
});

test('direct PDF imports preserve original bytes across split signatures and generic content types',async()=>{
 const {captureArtifactUrl}=await import('./capture.mjs');
 const chunks=[Buffer.from('%P'),Buffer.from('DF-1.7\n'),Buffer.from('original bytes')];
 const result=await captureArtifactUrl('https://example.com/report.pdf?token=public',{capture:async url=>({stream:Readable.from(chunks),mimeType:'application/octet-stream',filename:'report.pdf',originalUrl:url,finalUrl:'https://cdn.example.com/report.pdf'})});
 assert.equal(result.mimeType,'application/pdf');assert.equal(result.captureMethod,'original-pdf');assert.equal(result.finalUrl,'https://cdn.example.com/report.pdf');
 const saved=[];for await(const chunk of result.stream)saved.push(chunk);assert.deepEqual(Buffer.concat(saved),Buffer.concat(chunks));
});
test('PDF-looking URLs cannot save a login/challenge page, empty body, or broken download as a PDF',async()=>{
 const {captureArtifactUrl,dedicatedCapture}=await import('./capture.mjs');
 for(const body of ['', '<html>Login</html>', '%PD']){
  const stream=Readable.from([Buffer.from(body)]);
  await assert.rejects(captureArtifactUrl('https://example.com/report.pdf',{capture:async()=>({stream,mimeType:'application/pdf'})}),/did not return a PDF/);
  assert.equal(stream.destroyed,true);
 }
 assert.equal(await dedicatedCapture('https://example.com/page?file=report.pdf'),false);
 const original=Error('Source returned HTTP 403');await assert.rejects(captureArtifactUrl('https://example.com/report.pdf',{capture:async()=>{throw original;}}),error=>error===original);
});

test('private ChatGPT Sites explain browser capture and never save a sign-in page',async()=>{
 for(const statusCode of [401,403])await assert.rejects(captureUrl('https://directory.example.chatgpt.site/',{resolver:async()=>[{address:'93.184.216.34',family:4}],openRequest:async()=>Object.assign(Readable.from(['Sign in to ChatGPT']),{statusCode,headers:{'content-type':'text/html'}})}),e=>e.status===502&&/signed-in Chrome profile/.test(e.message)&&/Save to Atlas/.test(e.message)&&/No artifact was saved/.test(e.message));
});
