// Project help is independent of the ledger, including while a build is polling.
const icons={
 vendor:'M4 5v14M8 5v14M12 5v14M16 5l4 14M4 8h4m-4 8h4',
 atlas:'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
 agent:'M3 4h18v16H3ZM7 9l3 3-3 3m6 0h4',
 memory:'M20 14a8 8 0 1 1-10-10 8 8 0 0 0 10 10ZM17 3v6m-3-3h6',
 page:'M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h4',
 chat:'M4 4h16v13H9l-5 4ZM8 9h8m-8 4h5',
 folder:'M3 5h7l2 3h9v12H3Z',
 report:'M6 3h12v18H6ZM9 9l2 2 4-4m-6 8h6'
};
const nodes={
 vendor:['vendor','Vendor memory','Saved by the provider','violet'],
 atlas:['atlas','Atlas memory','Saved project entries','green'],
 agent:['agent','Project agent','Works on your task','blue'],
 memory:['memory','Memory agent','Maintains entries','green'],
 notes:['page','Working notes','Local Markdown files','green'],
 previous:['chat','Previous chat','If still linked','blue'],
 files:['folder','Project files','Code and documents','gray'],
 overview:['report','Project Overview','Status from chat','gray'],
 chat:['chat','Linked chat','Unread messages','blue'],
 fork:['agent','Project agent','Isolated copy','blue'],
 evidence:['folder','Workspace','Read-only research','gray'],
 outgoing:['agent','Outgoing agent','Linked conversation','blue'],
 incoming:['agent','Incoming agent','Resumes the project','blue'],
};
// Endpoints stop just short of the node outline. Each edge also supplies
// the text alternative and the compact layout at narrower widths.
const views=[
 {
  title:'Overview',
  positions:{vendor:[132,55],atlas:[608,55],agent:[132,265],memory:[608,265]},
  edges:[
   ['vendor','agent','Read and save','M132 94 C100 131 100 189 132 226',109,160,'both'],
   ['atlas','agent','Working notes and live recall','M499 55 C341 55 329 154 187 226',288,160],
   ['agent','memory','Unread chat','M241 250 Q370 222 499 250',370,236],
   ['memory','agent','Optional consultation','M499 280 Q370 308 241 280',370,294,'optional'],
   ['atlas','memory','Saved entries','M576 94 Q510 160 576 226',543,160],
   ['memory','atlas','Updates','M640 226 Q706 160 640 94',673,160]
  ],
  caption:'When supported and enabled, the project agent can recall and save information through its provider. Atlas keeps project memory across agent switches. Vendor memory stays with the provider.'
 },
 {
  title:'During work',
  positions:{vendor:[122,54],atlas:[618,54],agent:[370,160],files:[122,266],notes:[618,266]},
  edges:[
   ['vendor','agent','Read and save','M231 54 C344 54 301 101 335 121',294,68,'both'],
   ['atlas','agent','Live recall','M509 54 C415 54 433 82 406 121',453,67,'optional'],
   ['atlas','notes','Sync entries','M618 93 Q667 160 618 227',642,160],
   ['agent','notes','Read and edit','M405 199 C435 228 397 266 509 266',449,248,'both'],
   ['agent','files','Read and edit','M335 199 C305 228 343 266 231 266',291,248,'both']
  ],
  caption:'The project agent reads working notes and can add its own observations outside the sections Atlas manages. Live recall requires an Atlas connection.'
 },
 {
  title:'Working notes',height:196,
  positions:{atlas:[132,50],agent:[608,50],notes:[370,148]},
  edges:[
   ['atlas','notes','Sync entries','M241 50 C333 50 361 60 340 109',333,54],
   ['agent','notes','Read and edit','M608 89 C608 133 546 148 479 148',562,134,'both']
  ],
  caption:'Working notes are Markdown files in the project’s .atlas folder. In the first four files, Atlas updates marked sections. You and the project agent can write outside those sections. Atlas generates the last two files.',
  files:[
   ['FOCUS','Read first for key decisions and guidance.'],
   ['STATE','Record milestones, facts, procedures and lessons.'],
   ['DECISIONS','Explain choices and what they replaced.'],
   ['PREFERENCES','Record how you want the project handled.'],
   ['BRIEF','Atlas writes the project goal and instructions.'],
   ['HANDOFF','Atlas writes a fresh handoff when switching conversations.']
  ]
 },
 {
  title:'Dream',height:380,
  positions:{chat:[122,50],evidence:[370,50],atlas:[618,50],memory:[370,190],fork:[122,330],overview:[370,330],notes:[618,330]},
  edges:[
   ['chat','memory','Extract claims','M122 89 C122 164 235 190 261 190',162,152],
   ['evidence','memory','Check files','M370 89V151',370,120],
   ['atlas','memory','Compare','M558 89 C533 117 458 117 423 151',494,117],
   ['memory','atlas','Save changes','M479 190 C565 190 608 163 608 89',573,164],
   ['atlas','notes','Sync entries','M670 89 Q700 190 670 291',685,190],
   ['notes','memory','Current state','M558 291 C533 263 458 263 423 229',494,263,'optional'],
   ['memory','fork','Consult','M317 229 C282 263 207 263 182 291',246,263,'optional'],
   ['memory','overview','Update status','M370 229V291',370,260]
  ],
  caption:'Dream extracts claims from unread chat. When working notes are enabled, reviewers use the original text in STATE.md, DECISIONS.md and PREFERENCES.md as context. Atlas excludes its own synced sections. The memory agent checks relevant files with read access and can consult an isolated copy of the project agent.'
 },
 {
  title:'Switch agent',height:384,
  positions:{outgoing:[132,48],memory:[608,48],atlas:[608,192],notes:[132,192],incoming:[132,336],previous:[608,336]},
  edges:[
   ['outgoing','memory','Saved chat','M241 48H499',370,48],
   ['outgoing','notes','Adds notes','M132 87V153',132,120],
   ['memory','atlas','Updates','M608 87V153',608,120],
   ['atlas','notes','Sync notes and prepare handoff','M499 192H241',370,192],
   ['notes','incoming','Read at startup','M132 231V297',132,264],
   ['previous','incoming','Resume linked chat','M499 336H241',370,336,'optional']
  ],
  caption:'Pause the outgoing agent. Atlas updates memory and notes first. Returning to an agent resumes its latest matching linked chat in this folder. Ask an existing desktop chat or running terminal to reread HANDOFF.md and FOCUS.md.'
 }
];

