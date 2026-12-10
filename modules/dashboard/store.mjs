import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';
export const uuid=()=>randomUUID();
export const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
export function label(value,max=120){if(typeof value!=='string'||!value.trim()||value.length>max)throw new HttpError('Enter text within '+max+' characters.');return value.trim();}
export class DashboardStore{
 constructor(directory){this.directory=directory;this.queue=Promise.resolve();this.cache=new Map();}
 async init(){try{this.config=JSON.parse(await readFile(join(this.directory,'config.json'),'utf8'));if(![1,2].includes(this.config.schema))throw Error('Unsupported dashboard schema.');}catch(e){if(e.code!=='ENOENT')throw e;this.config={schema:2,revision:0,dashboards:[],tiles:[],rules:[],datasets:[],agents:[],bindings:[]};}return this;}
 async write(file,value){await mkdir(this.directory,{recursive:true});const path=join(this.directory,file),tmp=path+'.'+uuid()+'.tmp';await writeFile(tmp,JSON.stringify(value),{mode:0o600});await rename(tmp,path);}
 async sync(){try{const disk=JSON.parse(await readFile(join(this.directory,'config.json'),'utf8'));if(![1,2].includes(disk.schema))throw Error('Unsupported dashboard schema.');this.config=disk;}catch(e){if(e.code!=='ENOENT')throw e;}}
 change(fn,revision){const task=this.queue.then(async()=>{await this.sync();if(revision!==undefined&&revision!==this.config.revision)throw new HttpError('Dashboard changed in another window. Reload and try again.',409);const next=structuredClone(this.config);const result=fn(next);next.revision++;await this.write('config.json',next);this.config=next;return result;});this.queue=task.catch(()=>{});return task;}
 async data(id){if(!validId(id))throw new HttpError('Invalid dataset ID.');if(!this.cache.has(id)){try{this.cache.set(id,JSON.parse(await readFile(join(this.directory,id+'.json'),'utf8')));}catch(e){if(e.code!=='ENOENT')throw e;this.cache.set(id,{history:[],runs:[]});}}return structuredClone(this.cache.get(id));}
 async saveData(id,value){if(!validId(id))throw new HttpError('Invalid dataset ID.');await this.write(id+'.json',value);this.cache.set(id,structuredClone(value));}
}
