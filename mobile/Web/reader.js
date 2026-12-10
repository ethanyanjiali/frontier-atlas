import {marked} from 'marked';
import DOMPurify from 'dompurify';
import {figureForCode} from './figures.js';
window.renderDocument=text=>{
 const root=document.querySelector('main');
 root.innerHTML=DOMPurify.sanitize(marked.parse(text),{FORBID_TAGS:['iframe','object','embed','form','input','button','style'],FORBID_ATTR:['style']});
 for(const code of root.querySelectorAll('pre>code')){
  try {
   const language=[...code.classList].find(name=>name.startsWith('language-'))?.slice(9)||'';
   const figure=figureForCode(code.textContent,language);if(!figure)continue;
   const frame=document.createElement('iframe');frame.title=figure.title;frame.style.height=figure.height+'px';frame.setAttribute('sandbox','');frame.referrerPolicy='no-referrer';
   frame.srcdoc=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none';"><style>html{color-scheme:light}body{margin:12px;font:16px system-ui;color:#294333;background:#fcfdf9}svg,img{max-width:100%;height:auto}*{box-sizing:border-box}</style>`+DOMPurify.sanitize(figure.html,{ADD_TAGS:['style'],FORBID_TAGS:['script','iframe','object','embed','form','input','button','meta','link','base'],FORBID_ATTR:['src','href','action']});
   code.parentElement.replaceWith(frame);
  } catch {
   const message=document.createElement('p');message.textContent='This saved diagram cannot be displayed on mobile yet. Open it in desktop Atlas.';code.parentElement.replaceWith(message);
  }
 }
 for(const img of root.querySelectorAll('img'))if(!img.src.startsWith('data:'))img.replaceWith(document.createTextNode('[External image — see saved PDF]'));
};
