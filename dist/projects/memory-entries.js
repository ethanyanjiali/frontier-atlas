// Browsing state belongs to the open project view. Never persist it in memory.
const sections=new WeakMap();
const pageSize=5;
const categories={
 decision:['Decisions','A choice that sets a rule, requirement or constraint for this project.','Convert older saves to the current format so we can retire the legacy code.'],
 preference:['Preferences','A user value, taste or working style that guides future choices.','Let players decide how to allocate scarce resources.'],
 procedure:['Procedures','A repeatable way to carry out or verify a task.','Trace a shipment from its source through storage to the buyer.'],
 fact:['Facts','What a source or test established, why it matters and where it applies.','With shop inventories held constant, all four campaigns reached their housing caps. Long-term supply remains untested.'],
 episode:['Episodes','How the project or a major feature evolved and why. Earliest evidence first.','After the first siege exposed problems with reinforcements, we redesigned how armies mobilize.']
};

export function dismissMemoryTip(doc){
 const tip=doc.querySelector('.claim-tip:popover-open');
 if(!tip)return false;
 tip.hidePopover();
 return true;
}

const dismissOnScroll=e=>dismissMemoryTip(e.currentTarget);

const reviewActions={
 approve:['Approve','M5 12l4 4L19 6','Confirm this memory and clear its review flag. Future updates will keep your approval and flag conflicting changes.'],
 revoke:['Revoke','M5.6 5.6l12.8 12.8 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0','Stop using this entry. Its history stays in Atlas and you can reinstate it in Agents.'],
 forget:['Forget','M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7','Permanently erase this entry and its versions from project memory. Original chats and separately shared preferences stay intact.']
};
export function reviewButtons(c){
 const action=name=>{
  const [label,path,help]=reviewActions[name];
  return '<button type="button" data-do="'+name+'" aria-description="'+help+'"><svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'+label+'</button>';
 };
 return '<div class="claim-actions">'+(c.origin==='inferred'&&!c.approvedAt&&!c.conflict?action('approve'):'')+action('revoke')+action('forget')+'</div>';
}

function bindReviewTips(list){
 const doc=list.ownerDocument,win=doc.defaultView;
 const tip=doc.createElement('span');
 tip.className='claim-tip';
 tip.popover='manual';
 tip.setAttribute('aria-hidden','true');
 list.after(tip);
 const show=e=>{
  const btn=e.target.closest('.claim-actions button');
  if(!btn||e.type==='pointerover'&&e.pointerType!=='mouse')return;
  dismissMemoryTip(doc);
  tip.textContent=btn.getAttribute('aria-description');
  tip.showPopover();
  doc.addEventListener('scroll',dismissOnScroll,{capture:true,once:true});
  const b=btn.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
  tip.style.left=Math.max(12,Math.min(b.left+(b.width-w)/2,win.innerWidth-w-12))+'px';
  tip.style.top=Math.max(12,b.top>h+18?b.top-h-6:b.bottom+6)+'px';
 };
 const hide=()=>{if(tip.matches(':popover-open'))tip.hidePopover();};
 list.addEventListener('focusin',show);
 list.addEventListener('focusout',hide);
 list.onpointerover=show;
 list.onpointerout=list.onpointerdown=hide;
 list.closest('details').addEventListener('toggle',hide);
}

function bindHelp(group){
 const doc=group.ownerDocument,win=doc.defaultView;
 const label=group.querySelector('.claim-name'),button=label.querySelector('button'),tip=label.querySelector('.claim-tip');
 let pinned=false;
 const open=()=>tip.matches(':popover-open');
 function show(){
  if(open())return;
  dismissMemoryTip(doc);
  pinned=false;
  tip.showPopover();
  doc.addEventListener('scroll',dismissOnScroll,{capture:true,once:true});
  const box=button.getBoundingClientRect();
  const width=tip.offsetWidth,height=tip.offsetHeight;
  const right=label.getBoundingClientRect().right;
  const side=right+width<=group.querySelector('.claim-counts').getBoundingClientRect().left-12;
  const left=side?right:Math.min(box.left-14,win.innerWidth-width-12);
  const top=side?Math.max(group.parentElement.getBoundingClientRect().top,box.top+(box.height-height)/2):
   (box.bottom+height+12<=win.innerHeight?box.bottom:box.top-height);
  tip.style.left=Math.max(12,left)+'px';
  tip.style.top=Math.max(12,Math.min(top,win.innerHeight-height-12))+'px';
 }
 function hide(){if(open())tip.hidePopover();}
 label.onpointerenter=e=>{if(e.pointerType==='mouse')show();};
 label.onpointerleave=()=>{if(!pinned&&!button.matches(':focus-visible'))hide();};
 button.onfocus=show;
 button.onblur=hide;
 button.onclick=e=>{
  e.preventDefault();
  if(pinned&&open())hide();
  else{show();pinned=true;}
 };
 tip.onclick=e=>e.preventDefault();
 group.querySelector('summary').onclick=e=>{if(!e.defaultPrevented)hide();};
}

export function mountMemoryEntries(root,project,claims,renderRow,reasons={}){
 if(!claims.length)return;
 const state=sections.get(project)||{all:new Map(),review:new Map(),filtered:false};
 sections.set(project,state);
 const flagged=claims.filter(c=>reasons[c.id]);
 const filter=root.querySelector('.mem-filter');
 filter.hidden=!flagged.length;
 if(!flagged.length)state.filtered=false;
 filter.textContent='Needs review · '+flagged.length;
 function display(){
  filter.setAttribute('aria-pressed',String(state.filtered));
  filter.title=state.filtered?'Show all memories':'Show only memories that need review';
  drawGroups(root,claims,renderRow,state.filtered?state.review:state.all,state.filtered,reasons,flagged.length);
 }
 filter.onclick=()=>{state.filtered=!state.filtered;display();};
 display();
}

