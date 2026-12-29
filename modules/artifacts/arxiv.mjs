import {eventDate} from './event-date.mjs';

export function arxivPdfUrl(input){try{const u=new URL(input);if(!['arxiv.org','www.arxiv.org','export.arxiv.org'].includes(u.hostname)||u.username||u.password||!['http:','https:'].includes(u.protocol))return null;const m=u.pathname.match(/^\/(?:abs|html|pdf)\/((?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?)(?:\.pdf)?\/?$/i);return m?'https://arxiv.org/pdf/'+m[1]:null;}catch{return null;}}

const months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
// A version stamp is evidence for this particular PDF, including revisions.
// Require the original paper's identity, never a date from a reference or supplement.
export function arxivPublication(source,{text,pageRanges}){
 const first=pageRanges?.[0];
 if(first?.page!==1)return;
 const url=arxivPdfUrl(source?.originalUrl);
 if(!url)return;
 const expected=url.slice('https://arxiv.org/pdf/'.length).toLowerCase();
 const page=text.slice(first.start,first.end).replace(/\s+/g,' ');
 const stamp=/\barxiv:\s*(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})\s*(v[1-9]\d*)\s*\[[a-z0-9.-]+\]\s*(\d{1,2})\s+([a-z]{3})\s+(\d{4})\b/gi;
 let found;
 for(const [label,id,version,day,name,year] of page.matchAll(stamp)){
  if(expected!==id.toLowerCase()&&expected!==(id+version).toLowerCase())continue;
  const month=months.findIndex(m=>m.toLowerCase()===name.toLowerCase())+1;
  if(!month)return;
  const value=[year,String(month).padStart(2,'0'),day.padStart(2,'0')].join('-');
  if(found&&found.value!==value)return;
  try{
   found={...eventDate({value,basis:'publication',evidence:'First-page arXiv version stamp · '+label}),method:'source'};
  }catch{return;}
 }
 return found;
}
