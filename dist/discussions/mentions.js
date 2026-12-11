import {mentionRow} from '../mention-view.js';
import {codevizEnabled} from '../codeviz-integration.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mentionMatch(text,caret){const m=text.slice(0,caret).match(/(?:^|\s)@([^@\n]{0,100})$/);return m?{start:caret-m[1].length-1,end:caret,query:m[1]}:null;}
export function mountMentions({form,input,api,onChange}){
 const panel=document.createElement('div');panel.className='discussion-mention-picker atlas-mention-picker';panel.hidden=true;panel.innerHTML='<input aria-label="Find a mention" placeholder="Search sources…"><div role="listbox" aria-label="Mention results"></div>';
 const chips=document.createElement('div');chips.className='discussion-mention-chips';form.insertBefore(chips,input);form.append(panel);
 const search=panel.querySelector('input'),list=panel.querySelector('[role=listbox]');let selected=[],rows=[],filtered=[],index=0,token=0,range=null,kind='atlas';
 function close(){panel.hidden=true;token++;input.setAttribute('aria-expanded','false');}
 function paintChips(){chips.innerHTML=selected.map((r,i)=>`<button type="button" data-remove-mention="${i}" title="Remove ${esc(r.title)}">${r.type==='codebase'?'<img src="/graph-codeviz-icon.png" alt="Codeviz">':'@'} ${esc(r.title)} ×</button>`).join('');}
 function results(){const q=search.value.trim().toLowerCase();filtered=rows.filter(r=>(r.title+' '+r.type+' '+(r.machine||'')).toLowerCase().includes(q)).slice(0,30);index=Math.min(index,Math.max(0,filtered.length-1));list.innerHTML=filtered.map((r,i)=>`<button type="button" role="option" aria-selected="${i===index}" data-result="${i}">${mentionRow(r)}</button>`).join('')||'<p>No matches</p>';panel.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===kind)));}
 async function open(next='atlas',match=null){if(next==='codebase'&&!codevizEnabled())return;kind=next;range=match;search.hidden=!!match;panel.hidden=false;input.setAttribute('aria-expanded','true');search.value=match?.query||'';rows=[];index=0;list.textContent='Loading…';const version=++token;try{const data=await api(kind==='codebase'?'/codebases':'/catalog');if(version!==token)return;rows=data.sources;results();if(!match)search.focus();}catch(error){if(version===token)list.textContent=error.message||'Sources unavailable.';}}
 function choose(i){const row=filtered[i];if(!row)return;if(selected.length>=12){list.textContent='Choose up to 12 mentions.';return;}if(!selected.some(r=>r.type===row.type&&r.id===row.id))selected.push({type:row.type,id:row.id,title:row.title});if(range){input.setRangeText('',range.start,range.end,'end');}close();paintChips();onChange();input.focus();}
 panel.onclick=e=>{const tab=e.target.closest('[data-kind]'),result=e.target.closest('[data-result]');if(tab)open(tab.dataset.kind,range);else if(result)choose(Number(result.dataset.result));};
 chips.onclick=e=>{const b=e.target.closest('[data-remove-mention]');if(b){selected.splice(Number(b.dataset.removeMention),1);paintChips();onChange();}};
 search.oninput=()=>{index=0;results();};
 function keydown(e){if(panel.hidden||e.isComposing)return false;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();input.focus();return true;}if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();index=(index+(e.key==='ArrowDown'?1:-1)+Math.max(1,filtered.length))%Math.max(1,filtered.length);results();list.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});return true;}if(e.key==='Enter'){e.preventDefault();e.stopPropagation();choose(index);return true;}return false;}
 search.onkeydown=keydown;
 input.addEventListener('input',()=>{const match=mentionMatch(input.value,input.selectionStart);if(!match){close();return;}if(!panel.hidden&&kind==='atlas'){range=match;search.value=match.query;index=0;results();}else open('atlas',match);});
 form.addEventListener('focusout',()=>queueMicrotask(()=>{if(!form.contains(document.activeElement))close();}));
 return {open,keydown,close,get:()=>selected.map(r=>({...r})),set(value=[]){close();selected=value.map(r=>({...r}));paintChips();}};
}
