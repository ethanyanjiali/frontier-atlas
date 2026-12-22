import {activeTopics} from './active-topics.js';

// Compare local metadata only. A suggestion never links files automatically.
const normalize=value=>String(value||'').normalize('NFKD').replace(/\p{M}+/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function rankedChoices(entries,hint){
 const title=normalize(hint?.title),file=normalize(hint?.filename),words=new Set(title.split(' '));
 return entries.map(entry=>{
  const label=normalize(entry.title);
  const score=!title||!label?0:label===title?100:(' '+title+' ').includes(' '+label+' ')||(' '+file+' ').includes(' '+label+' ')?80:
   label.split(' ').filter(word=>word.length>2&&words.has(word)).length/words.size;
  return {...entry,score,search:label+' '+normalize(entry.detail)};
 }).sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title));
}
async function request(action,input){
 const response=await fetch('/api/calibre/'+action,input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{});
 const result=await response.json();
 if(!response.ok)throw Error(result.error||'Could not read the library.');
 return result;
}
export function openCalibre({artifact,artifacts,nodes,onLinked}){
 const active=activeTopics(nodes),names=new Map(active.map(n=>[n.id,n.title]));
 const topics=active.map(n=>({id:n.id,label:n.parent?names.get(n.parent)+' › '+n.title:n.title}));
 const dialog=document.createElement('dialog');
 dialog.className='calibre-library';
 dialog.setAttribute('aria-label','Calibre library');
 dialog.innerHTML='<div class="calibre-row"><h2>Calibre library</h2><button data-close>Close</button></div>'+
  '<div data-body><div class="calibre-row"><span data-name></span><button data-retry hidden>Retry</button><button data-choose hidden>Choose library…</button></div>'+
  '<p data-help hidden>Choose the folder containing metadata.db. Atlas reads the catalogue without changing it and downloads iCloud files when needed.</p>'+
  '<p data-target hidden></p><section data-search hidden><div class="calibre-row"><button data-back>Back</button><input type="search"></div>'+
  '<p data-count></p><div class="calibre-results"></div></section>'+
  '<section data-link hidden><div class="calibre-row"><h3></h3><button data-change>Change book</button></div><p data-info></p>'+
  '<button data-artifact-choice></button><button data-topic-choice></button>'+
  '<p>Save available EPUB and PDF files for offline reading. Existing files, topic links and Studies are preserved.</p>'+
  '<div class="calibre-row"><button data-save>Link book</button><button data-show>Show in Calibre</button><a target="_blank" rel="noopener" hidden>Open Study ↗</a></div></section></div>'+
  '<p role="status"></p>';
 const $=s=>dialog.querySelector(s),search=$('input'),results=$('.calibre-results'),status=$('[role=status]'),save=$('[data-save]'),open=$('a');
 let library,current,chosen,topic,mode,choices,limit;
 const pinned=artifact?.source?.calibre;
 if(artifact){$('[data-target]').hidden=false;$('[data-target]').textContent=(pinned?'Linked artifact · ':'Link to · ')+artifact.title;}
 function render(){
  const terms=normalize(search.value).split(' ');
  const matches=choices.filter(c=>terms.every(t=>c.search.includes(t)));
  const page=matches.slice(0,limit);
  $('[data-count]').textContent=matches.length+' '+mode+(matches.length===1?'':'s')+(!search.value&&page[0]?.score?' · Likely matches first':'');
  results.replaceChildren();
  for(const entry of page){
   const button=document.createElement('button'),title=document.createElement('b'),info=document.createElement('span');
   title.textContent=entry.title;info.textContent=entry.detail||'';
   button.append(title,info);button.disabled=!!entry.disabled;
   button.onclick=()=>{
    if(mode==='book'){current=entry.item;chosen=topic=null;}
    if(mode==='artifact'){chosen=entry.item;topic=null;}
    if(mode==='topic')topic=entry.item;
    details();
   };
   results.append(button);
  }
  if(matches.length>limit){
   const more=document.createElement('button');more.textContent='Show more';
   more.onclick=()=>{const top=results.scrollTop;limit+=50;render();results.scrollTop=top;};results.append(more);
  }
  if(!page.length)results.append('No matches. Try a shorter search.');
 }
 function browse(kind){
  mode=kind;limit=50;search.value='';status.textContent='';
  $('[data-back]').hidden=!current;$('[data-search]').hidden=false;$('[data-link]').hidden=true;
  search.placeholder={book:'Search by title or author…',artifact:'Search artifacts by title or filename…',topic:'Search topics…'}[mode];
  search.setAttribute('aria-label',mode==='artifact'?'Find an artifact':'Find a '+mode);
  if(mode==='book')choices=rankedChoices(library.books.map(b=>{
   const elsewhere=!!(artifact&&b.artifactId&&b.artifactId!==artifact.id);
   return {item:b,title:b.title,disabled:elsewhere,detail:[b.author,b.formats.join(' · ')||'No files',elsewhere?'Linked to another artifact':b.artifactId?'Linked':''].filter(Boolean).join(' — ')};
  }),artifact);
  if(mode==='artifact'){
   const linked=new Set(library.books.map(b=>b.artifactId));
   choices=rankedChoices(artifacts.filter(a=>!a.deletedAt&&!a.source?.calibre&&!a.source?.note&&a.inboxState!=='pending'&&!linked.has(a.id))
    .map(a=>({item:a,title:a.title,detail:a.filename})),current);
   choices.unshift({title:'Match by file or create artifact',search:'match by file or create artifact'});
  }
  if(mode==='topic'){
   choices=rankedChoices(topics.map(n=>({item:n,title:n.label})));
   choices.unshift({title:'Keep current topic links',search:'keep current topic links'});
  }
  render();results.scrollTop=0;search.focus();
 }
 function details(){
  status.textContent='';$('[data-search]').hidden=true;$('[data-link]').hidden=false;
  $('h3').textContent=current.title;$('[data-info]').textContent=[current.author,...current.formats].filter(Boolean).join(' · ');
  $('[data-change]').hidden=!!pinned||!!(artifact&&current.artifactId);
  $('[data-artifact-choice]').hidden=!!artifact||!!current.artifactId;
  $('[data-artifact-choice]').textContent=chosen?'Artifact · '+chosen.title:'Match by file or create artifact · Choose existing…';
  $('[data-topic-choice]').hidden=!!artifact||!!current.artifactId||!!chosen||!topics.length;
  $('[data-topic-choice]').textContent=topic?'Topic · '+topic.label:'＋ Link to an existing topic (optional)';
  save.textContent=current.artifactId?'Check for new formats':'Link book';
  open.hidden=$('[data-show]').hidden=!current.artifactId;
  if(current.artifactId)open.href='/study.html?artifact='+encodeURIComponent(current.artifactId);
 }
 async function run(fn){
  if($('[data-body]').inert)return;
  $('[data-body]').inert=true;status.textContent='Working…';
  try{await fn();}catch(error){status.textContent=error.message;}
  finally{$('[data-body]').inert=false;if(!$('[data-search]').hidden)search.focus();}
 }
 function load(action){return run(async()=>{
  status.textContent='Opening the Calibre catalogue… Atlas downloads it from iCloud if needed.';
  const choose=$('[data-choose]'),retry=$('[data-retry]');
  let result;
  try{
   result=await request(action,action==='connect'?{}:null);
  }catch(error){
   choose.hidden=false;
   if(action==='list'){
    retry.hidden=false;
    choose.textContent='Change library…';
    $('[data-name]').textContent='Saved catalogue unavailable';
   }
   throw error;
  }
  status.textContent='';
  if(!dialog.open||result.cancelled)return;
  retry.hidden=true;
  choose.hidden=false;
  if(!result.libraryId){
   $('[data-name]').textContent='';
   $('[data-help]').hidden=false;
   choose.textContent='Choose library…';
   return;
  }
  choose.textContent='Change library…';
  library=result;current=chosen=topic=null;
  $('[data-help]').hidden=true;$('[data-name]').textContent=result.name+' · '+result.books.length+' books';
  $('[data-search]').hidden=$('[data-link]').hidden=true;
  if(pinned){
   current=result.books.find(b=>result.libraryId===pinned.libraryId&&b.id===pinned.bookId&&b.artifactId===artifact.id);
   if(!current)throw Error('This book is missing from the selected library. Choose its original library. Your saved Study is still available.');
   details();
  }else browse('book');
 });}
 search.oninput=()=>{limit=50;render();results.scrollTop=0;};
 search.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='Enter'){e.preventDefault();const first=results.querySelector('button:enabled');if(e.key==='Enter')first?.click();else first?.focus();}};
 results.onkeydown=e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();const buttons=[...results.querySelectorAll('button:enabled')],i=buttons.indexOf(e.target);
   if(e.key==='ArrowUp'&&!i)search.focus();else buttons[i+(e.key==='ArrowDown'?1:-1)]?.focus();
  }
 };
 $('[data-back]').onclick=details;
 $('[data-change]').onclick=()=>browse('book');
 $('[data-artifact-choice]').onclick=()=>browse('artifact');
 $('[data-topic-choice]').onclick=()=>browse('topic');
 $('[data-retry]').onclick=()=>load('list');
 $('[data-choose]').onclick=()=>load('connect');
 $('[data-show]').onclick=()=>run(async()=>{
  await request('open',{artifactId:current.artifactId});status.textContent='Opened in Calibre.';
 });
 save.onclick=()=>run(async()=>{
  status.textContent='Reading selected book… Atlas downloads any cloud-only EPUB and PDF automatically.';
  const result=await request('link',{libraryId:library.libraryId,bookId:current.id,artifactId:artifact?.id||chosen?.id||current.artifactId,nodeId:topic?.id});
  current.artifactId=result.artifactId;topic=null;details();
  status.textContent=['Linked to Atlas.',...result.warnings].join(' ');
  await onLinked(result.artifactId);
 });
 $('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
 document.body.append(dialog);dialog.showModal();load('list');
}
