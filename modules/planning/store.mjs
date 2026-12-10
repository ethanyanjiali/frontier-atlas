import {mkdir,readFile,writeFile,rename,rm,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import lockfile from 'proper-lockfile';
import {HttpError} from '../../lib/http.mjs';
export const sections=['A','B','C','D'];
export const stamp=()=>new Date().toISOString();
export const text=(v,max=12000)=>{if(typeof v!=='string'||v.length>max)throw new HttpError('Text exceeds the field limit.');return v.trim();};
export function references(state){
 const out={};let n=0;for(const item of state.items.filter(i=>i.kind==='priority'&&i.status==='active').sort((a,b)=>a.order-b.order))out['P'+(++n)]=item.id;
 for(const group of sections){n=0;for(const item of state.items.filter(i=>i.kind==='task'&&i.status==='active'&&i.section===group).sort((a,b)=>a.order-b.order))out[group+(++n)]=item.id;}
 return out;
}
export const view=state=>({...state,refs:references(state)});
export class PlanningStore{
 constructor(directory){this.directory=directory;this.file=join(directory,'planning.json');}
 async init(){await mkdir(this.directory,{recursive:true});this.canonical=await realpath(this.directory);await this.change(()=>{},undefined,true);return this;}
 async lockPath(kind){const root=join(tmpdir(),'atlas-planning-'+(process.getuid?.()??'local'));await mkdir(root,{recursive:true});return join(root,createHash('sha256').update(this.canonical+kind).digest('hex')+'.lock');}
 async agentActive(){const key=await this.lockPath('agent');return lockfile.check(key,{realpath:false,stale:15000});}
 async lock(kind='write',retries=40){const key=await this.lockPath(kind);return lockfile.lock(key,{realpath:false,stale:15000,update:3000,retries:retries?{retries,minTimeout:10,maxTimeout:100}:0});}
 async read(){try{const value=JSON.parse(await readFile(this.file,'utf8'));if(value.schema!==1||!Array.isArray(value.items)||!Array.isArray(value.messages)||!Number.isSafeInteger(value.revision))throw Error('Unsupported Planning store.');return value;}catch(e){if(e.code!=='ENOENT')throw e;return {schema:1,revision:0,items:[],messages:[],run:null};}}
 async change(fn,revision,initialize=false){const release=await this.lock();try{const data=await this.read();if(revision!==undefined&&data.revision!==revision)throw new HttpError('Planning changed in another window. Review the updated list and try again.',409);const result=fn(data);if(initialize&&data.revision)return structuredClone(result);data.revision++;const temp=this.file+'.'+randomUUID()+'.tmp';try{await writeFile(temp,JSON.stringify(data),{mode:0o600,flag:'wx'});await rename(temp,this.file);}finally{await rm(temp,{force:true});}return structuredClone(result);}finally{await release();}}
}
export function itemById(state,id){const item=state.items.find(i=>i.id===id&&i.status!=='deleted');if(!item)throw new HttpError('Planning item not found.',404);return item;}
export function applyAction(state,input,{actor='user',allowMove=true}={}){
 const at=stamp(),action=input.action;let item;
 if(action==='create'){
  if(state.items.length>=5000)throw new HttpError('Planning item limit reached.',413);
  const kind=input.kind;if(!['task','priority'].includes(kind))throw new HttpError('Choose task or priority.');
  const title=text(input.title,160);if(!title)throw new HttpError('Give the item a title.');
  item={id:randomUUID(),kind,title,summary:text(input.summary||'',1200),situation:text(input.situation||'',1200),status:'active',section:'C',rank:1,parentId:null,order:Math.max(0,...state.items.map(i=>i.order))+1,createdAt:at,updatedAt:at,timeline:[]};
  state.items.push(item);
 }else item=itemById(state,input.id);
 if(['create','update'].includes(action)){
  for(const field of ['title','summary','situation'])if(input[field]!==undefined){const value=text(input[field],field==='title'?160:1200);if(field==='title'&&!value)throw new HttpError('Give the item a title.');item[field]=value;}
  if(input.rank!==undefined){if(item.kind!=='priority'||![0,1,2].includes(input.rank))throw new HttpError('Choose priority rank P0, P1 or P2.');item.rank=input.rank;}
  if(input.parentId!==undefined){if(item.kind!=='task')throw new HttpError('Only tasks belong to priorities.');if(input.parentId&&itemById(state,input.parentId).kind!=='priority')throw new HttpError('Choose a parent priority.');item.parentId=input.parentId||null;}
  if(action==='create'&&item.kind==='task'){if(input.section&&!sections.includes(input.section))throw new HttpError('Choose section A, B, C or D.');item.section=input.section||'D';}
 }
 if(action==='move'){
  if(!allowMove)throw new HttpError('Only move a manually placed item when the user requests it.',409);
  if(item.status!=='active'||item.kind!=='task'||!sections.includes(input.section))throw new HttpError('Choose an active task and section A–D.');
  const group=state.items.filter(i=>i.kind==='task'&&i.status==='active'&&i.section===input.section&&i.id!==item.id).sort((a,b)=>a.order-b.order);
  const index=input.beforeId?group.findIndex(i=>i.id===input.beforeId):group.length;if(index<0)throw new HttpError('Drop target changed.',409);
  group.splice(index,0,item);item.section=input.section;group.forEach((i,n)=>i.order=n);item.manualPlacement=actor==='user'||item.manualPlacement;
 }
 if(action==='close'){
  if(item.status!=='active')throw new HttpError('This item is already closed.',409);
  if(!['completed','abandoned','deleted'].includes(input.status))throw new HttpError('Choose completed, abandoned or deleted.');
  item.lastReference=Object.entries(references(state)).find(([,id])=>id===item.id)?.[0]||'';item.status=input.status;item.closedAt=at;
  if(item.kind==='priority'&&input.status==='deleted')for(const task of state.items.filter(i=>i.kind==='task'&&i.status==='active'&&i.parentId===item.id)){
   task.parentId=null;task.version=(task.version||0)+1;task.updatedAt=at;
   task.timeline.push({id:randomUUID(),at,actor,action:'update',text:'Priority removed: '+item.title,sources:[],changes:{parentId:null,previousParentId:item.id}});
  }

 }
 if(action==='reopen'){if(item.status==='active')throw new HttpError('This item is already active.',409);item.status='active';delete item.enrichment;delete item.closedAt;item.order=Math.max(0,...state.items.map(i=>i.order))+1;}
 if(!['create','update','move','context','close','reopen'].includes(action))throw new HttpError('Unknown planning action.');
 const note=text(input.note||'',12000);if(action==='context'&&!note)throw new HttpError('Add a context note.');
 const sources=input.sources||[];if(!Array.isArray(sources)||sources.length>12)throw new HttpError('Use up to 12 context sources.');
 item.timeline.push({id:randomUUID(),at,actor,action,text:note||({create:'Created',move:'Moved to section '+item.section,update:'Updated',close:input.status,reopen:'Reopened'}[action]||''),sources:structuredClone(sources),changes:{title:item.title,summary:item.summary,situation:item.situation,status:item.status,section:item.section,rank:item.rank,parentId:item.parentId}});
 item.updatedAt=at;item.version=(item.version||0)+1;return item;
}
