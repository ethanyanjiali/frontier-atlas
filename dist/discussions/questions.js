import {api} from './api.js';

const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountNodeQuestions(root){
  let node=null,version=0,timer=null;
  root.innerHTML='<h3>Open questions</h3><p class="question-status" role="status"></p><div data-open-questions></div><details><summary>Closed questions</summary><div data-closed-questions></div></details>';
  const $=s=>root.querySelector(s),status=s=>$('.question-status').textContent=s;
  const safe=async fn=>{try{await fn();}catch(e){status(e.message);}};
  async function refresh(){
    if(!node)return;const token=++version,selected={...node};clearTimeout(timer);
    const data=await api();if(token!==version)return;
    const questions=Object.values(data.questions).filter(q=>q.owner.type==='node'&&q.owner.id===selected.id);
    for(const state of ['open','closed']){
      const list=questions.filter(q=>q.status===state);
      $(`[data-${state}-questions]`).innerHTML=list.map(q=>`<div class="node-question"><div><strong>${escape(q.title)}</strong>${q.resolution?`<small>${escape(q.resolution)}</small>`:''}</div><div class="node-question-actions"><button data-discuss="${q.id}">Discuss</button></div></div>`).join('')||(state==='open'?'<p class="question-empty">No open questions yet. Use Discuss to explore a topic or ask the agent to track a question.</p>':'<p class="question-empty">No closed questions.</p>');
    }
    root.querySelectorAll('[data-discuss]').forEach(button=>button.onclick=()=>safe(async()=>{
      const t=await api('/questions/'+button.dataset.discuss+'/thread',{owner:{type:'node',id:selected.id}});
      document.dispatchEvent(new CustomEvent('atlas:discussion-open',{detail:{owner:t.owner,title:selected.title,threadId:t.id}}));
    }));
    if(Object.values(data.threads).some(t=>t.owner.type==='node'&&t.owner.id===selected.id&&t.run?.status==='running'))timer=setTimeout(()=>safe(refresh),1800);
  }
  document.addEventListener('atlas:node-selected',e=>{node=e.detail;root.hidden=!node?.id;status('');if(node?.id)safe(refresh);});
  document.addEventListener('atlas:discussion-visibility',e=>{if(!e.detail?.open&&node)safe(refresh);});
  window.addEventListener('focus',()=>{if(node)safe(refresh);});
}
const root=document.querySelector('#node-questions');
if(root&&document.documentElement.dataset.readOnly!=='true')mountNodeQuestions(root);