// A backfill can save months of history in one revision. Order episodes
// by their sources, falling back to creation time for undated entries.
function episodeStart(claim){
 const dates=(claim.evidence||[]).map(e=>Date.parse(e.sourceAt)).filter(Number.isFinite);
 if(dates.length)return Math.min(...dates);
 const saved=Date.parse(claim.at);
 return Number.isFinite(saved)?saved:Infinity;
}

export function categoryRows(claims,kind){
 const rows=claims.filter(c=>c.kind===kind);
 return kind==='episode'?rows.sort((a,b)=>episodeStart(a)-episodeStart(b)):rows.reverse();
}

function drawGroups(root,claims,renderRow,saved,filtered,reasons,reviewTotal){
 const container=root.querySelector('.mem-claims');
 container.replaceChildren();
 const groups=[];
 const toggle=root.querySelector('.mem-fold');
 const updateToggle=()=>{toggle.textContent=groups.some(g=>g.open)?'Collapse all':'Expand all';};
 for(const [kind,[title,definition,example]] of Object.entries(categories)){
  const all=categoryRows(claims,kind);
  const review=all.filter(c=>reasons[c.id]);
  const rows=filtered?review:all;
  if(!rows.length)continue;
  const view=saved.get(kind)||{open:filtered||claims.length<=pageSize,page:0};
  saved.set(kind,view);
  const last=Math.ceil(rows.length/pageSize)-1;
  view.page=Math.min(view.page,last);
  const group=document.createElement('details');
  group.className='claim-group';
  group.dataset.kind=kind;
  const id='claim-tip-'+kind;
  group.innerHTML=`<summary><span class="claim-name">${title}
    <button type="button" class="claim-info" aria-label="About ${title.toLowerCase()}" aria-describedby="${id}">
     <svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.25"/></svg>
    </button>
    <span class="claim-tip" popover="manual" role="tooltip" id="${id}">${definition}<span>Example · ${example}</span></span>
   </span><span class="claim-counts">
    ${reviewTotal?'<span class="category-review'+(review.length?' flagged':'')+'">'+review.length+' to review</span>':''}
    <small class="mem-count" aria-label="${all.length} total">${all.length}</small>
   </span></summary>
   ${last?`<nav class="claim-pages" aria-label="${title} pages">
    <span aria-live="polite"></span>
    <button type="button" aria-label="Previous page of ${title.toLowerCase()}">Previous</button>
    <button type="button" aria-label="Next page of ${title.toLowerCase()}">Next</button>
   </nav>`:''}
   <div class="claim-list"></div>`;
  bindHelp(group);
  const list=group.querySelector('.claim-list');
  bindReviewTips(list);
  const [prev,next]=group.querySelectorAll('nav button');
  function showPage(page){
   view.page=page;
   const first=page*pageSize;
   const visible=rows.slice(first,first+pageSize);
   list.innerHTML=visible.map(renderRow).join('');
   if(!last)return;
   const range=visible.length===1?String(first+1):`${first+1}–${first+visible.length}`;
   group.querySelector('nav span').textContent=range+' of '+rows.length;
   const focused=group.ownerDocument.activeElement;
   prev.disabled=page===0;
   next.disabled=page===last;
   if(focused===prev&&prev.disabled)next.focus({preventScroll:true});
   if(focused===next&&next.disabled)prev.focus({preventScroll:true});
  }
  if(last){
   prev.onclick=()=>showPage(view.page-1);
   next.onclick=()=>showPage(view.page+1);
  }
  group.ontoggle=()=>{
   if(!group.isConnected)return;
   view.open=group.open;
   if(group.open&&!list.childElementCount)showPage(view.page);
   updateToggle();
  };
  group.open=view.open;
  if(view.open)showPage(view.page);
  groups.push(group);
  container.append(group);
 }
 toggle.hidden=groups.length<2;
 toggle.onclick=()=>{
  const open=!groups.some(g=>g.open);
  for(const group of groups)group.open=open;
  updateToggle();
 };
 updateToggle();
}

export function bindTip(target,tip){
 const doc=target.ownerDocument,win=doc.defaultView;
 let pinned=false;
 const hide=()=>{
  pinned=false;
  if(tip.matches(':popover-open'))tip.hidePopover();
 };
 const show=()=>{
  if(tip.matches(':popover-open'))return;
  dismissMemoryTip(doc);
  tip.showPopover();
  const box=target.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
  const left=target.matches('button')?box.left-10:box.right-w;
  tip.style.left=Math.max(12,Math.min(win.innerWidth-w-12,left))+'px';
  tip.style.top=Math.max(12,box.bottom+h+20<=win.innerHeight?box.bottom+7:box.top-h-7)+'px';
  doc.addEventListener('scroll',hide,{capture:true,once:true});
  tip.ontoggle=()=>{if(!tip.matches(':popover-open'))doc.removeEventListener('scroll',hide,true);};
 };
 target.onpointerenter=e=>{if(e.pointerType==='mouse')show();};
 target.onfocus=show;
 target.onpointerleave=()=>{if(!pinned&&!target.matches(':focus-visible'))hide();};
 target.onblur=hide;
 if(target.matches('button'))target.onclick=()=>{
  if(pinned&&tip.matches(':popover-open'))hide();
  else{show();pinned=true;}
 };
}
