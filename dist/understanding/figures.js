import {htmlFigure} from '../html-visual.js';
export {htmlFigure} from '../html-visual.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function figureMarkdown(markdown,renderMarkdown){
 const pattern=/```atlas-diagram\n([\s\S]*?)```/g;let html='',end=0;
 for(const m of markdown.matchAll(pattern)){html+=renderMarkdown(markdown.slice(end,m.index));end=m.index+m[0].length;
  try{const d=JSON.parse(m[1]);if(d.format==='html'){html+=htmlFigure({...d,autoHeight:true});continue;}if(typeof d.mermaid!=='string'||d.mermaid.length>16000||/```/.test(d.mermaid)||!Array.isArray(d.callouts)||d.callouts.length>6)throw Error('Invalid figure');
   html+=`<figure class="understanding-figure"><figcaption>${esc(d.title)}</figcaption><div class="understanding-figure-layout"><div class="understanding-flow">${renderMarkdown('```mermaid\n'+d.mermaid+'\n```')}</div><div class="understanding-code-callouts">${d.callouts.map((c,i)=>{if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(c.nodeId)||typeof c.code!=='string'||c.code.length>2500)throw Error('Invalid callout');const ticks='`'.repeat(Math.max(3,...[...c.code.matchAll(/`+/g)].map(m=>m[0].length+1))),lang=/^[a-z0-9_+-]{0,30}$/i.test(c.language)?c.language:'';return `<aside class="understanding-code-bubble" data-callout="${esc(c.nodeId)}"><button type="button" data-flow-focus="${esc(c.nodeId)}" title="Highlight linked workflow step">${i+1} · ${esc(c.title)}</button>${renderMarkdown(ticks+lang+'\n'+c.code+'\n'+ticks)}<p>${esc(c.explanation)}</p></aside>`;}).join('')}</div></div></figure>`;
  }catch{html+='<p class="understanding-error">Diagram could not render. Refine this diagram to repair its structure.</p>';}
 }
 return html+renderMarkdown(markdown.slice(end));
}
export const isWorkflowNode=(elementId,nodeId)=>elementId.startsWith('flowchart-'+nodeId+'-')||elementId.includes('-flowchart-'+nodeId+'-');
export async function renderUnderstandingDiagrams(root,renderDiagrams){await renderDiagrams(root);for(const figure of root.querySelectorAll('.understanding-figure')){
 const nodes=[...figure.querySelectorAll('.node[id]')],callouts=[...figure.querySelectorAll('[data-callout]')];
 function focus(id){for(const el of nodes)el.classList.toggle('flow-focused',isWorkflowNode(el.id,id));for(const c of callouts)c.classList.toggle('flow-focused',c.dataset.callout===id);}
 for(const button of figure.querySelectorAll('[data-flow-focus]'))button.onclick=()=>focus(button.dataset.flowFocus);
 for(const c of callouts){const n=nodes.find(n=>isWorkflowNode(n.id,c.dataset.callout));if(n){n.style.cursor='pointer';n.setAttribute('tabindex','0');n.setAttribute('role','button');n.setAttribute('aria-label','Show code example for '+c.dataset.callout);n.onclick=()=>{focus(c.dataset.callout);c.scrollIntoView({block:'nearest',behavior:'smooth'});};n.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();n.onclick();}};}}
}}
