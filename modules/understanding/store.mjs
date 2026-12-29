import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';
const blank=nodeId=>({nodeId,revisions:[],proposal:null,run:null,conversation:[]});
export class UnderstandingStore{
 constructor(file){this.file=file;this.queue=Promise.resolve();}
 async init(){try{this.data=JSON.parse(await readFile(this.file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;this.data={schema:1,documents:{}};await this.persist(this.data);}
  if(this.data.schema!==1||!this.data.documents||Array.isArray(this.data.documents))throw Error('Invalid understanding store');
  for(const [id,d] of Object.entries(this.data.documents))if(d.nodeId!==id||!Array.isArray(d.revisions)||!Array.isArray(d.conversation))throw Error('Invalid understanding document');
  if(Object.values(this.data.documents).some(d=>d.run?.status==='running'))await this.change(data=>{for(const d of Object.values(data.documents))if(d.run?.status==='running')d.run={...d.run,status:'error',error:'Server restarted. Send instructions to retry; the prior proposal is preserved.'};});return this;
 }
 async persist(data){await mkdir(dirname(this.file),{recursive:true});const temp=this.file+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(data),{mode:0o600});await rename(temp,this.file);}
 change(fn){const p=this.queue.then(async()=>{const next=structuredClone(this.data),result=fn(next);await this.persist(next);this.data=next;return structuredClone(result);});this.queue=p.catch(()=>{});return p;}
 async get(id){await this.queue;return structuredClone(this.data.documents[id]||blank(id));}
 settled(){return this.queue;}
 async hasActiveRun(){
   await this.settled();
   return Object.values(this.data.documents).some(item=>item.run?.status==='running');
 }
 async all(){await this.queue;return structuredClone(Object.values(this.data.documents));}
 update(id,fn){return this.change(data=>{const d=data.documents[id]??=blank(id);fn(d);return d;});}
 start(id,instruction,settings){if(typeof instruction!=='string'||!instruction.trim()||instruction.length>12000)throw new HttpError('Enter instructions up to 12,000 characters.');return this.update(id,d=>{if(d.run?.status==='running')throw new HttpError('A revision is already being prepared.',409);if(settings)d.settings=structuredClone(settings);d.activityAt=new Date().toISOString();d.conversation.push({role:'user',text:instruction,at:new Date().toISOString()});d.run={id:randomUUID(),status:'running',startedAt:d.activityAt,settings:structuredClone(d.settings||{}),baseRevisionId:d.revisions.at(-1)?.id||null};});}
 complete(id,runId,result){return this.update(id,d=>{if(d.run?.id!==runId||d.run.status!=='running')throw new HttpError('Revision run changed.',409);if((d.revisions.at(-1)?.id||null)!==d.run.baseRevisionId)throw new HttpError('Approved revision changed; regenerate.',409);if(typeof result.markdown!=='string'||!result.markdown.trim()||result.markdown.length>60000)throw new HttpError('Invalid proposal document.');
  d.proposal={...result,id:randomUUID(),baseRevisionId:d.run.baseRevisionId,createdAt:new Date().toISOString()};d.run.status='complete';d.activityAt=new Date().toISOString();d.conversation.push({role:'assistant',text:result.summary,at:new Date().toISOString()});});}
 propose(id,{markdown,summary,baseRevisionId,originThreadId,model,provider,effort,evidence=[]}){
  if(typeof markdown!=='string'||!markdown.trim()||markdown.length>60000||typeof summary!=='string'||!summary.trim()||summary.length>600||typeof originThreadId!=='string')throw new HttpError('Invalid Understanding proposal.');
  return this.update(id,d=>{
   if(d.run?.status==='running')throw new HttpError('A legacy revision is still running. Wait for it to finish.',409);
   if(baseRevisionId!==(d.revisions.at(-1)?.id||null))throw new HttpError('Approved Understanding changed. Read it again before proposing.',409);
   d.proposal={id:randomUUID(),markdown,summary,baseRevisionId,originThreadId,model:model||null,provider:provider||null,effort:effort||null,evidence:structuredClone(evidence),createdAt:new Date().toISOString()};
   d.run=null;d.activityAt=d.proposal.createdAt;
  });
 }
 approve(id,proposalId){return this.update(id,d=>{if(d.run?.status==='running')throw new HttpError('Wait for the revision agent.',409);const p=d.proposal;if(!p||p.id!==proposalId||(d.revisions.at(-1)?.id||null)!==p.baseRevisionId)throw new HttpError('Proposal changed. Review the latest changes before approving.',409);d.revisions.push({...p,id:randomUUID(),number:d.revisions.length+1,approvedAt:new Date().toISOString()});d.proposal=null;d.conversation=[];d.run=null;d.activityAt=new Date().toISOString();});}
 discard(id,proposalId){return this.update(id,d=>{if(d.run?.status==='running')throw new HttpError('Wait for the revision agent.',409);if((d.proposal?.id||null)!==(proposalId||null))throw new HttpError('Proposal changed. Reload first.',409);d.proposal=null;d.conversation=[];d.run=null;});}
 restore(id,revisionId){return this.update(id,d=>{if(d.run?.status==='running'||d.proposal)throw new HttpError('Finish or discard the current proposal first.',409);const old=d.revisions.find(r=>r.id===revisionId);if(!old)throw new HttpError('Revision unavailable.',404);d.activityAt=new Date().toISOString();d.proposal={...old,id:randomUUID(),baseRevisionId:d.revisions.at(-1)?.id||null,summary:`Restore revision ${old.number}`,createdAt:new Date().toISOString()};});}
}
