import {Readable} from 'node:stream';
// Inbox owns unpublished captures. Saved artifacts are created only by explicit Keep.
export function inboxDrafts({drafts,saved,beforeMove=()=>{}}){
 const locked=new Set();
 return {
  isLocked:id=>locked.has(id),
  ingest:async input=>{const existing=await saved.findByUrl(input.url);if(existing)throw Object.assign(Error('This source is already saved.'),{duplicateArtifactId:existing.id});return drafts.url({url:input.url,autoTitle:true,autoSummary:true,nodeIds:[]},{intakeId:input.intakeId,stageInbox:true});},
  async ingestApp(item){
   for(const store of [drafts,saved]){const prior=(await store.all({includeInbox:true})).find(a=>a.source.appIntakeId===item.id);if(prior){if((prior.source.appContentHash||prior.sha256)!==item.contentHash)throw Error('Export key conflicts with saved content.');return prior;}}
   return drafts.put(Readable.from([item.bytes]),{title:item.title||undefined,kind:item.kind,nodeIds:[],autoTitle:!item.title,autoSummary:true},{filename:item.filename,mimeType:item.mimeType,limit:25*1024*1024,stageInbox:true,sourceEventDate:item.eventDate,source:{documentMetadata:item.documentMetadata,exportedAt:item.exportedAt,created_at:item.source.created_at,updated_at:item.source.updated_at,appContentHash:item.contentHash,type:'app',app:item.source.app,kind:item.source.kind,codebases:item.source.codebases,codeviz_url:item.source.codeviz_url,exported_at:item.source.exported_at,questions:item.source.questions,provenance:item.source,appIntakeId:item.id,idempotencyKey:item.idempotencyKey}});
  },
  get:id=>drafts.get(id),
  async keep(id){
   beforeMove(id);locked.add(id);try{
   if(!drafts.has(id))return saved.get(id); // completed publication retry
   const result=await saved.copyFrom(drafts,id,item=>{delete item.deletedAt;item.inboxState='kept';item.keptAt=new Date().toISOString();return item;});
   await drafts.purge(id);return result;
   }finally{locked.delete(id);}
  },
  async discard(id){beforeMove(id);locked.add(id);try{await drafts.purge(id);}finally{locked.delete(id);}},
  async migrate(receipts){
   const accepted=[];
   for(const r of receipts){if(r.status!=='review'||!r.artifactId||!saved.has(r.artifactId))continue;
    const item=await saved.inspect(r.artifactId);
    if(item.inboxState!=='pending'){if(item.inboxState==='kept'&&!item.deletedAt&&!drafts.has(item.id))accepted.push(r.id);continue;}
    await drafts.copyFrom(saved,item.id);await saved.purge(item.id);
   }
   return accepted;
  },
  busy:()=>drafts.isBusy(),settled:()=>drafts.settled()
 };
}
