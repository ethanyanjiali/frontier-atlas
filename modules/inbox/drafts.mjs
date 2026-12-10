// Inbox owns unpublished captures. Saved artifacts are created only by explicit Keep.
export function inboxDrafts({drafts,saved}){
 const locked=new Set();
 return {
  isLocked:id=>locked.has(id),
  ingest:async input=>{const existing=await saved.findByUrl(input.url);if(existing)throw Object.assign(Error('This source is already saved.'),{duplicateArtifactId:existing.id});return drafts.url({url:input.url,autoTitle:true,autoSummary:true,nodeIds:[]},{intakeId:input.intakeId,stageInbox:true});},
  get:id=>drafts.get(id),
  async keep(id){
   locked.add(id);try{
   if(!drafts.has(id))return saved.get(id); // completed publication retry
   const result=await saved.copyFrom(drafts,id,item=>{delete item.deletedAt;item.inboxState='kept';item.keptAt=new Date().toISOString();return item;});
   await drafts.purge(id);return result;
   }finally{locked.delete(id);}
  },
  discard:id=>drafts.purge(id),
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
