import {archivedSize} from './records.mjs';
import {opendir,lstat,realpath,readdir} from 'node:fs/promises';
import {join,resolve,relative,sep,dirname,basename} from 'node:path';
import {createHash} from 'node:crypto';

// A continued desktop conversation may have an extra ID after its thread
// ID. Only accept the path selected by the native index inside sessions.
async function continuation(root,id){
 let db;
 try{
  const files=(await readdir(dirname(root),{withFileTypes:true})).filter(f=>f.isFile()&&/^state_\d+\.sqlite$/.test(f.name))
   .sort((a,b)=>b.name.localeCompare(a.name,'en',{numeric:true}));
  if(!files.length)return;
  const {DatabaseSync}=await import('node:sqlite');
  db=new DatabaseSync(join(dirname(root),files[0].name),{readOnly:true,allowExtension:false});
  db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
  const path=db.prepare('SELECT rollout_path FROM threads WHERE id=?').get(id)?.rollout_path;
  if(path&&new RegExp('^rollout-.*-'+id+'_[a-f0-9-]{36}[.]jsonl$','i').test(basename(path)))return path;
 }catch{/* Older index. Use exact filename discovery. */}
 finally{db?.close();}
}

// A compressed file's size is measured in logical bytes and cached by stat.
// No transcript content is retained by the activity cache.
export function sessionActivity({home,env={},now=Date.now}){
 const cache=new Map(),sizes=new Map();
 return async function activity(client,id,{refresh=false,includePath=false}={}){
  if(!['codex','claude-code'].includes(client)||!/^[-a-f0-9]{36}$/i.test(id))return null;
  const key=client+':'+id.toLowerCase(),cached=refresh?null:cache.get(key);
  if(cached&&!cached.path&&now()-cached.at<600000)return null;
  const root=resolve(client==='codex'?join(env.CODEX_HOME||join(home,'.codex'),'sessions'):join(env.CLAUDE_CONFIG_DIR||join(home,'.claude'),'projects'));
  try{
   const base=await realpath(root);
   const inspect=async path=>{
    const target=await realpath(path),within=relative(base,target);
    if(within.startsWith('..'+sep)||within==='..'||within.startsWith(sep))return null;
    const stat=await lstat(path);if(!stat.isFile()||stat.isSymbolicLink())return null;
    const identity=createHash('sha256').update([base,stat.dev,stat.ino,stat.birthtimeMs].join(':')).digest('hex');
    let bytes=stat.size;
    if(path.endsWith('.jsonl.zst')){
     const key=[identity,stat.size,stat.mtimeMs].join(':');
     if(!sizes.has(key)){
      sizes.set(key,await archivedSize(path));
      if(sizes.size>100)sizes.delete(sizes.keys().next().value);
     }
     bytes=sizes.get(key);
    }
    return {...(includePath?{path}:{}),bytes,modifiedAt:stat.mtimeMs,identity};
   };
   if(client==='codex'&&(!cached||cached.path?.endsWith('.zst'))){
    const path=await continuation(root,id);
    if(path){
     const value=await inspect(path);
     if(value){cache.set(key,{path,at:now()});return value;}
    }
   }
   if(cached?.path){const value=await inspect(cached.path).catch(()=>null);if(value)return value;}
   let budget=12000,found=null;
   const walk=async(directory,depth)=>{if(depth>(client==='codex'?3:1)||budget<=0)return;const dir=await opendir(directory);for await(const entry of dir){if(--budget<0)break;if(entry.isSymbolicLink())continue;const path=join(directory,entry.name);if(entry.isFile()&&(client==='codex'?entry.name.toLowerCase().startsWith('rollout-')&&entry.name.toLowerCase().replace(/[.]zst$/,'').endsWith('-'+id.toLowerCase()+'.jsonl'):entry.name.toLowerCase()===id.toLowerCase()+'.jsonl')){if(found){found=false;return;}found=path;}else if(entry.isDirectory()&&(client!=='codex'||/^\d{2,4}$/.test(entry.name))){await walk(path,depth+1);if(found===false)return;}}};
   await walk(base,0);if(budget<=0||!found){cache.set(key,{at:now()});return null;}
   const value=await inspect(found);cache.set(key,{path:found,at:now()});if(cache.size>1100)cache.delete(cache.keys().next().value);return value;
  }catch{cache.set(key,{at:now()});return null;}
 };
}
