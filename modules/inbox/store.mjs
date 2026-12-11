import {acceptedName} from './envelope.mjs';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';import {dirname} from 'node:path';import {randomUUID} from 'node:crypto';
export class InboxStore{
 constructor(file){this.file=file;this.data={schema:1,items:{}};this.queue=Promise.resolve();}
 async init(){try{this.data=JSON.parse(await readFile(this.file,'utf8'));if(this.data.schema!==1||!this.data.items||typeof this.data.items!=='object'||Array.isArray(this.data.items)||Object.entries(this.data.items).some(([id,item])=>!item||item.id!==id||!/^[a-f0-9]{64}$/.test(id)||!(item.source?.type==='app'?typeof item.filename==='string'&&item.filename.length<=300:acceptedName(item.filename))||!/^[a-f0-9]{64}$/.test(item.digest)||!['pending','review','accepted','discarded','error'].includes(item.status)||typeof item.at!=='string'))throw Error('Invalid Inbox store.');}catch(e){if(e.code!=='ENOENT')throw e;}return this;}
 async get(id){await this.queue;return structuredClone(this.data.items[id]);}
 async all(){await this.queue;return structuredClone(Object.values(this.data.items));}
 save(item){const task=this.queue.then(async()=>{const next=structuredClone(this.data);next.items[item.id]=structuredClone(item);await mkdir(dirname(this.file),{recursive:true});const temp=this.file+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(next),{mode:0o600});await rename(temp,this.file);this.data=next;return structuredClone(item);});this.queue=task.catch(()=>{});return task;}
}
