import {HttpError} from '../../lib/http.mjs';

const text=post=>post.note_tweet?.text||post.text||'';
function numbered(post){
 // Accept punctuation and emoji around a counter, but not dates or URL paths.
 const matches=[...text(post).matchAll(/(?:^|[^\p{L}\p{N}/])(\d{1,2})[ \t]*\/[ \t]*(\d{1,2})(?![\p{L}\p{N}/])/gu)];
 return matches.length===1?matches[0].slice(1).map(Number):[];
}
export function threadLength(post){
 const [start,total]=numbered(post);
 return start===1&&total>=2&&total<=25&&post.conversation_id===post.id?total:0;
}
function stop(message){
 throw new HttpError(message+' The saved post is unchanged. You can attach the remaining posts with Add text.',422);
}

// Follow only consecutive numbered self-replies to the selected root. A
// conversation also contains other replies, which must never enter the saved JSON.
export async function collectThread(root,request){
 const first=root.data,author=root.includes?.users?.find(u=>u.id===first.author_id);
 const total=threadLength(first);
 if(!total)stop('Open the first post of a numbered thread (1/2 through 1/25).');
 if(!first.author_id||!/^\w{1,15}$/.test(author?.username||''))stop('X did not identify the author.');
 const url=new URL('https://api.x.com/2/tweets/search/recent');
 url.searchParams.set('query','conversation_id:'+first.id+' from:'+author.username+' is:reply');
 url.searchParams.set('max_results','50');
 url.searchParams.set('tweet.fields','author_id,created_at,conversation_id,referenced_tweets,note_tweet,attachments,entities');
 url.searchParams.set('expansions','attachments.media_keys');
 url.searchParams.set('media.fields','type,url,preview_image_url,alt_text');
 const result=await request(url);
 if(result.meta?.next_token)stop('Too many replies to verify a unique sequence.');
 if(result.errors?.length)stop('X returned incomplete search results.');
 const candidates=Array.isArray(result.data)?result.data:[];
 const sequence=[first];
 for(let i=2;i<=total;i++){
  const matches=candidates.filter(post=>{
   if(post?.author_id!==first.author_id||sequence.some(p=>p.id===post.id)||post.conversation_id!==first.id||!/^\d+$/.test(post.id)||typeof post.text!=='string')return false;
   const [part,count]=numbered(post);
   return part===i&&count===total&&post.referenced_tweets?.some(r=>r.type==='replied_to'&&r.id===sequence.at(-1).id);
  });
  if(matches.length!==1)stop(matches.length?'Multiple replies match part '+i+'.':'Could not verify part '+i+' of '+total+' in recent X results.');
  sequence.push(matches[0]);
 }
 const keys=new Set(sequence.flatMap(p=>p.attachments?.media_keys||[]));
 const media=[...(root.includes.media||[]),...(result.includes?.media||[])].filter(m=>keys.has(m.media_key));
 return {data:first,thread:sequence.slice(1),includes:{users:[author],media}};
}

// Explicit requests only. Never mix replies into the verified author sequence.
export async function collectComments(root,request){
 const id=root.data.id,url=new URL('https://api.x.com/2/tweets/search/recent');
 url.search=new URLSearchParams({query:'in_reply_to_tweet_id:'+id,max_results:'50',
  'tweet.fields':'author_id,created_at,referenced_tweets,note_tweet',expansions:'author_id','user.fields':'username'});
 // Recent search returns newest first. Reversing the first page alone
 // loses early replies. Keep a bounded oldest set across all result pages.
 url.searchParams.set('sort_order','recency');
 const exclude=new Set([id,...(root.thread||[]).map(p=>p.id)]),tokens=new Set();
 const comments=[];
 for(;;){
  const result=await request(new URL(url));
  if(result.errors?.length)stop('X returned incomplete reply results.');
  const seen=new Set(comments.map(c=>c.id));
  for(const p of result.data||[]){
   if(typeof p?.id!=='string'||!/^\d{1,24}$/.test(p.id)||exclude.has(p.id)||seen.has(p.id)||
      !p.referenced_tweets?.some(r=>r.type==='replied_to'&&r.id===id))continue;
   const body=text(p);
   if(typeof body!=='string'||!body.trim())continue;
   const username=result.includes?.users?.find(u=>u.id===p.author_id)?.username;
   comments.push({id:p.id,username,text:body,created_at:p.created_at});
   seen.add(p.id);
  }
  comments.sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||(BigInt(a.id)<BigInt(b.id)?-1:1));
  if(comments.length>50)comments.length=50;
  const token=result.meta?.next_token;
  if(!token)break;
  if(typeof token!=='string'||tokens.has(token))stop('X repeated a reply page.');
  tokens.add(token);
  url.searchParams.set('next_token',token);
 }
 if(!comments.length)stop('No direct replies found in the last seven days.');
 return {...root,comments,commentOrder:'oldest-first'};
}
