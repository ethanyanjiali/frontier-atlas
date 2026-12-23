import {randomUUID} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';
export const closureStatuses=['completed','abandoned'];
export function outputIds(value=[]){
 if(!Array.isArray(value)||value.length>50||value.some(id=>typeof id!=='string'||!/^[-\w]{1,160}$/.test(id))||new Set(value).size!==value.length)throw new HttpError('Choose up to 50 distinct artifacts.');
 return value;
}
export function outputReferences(ids,catalog){
 const available=new Map(catalog.artifacts.map(a=>[a.id,a]));
 return outputIds(ids).map(id=>{const a=available.get(id);if(!a||a.deletedAt||['pending','discarded'].includes(a.inboxState))throw new HttpError('An output artifact is no longer available. Remove it and retry.',409);return {id,title:(String(a.title||'').trim()||'Untitled artifact').slice(0,300)};});
}
export function closureEntry(status,note,ids,catalog){
 const artifacts=outputReferences(ids,catalog);
 return {id:randomUUID(),at:new Date().toISOString(),kind:'closure',outcome:status,text:note,artifacts,actor:'user',sessionId:null,contextRevision:''};
}
export function validateClosure(entry){
 if(entry.kind!=='closure')return;
 if(!closureStatuses.includes(entry.outcome)||!Array.isArray(entry.artifacts))throw Error('Invalid project closure.');
 outputIds(entry.artifacts.map(a=>a?.id));
 if(entry.artifacts.some(a=>typeof a.title!=='string'||!a.title.trim()||a.title.length>300))throw Error('Invalid project output.');
}
