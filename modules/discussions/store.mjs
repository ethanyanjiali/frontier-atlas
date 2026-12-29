import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';

export const entityKey=e=>`${e?.type}:${e?.id}`;
export function entity(value){
  if(!value||!['node','artifact'].includes(value.type)||typeof value.id!=='string'||!/^[-\w]{1,150}$/.test(value.id))throw new HttpError('Choose a node or artifact.');
  return {type:value.type,id:value.id};
}
export function text(value,max=20000){if(typeof value!=='string'||value.length>max)throw new HttpError(`Use text of at most ${max} characters.`);return value;}
const now=()=>new Date().toISOString();
export class DiscussionStore{
  constructor(file){this.file=file;this.queue=Promise.resolve();}
  async init(){
    try{this.data=JSON.parse(await readFile(this.file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;this.data={schema:1,threads:{},questions:{}};await this.persist(this.data);}
    if(this.data.schema!==1||!this.data.threads||!this.data.questions||Array.isArray(this.data.threads)||Array.isArray(this.data.questions))throw Error('Invalid discussion store; original data kept.');
    for(const [id,t] of Object.entries(this.data.threads)){entity(t.owner);if(t.id!==id||!Array.isArray(t.messages)||!Array.isArray(t.contexts)||typeof t.draft!=='string')throw Error('Invalid discussion thread; original data kept.');}
    for(const [id,q] of Object.entries(this.data.questions)){entity(q.owner);if(q.id!==id||typeof q.title!=='string'||!['open','closed'].includes(q.status)||!Number.isInteger(q.version))throw Error('Invalid saved question; original data kept.');}
    if(Object.values(this.data.threads).some(t=>t.run?.status==='running'))await this.change(data=>{for(const t of Object.values(data.threads))if(t.run?.status==='running')t.run={...t.run,status:'interrupted',error:'Server restarted. Your messages and completed tools are saved.'};});
    if(Object.values(this.data.threads).some(t=>t.titleGeneration?.status==='pending'))await this.change(data=>{for(const t of Object.values(data.threads))if(t.titleGeneration?.status==='pending')t.titleGeneration={status:'interrupted'};});
    return this;
  }
  async persist(data){await mkdir(dirname(this.file),{recursive:true});const temp=this.file+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(data,null,2),{mode:0o600});await rename(temp,this.file);}
  change(fn){const op=this.queue.then(async()=>{const next=structuredClone(this.data),result=fn(next);await this.persist(next);this.data=next;return structuredClone(result);});this.queue=op.catch(()=>{});return op;}
  settled(){return this.queue;}
  async hasActiveRun(){
    await this.settled();
    return Object.values(this.data.threads).some(item=>item.run?.status==='running');
  }
  async all(){await this.queue;return structuredClone(this.data);}
  async get(id){const data=await this.all();if(!Object.hasOwn(data.threads,id))throw new HttpError('Thread not found.',404);return data.threads[id];}
  open(owner,threadId){entity(owner);return this.change(data=>{
    const legacy=typeof threadId==='string'&&/^study:([0-9a-f-]{36}):([0-9a-f-]{36})$/.exec(threadId);
    if(legacy&&owner.type==='artifact'&&legacy[1]===owner.id&&data.threads[legacy[2]]?.study?.annotationId===legacy[2])threadId=legacy[2];
    // Selection is independent of updatedAt: a background reply must not steal focus.
    const last=data.lastThreads?.[entityKey(owner)];
    if(!threadId&&last&&!data.threads[last]?.archivedAt&&entityKey(data.threads[last]?.owner)===entityKey(owner))threadId=last;
    if(!threadId)threadId=Object.values(data.threads).filter(t=>!t.archivedAt&&entityKey(t.owner)===entityKey(owner)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0]?.id;
    if(!threadId){const t={id:randomUUID(),owner:entity(owner),title:'Discussion',messages:[],contexts:[],draft:'',draftVersion:0,createdAt:now(),updatedAt:now()};data.threads[t.id]=t;threadId=t.id;}
    const t=data.threads[threadId];if(!t)throw new HttpError('Conversation not found. Refresh to load the current conversation list.',404);if(t.archivedAt)throw new HttpError('Restore this conversation before opening it.',404);if(entityKey(t.owner)!==entityKey(owner))throw new HttpError('Thread belongs to a different entity.',404);
    data.lastThreads??={};data.lastThreads[entityKey(owner)]=t.id;return t;
  });}
  archive(id){return this.update(id,t=>{if(t.run?.status==='running')throw new HttpError('Wait for this reply before deleting the thread.',409);t.archivedAt=now();});}
  restore(id){return this.update(id,t=>{delete t.archivedAt;});}
  create(owner,title='New discussion',fork=null){entity(owner);text(title,160);return this.change(data=>{
    const source=fork&&data.threads[fork.threadId];let messages=[];
    if(fork){if(!source||entityKey(source.owner)!==entityKey(owner))throw new HttpError('Forks must belong to the same entity.');const i=source.messages.findIndex(m=>m.id===fork.messageId);if(i<0)throw new HttpError('Choose a message to fork from.');messages=structuredClone(source.messages.slice(0,i+1));}
    const t={id:randomUUID(),owner:entity(owner),title:title.trim()||'New discussion',messages,contexts:source?structuredClone(source.contexts):[],model:source?.model||null,effort:source?.effort||null,draft:source?.draft||'',draftVersion:0,createdAt:now(),updatedAt:now(),...(fork?{fork:structuredClone(fork),...(source.questionId?{questionId:source.questionId}:{})}:{})};data.threads[t.id]=t;return t;
  });}
  ensureStudyThread({artifactId,annotationId,title,messages=[],run=null,createdAt,study}){
    const owner=entity({type:'artifact',id:artifactId});if(!/^[0-9a-f-]{36}$/.test(annotationId))throw new HttpError('Invalid Study annotation.');
    return this.change(data=>{const id=annotationId,existing=data.threads[id];if(existing){if(entityKey(existing.owner)!==entityKey(owner)||existing.study?.annotationId!==annotationId)throw new HttpError('Study thread identity conflict.',409);return existing;}
      const t={id,owner,title:String(title||'Discussion').slice(0,160),messages:structuredClone(messages),contexts:[],draft:'',draftVersion:0,createdAt:createdAt||now(),updatedAt:messages.at(-1)?.createdAt||createdAt||now(),run:structuredClone(run),study:{...structuredClone(study),artifactId,annotationId}};data.threads[id]=t;return t;});
  }
  questionThread(owner,id){entity(owner);return this.change(data=>{
    const q=data.questions[id];if(!q||entityKey(q.owner)!==entityKey(owner))throw new HttpError('Question belongs to a different entity.',404);
    const existing=Object.values(data.threads).filter(t=>!t.archivedAt&&t.questionId===id&&entityKey(t.owner)===entityKey(owner)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0];
    if(existing)return existing;
    const t={id:randomUUID(),owner:entity(owner),questionId:id,title:q.title.slice(0,160),messages:[],contexts:[],draft:'',draftVersion:0,createdAt:now(),updatedAt:now()};data.threads[t.id]=t;return t;
  });}
  update(id,change){return this.change(data=>{const t=data.threads[id];if(!t)throw new HttpError('Thread not found.',404);const result=change(t,data);t.updatedAt=new Date(Math.max(Date.now(),(Date.parse(t.updatedAt)||0)+1)).toISOString();return result===undefined?t:result;});}
  question(owner,input){entity(owner);return this.change(data=>{
    let q=input.id&&data.questions[input.id];
    if(input.id&&(!q||entityKey(q.owner)!==entityKey(owner)))throw new HttpError('Question belongs to a different entity.',404);
    if(q&&input.version!==undefined&&q.version!==input.version)throw new HttpError('Question changed. Reload before updating.',409);
    if(!q){q={id:randomUUID(),owner:entity(owner),title:text(input.title,500).trim(),status:'open',resolution:'',version:0,createdAt:now()};if(!q.title)throw new HttpError('Enter a question.');data.questions[q.id]=q;}
    if(input.status!==undefined){if(!['open','closed'].includes(input.status))throw new HttpError('Use open or closed.');q.status=input.status;}
    if(input.resolution!==undefined)q.resolution=text(input.resolution,10000);
    if(input.title!==undefined){const title=text(input.title,500).trim();if(!title)throw new HttpError('Enter a question.');q.title=title;}
    q.updatedAt=now();q.version++;return q;
  });}
}
