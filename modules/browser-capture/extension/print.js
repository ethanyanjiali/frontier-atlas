const nonce=location.hash.slice(1);
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.id!==chrome.runtime.id||message.type!=='atlas:prepare-print'||message.nonce!==nonce)return;
 (async()=>{
  if(typeof message.html!=='string'||message.html.length>8*1024*1024)throw Error('Printable page exceeds the 8 MB limit.');
  const reader=/<html data-atlas-reader="true">/.test(message.html);
  const safe=DOMPurify.sanitize(message.html,{WHOLE_DOCUMENT:true,RETURN_DOM:true,ADD_TAGS:['link'],FORBID_TAGS:['video','audio','source','track','script','iframe','frame','frameset','object','embed','form','input','textarea','select','button','meta','base'],FORBID_ATTR:['srcdoc']});
  // No page scripts or other extension frames enter this extension-owned document.
  const head=safe.querySelector('head'),body=safe.querySelector('body');
  if(!reader)for(const node of head?.querySelectorAll('style,link[rel="stylesheet"]')||[])document.head.append(node);
  document.documentElement.classList.toggle('atlas-reader',reader);
  document.title=head?.querySelector('title')?.textContent||'Atlas saved article';
  document.body.replaceChildren(...(body?Array.from(body.childNodes):[]));
  const note=document.createElement('p');note.textContent=reader?'Saved article • embedded frames and interactive content omitted.':'Atlas printable copy — embedded frames and interactive content omitted.';note.style.cssText='display:block;font:12px sans-serif;color:#555;margin:12px';document.body.prepend(note);
  await Promise.race([Promise.all([...document.images].map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=img.onerror=resolve;}))),new Promise(resolve=>setTimeout(resolve,8000))]);
  await Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,2000))]);
  // Fit frozen desktop figures into the A4 reader content width, preserving their geometry.
  if(reader)for(const figure of document.querySelectorAll('[data-atlas-static-figure]')){
   const width=Number(figure.getAttribute('data-atlas-static-figure'));
   if(width>0){figure.style.boxSizing='border-box';figure.style.height='auto';figure.style.width=width+'px';figure.style.maxWidth='none';figure.style.zoom=String(Math.min(1,672/width));}
  }
  reply({ready:true});
 })().catch(error=>reply({error:error.message}));
 return true;
});
