const svg=body=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export function artifactFlags(item){return ['read','starred','authoredByUser'].map(key=>{const active=!!item[key],label=key==='authoredByUser'?(active?'Remove my writing marker':'Mark as my writing'):key==='read'?(active?'Mark unread':'Mark as read'):(active?'Unstar artifact':'Star artifact');const icon=key==='authoredByUser'?svg('<path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-4-4L5 15Z"/>'):key==='read'?svg('<path d="M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3Z"/><path d="m7 11 3 3 7-7"/>'):svg(`<path ${active?'fill="currentColor"':''} d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>`);return `<button type="button" class="artifact-button artifact-flag" data-flag="${key}" data-flag-id="${item.id}" data-edit-control aria-pressed="${active}" title="${label}" aria-label="${label}">${icon}</button>`;}).join('');}
export function bindArtifactFlags(root,{api,getItem,onUpdate,onError}){root.querySelectorAll('[data-flag]').forEach(button=>button.onclick=async()=>{const item=getItem(button.dataset.flagId);if(!item)return;button.disabled=true;try{const updated=await api.update(item.id,{[button.dataset.flag]:!item[button.dataset.flag]});onUpdate(updated);document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id:item.id}}));}catch(error){button.disabled=false;onError(error.message);}});}
export function displayEventDate(value){
 if(!value)return 'Date unknown';if(/^\d{4}$/.test(value))return value;
 const month=/^\d{4}-\d{2}$/.test(value),date=new Date(month?value+'-01':value);if(!Number.isFinite(date.getTime()))return 'Date unknown';
 return new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',...(!month?{day:'numeric'}:{}),timeZone:'UTC'}).format(date);
}

export function artifactIndicators(item){return `${item.authoredByUser?'<span class="artifact-own-writing" title="Written by you">My writing</span> ':''}${item.read?'<span class="artifact-read-indicator" role="img" aria-label="Read" title="Read">✓</span> ':''}${item.starred?'<span class="artifact-star-indicator" role="img" aria-label="Starred" title="Starred">★</span> ':''}`;}

// Source lifecycle timestamps are distinct from Atlas capture time and event dates.
export function artifactDate(item){
 if(item.eventDate?.value)return {...item.eventDate,label:item.eventDate.basis==='publication'?'Published':'Event date'};
 if(item.eventDateManual)return null;
 const metadata=item.source?.documentMetadata;
 for(const [key,label] of [['publishedAt','Published'],['createdAt','Created'],['modifiedAt','Modified']]){
  const value=metadata?.[key];if(typeof value==='string'&&Number.isFinite(Date.parse(value)))return {value,label};
 }
 return null;
}
export function documentDetails(item){
 const m=item.source?.documentMetadata;if(!m)return '';
 const person=p=>typeof p==='string'?p:[p.name,p.email?'('+p.email+')':''].filter(Boolean).join(' ');
 const parts=[];
 if(m.author||m.authorEmail)parts.push('Author: '+person({name:m.author,email:m.authorEmail}));
 for(const [key,label] of [['authors','Author'],['owners','Owner'],['contributors','Contributor']])for(const p of m[key]||[])parts.push(label+': '+person(p));
 if(m.lastModifiedBy)parts.push('Last editor: '+person(m.lastModifiedBy));
 for(const [key,label] of [['createdAt','Created'],['modifiedAt','Modified']])if(m[key])parts.push(label+': '+displayEventDate(m[key]));
 return parts.join(' · ');
}
