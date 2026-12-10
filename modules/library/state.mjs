import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {HttpError,readJson,sendJson} from '../../lib/http.mjs';
export class PresentationStore{
 constructor(file,{validate=()=>{}}={}){this.file=file;this.validate=validate;this.queue=Promise.resolve();this.data={schema:1,revision:0,value:null};}
 async init(){try{this.data=JSON.parse(await readFile(this.file,'utf8'));if(this.data.schema!==1||!Number.isSafeInteger(this.data.revision)||this.data.revision<0)throw Error('Invalid presentation state');if(this.data.value!==null)this.validate(this.data.value);}catch(e){if(e.code!=='ENOENT')throw e;}return this;}
 async read(){await this.queue;return structuredClone(this.data);}
 update(revision,value){const task=this.queue.then(async()=>{if(revision!==this.data.revision)throw new HttpError('This view was changed in another tab. Reload before saving.',409);this.validate(value);const next={schema:1,revision:revision+1,value:structuredClone(value)};await mkdir(dirname(this.file),{recursive:true});const temp=this.file+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(next)+'\n',{mode:0o600});await rename(temp,this.file);this.data=next;return structuredClone(next);});this.queue=task.catch(()=>{});return task;}
}
export const preferenceKey=k=>k==='atlas:graph-view'||k==='atlas:graph-detail'||k==='atlas:graph-read-only'||k==='atlas:recent-nodes:v1'||(k.length<=216&&/^atlas\.workspace\.[\w:-]+(?:\.[\w:-]+)*$/.test(k))||/^atlas:revision-instruction:[\w-]{1,150}$/.test(k);
export function validatePreferences(value){if(!value||Array.isArray(value)||typeof value!=='object'||Object.keys(value).length>10000||Object.entries(value).some(([k,v])=>!preferenceKey(k)||typeof v!=='string'||v.length>15000))throw new HttpError('Invalid workspace preferences.');}
export function validateLayout(value){
 const fail=()=>{throw new HttpError('Invalid saved tile layout.');};
 const snapshot=c=>{if(!c||!Array.isArray(c.nodes)||c.nodes.length>10000)fail();const ids=new Set();for(const n of c.nodes){if(!n||typeof n.id!=='string'||ids.has(n.id)||!(n.parent===null||typeof n.parent==='string')||!Number.isInteger(n.q)||!Number.isInteger(n.r)||Math.abs(n.q)>10000||Math.abs(n.r)>10000||!Array.isArray(n.ownTiles)||n.ownTiles.length>10000||n.ownTiles.some(k=>typeof k!=='string'||!/^-?\d+,-?\d+$/.test(k)))fail();ids.add(n.id);}};
 if(value?.schema!==1||!Array.isArray(value.history)||value.history.length>20||!(value.signature===null||typeof value.signature==='string'))fail();if(value.cache!==null)snapshot(value.cache);
 for(const h of value.history){snapshot(h.snapshot);if(!h.camera||![h.camera.scale,h.camera.pan?.x,h.camera.pan?.y,h.camera.overviewScale].every(Number.isFinite)||h.camera.scale<=0)fail();}
 for(const camera of [value.camera,...value.history.map(h=>h.camera)])if(camera?.rotation!==undefined&&(!Number.isFinite(camera.rotation)||camera.rotation<0||camera.rotation>=360))fail();
 if(value.camera&&(![value.camera.scale,value.camera.pan?.x,value.camera.pan?.y,value.camera.overviewScale].every(Number.isFinite)||value.camera.scale<=0))fail();
}
export function presentationRoutes({graphId,layout,workspace,legacyBrowserImport=false,beforeUpdate=async()=>{}}){return async(req,res,path)=>{
 const selected=path==='/api/presentation/tiles'?layout:path==='/api/presentation/workspace'?workspace:null;if(!selected)return false;let store;try{store=await selected;}catch{throw new HttpError('Saved view state is unavailable. Existing files were kept.',503);}
 if(req.method==='GET'){sendJson(res,200,{graphId,legacyBrowserImport,...await store.read()});return true;}
 if(req.method==='PUT'){const body=await readJson(req,12*1024*1024);if(body.graphId!==graphId)throw new HttpError('This tab belongs to another graph. Reload before saving.',409);await beforeUpdate(path,body.value);sendJson(res,200,{graphId,...await store.update(body.revision,body.value)});return true;}return false;
};}
