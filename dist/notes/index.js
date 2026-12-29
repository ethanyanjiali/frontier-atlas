import {openDraft} from '../writing-drafts.js';
import {messageHtml} from '../discussions/message-view.js';
import {renderDiagrams} from '../discussions/diagrams.js';
const root=document.querySelector('#node-notes');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let node=null,mode='artifacts',entry=null,editing=false,epoch=0,trash=false,saving=false;
const drafts=new Map();
let draft=null;
function journalDraft(id){
 return openDraft('journal:'+id,message=>{if(entry?.item.id===id&&editing&&!saving)status(message);});
}
const emit=(name,detail)=>document.dispatchEvent(new CustomEvent(name,{detail}));
async function request(path='',body,method='POST'){const r=await fetch('/api/notes'+path,body===undefined?{cache:'no-store'}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Error(data.error||'Request failed.');return data;}
function stash(){
 const field=root.querySelector('textarea');
 if(!entry||!editing||!field||saving)return;
 const current=entry,text=field.value;
 const unchanged=text===current.markdown||(!current.markdown&&!text.trim());
 if(unchanged)drafts.delete(current.item.id);else drafts.set(current.item.id,text);
 draft?.change(()=>unchanged?null:{text,base:current.version,title:'',own:true});
}
function leave(){
 stash();void draft?.flush();
 draft=null;editing=false;
}
function status(error){let target=root.querySelector('[role=status]');if(!target){target=document.createElement('p');target.setAttribute('role','status');root.append(target);}target.textContent=error.message||error;}
async function safe(fn){try{await fn();}catch(e){status(e);}}
function shell(html){root.innerHTML=html+'<p role="status" aria-live="polite"></p>';}
const edited=item=>'Last edited '+new Date(item.updatedAt).toLocaleString();
async function list(){const token=++epoch;entry=null;const items=await request('?nodeId='+encodeURIComponent(node.id)+(trash?'&deleted=true':''));if(token!==epoch)return;shell(`<header><h3>${trash?'Deleted journal entries':'Journal'}</h3><button data-trash>${trash?'Back to journal':'Trash'}</button><button data-new ${trash?'hidden':''}>＋ New entry</button></header><div class="topic-note-list">${items.map(a=>`<article><button ${trash?'data-recover':'data-open'}="${esc(a.id)}"><strong>${esc(a.title)}</strong><small>${esc(edited(a))}${drafts.has(a.id)?' · Draft':''}</small></button></article>`).join('')||'<p>No journal entries yet.</p>'}</div>`);}
function paint(){shell(`<header><button data-back title="Back to journal" aria-label="Back to journal">←</button><h3>${esc(entry.title)}</h3>${editing?'<button data-cancel>Discard</button><button data-save>Save</button>':'<button data-edit>Edit</button><button data-delete title="Move entry to trash" aria-label="Delete journal entry">⌫</button>'}</header><p class="journal-edited">${esc(edited(entry.item))}${entry.titlePending?' · Updating title…':editing?' · Title updates when the entry doubles in length':''}</p>${editing?`<textarea aria-label="Journal Markdown" spellcheck="true">${esc(drafts.get(entry.item.id)??entry.markdown)}</textarea>`:`<div class="note-markdown atlas-prose">${messageHtml(entry.markdown)||'<p>This entry is empty. Click Edit to start writing.</p>'}</div>`}`);if(!editing)renderDiagrams(root);}
async function open(id){
 leave();const token=++epoch;
 const [value,session]=await Promise.all([request('/'+id),journalDraft(id)]);
 if(token!==epoch)return;
 entry=value;draft=session;
 if(session.value)drafts.set(id,session.value.text);
 else if(session.available)drafts.delete(id);
 editing=drafts.has(id);
 if(editing&&session.value&&session.value.base!==value.version&&!confirm('The saved entry has changed. Review your earlier draft? Saving it will replace the newer text.')){await list();return;}
 paint();if(editing)status('Draft restored · Save to finish.');
}
async function show(){leave();++epoch;root.hidden=!node||mode!=='notes';document.body.classList.toggle('node-notes-active',!root.hidden);if(!root.hidden)await safe(list);}
root.addEventListener('input',stash);
root.addEventListener('click',e=>safe(async()=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.open)return open(b.dataset.open);
 if(b.hasAttribute('data-trash')){trash=!trash;return list();}
 if(b.dataset.recover){await request('/'+b.dataset.recover+'/restore',{});return list();}
 if(b.hasAttribute('data-new')){const token=++epoch,value=await request('',{nodeId:node.id,title:'Untitled entry',markdown:''});
  const session=await journalDraft(value.item.id);
  if(token!==epoch)return;
  entry=value;draft=session;editing=true;paint();emit('atlas:notes-changed',{nodeId:node.id});}
 else if(b.hasAttribute('data-back')){leave();await list();}
 else if(b.hasAttribute('data-edit')){editing=true;paint();}
 else if(b.hasAttribute('data-cancel')){
  const current=entry;
  if(drafts.has(current.item.id)&&!confirm('Discard this journal draft?'))return;
  draft.change(()=>null);if(!await draft.flush()){
   if(!confirm('The stored draft could not be cleared. Discard only the changes in this window?'))return;
   draft.detach();await list();return;
  }
  drafts.delete(current.item.id);if(entry===current){editing=false;paint();}
 }
 else if(b.hasAttribute('data-save')){
  if(saving)return;stash();saving=true;b.disabled=true;root.querySelector('[data-cancel]').disabled=true;root.querySelector('textarea').disabled=true;status('Saving entry…');
  const current=entry,session=draft,topic=node.id,markdown=root.querySelector('textarea').value;
  try{const saved=await request('/'+current.item.id,{title:current.title,markdown,baseVersion:current.version,baseUpdatedAt:current.item.updatedAt},'PUT');session.change(()=>null);const cleared=await session.flush();if(!cleared)session.detach();drafts.delete(current.item.id);if(entry===current){entry=saved;editing=false;paint();if(!cleared)status('Entry saved. Could not clear the older draft.');}emit('atlas:notes-changed',{nodeId:topic});}
  finally{saving=false;if(b.isConnected){b.disabled=false;root.querySelector('[data-cancel]').disabled=false;root.querySelector('textarea').disabled=false;}}
 }
 else if(b.hasAttribute('data-delete')){if(!confirm('Move this entry to Journal trash?'))return;await request('/'+entry.item.id,{},'DELETE');drafts.delete(entry.item.id);await list();}
 else if(b.hasAttribute('data-copy-code')){await navigator.clipboard.writeText(b.closest('.chat-code').querySelector('code').textContent);b.textContent='Copied';}
}));
document.addEventListener('atlas:node-selected',e=>{
 const same=node?.id===e.detail?.id;node=e.detail;
 if(same&&editing&&!root.hidden)return;
 trash=false;show();
});
document.addEventListener('atlas:node-clear',()=>{node=null;show();});
for(const event of ['atlas:node-view','atlas:node-view-changed'])document.addEventListener(event,e=>{if(mode===e.detail.view&&editing)return;mode=e.detail.view;show();});


// Refresh title metadata without replacing an open editor or its draft.
let checkingTitle=false;
setInterval(async()=>{if(checkingTitle||root.hidden||editing||!entry?.titlePending)return;const id=entry.item.id;checkingTitle=true;try{const latest=await request('/'+id);if(entry?.item.id===id&&!editing){entry=latest;paint();}}catch{}finally{checkingTitle=false;}},1500);
