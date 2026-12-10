import {randomUUID,createHash} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {HttpError} from '../../lib/http.mjs';
import {recordObjects} from './record-transfer.mjs';

export async function removeSupplement(store,id,key){
 if(typeof key!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.test(key))throw new HttpError('Supplemental file not found.',404);
 const saved=await store.commit(items=>{
  const item=items[id];if(!item||item.deletedAt)throw new HttpError('Artifact not found.',404);
  const file=item.source.attachments?.find(file=>file.key===key);
  if(!file)throw new HttpError('Supplemental file not found.',404);
  if(!file.supplemental)throw new HttpError('Original capture files cannot be removed individually.',409);
  item.source.attachments=item.source.attachments.filter(file=>file.key!==key);
  delete item.summary;item.summaryGeneration={status:'pending'};
  item.updatedAt=new Date().toISOString();return item;
 });
 store.scheduleTitle(saved);
 // Publish the removal before reclaiming bytes; historical captures may still own them.
 if(!Object.values(store.data.artifacts).some(item=>recordObjects(item).some(file=>file.key===key)))await unlink(join(store.directory,'objects',key)).catch(error=>{if(error.code!=='ENOENT')throw error;});
 return saved;
}
export async function addSupplement(store,id,stream,{filename,mimeType='application/octet-stream',sourceUrl,deduplicate=false},limit=256*1024*1024){
 if(typeof filename!=='string'||!filename.trim()||filename.length>300||typeof mimeType!=='string'||mimeType.length>200)throw new HttpError('Invalid supplemental file metadata.');
 if(sourceUrl!==undefined){let u;try{u=new URL(sourceUrl);}catch{throw new HttpError('Invalid supplement source URL.');}if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw new HttpError('Invalid supplement source URL.');sourceUrl=u.href;}
 await store.get(id);
 const key=randomUUID(),path=join(store.directory,'objects',key),temp=path+'.tmp',hash=createHash('sha256');let size=0;
 try{
  await pipeline(stream,new Transform({transform(chunk,encoding,done){size+=chunk.length;if(size>limit)return done(new HttpError('Supplement exceeds the 256 MB file limit.',413));hash.update(chunk);done(null,chunk);}}),createWriteStream(temp,{flags:'wx',mode:0o600}));
  if(!size)throw new HttpError('The supplemental file is empty.');
  await rename(temp,path);
  const sha256=hash.digest('hex');mimeType=mimeType.split(';')[0].toLowerCase();let duplicate=false;
  const saved=await store.commit(items=>{const item=items[id];if(!item||item.deletedAt)throw new HttpError('Artifact not found.',404);
   if(deduplicate===true&&(item.source.attachments||[]).some(a=>a.supplemental&&a.sha256===sha256&&a.filename===filename&&a.mimeType===mimeType&&a.sourceUrl===sourceUrl)){duplicate=true;return item;}
   if(sourceUrl&&(item.source.attachments||[]).some(a=>a.sourceUrl===sourceUrl))throw new HttpError('This transcript is already attached.',409);if((item.source.attachments||[]).length>=24)throw new HttpError('An artifact can contain up to 24 supplemental files.');
   item.source.attachments=[...(item.source.attachments||[]),{key,filename,mimeType,size,sha256,supplemental:true,...(sourceUrl?{sourceUrl}:{}),createdAt:new Date().toISOString()}];
   item.summaryGeneration={status:'pending'};item.updatedAt=new Date().toISOString();return item;
  });
  if(duplicate)await unlink(path);else store.scheduleTitle(saved);return saved;
 }catch(error){await unlink(temp).catch(()=>{});await unlink(path).catch(()=>{});throw error;}
}
