const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function summaryPending(item){return !!item.processing?.length||item.pdf?.status==='pending'||item.summaryGeneration?.status==='pending'||item.titleGeneration?.status==='pending';}
export function summaryLabel(item){
  const info=item.summaryGeneration;
  if(item.source?.captureMethod==='x-oembed')return 'X embed preview · partial source';
  if(info?.basis==='article-preview')return 'X article preview · full article unavailable';
  if(info?.basis==='article')return 'X article text'+(info.partial?' · partial source':'');
  if(info?.basis==='metadata-only')return 'Description only · transcript unavailable';
  const basis=info?.basis==='transcript'?'Transcript':info?.basis==='image'?'Image':info?.basis==='document'?'Document text':'Source text';
  return basis+(info?.partial?' · partial source':'');
}
const reasons={
  credit_balance_exhausted:'The API account has no available credits. Add credits, then retry.',
  insufficient_quota:'The API account has no available credits. Add credits, then retry.',
  'unsupported-input':'The selected model or CLI cannot process these images. Choose a vision model or update the CLI, then retry.',
  'model-unavailable':'Check the selected model in Settings and retry.',
  'provider-authentication':'Check the selected provider’s sign-in or API key, then retry.',
  'subscription-limit':'Subscription usage is limited. Retry after the allowance resets.',
  'codex-unavailable':'Codex is unavailable on this computer.',
  'not-configured':'Set up your selected provider in Settings → LLM provider, then retry.',
  'transcript-unavailable':'No transcript or description was available. The video title and metadata are saved.',
  'raw-media-deferred':'Use Transcribe to attach text before generating a summary.',
  'pdf-too-large':'This PDF is saved, but exceeds the current 256 MB text-extraction limit.',
  'no-readable-text':'No readable text was found. For a scan, attach a searchable PDF or paste the text.',
  'unsupported-format':'Atlas saved the original file but cannot extract text from this format.',
  'pdf-unreadable':'The original PDF is saved, but its text could not be extracted.',
  'pdf-timeout':'The original PDF is saved. Text extraction took too long.',
  'image-too-large':'The image is saved, but exceeds the current 32 MB analysis limit.',
  'image-reading-failed':'The selected model could not read the saved images. Your source and previous summary are kept; retry with a model that supports images.'
};
export function summaryView(item){
  const info=item.summaryGeneration;
  let html='';
  if(item.processing?.length)html+=`<p class="artifact-working" role="status"><span class="artifact-spinner" aria-hidden="true"></span>${escape(item.processing.map(task=>({summary:'Generating summary',date:'Estimating date',topics:'Finding topics'}[task]||task)).join(' · '))}</p>`;
  if(item.source?.calibre&&!item.summary&&!info){
    const description=item.source.calibre.description;
    return html+(description?'<h4>Calibre description</h4><p>'+escape(description)+'</p>':'');
  }
  html+='<h4>Summary</h4>';
  if(item.summary)html+=`<span class="artifact-summary-basis">${escape(summaryLabel(item))}</span><p>${escape(item.summary)}</p>`;
  if(info?.status==='pending')return html+'<p class="artifact-help">Generating from the saved content…</p>';
  if(info?.status==='error')html+=`<p class="artifact-help">${escape(reasons[info.reason]||'Summary generation failed. Your original source is saved; you can retry.')}</p>`;
  if(info?.status==='unavailable'||info?.status==='deferred')html+=`<p class="artifact-help">${escape(info.reason==='pdf-too-large'&&item.size<=256*1024*1024?'Previous extraction was blocked by an older PDF size limit. Retry summary to process the saved PDF.':reasons[info.reason]||'A content summary is unavailable for this saved source.')}</p>`;
  html+=`<button class="artifact-button" type="button" data-edit-control data-analyze="${escape(item.id)}">${['error','unavailable','deferred'].includes(info?.status)?'Retry summary':item.summary?'Regenerate summary':'Generate summary'}</button>`;
  return html;
}
