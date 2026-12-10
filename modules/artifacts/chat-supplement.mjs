import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';

// Artifact-owned writes; composition resolves saved versus Inbox draft storage.
export function artifactChatSupplement({getStore,canWrite=async()=>true}){return async(owner,input)=>{
 if(!await canWrite())throw new HttpError('This graph is read-only. Unlock it to add supplemental text.',423);
 if(!input||typeof input!=='object'||Array.isArray(input))throw new HttpError('Provide supplemental text.');
 if(Object.keys(input).some(key=>!['artifactId','filename','text'].includes(key)))throw new HttpError('Provide only artifactId, filename and text.');
 const {artifactId,text,filename='Supplement.txt'}=input;
 if(!['artifact','node'].includes(owner?.type))throw new HttpError('Choose an artifact discussion or topic.');
 if(owner.type==='artifact'&&artifactId&&artifactId!==owner.id)throw new HttpError('Only this artifact can receive supplements in its discussion.');
 const target=owner.type==='artifact'?owner.id:artifactId;
 if(typeof target!=='string'||!target)throw new HttpError('Choose an artifact ID after searching or reading it.');
 if(typeof text!=='string'||!text.trim())throw new HttpError('Provide nonempty supplemental text.');
 if(Buffer.byteLength(text,'utf8')>1024*1024)throw new HttpError('Supplemental text exceeds 1 MB. Upload it as a file.',413);
 if(typeof filename!=='string'||filename.length>200||/[\x00-\x1f/\\]/.test(filename)||!/^.+\.(txt|md)$/i.test(filename))throw new HttpError('Choose a .txt or .md filename without a folder path.');
 const store=await getStore(target),current=await store.get(target);
 if(current.source?.note)throw new HttpError('Use the notes tool to update topic notes.');
 const bytes=Buffer.from(text,'utf8'),sha256=createHash('sha256').update(bytes).digest('hex'),mimeType=/\.md$/i.test(filename)?'text/markdown':'text/plain';
 const saved=await store.addSupplement(target,Readable.from([bytes]),{filename,mimeType,deduplicate:true});
 const file=saved.source.attachments.find(file=>file.supplemental&&file.sha256===sha256&&file.filename===filename&&file.mimeType===mimeType);
 return {artifactId:saved.id,title:saved.title,file:{key:file.key,filename:file.filename,mimeType:file.mimeType,size:file.size},summaryStatus:saved.summaryGeneration?.status};
};}
