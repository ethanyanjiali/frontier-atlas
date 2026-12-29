// Only summary prompts use excerpts. Keep the stored transcript and reader offsets intact.
const gap='\n[… omitted from summary input …]\n';
function excerpt(text,limit){
 if(text.length<=limit)return text;
 const count=Math.min(5,Math.max(2,Math.floor(limit/1000)));
 const width=Math.floor((limit-gap.length*(count-1))/count);
 if(width<1)return text.slice(0,limit);
 return Array.from({length:count},(_,i)=>{
  const at=Math.round(i*(text.length-width)/(count-1));
  return text.slice(at,at+width);
 }).join(gap);
}

// Keep a small amount of context per document, then give transcripts first use
// of the remaining budget. Short sources return their unused share to the rest.
export function transcriptContext(parts,limit){
 const rows=parts.map(({file,content},i)=>{
  const transcript=!!file.transcriptOf&&!!content.text;
  const header=(i?'Attachment: ':'Original: ')+file.filename+'\n';
  const text=content.text||(content.reason==='raw-media-deferred'?'[Recording saved. Audio is not sent to the summary model.]':'[No text extracted]');
  return {header,text,transcript,used:0};
 });
 let free=limit-rows.reduce((n,row)=>n+row.header.length,2*(rows.length-1));
 function allocate(items,cap=Infinity){
  items.sort((a,b)=>(a.text.length-a.used)-(b.text.length-b.used));
  for(const [index,row] of items.entries()){
   const n=Math.min(row.text.length-row.used,cap,Math.max(0,Math.floor(free/(items.length-index))));
   row.used+=n;free-=n;
  }
 }
 allocate([...rows],512);
 allocate(rows.filter(r=>r.transcript));
 allocate(rows.filter(r=>!r.transcript));
 let inputTruncated=false,transcriptChars=0,includedTranscriptChars=0;
 const text=rows.map(row=>{
  const shortened=row.used<row.text.length;
  inputTruncated||=shortened;
  if(!row.transcript)return row.header+row.text.slice(0,row.used);
  const sample=excerpt(row.text,row.used);
  transcriptChars+=row.text.length;
  includedTranscriptChars+=sample.replaceAll(gap,'').length;
  return row.header+sample;
 }).join('\n\n');
 return {text,inputTruncated,transcriptChars,includedTranscriptChars};
}
