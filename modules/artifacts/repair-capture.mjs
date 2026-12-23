import {randomUUID,createHash} from 'node:crypto';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {HttpError} from '../../lib/http.mjs';
import {canRecover} from './capture-recovery.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function repairCapture(store,id){
 const item=await store.get(id);
 if(!store.makePdf||!store.recover||!canRecover(item))throw new HttpError('Repair requires a saved web article up to 5 MB.');
 if(store.pdfJobs.has(id)||store.activeJobs.has(id))throw new HttpError('Wait for the current capture or summary to finish.',409);
 store.pdfJobs.add(id);
 const key=randomUUID(),file=join(store.directory,'objects',key);
 let written=false;
 try{
  const path=store.objectPath(id),raw=await readFile(path);
  if(digest(raw)!==item.sha256)throw new HttpError('Saved source changed. Reopen the article.',409);
  const previous=item.source.readingPlan;
  const plan=await store.recover(raw.toString('utf8'),{manual:true,previous});
  if(plan.status==='unavailable'&&item.pdf?.status==='ready')throw new HttpError('Recovery could not verify an improvement. Saved copy kept.',409);
  if(previous?.ids?.length&&!previous.ids.every(i=>plan.ids.includes(i)))throw new HttpError('Could not verify the previous sections. Saved copy kept.',409);
  const {bytes,...pdf}=await store.makePdf({...item,source:{...item.source,readingPlan:plan}},path);
  if(!Buffer.isBuffer(bytes)||bytes.length>40*1024*1024||bytes.subarray(0,5).toString()!=='%PDF-'||
    pdf.truncated||pdf.images<(item.pdf?.images||0)||pdf.missingImages>0||pdf.missingStylesheets>0)
    throw new HttpError('The new reading PDF could not be verified. Saved copy kept.',409);
  await writeFile(file,bytes,{flag:'wx',mode:0o600});written=true;
  return await store.commit(items=>{
   const current=items[id];
   if(!current||current.deletedAt||current.sha256!==item.sha256||current.pdf?.key!==item.pdf?.key||current.contentKey!==item.contentKey)throw new HttpError('Article changed. Reopen it and retry.',409);
   if(current.pdf?.status==='ready')current.contentHistory=[...(current.contentHistory||[]),{
    key:current.contentKey||id,size:current.size,sha256:current.sha256,source:current.source,mimeType:current.mimeType,filename:current.filename,pdf:current.pdf}];
   current.source={...current.source,readingPlan:plan};
   current.updatedAt=new Date().toISOString();
   current.pdf={...pdf,key,size:bytes.length,sha256:digest(bytes),createdAt:current.updatedAt,status:'ready'};
   return current;
  });
 }catch(error){
  if(written)await unlink(file).catch(()=>{});
  if(error instanceof HttpError)throw error;
  throw new HttpError('Could not rebuild the reading PDF. Saved copy kept.',422);
 }finally{store.pdfJobs.delete(id);}
}