export const guideButton=`<button type="button" class="claim-info memory-guide-button" aria-haspopup="dialog" aria-label="How project memory works" title="How project memory works"><svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14m0 3h.01"/></svg></button>`;

function diagram(view){
 const arrows=view.edges.map(([,,label,path,x,y,style])=>{
  const width=label.length*7.1+16;
  return `<g class="mg-route ${style||''}"><path d="${path}" ${style==='both'?'marker-start="url(#mg-tip)"':''} marker-end="url(#mg-tip)"/>
    <rect x="${x-width/2}" y="${y-12}" width="${width}" height="24" rx="8"/>
    <text x="${x}" y="${y+5}" text-anchor="middle">${label}</text></g>`;
 }).join('');
 const figures=Object.entries(view.positions).map(([key,[x,y]])=>{
  const [icon,title,detail,color]=nodes[key];
  return `<g transform="translate(${x} ${y})" class="mg-node mg-${color}">
   <rect x="-101" y="-32" width="202" height="64" rx="${['vendor','atlas','page','chat','folder','report'].includes(icon)?32:13}"/>
   <path transform="translate(-85 -12)" d="${icons[icon]}"/>
   <text x="-50" y="-3">${title}</text><text class="mg-detail" x="-50" y="16">${detail}</text></g>`;
 }).join('');
 return `<svg class="mg-map" viewBox="0 0 740 ${view.height||320}" aria-hidden="true">
  <defs><marker id="mg-tip" markerWidth="9" markerHeight="12" refX="8" refY="6" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M1 1L8 6 1 11"/></marker></defs>
  ${arrows}${figures}</svg>
  <ul class="mg-compact">${view.edges.map(([from,to,label,,,,style])=>`<li><span class="mg-${nodes[from][3]}">${nodes[from][1]}</span> ${style==='both'?'↔':'→'} ${nodes[to][1]}${to==='fork'?' (isolated copy)':''}<small>${label}</small></li>`).join('')}</ul>`;
}

export function bindMemoryGuide(root){
 const trigger=root.querySelector('.memory-guide-button');
 trigger.onclick=()=>{
  const dialog=document.createElement('dialog');
  dialog.className='memory-guide';
  dialog.setAttribute('aria-labelledby','mg-title');
  dialog.innerHTML=`<header><h2 id="mg-title">How project memory works</h2><button class="icon" type="button" aria-label="Close help" autofocus>×</button></header>
   <div class="mg-views" role="group" aria-label="Memory flow">${views.map(v=>'<button type="button">'+v.title+'</button>').join('')}</div>
   <div class="mg-scene"></div><p class="mg-caption" aria-live="polite"></p><dl class="mg-files" hidden></dl>`;
  const buttons=dialog.querySelectorAll('.mg-views button');
  function select(index){
   buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
   dialog.querySelector('.mg-scene').innerHTML=diagram(views[index]);
   dialog.querySelector('.mg-caption').textContent=views[index].caption;
   const list=dialog.querySelector('.mg-files'),files=views[index].files;
   list.hidden=!files;
   list.innerHTML=(files||[]).map(([name,desc])=>'<div><dt><code>'+name+'.md</code></dt><dd>'+desc+'</dd></div>').join('');
   dialog.scrollTop=0;
  }
  buttons.forEach((button,i)=>button.onclick=()=>select(i));
  dialog.querySelector('header button').onclick=()=>dialog.close();
  dialog.onclose=()=>{
   dialog.remove();
   if(!trigger.isConnected)root.querySelector('.memory-guide-button')?.focus({preventScroll:true});
  };
  select(0);
  document.body.append(dialog);
  dialog.showModal();
 };
}
