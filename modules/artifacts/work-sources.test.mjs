import test from 'node:test';import assert from 'node:assert/strict';import {workSource} from './work-sources.mjs';import {captureArtifactUrl,dedicatedCapture} from './capture.mjs';import {artifactDateResearch} from './date-research.mjs';
async function text(result){let out='';for await(const c of result.stream)out+=c;return out;}
const json=value=>new Response(JSON.stringify(value));
test('source links route only known public origins and valid message/PR/commit identifiers',async()=>{
 for(const url of ['https://github.com/org/repo','https://github.com/org/repo/pull/12/files','https://github.com/org/repo/commit/abcdef12','https://team.slack.com/archives/C123/p1794931200123456']){assert.ok(workSource(url));assert.equal(await dedicatedCapture(url),true);}
 for(const url of ['https://github.com.evil/org/repo','https://name:secret@github.com/org/repo','http://github.com/org/repo','https://team.slack.com/archives/C123/not-message'])assert.equal(workSource(url),null);
});
test('GitHub repo captures README pinned to fetched commit and credentials never follow redirects',async()=>{
 const calls=[];const result=await captureArtifactUrl('https://github.com/org/repo',{readSourceTokens:async()=>({github:'fixture'}),sourceFetch:async(u,o)=>{calls.push(String(u));assert.equal(new URL(u).origin,'https://api.github.com');assert.equal(o.redirect,'error');assert.equal(o.headers.Authorization,'Bearer fixture');return json(String(u).includes('/readme?')?{encoding:'base64',content:Buffer.from('Useful README').toString('base64')}:String(u).includes('/commits/')?{sha:'abcdef'}:{default_branch:'main',description:'Repository'});}});
 assert.match(calls[2],/ref=abcdef/);assert.match(await text(result),/Useful README/);assert.equal(result.captureMethod,'github-api');
});
test('GitHub PR captures bounded review, files and provenance; public requests omit authorization',async()=>{
 const result=await captureArtifactUrl('https://github.com/org/repo/pull/42',{sourceFetch:async(u,o)=>{assert.equal(o.headers.Authorization,undefined);const p=new URL(u).pathname;return json(p.endsWith('/files')?[{filename:'a.js',patch:'+code',additions:1,deletions:0,status:'added'}]:p.endsWith('/comments')?[{user:{login:'reviewer'},body:'Review evidence'}]:{number:42,title:'Change',body:'Motivation',created_at:'2026-11-17',state:'open',head:{sha:'abc'}});}});
 const body=await text(result);assert.match(body,/Motivation/);assert.match(body,/Review evidence/);assert.match(body,/\+code/);assert.match(body,/Coverage:/);
});
test('Slack linked reply is fetched from its thread and cannot silently become another message',async()=>{
 const url='https://team.slack.com/archives/C123/p1794931200123456?thread_ts=1794931000.000001';
 await assert.rejects(captureArtifactUrl(url),/Slack API token/);
 const result=await captureArtifactUrl(url,{readSourceTokens:async()=>({slack:'fixture'}),sourceFetch:async(u,o)=>{assert.equal(new URL(u).origin,'https://slack.com');assert.equal(new URL(u).searchParams.get('ts'),'1794931000.000001');assert.equal(o.redirect,'error');return json({ok:true,messages:[{ts:'1794931200.123456',user:'U123',text:'Reply evidence'}]});}});
 assert.match(await text(result),/Reply evidence/);
 await assert.rejects(captureArtifactUrl(url,{readSourceTokens:async()=>({slack:'fixture'}),sourceFetch:async()=>json({ok:true,messages:[]})}),/linked Slack reply/);
});
test('private-source failures are sanitized and automatic date research never searches workspace titles',async()=>{
 await assert.rejects(captureArtifactUrl('https://github.com/org/repo',{sourceFetch:async()=>new Response('private secret',{status:403})}),e=>!e.message.includes('private secret')&&e.message.includes('HTTP 403'));
 const research=artifactDateResearch({models:()=>{throw Error('must not run');}});
 for(const url of ['https://team.slack.com/archives/C/p1','https://docs.google.com/document/d/secret','https://github.com/private/repo'])assert.equal(await research({title:'Private title',source:{originalUrl:url}}),null);
});
