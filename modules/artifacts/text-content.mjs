// Only text composed in the artifact editor can be revised here. Journal entries
// and imported files have separate ownership, even when they contain Markdown.
import {randomUUID,createHash} from 'node:crypto';
import {writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {HttpError} from '../../lib/http.mjs';
import {metadata} from './records.mjs';

export const textLimit=1024*1024;
export function validateText(text){
 if(typeof text!=='string'||!text.trim())throw new HttpError('Enter the artifact content.');
 if(Buffer.byteLength(text)>textLimit)throw new HttpError('Text notes are limited to 1 MB. Upload larger files instead.',413);
}

export async function reviseText(store,id,input){
 validateText(input.text);
 const {title}=metadata({title:input.title},'');
 const bytes=Buffer.from(input.text),key=randomUUID(),path=join(store.directory,'objects',key);
 await writeFile(path,bytes,{flag:'wx',mode:0o600});
 let saved;
 try{
  saved=await store.commit(items=>{
   const item=items[id];
   if(!item||item.deletedAt||item.source.type!=='text'||item.source.note||!item.source.editableText)throw new HttpError('Editable text artifact not found.',404);
   if((item.contentKey||id)!==input.baseVersion||item.title!==input.baseTitle)throw new HttpError('This text changed elsewhere. Copy your draft before reopening the latest version.',409);
   const {sha256,size,updatedAt}=item;
   const textEditedAt=new Date().toISOString();
   item.contentHistory=[...(item.contentHistory||[]),{key:item.contentKey||id,sha256,size,updatedAt,title:item.title}];
   Object.assign(item,{contentKey:key,sha256:createHash('sha256').update(bytes).digest('hex'),size:bytes.length,title,
    titleGeneration:{method:'manual',status:'ready'},updatedAt:textEditedAt,textEditedAt});
   delete item.topicSuggestions;
   if(item.summaryGeneration?.method!=='manual'){
    delete item.summary;
    item.summaryGeneration={status:'pending'};
   }
   return item;
  });
 }catch(error){await unlink(path).catch(()=>{});throw error;}
 if(saved.summaryGeneration?.status==='pending')store.scheduleTitle(saved);
 return saved;
}
