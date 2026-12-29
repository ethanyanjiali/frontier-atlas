import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ArtifactStore} from './store.mjs';
import sharp from 'sharp';
import test from 'node:test';import assert from 'node:assert/strict';import {Readable} from 'node:stream';
import {captureArtifactUrl} from './capture.mjs';import {sourceContent} from './content.mjs';import {captureXPost} from './x-api.mjs';
const url='https://x.com/person/status/123456789';
test('X Article capture requests article field and extracts body rather than teaser',async()=>{
 const result=await captureXPost(url,'123456789','secret',{fetcher:async endpoint=>{
  assert.ok(endpoint.searchParams.get('tweet.fields').split(',').includes('article'));
  return new Response(JSON.stringify({data:{id:'123456789',text:'Read my article',article:{title:'Three layers',plain_text:'Harness controls tools.\nLoop controls iteration.\nGraph controls dependencies.'}}}));
 }});
 let raw='';for await(const chunk of result.stream)raw+=chunk;
 const content=sourceContent(raw,result.mimeType);assert.equal(content.title,'Three layers');assert.match(content.text,/Graph controls dependencies/);assert.ok(!content.text.includes('Read my article'));assert.equal(content.basis,'article');assert.equal(content.partial,false);
});
test('title-only and linked X Articles are partial, while ordinary posts remain complete',()=>{
 for(const data of [{text:'Teaser',article:{title:'Article'}},{text:'Teaser',article:{plain_text:'  '}},{text:'Teaser',entities:{urls:[{expanded_url:'https://x.com/i/article/123'}]}}]){
  const content=sourceContent(JSON.stringify({schema:'atlas.x.v1',data}),'application/json');assert.equal(content.partial,true);assert.equal(content.basis,'article-preview');assert.match(content.text,/Teaser/);
 }
 assert.equal(sourceContent(JSON.stringify({schema:'atlas.x.v1',data:{text:'Complete short post'}}),'application/json').partial,false);
});
test('configured X API captures full note text and metadata without exposing token or using embed',async()=>{
 const result=await captureArtifactUrl(url,{readXToken:async()=>'secret-token',capture:()=>{throw Error('embed must not run');},xFetch:async(endpoint,options)=>{assert.equal(endpoint.origin,'https://api.x.com');assert.ok(endpoint.searchParams.get('tweet.fields').includes('note_tweet'));assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer secret-token');return new Response(JSON.stringify({data:{id:'123456789',text:'truncated…',note_tweet:{text:'Full post text beyond the preview'},created_at:'2026-11-16T00:00:00Z'}}));}});
 let raw='';for await(const chunk of result.stream)raw+=chunk;assert.ok(!raw.includes('secret-token'));assert.equal(result.captureMethod,'x-api');const content=sourceContent(raw,result.mimeType);assert.match(content.text,/Full post/);assert.equal(content.partial,false);
});
test('missing credential uses embed and marks it partial; API failures never fall back',async()=>{
 let embeds=0;const capture=async()=>{embeds++;return {stream:Readable.from([JSON.stringify({provider_name:'X',html:'<blockquote>Excerpt…</blockquote>'})])};};
 const result=await captureArtifactUrl(url,{capture});let raw='';for await(const chunk of result.stream)raw+=chunk;assert.equal(sourceContent(raw,'application/json').partial,true);
 for(const status of [401,402,403,429,500])await assert.rejects(captureArtifactUrl(url,{capture,readXToken:async()=>'secret',xFetch:async()=>new Response('private error body',{status})}),e=>e.message.includes('No embed fallback')&&!e.message.includes('private'));
 assert.equal(embeds,1);
 await assert.rejects(captureXPost(url,'123456789','secret',{fetcher:async()=>new Response(JSON.stringify({data:{id:'wrong',text:'Other post'}}))}),/requested post/);
});

test('refetch preserves artifact identity, links and original bytes; failures leave current content intact',async()=>{
 const {mkdtemp,readFile,rm}=await import('node:fs/promises'),{join}=await import('node:path'),{tmpdir}=await import('node:os'),{ArtifactStore}=await import('./store.mjs');const dir=await mkdtemp(join(tmpdir(),'atlas-x-refresh-'));
 try{
 let fail=false;const store=await new ArtifactStore(dir,{capture:async()=>{if(fail)throw Error('API unavailable');return {stream:Readable.from(['full post']),mimeType:'application/json',filename:'post.json',captureMethod:'x-api',finalUrl:'https://api.x.com/2/tweets/123'};}}).init();
 const saved=await store.put(Readable.from(['preview']),{title:'My title',nodeIds:['topic'],autoSummary:false},{source:{type:'url',originalUrl:url,captureMethod:'x-oembed'}});
 const refreshed=await store.refetchX(saved.id);await store.settled();assert.equal(refreshed.id,saved.id);assert.deepEqual(refreshed.nodeIds,['topic']);assert.equal(refreshed.title,'My title');assert.equal(await readFile(join(dir,'objects',saved.id),'utf8'),'preview');assert.equal(await readFile(store.objectPath(saved.id),'utf8'),'full post');
 const reopened=await new ArtifactStore(dir).init();assert.equal(await readFile(reopened.objectPath(saved.id),'utf8'),'full post');fail=true;await assert.rejects(store.refetchX(saved.id));assert.equal(await readFile(store.objectPath(saved.id),'utf8'),'full post');
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('X photos are downloaded without credentials, persisted as local attachments and available to model extraction',async()=>{
 const {default:sharp}=await import('sharp');const {mkdtemp,rm,readFile}=await import('node:fs/promises'),{join}=await import('node:path'),{tmpdir}=await import('node:os'),{ArtifactStore}=await import('./store.mjs'),{extractArtifact}=await import('./extract.mjs');const dir=await mkdtemp(join(tmpdir(),'atlas-x-photos-'));
 const png=await sharp({create:{width:20,height:12,channels:3,background:'#3388cc'}}).png().toBuffer();let fail=false;
 const payload={data:{id:'123456789',text:'A chart',attachments:{media_keys:['photo']}},includes:{media:[{media_key:'photo',type:'photo',url:'https://pbs.twimg.com/media/chart.png',alt_text:'Performance comparison'},{media_key:'unrelated',type:'photo',url:'https://pbs.twimg.com/media/other.png'}]}};
 const capture=()=>captureXPost(url,'123456789','private-token',{fetcher:async()=>new Response(JSON.stringify(payload)),captureMedia:async(...args)=>{assert.deepEqual(args,['https://pbs.twimg.com/media/chart.png']);if(fail)throw Error('offline');return {stream:Readable.from([png])};}});
 try{const store=await new ArtifactStore(dir,{capture}).init();const item=await store.url({url,autoTitle:true});await store.settled();const file=item.source.attachments[0];assert.equal(item.source.attachments.length,1);assert.equal(file.alt,'Performance comparison');assert.deepEqual(await readFile(join(dir,'objects',file.key)),png);assert.ok(!(await readFile(store.objectPath(item.id),'utf8')).includes('private-token'));
 const extracted=await extractArtifact(item,store.objectPath(item.id));assert.equal(extracted.images.length,1);assert.match(extracted.text,/A chart/);const reopened=await new ArtifactStore(dir,{capture}).init();assert.deepEqual((await reopened.get(item.id)).source.attachments,item.source.attachments);
 await reopened.addSupplement(item.id,Readable.from(['My notes']),{filename:'notes.txt',mimeType:'text/plain'});await reopened.settled();const updated=await reopened.refetch(item.id);await reopened.settled();assert.equal(updated.source.attachments.length,2);assert.equal(updated.source.attachments[0].supplemental,true);assert.notEqual(updated.source.attachments[1].key,file.key);fail=true;await assert.rejects(reopened.refetch(item.id),/photo could not be saved/);assert.deepEqual((await reopened.get(item.id)).source.attachments,updated.source.attachments);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('X Article expands cover and inline media, saves more than four images and preserves API media order',async()=>{
 const png=await sharp({create:{width:2,height:2,channels:3,background:'#446633'}}).png().toBuffer();const keys=Array.from({length:6},(_,i)=>'3_'+i);
 const result=await captureXPost('https://x.com/test/status/123456789','123456789','token',{fetcher:async url=>{assert.match(url.searchParams.get('expansions'),/article.cover_media/);assert.match(url.searchParams.get('expansions'),/article.media_entities/);return new Response(JSON.stringify({data:{id:'123456789',text:'Teaser',article:{plain_text:'Body',cover_media:keys[0],media_entities:keys.slice(1)}},includes:{media:[...keys].reverse().map(key=>({media_key:key,type:'photo',url:'https://pbs.twimg.com/media/'+key+'.png'}))}}));},captureMedia:async()=>({stream:Readable.from([png])})});
 assert.deepEqual(result.attachments.map(a=>a.mediaKey),keys);assert.equal(result.attachments[0].placement,'cover');assert.ok(result.attachments.slice(1).every(a=>a.placement==='unpositioned'));
});

test('ordinary X posts preserve all seven photos in attachment order',async()=>{
 const keys=Array.from({length:7},(_,i)=>'3_'+i),png=await sharp({create:{width:2,height:2,channels:3,background:'#446633'}}).png().toBuffer(),downloaded=[];
 const result=await captureXPost(url,'123456789','token',{fetcher:async()=>new Response(JSON.stringify({data:{id:'123456789',text:'Seven photos',attachments:{media_keys:keys}},includes:{media:[...keys].reverse().map(key=>({media_key:key,type:'photo',url:'https://pbs.twimg.com/media/'+key+'.png'}))}})),captureMedia:async url=>{downloaded.push(url);return {stream:Readable.from([png])};}});
 assert.deepEqual(result.attachments.map(a=>a.mediaKey),keys);assert.equal(downloaded.length,7);assert.ok(result.attachments.every(a=>a.placement==='post'&&a.bytes.equals(png)));
});
test('X capture rejects excess image count before downloading and reports the actual limit',async()=>{
 const keys=Array.from({length:41},(_,i)=>'3_'+i);let downloads=0;
 await assert.rejects(captureXPost(url,'123456789','token',{fetcher:async()=>new Response(JSON.stringify({data:{id:'123456789',text:'Too many photos',attachments:{media_keys:keys}},includes:{media:keys.map(key=>({media_key:key,type:'photo',url:'https://pbs.twimg.com/media/'+key+'.png'}))}})),captureMedia:async()=>{downloads++;throw Error('Must not download');}}),/contains 41 images; Atlas supports up to 40/);assert.equal(downloads,0);
});

test('explicit thread capture verifies all six numbered replies, photos, identity and safe refresh',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-thread-'));
 const first={id:'123456789',author_id:'10',conversation_id:'123456789',text:'First 🧵1/6'};
 const replies=Array.from({length:5},(_,i)=>({...first,id:String(i+2),text:(i+2)+'/6. Part '+(i+2),referenced_tweets:[{type:'replied_to',id:i?String(i+1):first.id}]}));
 replies[4].note_tweet={text:'Full final text 6/6'};replies[1].attachments={media_keys:['photo']};
 const photo=await sharp({create:{width:4,height:4,channels:3,background:'green'}}).png().toBuffer();
 let search=0,rows=[...replies].reverse(),truncated=false;
 const options={readXToken:async()=>'fixture',capture:async()=>({stream:Readable.from([photo])}),xFetch:async endpoint=>{
  if(endpoint.pathname.endsWith(first.id))return Response.json({data:first,includes:{users:[{id:'10',username:'writer',name:'Writer'}]}});
  assert.equal(endpoint.pathname,'/2/tweets/search/recent');assert.match(endpoint.searchParams.get('query'),/conversation_id:123456789 from:writer/);search++;
  return Response.json({data:[...rows,{...replies[0],author_id:'90',text:'2/6 unrelated'},{...replies[0],id:'12',text:'Off topic'}],includes:{media:[{type:'photo',media_key:'photo',url:'https://pbs.twimg.com/photo.png'}]},meta:truncated?{next_token:'more'}:{}});
 }};
 const store=await new ArtifactStore(dir,{capture:(url,flags)=>captureArtifactUrl(url,{...options,...flags})}).init();
 t.after(async()=>{await store.settled();await rm(dir,{recursive:true,force:true});});
 const post=await store.url({url,title:'Post',nodeIds:['branch'],autoSummary:false});
 assert.equal(search,0);
 const withNote=await store.addSupplement(post.id,Readable.from([Buffer.from('Source note')]),{editableText:true,mimeType:'text/markdown',filename:'Source.md'});
 await store.settled();
 const saved=await store.refetch(post.id,{thread:true});await store.settled();
 assert.equal(search,1);assert.equal(saved.source.threadSize,6);assert.equal(saved.source.attachments.length,2);
 assert.deepEqual(saved.source.attachments[0],withNote.source.attachments[0]);
 assert.equal(saved.source.attachments[1].mediaKey,'photo');
 assert.deepEqual(saved.nodeIds,['branch']);assert.equal(saved.contentHistory[0].key,post.id);
 const raw=await readFile(store.objectPath(post.id),'utf8'),body=sourceContent(raw,saved.mimeType);
 assert.equal(body.basis,'thread');assert.doesNotMatch(raw,/unrelated|Off topic/);
 assert.match(body.text,/First[\s\S]*Part 2[\s\S]*Part 3[\s\S]*Part 4[\s\S]*Part 5[\s\S]*Full final text/);
 assert.equal((await store.all()).length,1);
 rows=[...replies];rows[2]={...rows[2],referenced_tweets:[{type:'replied_to',id:first.id}]};
 await assert.rejects(store.refetch(post.id),/verify part 4/);
 rows=replies.slice(1);await assert.rejects(store.refetch(post.id),/verify part 2/);
 rows=[...replies,{...replies[0],id:'20'}];await assert.rejects(store.refetch(post.id),/Multiple replies/);
 truncated=true;await assert.rejects(store.refetch(post.id),/Too many replies/);
 assert.equal((await store.get(post.id)).contentKey,saved.contentKey);
 await assert.rejects(captureArtifactUrl(url,{thread:true}),/Add text/);
});

test('auto capture reuses the root, skips ordinary posts, and saves one complete thread before enrichment',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-x-auto-'));
 const first={id:'123456789',author_id:'42',conversation_id:'123456789',text:'First post 1/6'};
 const replies=Array.from({length:5},(_,i)=>({...first,id:String(i+2),text:'Part '+(i+2)+'/6',referenced_tweets:[{type:'replied_to',id:i?String(i+1):first.id}]}));
 let root=first,lookups=0,searches=0,mode='complete',enabled=true;
 const options={readXToken:async()=>'example',autoFetchXThreads:async()=>enabled,xFetch:async endpoint=>{
  if(endpoint.pathname.endsWith(first.id)){
   lookups++;
   return Response.json({data:root,includes:{users:[{id:'42',username:'example'}]}});
  }
  searches++;
  if(mode==='limited')return new Response('',{status:429});
  return Response.json({data:mode==='partial'?replies.slice(0,3):replies});
 }};
 const capture=(url,flags)=>captureArtifactUrl(url,{...options,...flags});
 for(root of [{...first,text:'Just a post'},{...first,text:'2/6'},{...first,conversation_id:'99'},{...first,created_at:'2020-01-01T00:00:00Z'}]){
  const result=await capture(url);result.stream.destroy();assert.equal(result.threadSize,undefined);
 }
 assert.equal(searches,0);
 root=first;lookups=0;
 const summaries=[];
 const store=await new ArtifactStore(dir,{capture,titles:{generate:async(item,path)=>{
  summaries.push(sourceContent(await readFile(path,'utf8'),item.mimeType).text);
  return {summary:'Summary',summaryGeneration:{status:'ready'}};
 }}}).init();
 t.after(async()=>{await store.settled();await rm(dir,{recursive:true,force:true});});
 const saved=await store.url({url,title:'New thread',autoSummary:true});
 await store.settled();
 assert.equal(lookups,1);assert.equal(searches,1);assert.equal(saved.source.threadSize,6);
 assert.equal(summaries.length,1);assert.match(summaries[0],/Part 6\/6/);
 assert.equal((await store.all()).length,1);
 mode='partial';enabled=false;
 await assert.rejects(store.refetch(saved.id),/verify part 5/);
 assert.equal((await store.get(saved.id)).source.threadSize,6);
 enabled=true;
 const draft=await store.url({url,title:'Draft',autoSummary:false},{stageInbox:true});
 assert.equal(draft.inboxState,'pending');assert.equal(draft.source.threadExpected,6);
 assert.equal(draft.source.threadSize,undefined);
 assert.doesNotMatch(await readFile(store.objectPath(draft.id),'utf8'),/Part 2/);
 mode='limited';
 const limited=await capture(url);limited.stream.destroy();assert.equal(limited.threadExpected,6);
 mode='complete';
 const updated=await store.refetch(draft.id);
 assert.equal(updated.source.threadSize,6);assert.equal(updated.source.threadExpected,undefined);
});

test('manual X capture keeps earliest direct replies separate and protects the saved version',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-replies-'));
 const root={id:'123456789',text:'Original',author_id:'42'};
 const reply={id:'53',text:'Short',author_id:'17',note_tweet:{text:'Full reply'},referenced_tweets:[{type:'replied_to',id:root.id}]};
 let rows=[reply,reply,{...reply,id:'54',referenced_tweets:[{type:'quoted',id:root.id}]},{...reply,id:'55',referenced_tweets:[{type:'replied_to',id:'53'}]}],queries=0;
 const store=await new ArtifactStore(dir,{capture:(url,flags)=>captureArtifactUrl(url,{...flags,readXToken:async()=>'fixture',xFetch:async endpoint=>{
  if(endpoint.pathname.endsWith(root.id))return Response.json({data:root});
  queries++;
  assert.equal(endpoint.searchParams.get('query'),'in_reply_to_tweet_id:'+root.id);
  return Response.json({data:rows,includes:{users:[{id:'17',username:'reader'}]}});
 }})}).init();
 t.after(async()=>{await store.settled();await rm(dir,{recursive:true,force:true});});
 const saved=await store.url({url,title:'Post',autoSummary:false});
 assert.equal(queries,0);
 const updated=await store.refetch(saved.id,{thread:true});await store.settled();
 assert.equal(updated.source.commentCount,1);
 const raw=await readFile(join(dir,'objects',updated.contentKey),'utf8');
 assert.match(sourceContent(raw,'application/json').text,/Original[\s\S]*Earliest available direct replies[\s\S]*@reader[\s\S]*Full reply/);
 rows=[];
 await assert.rejects(store.refetch(saved.id,{thread:true}),/No direct replies/);
 assert.equal((await store.get(saved.id)).sha256,updated.sha256);
});

test('manual lookup of an already complete thread excludes its own continuation from comments',async()=>{
 const root={id:'123456789',author_id:'1',conversation_id:'123456789',text:'First 1/2'};
 const part={id:'2',author_id:'1',conversation_id:root.id,text:'Last 2/2',referenced_tweets:[{type:'replied_to',id:root.id}]};
 const result=await captureXPost(url,root.id,'fixture',{thread:true,savedThreadSize:2,fetcher:async endpoint=>{
  const query=endpoint.searchParams.get('query');
  if(!query)return Response.json({data:root,includes:{users:[{id:'1',username:'writer'}]}});
  return Response.json({data:query.startsWith('conversation_id:')?[part]:[part,{...part,id:'3',author_id:'4',text:'Comment'}]});
 }});
 assert.equal(result.threadSize,2);assert.equal(result.commentCount,1);
 let raw='';for await(const chunk of result.stream)raw+=chunk;
 const {text}=sourceContent(raw,'application/json');
 assert.match(text,/Last 2\/2[\s\S]*Earliest available direct replies[\s\S]*Comment/);
 assert.equal(text.split('Last 2/2').length,2);
});

test('explicit X capture traverses newest-first pages to recover early author replies and preserves large IDs',async()=>{
 const first='2135821781680509089',link='https://x.com/bcherny/status/'+first+'?s=12';
 const reply=i=>({id:String(BigInt(first)+BigInt(i)),text:i===1?'Author continuation':'Reply '+i,
  author_id:i===1?'a':'b',referenced_tweets:[{type:'replied_to',id:first}]});
 const root={data:{id:first,author_id:'a',text:'Post'}};
 const fetcher=async endpoint=>{
  if(endpoint.pathname.endsWith(first))return Response.json(root);
  assert.equal(endpoint.searchParams.get('sort_order'),'recency');
  if(!endpoint.searchParams.has('next_token'))return Response.json({data:Array.from({length:50},(_,i)=>reply(54-i)),meta:{next_token:'older'}});
  assert.equal(endpoint.searchParams.get('next_token'),'older');
  return Response.json({data:[5,4,3,2,1].map(reply),includes:{users:[{id:'a',username:'author'}]}});
 };
 const result=await captureXPost(link,first,'fixture',{fetcher,thread:true});
 const chunks=[];for await(const b of result.stream)chunks.push(b);
 const {comments}=JSON.parse(Buffer.concat(chunks));
 assert.equal(comments.length,50);
 assert.equal(comments[0].username,'author');
 assert.equal(comments[0].text,'Author continuation');
 assert.equal(comments.at(-1).id,reply(50).id);
 await assert.rejects(captureXPost(link,first,'fixture',{thread:true,fetcher:async u=>Response.json(u.pathname.endsWith(first)?root:{data:[reply(5)],meta:{next_token:'loop'}})}),/repeated/);
});
