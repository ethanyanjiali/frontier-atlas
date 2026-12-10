import {escape} from './message-view.js';
// Opening a chat alone is not conversation history. Preserve unsent drafts.
export function hasConversationContent(thread){
  return !!(thread.messages?.length||thread.composer?.trim()||thread.draft?.trim()||thread.run?.status==='running');
}
export function threadManager({api,onChoose,onNew,onDeleted,onChanged}){
  const dialog=document.createElement('dialog');dialog.className='chat-thread-dialog';dialog.setAttribute('aria-label','Manage conversations');document.body.append(dialog);
  let owner,current,showDeleted=false;
  async function paint(){
    const data=await api(),list=Object.values(data.threads).filter(t=>hasConversationContent(t)&&t.owner.type===owner.type&&t.owner.id===owner.id&&(!t.archivedAt||showDeleted)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    dialog.innerHTML=`<header><h2>Conversations</h2><button data-close aria-label="Close conversations">×</button></header><div class="chat-thread-tools"><button data-new>＋ New chat</button><label><input type="checkbox" ${showDeleted?'checked':''}> Show deleted</label></div><p class="chat-thread-status" role="status"></p><div class="chat-thread-list">${list.map(t=>`<div class="chat-thread-row"><button data-open="${t.id}" ${t.archivedAt?'disabled':''} aria-current="${t.id===current?'true':'false'}"><strong>${escape(t.title)}</strong><small>${t.archivedAt?'Deleted':t.run?.status==='running'?'Responding…':new Date(t.updatedAt).toLocaleDateString()}</small></button><button data-rename="${t.id}" ${t.archivedAt?'disabled':''}>Rename</button><button data-delete="${t.id}" ${t.run?.status==='running'?'disabled':''}>${t.archivedAt?'Restore':'Delete'}</button></div>`).join('')||'<p>No conversations yet.</p>'}</div><small>Deleted conversations can be restored here.</small>`;
    const safe=async fn=>{try{await fn();}catch(e){dialog.querySelector('[role="status"]').textContent=e.message;}};
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    dialog.querySelector('input').onchange=e=>{showDeleted=e.target.checked;safe(paint);};
    dialog.querySelector('[data-new]').onclick=()=>safe(async()=>{await onNew();dialog.close();});
    dialog.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>safe(async()=>{await onChoose(b.dataset.open);dialog.close();}));
    dialog.querySelectorAll('[data-rename]').forEach(b=>b.onclick=()=>safe(async()=>{const t=data.threads[b.dataset.rename],title=prompt('Conversation name',t.title);if(!title?.trim())return;await api('/'+t.id,{title:title.trim()},'PATCH');await paint();}));
    dialog.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>safe(async()=>{const t=data.threads[b.dataset.delete];if(t.archivedAt)await api('/'+t.id+'/restore',{});else{await api('/'+t.id,{},'DELETE');showDeleted=true;if(t.id===current)current=await onDeleted()||current;}await paint();}));
  }
  dialog.addEventListener('close',()=>onChanged?.());
  return {async open(ref,id){owner=ref;current=id;showDeleted=false;if(!dialog.open)dialog.showModal();dialog.innerHTML='<p>Loading conversations…</p>';try{await paint();}catch(e){dialog.innerHTML='<button data-close>Close</button><p></p>';dialog.querySelector('p').textContent=e.message;dialog.querySelector('button').onclick=()=>dialog.close();}}};
}
