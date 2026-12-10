// Workspace owns its controls; Inbox communicates only a count through a public event.
export function updateInboxBadge(button,count,label){
 if(!button)return;
 const waiting=Number.isFinite(count)&&count>0?Math.floor(count):0;
 let badge=button.querySelector('[data-inbox-badge]');
 if(waiting&&!badge){badge=button.ownerDocument.createElement('span');badge.dataset.inboxBadge='';badge.className='workspace-inbox-badge';badge.setAttribute('aria-hidden','true');button.append(badge);}
 if(badge){badge.hidden=!waiting;badge.textContent=waiting>99?'99+':String(waiting);}
 button.classList.add('workspace-inbox-indicator');
 const description=waiting?`${label} — ${waiting} unread Inbox ${waiting===1?'item':'items'}`:label;
 button.setAttribute('aria-label',description);button.title=description;
}
