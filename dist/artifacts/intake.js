// Pure intake parsing shared by paste, native drag/drop, and tests.
export function urlsFromText(text){
  return [...new Set(String(text||'').split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('#')).filter(s=>{try{return ['http:','https:'].includes(new URL(s).protocol)&&!/[\s<>]/.test(s);}catch{return false;}}))];
}
export function transferInputs(transfer){
  const files=[...(transfer?.files||[])];if(files.length)return {files,urls:[]};
  const urls=urlsFromText(transfer?.getData('text/uri-list')||transfer?.getData('text/plain'));
  if(!urls.length){const html=transfer?.getData('text/html')||'',href=html.match(/<a\b[^>]*href=["']([^"']+)["']/i)?.[1];if(href)urls.push(...urlsFromText(href.replace(/&amp;/g,'&')));}
  return {files,urls};
}
