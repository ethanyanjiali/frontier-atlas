import {readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {HttpError} from '../../lib/http.mjs';
export const isNote=item=>item?.source?.note===true;
const version=item=>item.contentKey||item.id;
function validate(input){if(typeof input.title!=='string'||!input.title.trim()||input.title.length>300)throw new HttpError('Enter a title of at most 300 characters.');if(typeof input.markdown!=='string'||Buffer.byteLength(input.markdown)>1024*1024)throw new HttpError('Notes must be Markdown text under 1 MB.');}
export async function createNote(store,input){validate(input);const item=await store.put(Readable.from([Buffer.from(input.markdown)]),{title:input.title.trim(),nodeIds:input.nodeIds,kind:'note',authoredByUser:true,autoSummary:false,autoSuggestTopics:false},{mimeType:'text/markdown',filename:'note.md',source:{type:'text',note:true,format:'markdown',journalTitleLength:0}});return readNote(store,item.id);}
export async function readNote(store,id,key){const item=await store.get(id);if(!isNote(item))throw new HttpError('Editable note not found.',404);const old=key&&key!==version(item)?item.contentHistory?.find(h=>h.key===key):null;if(key&&key!==version(item)&&!old)throw new HttpError('Note version not found.',404);return {item,version:version(item),markdown:await readFile(join(store.directory,'objects',old?.key||version(item)),'utf8'),title:old?.title||item.title,historical:!!old};}
export async function writeNote(store,id,input){validate(input);const original=await store.get(id);if(!isNote(original))throw new HttpError('Editable note not found.',404);const legacyTitleLength=original.source.journalTitleLength===undefined?(await readNote(store,id)).markdown.length:undefined;const key=randomUUID(),path=join(store.directory,'objects',key),bytes=Buffer.from(input.markdown);await writeFile(path,bytes,{flag:'wx',mode:0o600});try{await store.commit(items=>{const item=items[id];if(!item||item.deletedAt)throw new HttpError('Note not found.',404);if(version(item)!==input.baseVersion||item.updatedAt!==input.baseUpdatedAt)throw new HttpError('This note changed elsewhere. Your draft is retained; reload the saved version before merging.',409);if(item.source.journalTitleLength===undefined)item.source.journalTitleLength=legacyTitleLength;item.contentHistory=[...(item.contentHistory||[]),{key:version(item),size:item.size,sha256:item.sha256,title:item.title,updatedAt:item.updatedAt}];Object.assign(item,{contentKey:key,title:input.title.trim(),size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),updatedAt:new Date().toISOString()});return item;});}catch(e){await unlink(path).catch(()=>{});throw e;}return readNote(store,id);}

// Title enrichment is metadata-only: do not create a content version or move last-edited time.
export async function titleNote(store,id,{baseVersion,title,contentLength}){
 if(typeof title!=='string'||!title.trim()||title.length>300)return false;
 return store.commit(items=>{const item=items[id];if(!isNote(item)||item.deletedAt||version(item)!==baseVersion)return false;item.title=title.trim();if(Number.isSafeInteger(contentLength)&&contentLength>0)item.source.journalTitleLength=contentLength;return true;});
}
