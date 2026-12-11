const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Shared row presentation. Hosts own catalog fetching, selection and persistence.
export function mentionRow(source){
 const label={node:'Topic',artifact:'Artifact',project:'Project',thread:'Conversation',codebase:'Codebase'}[source.type]||'Source';
 const icon=source.type==='codebase'?'<img src="/graph-codeviz-icon.png" alt="">':({node:'◈',project:'◇',thread:'◌'}[source.type]||'▤');
 return `<span class="mention-icon" aria-hidden="true">${icon}</span><span class="mention-title" title="${esc(source.title)}">${esc(source.title)}</span><small class="mention-type">${label}</small>`;
}
