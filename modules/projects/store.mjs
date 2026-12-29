import {validateClosure} from './closure.mjs';
import {projectStatus,projectView,currentFormat,projectFormat} from './state.mjs';
import {mkdir,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';
export const statuses=['planned','active','paused','completed','abandoned'];
export const clients=['codex','claude-code','grok','antigravity','other'];
function validateProgressState(p,sessions){
 if(p.contextRevoked!==undefined&&typeof p.contextRevoked!=='boolean')throw Error('Invalid project context access state.');
 if(p.autoProgress!==undefined&&typeof p.autoProgress!=='boolean')throw Error('Invalid automatic progress setting.');
 if(p.startedAt!==undefined&&!Number.isFinite(Date.parse(p.startedAt)))throw Error('Invalid project start time.');
 if(p.currentState!==undefined){const s=p.currentState;if(!s||!sessions.has(s.sessionId)||!Number.isFinite(Date.parse(s.checkedAt)))throw Error('Invalid project summary.');text(s.summary,2000);text(s.blockers,2000);text(s.nextStep,2000);}
 if(p.activityBaseline!==undefined){const a=p.activityBaseline;if(!a||!sessions.has(a.sessionId)||!Number.isSafeInteger(a.bytes)||a.bytes<0||!Number.isFinite(a.modifiedAt)||typeof a.identity!=='string'||a.identity.length>160)throw Error('Invalid session activity baseline.');}
}
export function text(v,max=4000){if(typeof v!=='string'||v.length>max)throw new HttpError('Invalid or oversized text.');return v.trim();}
export function scope(value){if(!Array.isArray(value)||value.length>300)throw new HttpError('Choose up to 300 sources.');const seen=new Set();return value.map(s=>{if(!s||!['node','artifact'].includes(s.type)||typeof s.id!=='string'||!/^[\w-]{1,160}$/.test(s.id)||s.descendants!==undefined&&typeof s.descendants!=='boolean')throw new HttpError('Invalid context selection.');const key=s.type+':'+s.id;if(seen.has(key))throw new HttpError('Duplicate context selection.');seen.add(key);return {type:s.type,id:s.id,...(s.type==='node'?{descendants:!!s.descendants}:{})};});}
export function session(value){
 if(value.surface!==undefined&&(!['codex','antigravity'].includes(value.client)||!['desktop','terminal'].includes(value.surface)))throw new HttpError('Invalid session surface.');
 if(value.conversationTitle!==undefined)text(value.conversationTitle,200);
 if(!clients.includes(value.client)&&!/^plugin:[-a-z0-9]{2,64}$/.test(value.client||''))throw new HttpError('Choose an agent client.');const reference=text(value.reference||'',2000),url=text(value.url||'',2000),label=text(value.label||value.client,160);if(url){let u;try{u=new URL(url);}catch{throw new HttpError('Enter an https session link.');}if(u.protocol!=='https:'||u.username||u.password)throw new HttpError('Use an https session link without credentials.');}if(value.pinned!==undefined&&(value.client!=='claude-code'||value.pinned!==true))throw new HttpError('Invalid pinned session.');if(value.directory!==undefined&&(typeof value.directory!=='string'||!value.directory.startsWith('/')||value.directory.includes('\0')||value.directory.length>4096))throw new HttpError('Invalid project working folder.');if(value.contextFile!==undefined&&(typeof value.contextFile!=='string'||!value.contextFile.startsWith('/')||value.contextFile.includes('\0')||value.contextFile.length>4096))throw new HttpError('Invalid agent context file.');if(value.launchState!==undefined&&!['prepared','opened'].includes(value.launchState))throw new HttpError('Invalid launch state.');if(value.openedAt!==undefined&&!Number.isFinite(Date.parse(value.openedAt)))throw new HttpError('Invalid agent open time.');return {client:value.client,label,reference,url,...(value.pinned?{pinned:true}:{}),...(value.directory?{directory:value.directory}:{}),...(value.launchState?{launchState:value.launchState}:{}),...(value.openedAt?{openedAt:value.openedAt}:{}),...(value.contextFile?{contextFile:value.contextFile}:{})};}
// Validate the entire file before retiring old session reports. Preserve
// lifecycle evidence even on projects whose only sign of activity was a report.
function retireAgentReports(projects){
 let changed=false;
 for(const p of projects){
  if(![1,currentFormat].includes(projectFormat(p)))continue;
  const report=e=>e.actor==='agent'&&e.kind!=='closure';
  const first=p.progress.find(report);
  if(!first)continue;
  p.startedAt??=first.at;
  p.progress=p.progress.filter(e=>!report(e));
  changed=true;
 }
 return changed;
}
export class ProjectStore{
 constructor(directory){this.file=join(directory,'projects.json');this.directory=directory;this.queue=Promise.resolve();}
 async init({create=true,canWrite}={}){if(create)await mkdir(this.directory,{recursive:true});try{this.data=JSON.parse(await readFile(this.file,'utf8'));if(this.data.schema!==1||!Array.isArray(this.data.projects))throw Error('Invalid Projects store.');const ids=new Set();for(const p of this.data.projects){if(!p||typeof p.id!=='string'||!/^([0-9a-f-]{36})$/.test(p.id)||ids.has(p.id)||!statuses.includes(p.status)||(p.pausedAt!==undefined&&(typeof p.pausedAt!=='string'||!Number.isFinite(Date.parse(p.pausedAt))))||!Number.isSafeInteger(p.version)||p.version<1||!Array.isArray(p.sessions)||!Array.isArray(p.progress)||!Number.isFinite(Date.parse(p.createdAt))||!Number.isFinite(Date.parse(p.updatedAt)))throw Error('Invalid Projects record.');ids.add(p.id);text(p.name,160);text(p.objective,12000);scope(p.scope);scope(p.excluded);const sessions=new Set();for(const value of p.sessions){session(value);if(typeof value.id!=='string'||sessions.has(value.id))throw Error('Invalid project session.');sessions.add(value.id);}if(p.currentSessionId&&!sessions.has(p.currentSessionId))throw Error('Invalid current project session.');for(const entry of p.progress){validateClosure(entry);text(entry.text,12000);if(!Number.isFinite(Date.parse(entry.at))||entry.sessionId&&!sessions.has(entry.sessionId))throw Error('Invalid project checkpoint.');}validateProgressState(p,sessions);if(p.sharedContext!==null&&(!p.sharedContext||Array.isArray(p.sharedContext)||typeof p.sharedContext!=='object'||Object.values(p.sharedContext).some(v=>typeof v!=='string')))throw Error('Invalid shared context.');}}catch(e){if(e.code!=='ENOENT')throw e;this.data={schema:1,projects:[]};}
  // Read-only views and transfer previews omit retired records in memory.
  // Only the graph owner may persist the cleanup, without touching edit
  // versions, timestamps, memory receipts or unread positions.
  if(retireAgentReports(this.data.projects)&&await canWrite?.())await this.change(null,null,()=>{});
  return this;
 }
 async all(){await this.queue;return structuredClone(this.data.projects).map(projectView);}
 async get(id){const p=(await this.all()).find(p=>p.id===id);if(!p)throw new HttpError('Project not found.',404);return p;}
 change(id,version,fn){const task=this.queue.then(async()=>{const data=structuredClone(this.data);const p=id?data.projects.find(p=>p.id===id):null;if(id&&!p)throw new HttpError('Project not found.',404);if(id&&version!==undefined&&version!==p.version)throw new HttpError('Project changed. Reload before saving.',409);if(p){p.formatVersion=projectFormat(p);if(![1,currentFormat].includes(p.formatVersion))throw new HttpError('This project requires a newer version of Atlas.',409);}const result=await fn(p,data);if(p){p.status=projectStatus(p);if(p.status==='active'&&!p.startedAt)p.startedAt=new Date().toISOString();p.version++;p.updatedAt=new Date().toISOString();}const temp=this.file+'.'+randomUUID()+'.tmp';try{await writeFile(temp,JSON.stringify(data),{flag:'wx',mode:0o600});await rename(temp,this.file);}finally{await rm(temp,{force:true});}this.data=data;return structuredClone(result);});this.queue=task.catch(()=>{});return task;}
 create(input,initialize){const name=text(input.name,160);if(!name)throw new HttpError('Give the project a name.');const objective=text(input.objective||'',12000);return this.change(null,null,async(_,data)=>{if(data.projects.length>=1000)throw new HttpError('Project limit reached.',413);const at=new Date().toISOString(),p={id:randomUUID(),name,objective,status:'planned',version:1,formatVersion:currentFormat,scope:[],excluded:[],sessions:[],progress:[],sharedContext:null,createdAt:at,updatedAt:at};if(initialize){await initialize(p,data);p.status=projectStatus(p);if(p.status==='active')p.startedAt=at;}data.projects.push(p);return p;});}
}
