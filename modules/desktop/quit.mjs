// Coalesce quit requests, including a requested wait for active work.
export function createQuitCoordinator({isBusy,onBusy,stop,quit,onError,relaunch=()=>{},prepareInstall=()=>{},wait=()=>new Promise(resolve=>setTimeout(resolve,500)),canInterrupt=()=>true}){
 let pending=null;
 return ({restart=false,install=false}={})=>{if(pending)return pending;pending=Promise.resolve().then(async()=>{try{
 let interrupt=false;
 if(await isBusy()){
  const choice=await onBusy({restart,install,canInterrupt:await canInterrupt()});
  if(choice==='wait'){while(await isBusy())await wait();}
  else if(choice==='stop'&&await canInterrupt())interrupt=true;
  else return false;
 }
 if(install)await prepareInstall();await stop({interrupt});if(restart&&!install)await relaunch();quit({install});return true;
 }catch(error){await onError(error);return false;}}).finally(()=>{pending=null;});return pending;};
}

const stages={extract:'Extraction',search:'Similarity search',peers:'Similarity search',lookup:'Workspace research',
 current:'Current state',check:'Corroboration',retire:'Forgetting',merge:'Consolidating new claims',
 resolve:'Reconciling new claims','existing.assess':'Reviewing existing memories',existing:'Consolidating existing memories',
 saved:'Reconciling existing memories',result:'Preparing results',agent:'Project agent'};
const clean=value=>String(value||'').replace(/[\s\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/gu,' ').trim().slice(0,100);
export function quitDetail(rows,canInterrupt){
 const lines=rows.slice(0,8).map(({graph,label,subject,running,steps,provider,stopping})=>{
  const phases=[...new Set((running||[]).map(id=>stages[id]).filter(Boolean))];
  const detail=stopping?'Stopping':(phases.length?phases:steps||[]).slice(0,3).map(clean).join(', ');
  return '• '+[graph,subject,label,detail,provider].map(clean).filter(Boolean).join(' · ');
 });
 if(rows.length>8)lines.push('And '+(rows.length-8)+' more tasks');
 if(!lines.length)lines.push('Atlas is finishing background work.');
 const warning=canInterrupt?'Stopping interrupts unfinished work. Saved results are kept.':
  'Atlas can close automatically when this work finishes.';
 const dream=canInterrupt&&rows.some(row=>row.label==='Dream')?
  ' A stopped Dream keeps unread messages. Running it again may use more model quota.':'';
 return lines.join('\n')+'\n\n'+warning+dream;
}

export function dreamQuestion(graph,info){
 const label=info.action==='resume'?'Resume':info.action==='restart'?'Start again':null;
 const detail=[clean(graph)+' · '+clean(info.name),new Date(info.started).toLocaleString()+' · '+clean(info.provider)];
 if(!info.safe)detail.push('The saved memory changed before Atlas could confirm the outcome. Review Dream Flow before starting again.');
 else if(label)detail.push((info.action==='resume'?'Atlas will reuse matching saved work.':'This starts a new run and may repeat earlier work.')+' Model calls can use more quota.');
 else detail.push('Open Dream Flow to check the conversation, provider and project status.');
 detail.push('Dismiss clears this reminder and keeps your unread messages.');
 return {type:'warning',message:info.status==='failed'?'Dream failed':'Dream stopped before finishing',
  detail:detail.join('\n\n'),buttons:['Decide later','Dismiss',...(label?[label]:[])],defaultId:0,cancelId:0};
}
