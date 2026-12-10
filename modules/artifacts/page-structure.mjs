import {load} from 'cheerio';
export function publicLink(value,base){try{const u=new URL(value,base);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return null;u.hash='';return u.href;}catch{return null;}}
// Discover only an explicit contents list. Never crawl arbitrary article links.
export function linkedPages(html,base){
 const $=load(html),toc=$('.toc, #toc, [role="doc-toc"]').first();
 const root=toc.length?toc:$('nav[aria-label="Contents" i],nav[aria-label="Table of contents" i]').first();
 const seen=new Set(),pages=[];
 root.find('a[href]').each((_,el)=>{const a=$(el),url=publicLink(a.attr('href'),base);if(!url||new URL(url).origin!==new URL(base).origin||seen.has(url)||a.attr('href').startsWith('#'))return;seen.add(url);const label=a.find('.t').length?a.find('.t').first().clone():a.clone();label.find('i').remove();const chapter=a.closest('ol').parent().children('.chh').first().text();const title=/chapter.s map/i.test(label.text())&&chapter?chapter:label.text();pages.push({url,title:title.replace(/\s+/g,' ').trim().slice(0,300)});});
 return pages;
}
export function captureCoverage(html){
 const $=load(html),toc=$('.toc, #toc, [role="doc-toc"],nav[aria-label="Contents" i],nav[aria-label="Table of contents" i]');
 const linked= new Set(toc.find('a[href]').map((_,e)=>$(e).attr('href')).get().filter(h=>!h.startsWith('#'))).size;
 const interactive=$('iframe,canvas,script[type="application/json"]').length>0;
 return {partial:linked>1||interactive,linkedPages:linked,interactive};
}
// A declarative image-series payload used by evidence maps. Parse JSON only;
// never evaluate publisher scripts. Unknown schemas remain explicitly partial.
export function evidencePanels(html){
 const $=load(html),blocks=[];let recognized=false,truncated=false;
 $('script[type="application/json"]').each((_,el)=>{let data;try{data=JSON.parse($(el).text());}catch{return;}
 if(!Array.isArray(data.order)||!data.parts||!data.docs)return;
 recognized=true;const order=data.order.slice(0,100);if(data.order.length>100)truncated=true;
 for(const key of order){const p=data.parts[key];if(!p||typeof p.l!=='string'||!Array.isArray(p.r))continue;
 blocks.push({type:'heading',text:p.l.slice(0,3000)});
 for(const ref of p.r.slice(0,100)){if(!Array.isArray(ref))continue;const d=data.docs[ref[0]];if(!d||typeof d.n!=='string')continue;
 const url=publicLink(d.a);blocks.push({type:'text',text:d.n.slice(0,3000)+(url?'\n'+url:'')});
 for(const quote of (Array.isArray(ref[1])?ref[1]:[]).slice(0,10))if(typeof quote==='string')blocks.push({type:'text',text:quote.slice(0,5000)});
 }if(p.r.length>100)truncated=true;
 }
 });return {blocks,recognized,truncated};
}
