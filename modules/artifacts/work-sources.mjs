import {Readable} from 'node:stream';
import {HttpError} from '../../lib/http.mjs';
export function workSource(input){
 let u;try{u=new URL(input);}catch{return null;}
 if(u.protocol!=='https:'||u.username||u.password)return null;
 if(u.hostname==='github.com'){
  const m=u.pathname.match(/^\/([\w.-]+)\/([\w.-]+)(?:\/(pull|commit)\/([\w-]+)(?:\/.*)?)?\/?$/);
  if(m&&m[1]!=='.'&&m[1]!=='..'&&m[2]!=='.'&&m[2]!=='..'&&(!m[3]||m[3]==='pull'&&/^\d+$/.test(m[4])||m[3]==='commit'&&/^[a-f0-9]{7,40}$/i.test(m[4])))return {service:'github',owner:m[1],repo:m[2].replace(/\.git$/,''),kind:m[3]||'repo',id:m[4]};
 }
 if(u.hostname.endsWith('.slack.com')){const m=u.pathname.match(/^\/archives\/([A-Z0-9]+)\/p(\d{10})(\d{6})\/?$/);if(m){const thread=u.searchParams.get('thread_ts');return {service:'slack',channel:m[1],ts:m[2]+'.'+m[3],thread:thread&&/^\d{10}\.\d{6}$/.test(thread)?thread:null};}}
 return null;
}
async function apiJson(url,token,service,fetcher){
 let r;try{r=await fetcher(url,{headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),'User-Agent':'Atlas'},redirect:'error',signal:AbortSignal.timeout(30000)});}catch{throw new HttpError(service+' API could not be reached. No artifact was saved.',502);}
 if(!r.ok){await r.body?.cancel();throw new HttpError(service+' API returned HTTP '+r.status+'. Check the token, source permissions, and rate limit. No artifact was saved.',502);}
 const chunks=[];let size=0;for await(const c of r.body){size+=c.length;if(size>4*1024*1024)throw new HttpError(service+' API response exceeded the capture limit.',502);chunks.push(Buffer.from(c));}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new HttpError(service+' API returned invalid data.',502);}
}
function documentResult(input,title,body,method){const text='# '+title+'\n\nSource: '+input+'\nCaptured: '+new Date().toISOString()+'\n\n'+body;return {stream:Readable.from([Buffer.from(text)]),mimeType:'text/markdown',filename:title.replace(/[^\w .-]/g,' ').slice(0,120)+'.md',originalUrl:input,finalUrl:input,captureMethod:method};}
export async function captureGitHub(input,source,token='',{fetcher=fetch}={}){
 const base='https://api.github.com/repos/'+encodeURIComponent(source.owner)+'/'+encodeURIComponent(source.repo),get=path=>apiJson(base+path,token,'GitHub',fetcher),name=source.owner+'/'+source.repo;
 if(source.kind==='repo'){
  const repo=await get('');if(!repo.default_branch)throw new HttpError('GitHub did not return this repository.',502);
  const commit=await get('/commits/'+encodeURIComponent(repo.default_branch));
  let readme='README unavailable.';try{const value=await get('/readme?ref='+encodeURIComponent(commit.sha));if(value.encoding==='base64'&&typeof value.content==='string')readme=Buffer.from(value.content,'base64').toString('utf8');}catch(e){if(!e.message.includes('HTTP 404'))throw e;}
  return documentResult(input,name,(repo.description||'')+'\n\nCommit: '+commit.sha+'\nDefault branch: '+repo.default_branch+'\n\nRepository metadata and README snapshot only; source files are not imported.\n\n'+readme,'github-api');
 }
 if(source.kind==='commit'){
  const c=await get('/commits/'+source.id);if(!c.sha||!c.commit)throw new HttpError('GitHub did not return this commit.',502);
  const body='Commit: '+c.sha+'\nAuthor: '+(c.commit.author?.name||'Unknown')+'\nDate: '+(c.commit.author?.date||'Unknown')+'\n\n'+c.commit.message+'\n\n'+fileChanges(c.files)+'\n\nCoverage: first API page of files; binary and API-omitted patches are not included.';
  return documentResult(input,name+' commit '+source.id,body,'github-api');
 }
 const pr=await get('/pulls/'+source.id);if(!pr.number)throw new HttpError('GitHub did not return this pull request.',502);
 const comments=await get('/issues/'+source.id+'/comments?per_page=30'),reviews=await get('/pulls/'+source.id+'/comments?per_page=30'),files=await get('/pulls/'+source.id+'/files?per_page=100');
 const renderComments=items=>items.map(c=>'### '+(c.user?.login||'Unknown')+' · '+(c.created_at||'')+'\n'+(c.html_url||'')+'\n\n'+(c.body||'')).join('\n\n');
 return documentResult(input,name+' PR #'+pr.number+': '+pr.title,'Author: '+(pr.user?.login||'Unknown')+'\nCreated: '+pr.created_at+'\nState: '+pr.state+(pr.merged?' (merged)':'')+'\nHead commit: '+pr.head?.sha+'\n\n'+(pr.body||'')+'\n\n## Discussion\n'+renderComments(comments)+'\n\n## Inline review comments\n'+renderComments(reviews)+'\n\n## Changes\n'+fileChanges(files)+'\n\nCoverage: description, first 30 conversation comments, first 30 inline comments, first 100 changed files. Later pages, review summaries and omitted/binary patches are not included.','github-api');
}
function fileChanges(files=[]){return files.map(f=>'### '+f.filename+'\n'+f.status+' · +'+f.additions+' / -'+f.deletions+'\n\n'+(f.patch?'```diff\n'+f.patch+'\n```':'Patch unavailable (binary or API limit).')).join('\n\n');}
export async function captureSlack(input,source,token,{fetcher=fetch}={}){
 if(!token?.trim())throw new HttpError('Slack links need a Slack API token in Settings → LLM provider → Source credentials. Alternatively save the signed-in page with the Chrome extension. No artifact was saved.',400);
 const get=async(method,params)=>{const u=new URL('https://slack.com/api/'+method);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);const result=await apiJson(u,token,'Slack',fetcher);if(!result.ok)throw new HttpError('Slack could not read this conversation. Check token scopes and channel membership. No artifact was saved.',502);return result;};
 let root=source.thread;
 if(!root){const history=await get('conversations.history',{channel:source.channel,latest:source.ts,inclusive:'true',limit:'1'}),target=history.messages?.find(m=>m.ts===source.ts);if(!target)throw new HttpError('Slack message was not returned. Use Copy link on the message, including thread_ts for a reply.',502);root=target.thread_ts||target.ts;}
 const messages=[];let cursor='',partial=false;
 for(let page=0;page<4;page++){const value=await get('conversations.replies',{channel:source.channel,ts:root,limit:'15',...(cursor?{cursor}:{})});messages.push(...(value.messages||[]));cursor=value.response_metadata?.next_cursor||'';partial=!!cursor||!!value.has_more;if(!cursor)break;}
 if(!messages.some(m=>m.ts===source.ts))throw new HttpError('The linked Slack reply is outside the fetched thread or is inaccessible. No artifact was saved.',502);
 const body='Channel: '+source.channel+'\nCoverage: '+(partial?'Partial thread (API/page limit).':'API-returned thread snapshot.')+' Attachment files are linked, not downloaded. Author IDs are preserved when display names are unavailable.\n\n'+messages.map(m=>'## '+(m.user_profile?.display_name||m.username||m.user||m.bot_id||'Unknown')+' · '+new Date(Number(m.ts)*1000).toISOString()+(m.ts===source.ts?' · Linked message':'')+'\n\n'+(m.text||'')+'\n'+(m.files||[]).map(f=>'Attachment: '+(f.title||f.name||'File')+' '+(f.permalink||'')).join('\n')).join('\n\n');
 return documentResult(input,'Slack '+source.channel+' '+source.ts,body,'slack-api');
}
