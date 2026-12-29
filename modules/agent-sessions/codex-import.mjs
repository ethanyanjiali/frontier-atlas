import {compressedRange,records} from './records.mjs';
import {createHash} from 'node:crypto';
// Explicit local imports. Never send a model turn or trust a caller-provided log path.
import {open,readdir} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';

const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
// Discovery is local. A deep link identifies a session and is never opened.
export function codexImporter(root,activity){
 const normalize=value=>{
  const id=value?.trim().replace(/^codex:\/\/threads\//i,'').toLowerCase();
  return uuid.test(id)?id:null;
 };
 return {
  normalize,
  search:q=>codexIndex(root,normalize(q)||q),
  async inspect(id){
   const meta=await inspectCodex(activity,id);
   const [item]=await visibleThreads(root,[{id,title:'',updated:''}],id,true);
   if(item?.surface)meta.surface=item.surface;
   return meta;
  }
 };
}

const desktop=origin=>/^(?:codex desktop|codex_work_desktop|codex_desktop)$/i.test(origin||'');
function subagent(source){
 if(typeof source==='string'){
  if(!source.startsWith('{'))return /^subagent(?:$|[_:])/i.test(source);
  try{source=JSON.parse(source);}catch{return false;}
 }
 return source?.subagent!=null;
}

// The title index includes internal review runs. Look up only thread metadata,
// without opening each rollout, before applying the visible conversation limit.
async function visibleThreads(root,candidates,query,exact=false){
 let db;
 try{
  const files=(await readdir(root,{withFileTypes:true}))
   .filter(f=>f.isFile()&&/^state_\d+\.sqlite$/.test(f.name))
   .sort((a,b)=>b.name.localeCompare(a.name,'en',{numeric:true}));
  let lookup;
  if(files.length){
   const {DatabaseSync}=await import('node:sqlite');
   db=new DatabaseSync(join(root,files[0].name),{readOnly:true,allowExtension:false});
   db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN');
   const cols=db.prepare('PRAGMA table_info(threads)').all().map(c=>c.name);
   lookup=db.prepare('SELECT source, archived'+(cols.includes('originator')?', originator':'')+' FROM threads WHERE id = ?');
   // Desktop threads can be missing from the CLI title index.
   if(!exact&&['originator','title','updated_at'].every(k=>cols.includes(k))){
    const seen=new Set(candidates.map(s=>s.id));
    for(const row of db.prepare('SELECT id,title,updated_at,originator,source FROM threads WHERE archived=0 ORDER BY updated_at DESC').iterate()){
     if(!desktop(row.originator)||subagent(row.source)||!uuid.test(row.id)||seen.has(row.id)||typeof row.title!=='string'||!Number.isFinite(row.updated_at))continue;
     const updated=new Date(row.updated_at*1000).toISOString();
     if([row.id,row.title,updated].some(v=>v?.toLowerCase().includes(query.toLowerCase().trim())))
      candidates.push({id:row.id,title:row.title.slice(0,200),updated});
    }
    candidates.sort((a,b)=>b.updated.localeCompare(a.updated));
   }
  }
  const result=[];
  for(const item of candidates){
   const meta=lookup?.get(item.id);
   if(meta?.archived||subagent(meta?.source))continue;
   if(!exact&&!meta?.source&&hiddenByTitle(item,query))continue;
   result.push(desktop(meta?.originator)?{...item,surface:'desktop'}:item);
   if(result.length===60)break;
  }
  return result;
 }catch{
  // Older, locked or incompatible local state. Exact IDs still reach verification.
  return candidates.filter(item=>!hiddenByTitle(item,query)).slice(0,60);
 }finally{db?.close();}
}

function hiddenByTitle(item,query){
 return item.id!==query&&/^guardian review$/i.test(item.title.trim());
}

export async function codexIndex(root,query=''){
 const sessions=new Map();
 try{
  for await(const {row} of records(join(root,'session_index.jsonl'),{maxLine:65536})){
   if(!uuid.test(row?.id)||typeof row.thread_name!=='string')continue;
   sessions.set(row.id,{id:row.id,title:row.thread_name.slice(0,200),updated:typeof row.updated_at==='string'?row.updated_at.slice(0,40):''});
  }
 }catch(error){if(error.code!=='ENOENT')throw error;}
 const q=query.toLowerCase().trim();
 const candidates=[...sessions.values()].filter(r=>[r.id,r.title,r.updated].some(v=>v.toLowerCase().includes(q))).sort((a,b)=>b.updated.localeCompare(a.updated));
 return visibleThreads(root,candidates,q);
}

export async function inspectCodex(activity,id){
 if(!uuid.test(id))throw Error('Invalid session ID');
 const info=await activity('codex',id,{refresh:true,includePath:true});
 if(!info?.path)throw Error('Local thread unavailable');
 for await(const {row} of records(info.path)){
  if(row?.type!=='session_meta'||row.payload?.id!==id)throw Error('Session identity mismatch');
  if(subagent(row.payload.source))throw Error('Choose a top-level conversation');
  return {...(desktop(row.payload.originator)?{surface:'desktop'}:{}),cwd:typeof row.payload.cwd==='string'?row.payload.cwd:'',identity:info.identity,bytes:info.bytes,modifiedAt:info.modifiedAt};
 }
 throw Error('No session metadata');
}

// Skip binary/tool-heavy or malformed lines with an explicit coverage warning.
// Prefer role-tagged messages. Older logs may carry only event messages.
export async function codexLog(path,id,{offset=0,end,budget=96*1024*1024,windowed=false,statsOnly=false}={}){
 let verified=!!offset,textIncomplete=false,omittedImages=0,size=0,through=offset;
 const responses=[],events=[];
 // A compaction snapshot can repeat the entire conversation, including
 // images. Only recognize the native outer envelope, never nested text.
 const skipOversized=prefix=>{
  const header=/^\{\s*(?:"timestamp"\s*:\s*"[\d:T.Z+-]+"\s*,\s*)?(?:"ordinal"\s*:\s*\d+\s*,\s*)?"type"\s*:\s*"(\w+)"\s*,\s*"payload"\s*:\s*\{/.exec(prefix);
  if(!header)return false;
  if(header[1]==='compacted')return true;
  // An import still reports oversized tool output as incomplete coverage.
  return windowed&&header[1]==='response_item'&&/^\s*"type"\s*:\s*"(?:function_call_output|custom_tool_call_output)"/.test(prefix.slice(header[0].length));
 };
 for await(const {row,position} of records(path,{offset,end,images:true,skipOversized})){
  if(!row){textIncomplete=true;continue;}
  const p=row.payload;
  if(row.type==='session_meta'){
   if(p?.id!==id)throw Error('Unexpected session');
   verified=true;through=position;continue;
  }
  if(!verified)throw Error('Missing session identity');
  const priorImages=omittedImages;
  let role,text,target;
  if(row.type==='response_item'&&p?.type==='message'&&['user','assistant'].includes(p.role)){
   role=p.role;target=responses;
   const parts=Array.isArray(p.content)?p.content:[];
   if(!parts.length)textIncomplete=true;
   const strings=[];
   for(const part of parts){
    if(part?.type==='input_image')omittedImages++;
    else if(['input_text','output_text'].includes(part?.type)&&typeof part.text==='string')strings.push(part.text);
    else textIncomplete=true;
   }
   text=strings.join('\n');
   if(role==='user'&&/^\s*<(?:environment_context|codex_internal_context|permissions instructions|turn_aborted|collaboration_mode)\b/.test(text))continue;
  }else if(row.type==='event_msg'&&['user_message','agent_message'].includes(p?.type)){
   role=p.type==='user_message'?'user':'assistant';target=events;text=p.message;
  }else{through=position;continue;}
  if(typeof text!=='string'){textIncomplete=true;continue;}
  if(!text.trim())continue;
  if(statsOnly){target.push({role,at:row.timestamp});through=position;continue;}
  const message={role,text,at:row.timestamp};
  size+=Buffer.byteLength(JSON.stringify(message));
  if(size>budget){
   if(!windowed){textIncomplete=true;break;}
   // End before the next complete message. Never count that message's
   // screenshots or publish a cursor inside a JSON record.
   if(responses.length||events.length){
    return {messages:responses.length?responses:events,partial:textIncomplete||priorImages>0,
     textIncomplete,omittedImages:priorImages,through,hasMore:true};
   }
   // A single larger message still fits the record limit. The memory
   // planner can divide it into individually cited fragments.
  }
  target.push(message);through=position;
 }
 if(!verified)throw Error('No session metadata');
 // Imports still report incomplete media coverage. A text-only consumer
 // can distinguish an intentionally omitted image from a lost record.
 return {messages:responses.length?responses:events,partial:textIncomplete||omittedImages>0,textIncomplete,omittedImages,through};
}

// Authorize an append-only range with a file identity and a fingerprint at the
// previous boundary. The path always comes from exact-session lookup.
export async function codexBoundary(activity,id,end){
 const info=await activity('codex',id,{includePath:true});
 if(!info?.path)throw Error('Missing local conversation');
 const bytes=end??info.bytes;
 if(!Number.isSafeInteger(bytes)||bytes<0||bytes>info.bytes)throw Error('Conversation changed');
 if(bytes===0)return {identity:info.identity,bytes,hash:createHash('sha256').digest('hex')};
 const file=await open(info.path,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const tail=Buffer.alloc(Math.min(bytes,4096));
  let bytesRead=0;
  if(info.path.endsWith('.jsonl.zst')){
   for await(const part of compressedRange(file,bytes-tail.length,bytes))bytesRead+=part.copy(tail,bytesRead);
  }else bytesRead=(await file.read(tail,0,tail.length,bytes-tail.length)).bytesRead;
  if(bytesRead!==tail.length||tail.at(-1)!==10)throw Error('Incomplete conversation boundary');
  return {identity:info.identity,bytes,hash:createHash('sha256').update(tail).digest('hex')};
 }finally{await file.close();}
}
export async function codexDelta(activity,id,range){
 const {from,to}=range;
 if(!from||!to||from.identity!==to.identity||from.bytes>=to.bytes)throw Error('Review the changed conversation manually');
 for(const point of [from,to]){
  const boundary=await codexBoundary(activity,id,point.bytes);
  if(boundary.identity!==point.identity||boundary.hash!==point.hash)throw Error('Conversation replaced');
 }
 const info=await activity('codex',id,{includePath:true});
 if(info?.identity!==to.identity)throw Error('Conversation changed');
 // Stream the pinned range. Raw log size is unrelated to readable chat.
 const log=await codexLog(info.path,id,{offset:from.bytes,end:to.bytes,budget:range.whole&&range.windowed?Infinity:512*1024,windowed:range.windowed});
 if(log.hasMore){
  log.nextBoundary=await codexBoundary(activity,id,log.through);
  if(log.nextBoundary.identity!==to.identity)throw Error('Conversation changed');
 }
 return log;
}

// A user-requested single pass can read the recent tail without installing a
// tracking cursor. Only take whole messages, in order, at a pinned boundary.
export async function codexRecent(activity,id,to){
 const info=await inspectCodex(activity,id);
 const checked=await codexBoundary(activity,id,to.bytes);
 const file=await activity('codex',id,{includePath:true});
 if(info.identity!==to.identity||file?.identity!==to.identity||checked.identity!==to.identity||checked.hash!==to.hash)
  throw Error('Conversation changed');
 let offset=Math.max(0,to.bytes-8*1024*1024);
 if(offset){
  // Discard a possibly incomplete JSON record at the beginning of the window.
  for await(const {position} of records(file.path,{offset,end:to.bytes})){offset=position;break;}
  if(offset>=to.bytes)return {messages:[],partial:true};
 }
 const log=await codexLog(file.path,id,{offset,end:to.bytes});
 const messages=[];
 let left=24000;
 for(const message of log.messages.slice(-20).reverse()){
  left-=JSON.stringify(message).length;
  if(left<0)break;
  messages.unshift(message);
 }
 return {messages,partial:log.textIncomplete,omittedImages:log.omittedImages};
}
