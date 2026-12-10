import {opendir,lstat,open} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMIT=128*1024*1024;
// Compare conversation identity, not titles, folder recency or model guesses.
async function history(path,id,prefix=null){
 const stat=await lstat(path);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>LIMIT)return null;
 const file=await open(path,'r');const stream=file.createReadStream({autoClose:false,end:Math.max(0,stat.size-1)}),lines=createInterface({input:stream,crlfDelay:Infinity});
 const turns=[];let cwd=null,bytes=0;
 try{for await(const line of lines){if((bytes+=Buffer.byteLength(line))>LIMIT||line.length>16*1024*1024)return null;let row;try{row=JSON.parse(line);}catch{return null;}
  if(!['user','assistant'].includes(row.type)||row.isSidechain||!uuid.test(row.uuid||''))continue;
  if(row.sessionId!==id||typeof row.cwd!=='string')return null;
  cwd??=row.cwd;
  // Native resume can rewrite parent links while keeping every turn intact.
  const key=createHash('sha256').update(JSON.stringify([row.uuid,row.type,row.cwd,row.message?.content])).digest('hex');
  if(prefix){if(cwd!==prefix.cwd)return null;const index=turns.length;if(index<prefix.turns.length&&key!==prefix.turns[index])return null;if(index===prefix.turns.length)return {continued:true};}
  turns.push(key);if(turns.length>100000)return null;
 }return prefix?null:{turns,cwd};}finally{lines.close();stream.destroy();await file.close();}
}
export function claudeContinuation({home,env={},now=Date.now}){
 const root=join(env.CLAUDE_CONFIG_DIR||join(home,'.claude'),'projects'),cache=new Map();
 return async function resolve(id){
  if(!uuid.test(id))return id;const cached=cache.get(id);if(cached&&now()-cached.at<60000){if(cached.error)throw Error(cached.error);return cached.id;}
  let directory=null,budget=12000;
  try{const dirs=await opendir(root);for await(const entry of dirs){if(--budget<0)return id;if(!entry.isDirectory()||entry.isSymbolicLink())continue;const path=join(root,entry.name);let stat;try{stat=await lstat(join(path,id+'.jsonl'));}catch{continue;}if(stat.isFile()&&!stat.isSymbolicLink()){if(directory)throw Error('Claude session identity is ambiguous. Reconnect the intended session.');directory=path;}}
  }catch(error){if(error.code==='ENOENT')return id;throw error;}
  if(!directory)return id;
  const original=await history(join(directory,id+'.jsonl'),id);if(!original||original.turns.length<2)return id;
  const matches=[];let scanned=0,total=0;const entries=await opendir(directory);
  for await(const entry of entries){if(!entry.isFile()||entry.isSymbolicLink()||entry.name===id+'.jsonl'||!uuid.test(entry.name.slice(0,-6))||!entry.name.endsWith('.jsonl'))continue;
   if(++scanned>200)throw Error('Too many Claude sessions to verify a continuation safely. Reconnect the intended session.');
   const candidate=entry.name.slice(0,-6),path=join(directory,entry.name);total+=(await lstat(path)).size;if(total>512*1024*1024)throw Error('Claude session history is too large to verify a continuation safely. Reconnect the intended session.');
   if(await history(path,candidate,original))matches.push(candidate);
  }
  // Follow a linear chain of copied histories; divergent branches remain ambiguous.
  let chosen=matches[0]||id;
  if(matches.length>1){const leaves=[];for(const candidate of matches){const prior=await history(join(directory,candidate+'.jsonl'),candidate);if(!prior)continue;let extended=false;for(const other of matches){if(other!==candidate&&await history(join(directory,other+'.jsonl'),other,prior)){extended=true;break;}}if(!extended)leaves.push(candidate);}chosen=leaves.length===1?leaves[0]:null;}
  const error=!chosen?'This Claude session has multiple continuations. Reconnect the intended session before checking progress.':null;
  cache.set(id,{at:now(),id:chosen,error});if(cache.size>1000)cache.delete(cache.keys().next().value);if(error)throw Error(error);return chosen;
 };
}
