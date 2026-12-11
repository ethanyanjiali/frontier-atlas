// A document must never replace its own escape controls, even on load failure.
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function pdfView({id,title,src}){
 return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} — PDF preview</title><script src="/presentation/theme-init.js"></script><link rel="stylesheet" href="/presentation/tokens.css"><link rel="stylesheet" href="/presentation/controls.css"><link rel="stylesheet" href="/artifacts/pdf-view.css"></head><body><header><button id="close" type="button" autofocus title="Close preview (Escape)">Close preview</button><a id="back" href="/artifact/${escape(id)}">Back to artifact</a><span>${escape(title)}</span></header><iframe title="Saved PDF" src="${escape(src)}#navpanes=0"></iframe><script type="module" src="/artifacts/pdf-view.js"></script></body></html>`;
}
