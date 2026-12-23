import {messageHtml,escape as esc} from '../discussions/message-view.js';
export {esc,messageHtml as documentHtml};
export const label=s=>s[0].toUpperCase()+s.slice(1),date=v=>v?new Date(v).toLocaleString():'';
const paths={artifact:'M4 3h11l5 5v13H4ZM14 3v6h6M8 13h8M8 17h6',edit:'m16 3 5 5L9 20l-6 1 1-6ZM14 5l5 5',complete:'M22 11v1a10 10 0 1 1-6-9M22 4 12 14l-3-3',abandon:'M19 5 5 19M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',reopen:'M3 10a9 9 0 1 1 1 8M3 4v6h6',export:'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',revoke:'m4 4 16 16M10 7l2-2a5 5 0 0 1 7 7l-2 2M14 17l-2 2a5 5 0 0 1-7-7l2-2',refresh:'M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6',external:'M14 3h7v7M21 3 10 14M10 3H3v18h18v-7',automatic:'M12 8v4l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0'};
export const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
export const iconButton=(id,name,title,attrs='')=>`<button id="${id}" class="icon" title="${title}" aria-label="${title}" ${attrs}>${icon(name)}</button>`;
export const badge=status=>`<span class="project-status ${esc(status)}" title="${label(status)}"><span aria-hidden="true"></span>${label(status)}</span>`;
export function timeline(project){
 const current=['completed','abandoned'].includes(project.status)?project.progress.findLast(e=>e.kind==='closure'):null;
 return project.progress.slice(-40).reverse().map(e=>`<li class="progress-entry"><time datetime="${esc(e.at)}">${esc(date(e.at))}</time><div class="progress-text">${e.kind==='closure'?`<strong class="closure-outcome ${esc(e.outcome)}">${esc(label(e.outcome))}</strong>`:''}${messageHtml(e.text)}</div>${e.kind==='closure'?`<div class="output-pills">${(e.artifacts||[]).map(a=>`<a class="output-pill" data-output-artifact="${esc(a.id)}" href="/artifact/${encodeURIComponent(a.id)}">${icon('artifact')}<span>${esc(a.title)}</span></a>`).join('')}</div>`:''}${e.analysis&&e!==current?`<details><summary>Previous analysis</summary>${finalAnalysis(e,'idle',false)}</details>`:''}</li>`).join('');}

export function finalAnalysis(entry,status,canWrite){
 if(!entry)return '';
 const a=entry.analysis,running=status==='running';
 const message=running?'Analyzing project…':status==='error'?'Analysis failed. Your project and any previous analysis are saved.':a&&a.outputCount!==entry.artifacts.length?'Outputs have changed since this analysis.':'';
 const action=status==='error'?'Retry analysis':a?'Refresh analysis':'Generate analysis';
 return `<section class="final-analysis" aria-label="Final analysis"><div class="heading"><h3>Final analysis</h3>${canWrite&&!running?`<button id="analyze-project">${action}</button>`:''}</div>
 ${message?`<p role="status" class="meta">${message}</p>`:''}
 ${a?`<p>${esc(a.outcome)}</p><h4>Decisions & lessons</h4><p>${esc(a.decisions)}</p><h4>Follow-up</h4><p>${esc(a.followUp)}</p><small class="meta">${esc(a.model||'Atlas')} · ${esc(date(a.at))}</small>`:''}</section>`;
}
