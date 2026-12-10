// Verified copies precede index publication; callers remove the source only after commit.
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';import {createHash} from 'node:crypto';
export const recordObjects=item=>[{key:item.contentKey||item.id,size:item.size,sha256:item.sha256},...(item.contentHistory||[]).flatMap(h=>[h,...(h.source?.attachments||[]),...(h.pdf?.status==='ready'?[h.pdf]:[])]),...(item.source.attachments||[]),...(item.pdf?.status==='ready'?[item.pdf]:[])];
export async function copyRecord(source,target,id,transform=item=>item){
 await source.settled();await source.queue;const item=structuredClone(source.data.artifacts[id]);if(!item)throw Error('Capture not found.');
 for(const entry of recordObjects(item)){
  const bytes=await readFile(join(source.directory,'objects',entry.key));
  if(bytes.length!==entry.size||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('Capture integrity check failed.');
  const path=join(target.directory,'objects',entry.key);
  try{await writeFile(path,bytes,{flag:'wx',mode:0o600});}catch(error){if(error.code!=='EEXIST'||!(await readFile(path)).equals(bytes))throw error;}
 }
 return target.commit(items=>{const existing=items[id];if(existing){if(existing.sha256!==item.sha256)throw Error('Capture ID conflict.');return existing;}const next=transform(item);items[id]=next;return next;});
}
export async function purgeRecord(store,id){
 await store.settled();const removed=await store.commit(items=>{const item=items[id];delete items[id];return item;});if(!removed)return;
 const retained=new Set(Object.values(store.data.artifacts).flatMap(recordObjects).map(o=>o.key));
 for(const entry of recordObjects(removed))if(!retained.has(entry.key))await unlink(join(store.directory,'objects',entry.key)).catch(error=>{if(error.code!=='ENOENT')throw error;});
}
