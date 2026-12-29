import {readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {schedulePollMs,slot,timed} from './triggers.mjs';
import {Ledger} from './store.mjs';

// Discover only opt-ins on this installation. The existing scheduler owns
// readiness, calendar slots, provider validation and run exclusivity.
export async function hasScheduledDream(directory,graphId,now){
 const ledger=new Ledger({directory,graphId,canWrite:async()=>false});
 let files;
 try{files=await readdir(directory);}catch(e){if(e.code==='ENOENT')return false;throw e;}
 let unreadable;
 for(const name of files){
  if(!/^[a-f0-9-]{36}\.json$/.test(name))continue;
  const {schedule}=await ledger.read(name.slice(0,-5)).catch(error=>{unreadable=error;return {};});
  if(!schedule)continue;
  if(!schedule.flow||schedule.mode==='automatic')return true;
  if(!timed(schedule.mode))continue;
  // Allow one desktop poll plus the graph scheduler's first scan. Opening
  // the backend early never advances the slot or authorizes a run.
  if(now===undefined||!Number.isFinite(schedule.afterSlot))return true;
  if(slot(schedule,now)<=now+2*schedulePollMs)return true;
 }
 if(unreadable)throw unreadable;
 return false;
}

export async function startScheduledGraphs(config,catalog,open,skip=()=>false,now=Date.now()){
 const results=await Promise.allSettled(catalog.graphs.map(async({id})=>{
  if(skip(id))return;
  const directory=join(config,'dreaming',catalog.libraryId,id);
  if(await hasScheduledDream(directory,id,now)&&!skip(id))await open(id);
 }));
 return results.filter(r=>r.status==='rejected').length;
}

// Construct a reviewable plan while the old provider is still active.
// Apply only the reviewed versions after graph backends release their jobs.
export async function scheduleSwitch(config,catalog,provider,model){
 const defaults=new Ledger({directory:join(config,'dream-defaults'),graphId:'defaults',canWrite:async()=>true});
 const defaultsId='00000000-0000-0000-0000-000000000001';
 const shared=await defaults.read(defaultsId);
 const targets=[];
 for(const graph of catalog.graphs){
  const directory=join(config,'dreaming',catalog.libraryId,graph.id);
  const ledger=new Ledger({directory,graphId:graph.id,canWrite:async()=>true});
  const files=await readdir(directory).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  for(const file of files){
   if(!/^[a-f0-9-]{36}\.json$/.test(file))continue;
   const id=file.slice(0,-5);
   const {schedule,version}=await ledger.read(id);
   if(!schedule?.flow||!['automatic','scheduled','delayed'].includes(schedule.mode)||schedule.provider===provider||schedule.inFlight)continue;
   targets.push({ledger,id,version,name:graph.name,from:schedule.provider});
  }
 }
 const changeDefaults=targets.length>0&&shared.settings&&shared.settings.provider!==provider;
 const adapt=value=>({...value,provider,model:model||null,effort:undefined});
 return {count:targets.length,graphs:[...new Set(targets.map(t=>t.name))],changeDefaults:!!changeDefaults,
  async apply(){
   for(const {ledger,id,version} of targets){
    if((await ledger.read(id)).version!==version)throw Error('A schedule changed. Review it before switching.');
   }
   if(changeDefaults)await defaults.change(defaultsId,shared.version,d=>{d.settings=adapt(d.settings);});
   for(const {ledger,id,version,from} of targets){
    await ledger.change(id,version,d=>{
     d.schedule=adapt(d.schedule);
     if(d.files?.provider===from&&!d.files.disabled)d.files.provider=provider;
     delete d.lastHints;delete d.checkpoint;
     // Only a complete derived extraction can travel with the unread range.
     if(!d.resume?.extraction)delete d.resume;
    });
   }
  }};
}

// Read only machine-local markers. Never open another writer or load shared
// project histories just to find out which graphs need an acknowledgement.
export async function pendingDreams(config,catalog,before){
 const pending=[];
 for(const graph of catalog.graphs){
  const directory=join(config,'dreaming',catalog.libraryId,graph.id);
  const ledger=new Ledger({directory,graphId:graph.id,canWrite:async()=>false});
  const names=await readdir(directory).catch(()=>[]);
  for(const name of names){
   if(!/^[a-f0-9-]{36}\.json$/.test(name))continue;
   const id=name.slice(0,-5);
   const local=await ledger.read(id).catch(()=>null);
   const marker=local?.dreamNotice;
   if(marker?.id&&marker.started<before)pending.push({graph:graph.id,id,notice:marker.id});
   else if(!marker&&local?.resume?.id&&local.resume.id!==local.dismissedDream)
    pending.push({graph:graph.id,id,notice:local.resume.id});
  }
 }
 return pending;
}
