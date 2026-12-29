// Presentation only. Callers supply escaped fragments and own all actions.
let next=0;
export function moreActions(actions,label='More options'){
 if(!actions)return '';
 const id='entry-actions-'+(++next);
 return `<button type="button" class="entry-more" title="${label}" aria-label="${label}" popovertarget="${id}"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path stroke-width="3" stroke-linecap="round" d="M5 12h.01M12 12h.01M19 12h.01"/></svg></button><div class="entry-menu" id="${id}" popover>${actions}</div>`;
}
export function entryRow({body,meta='',actions='',details=''}){
 return `<div class="entry-line"><div class="entry-copy"><div class="entry-body">${body}</div>${meta?'<div class="entry-meta">'+meta+'</div>':''}</div>${moreActions(actions,'Memory actions')}</div>${details}`;
}

// One handler per document, independent of the number of rows or redraws.
export function bindEntryMenus(doc){
 const win=doc.defaultView,open=()=>doc.querySelector('.entry-menu:popover-open');
 doc.addEventListener('toggle',event=>{
  const menu=event.target;
  if(!menu.matches('.entry-menu:popover-open'))return;
  const trigger=menu.previousElementSibling.getBoundingClientRect();
  const left=Math.min(trigger.right,win.innerWidth-12)-menu.offsetWidth;
  const below=trigger.bottom+5;
  const top=below+menu.offsetHeight<=win.innerHeight-10?below:trigger.top-menu.offsetHeight-5;
  menu.style.left=Math.max(10,left)+'px';
  menu.style.top=Math.max(10,top)+'px';
  menu.querySelector('button:enabled')?.focus({preventScroll:true});
 },true);
 doc.addEventListener('click',e=>e.target.closest('.entry-menu:popover-open button')?.closest('.entry-menu').hidePopover(),true);
 doc.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.isComposing)return;
  const menu=open();
  if(!menu)return;
  e.preventDefault();e.stopPropagation();menu.hidePopover();
  menu.previousElementSibling.focus({preventScroll:true});
 },true);
 doc.addEventListener('focusin',e=>{
  const menu=open();
  if(menu&&!menu.contains(e.target)&&menu.previousElementSibling!==e.target)menu.hidePopover();
 });
 doc.addEventListener('scroll',e=>{
  const menu=open();
  if(menu&&!menu.contains(e.target))menu.hidePopover();
 },true);
 win.addEventListener('resize',()=>open()?.hidePopover());
}

// Three independent labels. Escaping belongs to the host, as in entryRow.
export function memoryAttributes(a,esc){
 if(!a)return '';
 const level=value=>({low:'Low',medium:'Medium',high:'High'})[value]||'Unknown';
 const date=t=>new Date(t).toLocaleDateString(undefined,{dateStyle:'medium'});
 const rule={
  historical:'Episodes describe past events. Age alone does not trigger a check.',
  correction:'Atlas checks for changed instructions when it sees related evidence. This entry has no age limit.',
  unknown:'No reliable source date. Check against new evidence when this topic comes up.',
  corroborate:'Look for independent evidence when this topic comes up again.',
  current:'The '+a.days+'-day review window ends on '+date(a.due)+'. Atlas can recheck this entry when related evidence comes in.',
  due:'Due for a check since '+date(a.due)+'. Atlas gives this entry priority among equally relevant matches.'
 }[a.check]||'';
 const explanation=[a.estimated?'The memory model estimated importance and volatility.':'Importance and volatility use defaults for this category.',
  'Higher importance gives a memory priority within its group. Volatility describes how quickly it can change.',
  a.reason,a.anchor?'Evidence or confirmation dated '+date(a.anchor)+'.':'',rule].filter(Boolean).join(' ');
 return '<details class="memory-attributes"><summary><span>Importance <b>'+esc(level(a.importance))+'</b></span><span>Volatility <b>'+esc(level(a.volatility))+'</b></span><span>Evidence <b>'+esc(level(a.evidence))+'</b></span>'+
  (a.check==='due'?'<span class="check-due">Due for a check</span>':'')+'</summary><p>'+esc(explanation)+'</p></details>';
}
