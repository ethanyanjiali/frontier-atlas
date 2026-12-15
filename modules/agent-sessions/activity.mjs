import {opendir,lstat,realpath} from 'node:fs/promises';
import {join,resolve,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';

// Only file metadata for the explicitly connected UUID is read. No transcript parsing.
export function sessionActivity({home,env={},now=Date.now}){
 const cache=new Map();
 return async function activity(client,id,{refresh=false}={}){
  if(!['codex','claude-code'].includes(client)||!/^[-a-f0-9]{36}$/i.test(id))return null;
  const key=client+':'+id.toLowerCase(),cached=refresh?null:cache.get(key);
  if(cached&&!cached.path&&now()-cached.at<600000)return null;
  const root=resolve(client==='codex'?join(env.CODEX_HOME||join(home,'.codex'),'sessions'):join(env.CLAUDE_CONFIG_DIR||join(home,'.claude'),'projects'));
  try{
   const base=await realpath(root);
   const inspect=async path=>{const target=await realpath(path),within=relative(base,target);if(within.startsWith('..'+sep)||within==='..'||within.startsWith(sep))return null;const stat=await lstat(path);if(!stat.isFile()||stat.isSymbolicLink())return null;return {bytes:stat.size,modifiedAt:stat.mtimeMs,identity:createHash('sha256').update(`${base}:${stat.dev}:${stat.ino}:${stat.birthtimeMs}`).digest('hex')};};
   if(cached?.path){const value=await inspect(cached.path).catch(()=>null);if(value)return value;}
   let budget=12000,found=null;
   const walk=async(directory,depth)=>{if(depth>(client==='codex'?3:1)||budget<=0)return;const dir=await opendir(directory);for await(const entry of dir){if(--budget<0)break;if(entry.isSymbolicLink())continue;const path=join(directory,entry.name);if(entry.isFile()&&(client==='codex'?entry.name.toLowerCase().startsWith('rollout-')&&entry.name.toLowerCase().endsWith('-'+id.toLowerCase()+'.jsonl'):entry.name.toLowerCase()===id.toLowerCase()+'.jsonl')){if(found){found=false;return;}found=path;}else if(entry.isDirectory()&&(client!=='codex'||/^\d{2,4}$/.test(entry.name))){await walk(path,depth+1);if(found===false)return;}}};
   await walk(base,0);if(budget<=0||!found){cache.set(key,{at:now()});return null;}
   const value=await inspect(found);cache.set(key,{path:found,at:now()});if(cache.size>1100)cache.delete(cache.keys().next().value);return value;
  }catch{cache.set(key,{at:now()});return null;}
 };
}
