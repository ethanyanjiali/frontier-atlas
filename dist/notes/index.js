import {messageHtml} from '../discussions/message-view.js';
import {renderDiagrams} from '../discussions/diagrams.js';
const root=document.querySelector('#node-notes');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let node=null,mode='artifacts',entry=null,editing=false,epoch=0,trash=false,saving=false;
const drafts=new Map();
const emit=(name,detail)=>document.dispatchEvent(new CustomEvent(name,{detail}));
async function request(path='',body,method='POST'){const r=await fetch('/api/notes'+path,body===undefined?{cache:'no-store'}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Error(data.error||'Request failed.');return data;}
function stash(){const field=root.querySelector('textarea');if(entry&&editing&&field){if(field.value===entry.markdown)drafts.delete(entry.item.id);else drafts.set(entry.item.id,field.value);}}
function status(error){let target=root.querySelector('[role=status]');if(!target){target=document.createElement('p');target.setAttribute('role','status');root.append(target);}target.textContent=error.message||error;}
async function safe(fn){try{await fn();}catch(e){status(e);}}
function shell(html){root.innerHTML=html+'<p role="status" aria-live="polite"></p>';}
const edited=item=>'Last edited '+new Date(item.updatedAt).toLocaleString();
async function list(){const token=++epoch;entry=null;const items=await request('?nodeId='+encodeURIComponent(node.id)+(trash?'&deleted=true':''));if(token!==epoch)return;shell(`<header><h3>${trash?'Deleted journal entries':'Journal'}</h3><button data-trash>${trash?'Back to journal':'Trash'}</button><button data-new ${trash?'hidden':''}>＋ New entry</button></header><div class="topic-note-list">${items.map(a=>`<article><button ${trash?'data-recover':'data-open'}="${esc(a.id)}"><strong>${esc(a.title)}</strong><small>${esc(edited(a))}${drafts.has(a.id)?' · Unsaved draft':''}</small></button></article>`).join('')||'<p>No journal entries yet.</p>'}</div>`);}
function paint(){shell(`<header><button data-back title="Back to journal" aria-label="Back to journal">←</button><h3>${esc(entry.title)}</h3>${editing?'<button data-cancel>Cancel</button><button data-save>Save</button>':'<button data-edit>Edit</button><button data-delete title="Move entry to trash" aria-label="Delete journal entry">⌫</button>'}</header><p class="journal-edited">${esc(edited(entry.item))}${entry.titlePending?' · Updating title…':editing?' · Title updates when the entry doubles in length':''}</p>${editing?`<textarea aria-label="Journal Markdown" spellcheck="true">${esc(drafts.get(entry.item.id)??entry.markdown)}</textarea>`:`<div class="note-markdown discussion-message">${messageHtml(entry.markdown)||'<p>This entry is empty. Click Edit to start writing.</p>'}</div>`}`);if(!editing)renderDiagrams(root);}
async function open(id){stash();const token=++epoch,value=await request('/'+id);if(token!==epoch)return;entry=value;editing=false;paint();if(drafts.has(id))status('Unsaved draft available. Click Edit to resume.');}
async function show(){stash();++epoch;root.hidden=!node||mode!=='notes';document.body.classList.toggle('node-notes-active',!root.hidden);if(!root.hidden)await safe(list);}
root.addEventListener('input',stash);
root.addEventListener('click',e=>safe(async()=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.open)return open(b.dataset.open);
 if(b.hasAttribute('data-trash')){trash=!trash;return list();}
 if(b.dataset.recover){await request('/'+b.dataset.recover+'/restore',{});return list();}
 if(b.hasAttribute('data-new')){entry=await request('',{nodeId:node.id,title:'Untitled entry',markdown:''});editing=true;paint();emit('atlas:notes-changed',{nodeId:node.id});}
 else if(b.hasAttribute('data-back')){stash();await list();}
 else if(b.hasAttribute('data-edit')){editing=true;paint();}
 else if(b.hasAttribute('data-cancel')){drafts.delete(entry.item.id);editing=false;paint();}
 else if(b.hasAttribute('data-save')){
  if(saving)return;stash();saving=true;b.disabled=true;root.querySelector('[data-cancel]').disabled=true;root.querySelector('textarea').disabled=true;status('Saving entry…');
  const current=entry,topic=node.id,markdown=root.querySelector('textarea').value;
  try{const saved=await request('/'+current.item.id,{title:current.title,markdown,baseVersion:current.version,baseUpdatedAt:current.item.updatedAt},'PUT');drafts.delete(current.item.id);if(entry?.item.id===current.item.id){entry=saved;editing=false;paint();}emit('atlas:notes-changed',{nodeId:topic});}
  finally{saving=false;if(b.isConnected){b.disabled=false;root.querySelector('[data-cancel]').disabled=false;root.querySelector('textarea').disabled=false;}}
 }
 else if(b.hasAttribute('data-delete')){if(!confirm('Move this entry to Journal trash?'))return;await request('/'+entry.item.id,{},'DELETE');drafts.delete(entry.item.id);await list();}
 else if(b.hasAttribute('data-copy-code')){await navigator.clipboard.writeText(b.closest('.chat-code').querySelector('code').textContent);b.textContent='Copied';}
}));
document.addEventListener('atlas:node-selected',e=>{stash();node=e.detail;trash=false;show();});
document.addEventListener('atlas:node-clear',()=>{stash();node=null;show();});
for(const event of ['atlas:node-view','atlas:node-view-changed'])document.addEventListener(event,e=>{mode=e.detail.view;show();});
window.addEventListener('beforeunload',e=>{stash();if(drafts.size){e.preventDefault();e.returnValue='';}});

// Refresh title metadata without replacing an open editor or its draft.
let checkingTitle=false;
setInterval(async()=>{if(checkingTitle||root.hidden||editing||!entry?.titlePending)return;const id=entry.item.id;checkingTitle=true;try{const latest=await request('/'+id);if(entry?.item.id===id&&!editing){entry=latest;paint();}}catch{}finally{checkingTitle=false;}},1500);
