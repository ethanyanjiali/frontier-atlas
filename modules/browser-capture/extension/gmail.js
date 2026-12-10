// Runs only in the explicitly clicked Gmail tab. Never clicks, expands, marks read or exports cookies.
export function gmailSnapshot(){
 const url=new URL(location.href);if(url.protocol!=='https:'||url.hostname!=='mail.google.com'||url.pathname.startsWith('/chat'))throw Error('Open a Gmail conversation before saving.');
 const visible=node=>!!node?.getClientRects().length&&!node.closest('[hidden],[aria-hidden="true"]');
 const subject=[...document.querySelectorAll('[role="main"] h2.hP,[role="main"] [data-thread-title],h2.hP')].find(visible);
 if(!subject)throw Error('Open a Gmail conversation, not the inbox or a compose window, then save again.');
 const root=subject.closest('[role="main"]')||subject.closest('.nH');if(!root)throw Error('Could not identify the open Gmail conversation.');
 const candidates=[...root.querySelectorAll('.adn,[data-message-id]')].filter(n=>!n.parentElement?.closest('.adn,[data-message-id]')&&!n.closest('[role="dialog"],[contenteditable="true"]'));
 const messages=[];let omitted=0,characters=0;
 for(const message of candidates){
  const body=message.querySelector('.a3s');if(!body||!body.textContent.trim()){omitted++;continue;}
  if(body.closest('[contenteditable="true"]')||message.querySelector('[contenteditable="true"] .a3s')){omitted++;continue;}
  const sender=message.querySelector('.gD[email],.gD'),date=message.querySelector('.g3'),copy=body.cloneNode(true);
  copy.querySelectorAll('script,style,link,iframe,object,embed,form,input,textarea,button,select,[contenteditable],svg,canvas,video,audio').forEach(n=>n.remove());
  // Preserve content and already-loaded non-tracking images, never make hidden email pixels visible.
  const originals=[...body.querySelectorAll('img')];
  for(const image of [...copy.querySelectorAll('img')]){const original=originals.find(n=>n.getAttribute('src')===image.getAttribute('src'));if(!original?.complete||original.naturalWidth<=1||original.naturalHeight<=1){image.replaceWith(document.createTextNode(image.alt?'[Image: '+image.alt+']':'[Image omitted]'));continue;}image.setAttribute('src',original.currentSrc||original.src);}
  for(const node of [copy,...copy.querySelectorAll('*')]){
   for(const attr of [...node.attributes])if(!['href','src','alt','colspan','rowspan'].includes(attr.name))node.removeAttribute(attr.name);
   for(const key of ['href','src'])if(node.hasAttribute(key)){try{const u=new URL(node.getAttribute(key),url.href);if(!['https:','http:',...(key==='href'?['mailto:']:[])].includes(u.protocol)||u.username||u.password)node.removeAttribute(key);else node.setAttribute(key,u.href);}catch{node.removeAttribute(key);}}
  }
  const recipients=[...message.querySelectorAll('.g2')].map(n=>n.textContent.trim()).filter(Boolean).join(', ');
  const attachments=[...message.querySelectorAll('.aQH .aV3,.aQH .aV4')].map(n=>n.textContent.trim()).filter(Boolean);
  const item={sender:sender?.getAttribute('name')||sender?.textContent.trim()||'Sender unavailable',email:sender?.getAttribute('email')||'',recipients,date:date?.getAttribute('title')||date?.textContent.trim()||'Date unavailable',html:copy.innerHTML,attachments:[...new Set(attachments)]};
  characters+=JSON.stringify(item).length;if(characters>6*1024*1024||messages.length>=300)throw Error('This Gmail conversation is too large. Save selected messages using Custom capture.');messages.push(item);
 }
 if(!messages.length)throw Error('No loaded email bodies found. Expand the messages you want to save, then retry.');
 return {title:subject.textContent.trim(),url:url.href,messages,omitted};
}
export function gmailHtml(snapshot){
 if(!snapshot||!Array.isArray(snapshot.messages)||!snapshot.messages.length||snapshot.messages.length>300||typeof snapshot.title!=='string'||snapshot.title.length>2000||JSON.stringify(snapshot).length>8*1024*1024)throw Error('Invalid Gmail conversation capture.');
 const escape=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const url=new URL(snapshot.url);if(url.protocol!=='https:'||url.hostname!=='mail.google.com')throw Error('Invalid Gmail source.');
 return '<!doctype html><html data-atlas-reader="true"><head><meta charset="utf-8"><title>'+escape(snapshot.title)+'</title></head><body><header class="atlas-source"><p>'+escape(snapshot.url)+'</p><p>Gmail conversation snapshot: '+snapshot.messages.length+' loaded message(s). '+(snapshot.omitted?escape(snapshot.omitted)+' collapsed or unloaded message(s) omitted. ':'')+'Earlier unloaded messages may be absent. Attachment files are not included. Dates are copied as displayed by Gmail.</p></header><main><h1>'+escape(snapshot.title)+'</h1>'+snapshot.messages.map(m=>'<article><h2>'+escape(m.sender)+(m.email?' &lt;'+escape(m.email)+'&gt;':'')+'</h2><p><strong>Date:</strong> '+escape(m.date)+(m.recipients?'<br><strong>Recipients:</strong> '+escape(m.recipients):'')+'</p>'+m.html+(m.attachments?.length?'<p><strong>Attachments (not downloaded):</strong> '+m.attachments.map(escape).join(', ')+'</p>':'')+'</article><hr>').join('')+'</main></body></html>';
}
