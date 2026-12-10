import {writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
export async function saveCapturedAttachments(directory,files=[]){
 if(!Array.isArray(files)||files.length>40)throw Error('Too many captured images.');
 const saved=[];let total=0;try{for(const file of files){if(!Buffer.isBuffer(file.bytes)||file.bytes.length>8*1024*1024||!/^image\/(jpeg|png|webp)$/.test(file.mimeType))throw Error('Invalid captured image.');
 total+=file.bytes.length;if(total>64*1024*1024)throw Error('Captured image budget exceeded.');
 const key=randomUUID();await writeFile(join(directory,'objects',key),file.bytes,{flag:'wx',mode:0o600});saved.push({key,filename:file.filename,mimeType:file.mimeType,size:file.bytes.length,sha256:createHash('sha256').update(file.bytes).digest('hex'),sourceUrl:file.sourceUrl,alt:file.alt||'',...(file.mediaKey?{mediaKey:file.mediaKey}:{}),...(['cover','unpositioned','post'].includes(file.placement)?{placement:file.placement}:{}),createdAt:new Date().toISOString()});}return saved;
 }catch(e){await removeCapturedAttachments(directory,saved);throw e;}
}
export async function removeCapturedAttachments(directory,files){await Promise.all(files.map(f=>unlink(join(directory,'objects',f.key)).catch(()=>{})));}
