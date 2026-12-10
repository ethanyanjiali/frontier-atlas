import {load} from 'cheerio';
import {sourceContent} from './content.mjs';
// PodScripts renders dialogue in spans that generic article paragraph extraction omits.
export function podcastTranscript(raw,mime,url){
 if(mime==='text/html'&&new URL(url).hostname.replace(/^www\./,'')==='podscripts.co'){
  const $=load(raw),lines=[];
  $('.psb-ep__paragraph').each((_,el)=>{const row=$(el),time=row.find('.psb-ep__time').first().text().trim(),text=row.find('.psb-ep__sentence').map((_,s)=>$(s).text().trim()).get().join(' ');if(text)lines.push([time,text].filter(Boolean).join(' '));});
  if(lines.length)return {title:$('h1').first().text().trim(),text:lines.join('\n\n')};
 }
 return sourceContent(raw,mime);
}

// Inspect the fetched document before article cleanup can hide subscription notices.
export function transcriptAccess(raw,mime,url){
 const $=mime==='text/html'?load(raw):null;
 if($)$('script,style,nav,footer').remove();
 const visible=$?$.root().text().replace(/\s+/g,' ').trim():raw;
 const path=new URL(url).pathname;
 const gated=/\/(?:login|signin|sign-in|subscribe)(?:\/|$)/i.test(path)||
  /(?:log\s?in|sign\s?in|subscribe|upgrade|create (?:an? )?account).{0,80}(?:to (?:read|view|access|unlock)|full transcript|rest of (?:the )?transcript)|(?:transcript preview|preview of (?:the )?transcript|unlock (?:the )?(?:full|complete) transcript)/i.test(visible);
 return {gated,pageEnding:visible.slice(-12000)};
}
