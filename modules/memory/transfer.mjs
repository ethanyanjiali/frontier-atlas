import {join} from 'node:path';
import {Ledger} from './store.mjs';

// Only the same installation, library and project can retain a schedule.
// The shared graph preferences and derived vector cache stay graph-local.
export async function planMemoryMove(from,to,id,config,tx){
 const result={claims:0,revisions:0,scheduled:false};
 for(const local of [false,true]){
  const ledger=paths=>new Ledger({graphId:paths.graphId,canWrite:async()=>false,directory:local?
   join(config,'dreaming',paths.libraryId,paths.graphId):join(paths.graphRoot,'Memory')});
  const src=ledger(from),dst=ledger(to);
  const data=await src.read(id);
  if((await dst.read(id)).version)throw Error('Destination already has memory for this project.');
  if(!data.version)continue;
  if(data.stage||data.pending||data.schedule?.inFlight||data.lifecycle?.status==='running')throw Error('Finish the paused memory work before moving this project.');
  if(local){
   result.scheduled=!!data.schedule&&data.schedule.mode!=='manual';
   delete data.lastHints;
   delete data.checkpoint;
   delete data.resume;
  }else{
   result.claims=data.revisions.at(-1)?.claims.length||0;
   result.revisions=data.revisions.length;
  }
  tx.set(dst.path(id),{...data,graphId:to.graphId});
  tx.set(dst.path(id)+'.initialized',Buffer.alloc(0));
  tx.retire(src.path(id),null);
  tx.retire(src.path(id)+'.initialized',null);
 }
 return result;
}
