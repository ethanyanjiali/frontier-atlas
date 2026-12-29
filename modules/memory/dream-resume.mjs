import {legacyPages} from './extraction.mjs';
import {hash} from './claims.mjs';
import {batchInfo} from './flow.mjs';

// A resume reopens the tracked batch. The caller still supplies a fresh run
// key, normal grants and an optimistic ledger version. Only the latest
// failed or shutdown-interrupted tracked Dream is eligible. Explicit Stop discards its drafts.
export function resumable(data,work,local){
 const last=data?.runs?.[0],flow=last?.flow;
 if(!work||last?.mode!=='dream'||!(last.status==='failed'||last.status==='canceled'&&last.interrupted)||!flow?.staged||
    ['rerun','once'].includes(flow.trigger)||flow.replays||data.pending||data.stage)return;
 // An explicit handoff may carry a verified extraction. Provider replies,
 // research and classification caches remain scoped to their original grant.
 if(last.provider&&last.provider!==local.schedule?.provider&&
    !(local.resume?.id===last.id&&local.resume.extraction&&flow.extraction?.receipt))return;
 if(local.resume?.id===last.id){
  if(local.resume.version===data.version&&hash(local.schedule.from)===local.resume.from)return last;
  return;
 }
 // Older runs didn't keep a batch digest. Only use independently validated
 // saved-pair work. The chat, research and every decision must run again.
 if(!flow.saved?.stamp||!work.batches[0])return;
 const same=rows=>{
  const info=batchInfo(rows);
  return ['first','last','messages','characters'].every(k=>info[k]===flow[k]);
 };
 // Pre-receipt history may cover the first page of today's full range.
 // Only the saved-memory comparisons can carry over to a larger range.
 if(same(work.batches[0])||same(legacyPages(work.batches[0])[0]))return last;
}

// Never serialize a source, a model response or an instruction to the
// checkpoint. In-process replies get reused only for the identical request
// and are parsed, cited and validated again in the normal execution path.
export function resumeGeneration(generation,job){
 const run=job.metrics;
 const memo=job.responses;
 return {async generateText(request){
  const {signal,...payload}=request;
  signal.throwIfAborted();
  const key=hash(payload);
  const cached=memo.get(key);
  if(cached){
   run.calls--;run.characters-=request.input.length;
   run.flow.reusedCalls=(run.flow.reusedCalls||0)+1;
   return cached;
  }
  const response=await generation.generateText(request);
  signal.throwIfAborted();
  const accept=()=>{
   if(typeof response.text!=='string'||response.text.length>128000||memo.size>=512)return;
   memo.set(key,{text:response.text,provider:response.provider,model:response.model});
  };
  return {...response,accept};
 }};
}
