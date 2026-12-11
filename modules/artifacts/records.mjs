import {eventDate} from './event-date.mjs';
import {HttpError} from '../../lib/http.mjs';

const list=(value,label)=>{
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>100||value.some(s=>typeof s!=='string'||!s.trim()||s.length>150))throw new HttpError(`Use up to 100 ${label}, each between 1 and 150 characters.`);
  return [...new Set(value.map(s=>s.trim()))];
};
export function metadata(input,fallback='Untitled artifact'){
  const title=(input.title||fallback);if(typeof title!=='string'||!title.trim()||title.length>300)throw new HttpError('Use a title between 1 and 300 characters.');
  for(const key of ['read','starred','authoredByUser'])if(input[key]!==undefined&&typeof input[key]!=='boolean')throw new HttpError('Artifact read/starred/authorship flags must be boolean.');
  const kind=input.kind||'document';if(typeof kind!=='string'||kind.length>60)throw new HttpError('Choose a valid artifact type.');
  return {authoredByUser:input.authoredByUser??false,read:input.read??false,starred:input.starred??false,title:title.trim(),kind,tags:list(input.tags,'tags'),nodeIds:list(input.nodeIds,'node links')};
}

export function validateArtifactIndex(data){
  const invalid=()=>{throw new Error('Invalid artifact index. The original file was left unchanged.');};
  if(!data||data.schema!==1||!Number.isSafeInteger(data.revision)||data.revision<0||!data.artifacts||typeof data.artifacts!=='object'||Array.isArray(data.artifacts))invalid();
  for(const [id,item] of Object.entries(data.artifacts)){
    if(!item||!/^[0-9a-f-]{36}$/.test(id)||item.id!==id||!Number.isSafeInteger(item.size)||item.size<0||!/^[0-9a-f]{64}$/.test(item.sha256)||typeof item.filename!=='string'||typeof item.mimeType!=='string'||!Array.isArray(item.tags)||!Array.isArray(item.nodeIds)||!['upload','text','url','app'].includes(item.source?.type)||!Number.isFinite(Date.parse(item.createdAt))||!Number.isFinite(Date.parse(item.updatedAt)))invalid();
    try{
      for(const key of [item.contentKey,item.pdf?.key,...(item.contentHistory||[]).map(h=>h.key),...(item.source.attachments||[]).map(a=>a.key)].filter(Boolean))if(!/^[0-9a-f-]{36}$/.test(key))invalid();
      if(item.pdf?.status==='ready'&&(!item.pdf.key||!Number.isSafeInteger(item.pdf.size)||item.pdf.size<1||!/^([0-9a-f]{64})$/.test(item.pdf.sha256)))invalid();
      if(item.deletedAt!==undefined&&!Number.isFinite(Date.parse(item.deletedAt)))invalid();
      if(item.inboxState!==undefined&&!['pending','kept','discarded'].includes(item.inboxState))invalid();
      for(const a of item.source.attachments||[])if(!a.key||!Number.isSafeInteger(a.size)||a.size<1||!/^([0-9a-f]{64})$/.test(a.sha256)||typeof a.filename!=='string'||typeof a.mimeType!=='string')invalid();
      metadata(item);if(item.eventDate)eventDate(item.eventDate);
      for(const value of [item.source.originalUrl,item.source.finalUrl].filter(v=>v!==undefined))if(!['http:','https:'].includes(new URL(value).protocol))invalid();
    }catch{invalid();}
  }
  return data;
}
