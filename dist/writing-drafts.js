// One editor per key in this window. Other windows use server revision checks.
const pending=new Map();
const active=new Set();
async function request(key,input){
 const body=input&&JSON.stringify(input);
 const response=await fetch('/api/writing-drafts/'+key,body?
  {method:'PUT',headers:{'Content-Type':'application/json'},body,keepalive:new Blob([body]).size<60000}:
  {cache:'no-store'});
 if(!response.ok)throw Error(response.status===409?'Draft changed in another window. Copy your text before reopening.':'Draft not saved. Keep this window open and try again.');
 return response.json();
}
export async function openDraft(key,notify){
 await pending.get(key);
 let record;
 try{record=await request(key);}catch{record=null;}
 let saved=record?.value??null,desired=saved,timer,started=0,writing=null,read=null,disposed=false;
 const report=text=>{if(!disposed)notify(text);};
 function change(snapshot){
  if(disposed)return;
  read=snapshot;
  active.add(flush);
  clearTimeout(timer);
  const now=Date.now();
  if(!started)started=now;
  // Capture the first input immediately. Coalesce typing, even on long edits.
  if(!saved&&!writing)void flush();
  else timer=setTimeout(flush,Math.min(900,Math.max(0,4000-(now-started))));
 }
 function flush(){
  clearTimeout(timer);started=0;
  if(read){desired=read();read=null;}
  if(writing)return writing;
  if(JSON.stringify(saved)===JSON.stringify(desired)){active.delete(flush);return Promise.resolve(true);}
  if(!record){report('Draft unavailable. Save your work before leaving.');return Promise.resolve(false);}
  report('Saving draft…');
  writing=(async()=>{
   try{
    while(JSON.stringify(saved)!==JSON.stringify(desired)){
     const value=desired;
     const result=await request(key,{value,revision:record.revision,graphId:record.graphId});
     record.revision=result.revision;saved=value;
    }
    if(!read){active.delete(flush);report(saved?'Draft saved':'');}
    return true;
   }catch(error){report(error.message);return false;}
   finally{writing=null;pending.delete(key);}
  })();
  pending.set(key,writing);
  return writing;
 }
 async function close(clear=false){
  if(clear){read=null;desired=null;}
  const ok=await flush();
  if(ok){disposed=true;active.delete(flush);}
  return ok;
 }
 function detach(){
  disposed=true;clearTimeout(timer);active.delete(flush);read=null;
 }
 return {value:saved,available:!!record,change,flush,close,detach};
}
function flushAll(){for(const save of active)void save();}
if(typeof window!=='undefined'){
 window.addEventListener('blur',flushAll);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)flushAll();});
 window.addEventListener('pagehide',flushAll);
 window.addEventListener('beforeunload',event=>{
  flushAll();
  if(active.size){event.preventDefault();event.returnValue='';}
 });
}
