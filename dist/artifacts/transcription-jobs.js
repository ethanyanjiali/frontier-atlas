// The backend owns the recording. Keep only opaque IDs across renderer reloads.
const active=job=>job.status==='transcribing'||job.status==='saving';
const storageKey='atlas:active-transcriptions';
export function transcriptionJobs(api,onSaved){
 const jobs=new Map(),rows=new Map();
 let timer,checking=false,failures=0;
 const restored=new Set();
 try{for(const id of JSON.parse(sessionStorage.getItem(storageKey)||'[]'))restored.add(id);}catch{}
 const panel=document.createElement('aside');
 panel.className='transcription-jobs';panel.popover='manual';
 panel.setAttribute('aria-label','Transcriptions');
 // Modal dialogs make their siblings inert. Move the notification with the active surface.
 function place(){
  if(!jobs.size)return;
  const host=document.activeElement?.closest('dialog:modal')||[...document.querySelectorAll('dialog:modal')].at(-1)||document.body;
  if(panel.parentElement!==host)host.append(panel);
  if(!panel.matches(':popover-open'))panel.showPopover();
 }
 const observer=new MutationObserver(changes=>{
  if(changes.some(change=>change.target.tagName==='DIALOG'))place();
 });
 function dismiss(id){
  rows.get(id)?.remove();rows.delete(id);jobs.delete(id);
  if(!jobs.size){observer.disconnect();panel.remove();}
 }
 function paint(job){
  const {id,status,filename,completed,total}=job;
  let row=rows.get(id);
  if(!row){
   row=document.createElement('section');
   row.innerHTML='<div><strong role="status"></strong><button type="button"></button></div><p></p><div class="transcription-track" role="progressbar" aria-label="Audio parts transcribed"><span></span><i></i></div><small></small>';
   panel.append(row);rows.set(id,row);
  }
  const working=active(job),button=row.querySelector('button'),track=row.querySelector('.transcription-track');
  row.dataset.state=status;
  row.querySelector('strong').textContent=status==='completed'?'Transcript attached':status==='failed'?'Transcription stopped':status==='unknown'?'Check attachments':status==='saving'?'Saving transcript…':'Transcribing · Part '+Math.min(completed+1,total)+' of '+total;
  row.querySelector('p').textContent=filename;
  row.querySelector('p').title=filename;
  row.querySelector('small').textContent=working?'Keep Atlas running. You can work elsewhere.':status==='completed'?(job.language==='zh'?'Mandarin':'English')+' transcript saved with the recording.':job.error+' Check attachments before retrying. Processed audio may have been billed.';
  track.hidden=!working;
  track.setAttribute('aria-valuemax',total);
  track.setAttribute('aria-valuenow',completed);
  track.style.setProperty('--done',100*completed/total+'%');
  track.style.setProperty('--part',100/total+'%');
  if(!working)row.classList.remove('compact');
  function label(){
   const collapsed=row.classList.contains('compact');
   const title=working?(collapsed?'Show progress':'Minimize progress'):'Dismiss';
   button.title=title;button.setAttribute('aria-label',title+' for '+filename);
   button.textContent=working?(collapsed?'+':'−'):'×';
  }
  label();
  button.onclick=()=>{if(working){row.classList.toggle('compact');label();}else dismiss(id);};
  if(jobs.size===1)observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
  place();
 }
 function syncButton(button){
  const busy=[...jobs.values()].some(j=>active(j)&&j.key===button.dataset.mediaKey);
  button.setAttribute('aria-disabled',String(busy));
  button.lastChild.textContent=busy?'Transcribing…':'Transcribe';
 }
 function update(job){
  const old=jobs.get(job.id);
  if(old&&old.completed===job.completed&&old.status===job.status&&!old.offline)return;
  jobs.set(job.id,job);
  paint(job);
  document.querySelectorAll('.media-transcribe[data-media-key]').forEach(syncButton);
  if(job.status==='completed')void onSaved(job.artifactId);
 }
 function schedule(){
  clearTimeout(timer);
  const ids=[...jobs.values()].filter(active).map(j=>j.id);
  try{
   if(ids.length||restored.size)sessionStorage.setItem(storageKey,JSON.stringify([...restored,...ids]));
   else sessionStorage.removeItem(storageKey);
  }catch{}
  if(ids.length||restored.size)timer=setTimeout(check,Math.min(30000,2000*2**failures));
 }
 async function check(){
  if(checking)return;
  checking=true;
  const pending=[...jobs.values()].filter(active);
  try{
   const latest=await api.transcriptionJobs();
   failures=0;
   for(const job of latest)if(active(job)||jobs.has(job.id)||restored.has(job.id))update(job);
   for(const job of pending)if(!latest.some(j=>j.id===job.id))update({...job,status:'unknown',error:'Job status unavailable.'});
   restored.clear();
  }catch{
   failures++;
   if(failures>=5)restored.clear();
   for(const job of pending){
    if(failures>=5){update({...job,status:'unknown',error:'Job status unavailable.'});continue;}
    job.offline=true;
    rows.get(job.id).querySelector('small').textContent='Reconnecting to Atlas… Keep the app running.';
   }
  }finally{checking=false;schedule();}
 }
 if(api.transcriptionJobs)void check();
 return {syncButton,track(job){update(job);schedule();},check};
}
