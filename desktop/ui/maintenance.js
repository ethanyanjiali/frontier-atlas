// Only poll while this tab is visible and the owning graph has an active run.
export function mountMaintenance(api,$,{timeout=6000}={}){
 const scope=$('summary-scope'),start=$('summary-start'),stop=$('summary-stop'),refresh=$('summary-refresh');
 const progress=$('summary-progress'),estimate=$('summary-estimate'),status=$('summary-status');
 let revision,timer,serial=0;
 async function update(action='status'){
  clearTimeout(timer);
  const request=++serial;
  start.disabled=true;
  if(action==='start')status.textContent='Checking the selected artifacts…';
  const checking=action==='status'&&progress.hidden;
  refresh.disabled=scope.disabled=!checking;
  if(checking){
   estimate.textContent='Counting artifacts in this graph…';
   status.textContent='';
  }
  let deadline;
  if(action==='stop')stop.disabled=true;
  try{
   const data=await Promise.race([
    api.summaryMaintenance({action,scope:scope.value,revision}),
    new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error(action==='status'?'Atlas is still waiting for the graph. Retry the count or choose another scope.':'The request has not been confirmed. Refresh the count to check progress.')),timeout);})
   ]);
   if(serial!==request)return;
   const {job,preview,provider,graph,writable}=data;
   const running=!!job?.running;
   const info=running?job:preview;
   const label=$('provider').querySelector('option[value="'+CSS.escape(provider)+'"]')?.textContent||provider;
   $('maintenance-graph').textContent=graph+' · Saved provider · '+label;
   if(running)scope.value=job.scope;
   revision=preview?.revision;
   scope.disabled=running;
   start.hidden=refresh.hidden=running;
   start.disabled=!writable||!preview?.total;
   stop.hidden=progress.hidden=!running;
   stop.disabled=!!job?.stopping;
   estimate.textContent=info.total+' '+(info.total===1?'artifact':'artifacts')+(running?' in this run':' missing short summaries')+
    ' · '+info.batches+' '+(info.batches===1?'batch':'batches');
   if(running){
    progress.max=job.total;progress.value=job.processed;
    status.textContent=job.stopping?'Finishing the current batch…':job.processed+' of '+job.total+' checked · '+job.saved+' saved';
    timer=setTimeout(()=>update(),1500);
   }else{
    status.textContent=!writable?'This graph is read-only.':job?.scope===scope.value?
     (job.failed?'Provider or save failed. Check your settings and retry.':job.processed<job.total?'Stopped.':'Finished.')+
     ' Saved '+job.saved+' of '+job.total+'.'+(job.saved<job.total?' Refresh and run again to fill remaining gaps.':''):
     !info.total?'No eligible artifacts need an update.':'';
   }
  }catch(error){
   if(serial!==request)return;
   status.textContent=String(error?.message||'Could not reach Atlas.').replace(/^Error invoking remote method '[^']+': Error: /,'');
   estimate.textContent='Refresh to check the latest count.';
   scope.disabled=false;refresh.hidden=false;stop.hidden=progress.hidden=true;
  }finally{clearTimeout(deadline);if(serial===request)refresh.disabled=false;}
 }
 scope.onchange=refresh.onclick=()=>update();
 start.onclick=()=>update('start');
 stop.onclick=()=>update('stop');
 return {visible(show){clearTimeout(timer);serial++;if(show)void update();}};
}
