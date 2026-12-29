const wave='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 10v4m4-9v14m5-17v20m5-15v10m4-7v4"/></svg>';

export function mediaKind(file){
 if(/^audio\//i.test(file.mimeType)||/\.(mp3|wav|m4a|aac|flac|ogg|opus|aiff?|caf|amr)$/i.test(file.filename))return 'audio';
 if(/^video\//i.test(file.mimeType)||/\.(mp4|mov|webm|mkv|avi|m4v|mpeg|mpg|flv|ts)$/i.test(file.filename))return 'video';
}
export function transcribeButton(file,open){
 const button=document.createElement('button');
 button.type='button';button.className='artifact-button media-transcribe';button.dataset.editControl='';
 button.innerHTML=wave+'Transcribe';button.setAttribute('aria-label','Transcribe '+file.filename);
 button.dataset.mediaKey=file.key;
 button.onclick=()=>{if(button.getAttribute('aria-disabled')!=='true')open();};
 return button;
}

export async function transcribeMedia({file,item,api,onSaved,readOnly,jobs}){
 const dialog=document.createElement('dialog');
 dialog.className='media-transcript';dialog.setAttribute('aria-labelledby','media-transcript-heading');
 dialog.innerHTML=`<header><span>${wave}</span><div><h2 id="media-transcript-heading">Transcribe ${mediaKind(file)}</h2><p data-name></p></div></header>
 <fieldset><legend>Spoken language</legend><div>
 <label><input type="radio" name="speech" value="zh">Mandarin <small lang="zh">普通话</small></label>
 <label><input type="radio" name="speech" value="en">English</label></div></fieldset>
 <section><div>Estimated cost <strong data-price>—</strong></div><p data-duration>Checking audio duration…</p></section>
 <p>Atlas sends only the audio to <span data-provider>the transcription provider</span> and saves the transcript here as a text file. API usage is billed separately. You can leave this page while Atlas transcribes in the background.</p>
 <p role="status"></p><footer><button type="button" data-close>Cancel</button><button type="button" data-start disabled>Transcribe &amp; attach</button></footer>`;
 const $=s=>dialog.querySelector(s),status=$('[role=status]'),start=$('[data-start]'),close=$('[data-close]');
 $('[data-name]').textContent=file.filename;
 let quote,busy=false;
 const language=()=>$('input:checked')?.value;
 function update(){
  if(!quote)return;
  const message=!quote.configured?'Add an OpenAI transcription key in Settings → LLM provider → Source credentials.':quote.attached.includes(language())?'This transcript is already attached.':'';
  status.textContent=message;start.disabled=!!message||!language()||busy;
 }
 dialog.onchange=update;
 dialog.onkeydown=e=>{if(e.key==='Escape')e.stopPropagation();};
 dialog.oncancel=e=>{if(busy)e.preventDefault();};
 close.onclick=()=>dialog.close();
 document.body.append(dialog);
 const done=new Promise(resolve=>dialog.onclose=()=>{dialog.remove();resolve();});
 dialog.showModal();
 api.mediaTranscript(item.id,file.key).then(result=>{
  quote=result;
  $('[data-provider]').textContent=result.label;
  const amount=result.seconds*result.rate/60;
  $('[data-price]').textContent=amount<0.01?'Under $0.01':'$'+amount.toFixed(2);
  const time=[Math.floor(result.seconds/3600),Math.floor(result.seconds/60)%60,result.seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  $('[data-duration]').textContent=time+' audio · $'+result.rate+' per minute · USD';
  update();
 }).catch(error=>{$('[data-duration]').textContent='Estimate unavailable';status.textContent=error.message;});
 start.onclick=async()=>{
  if(!quote||busy||start.disabled||readOnly())return;
  busy=true;start.disabled=close.disabled=$('fieldset').disabled=true;
  status.textContent='Starting background transcription…';
  let saved;
  try{
   const result=await api.mediaTranscript(item.id,file.key,{confirmed:true,background:!!jobs,language:language(),seconds:quote.seconds,rate:quote.rate,label:quote.label});
   if(result.job){dialog.close();jobs.track(result.job);return;}
   saved=result.artifact;
  }catch(error){
   void jobs?.check();
   busy=false;close.disabled=false;close.textContent='Close';
   status.textContent=error.message+' Check the attachments before retrying. Processed audio may have been billed.';
   return;
  }
  try{await onSaved(saved);dialog.close();}
  catch{busy=false;close.disabled=false;close.textContent='Close';status.textContent='Transcript saved. Reopen the artifact to see it.';}
 };
 return done;
}
