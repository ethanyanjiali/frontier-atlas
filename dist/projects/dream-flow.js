import {publicCitation,esc,date,modelName,searchNotice,extractionField,updateExtraction} from './view.js';
import {projectApi} from './api.js';
import {bindTip} from './memory-entries.js';

const glyphs={
 publishers:'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5m0-9v.3',
 play:'M6 4l13 8-13 8z',
 trigger:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11ZM17 2v6m-3-3h6',
 fresh:'M3 4h18v13H8l-5 4zM7 9h10M7 12h6',
 review:'M4 4h16v16H4zM8 9h8m-8 5h4m4 0h.1',
 older:'M3 5v5h5M3 10a9 9 0 1 1 2 8m7-11v6l4 2',
 memory:'M4 6c0-5 14-5 14 0S4 11 4 6m0 0v12c0 2 4 3 7 3m7-15v4M4 12c0 2 4 3 7 3m6-1v8m-4-4h8',
 prior:'M4 6c0-5 16-5 16 0s-16 5-16 0m0 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0',
 notes:'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h4',
 human:'M7 21H5V3h14v13H9l-4 5m7-14v3m0 3v.1',
 lookup:'M4 5h6l2 3h8v12H4z',budget:'M3 19h18M6 15v-4m6 4V5m6 10V9'
};
const icon=id=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+glyphs[id]+'"/></svg>';
Object.assign(glyphs,{original:glyphs.notes,overview:glyphs.notes,index:glyphs.prior,sync:glyphs.memory,agent:'M4 7h16v13H4zM12 7V3M8 12v2m8-2v2M9 17h6'});
const triggers=['trigger','schedule'];
const scheduleTypes=[['automatic','Readiness'],['delayed','Delayed readiness'],['scheduled','Time']];
const triggerId=mode=>scheduleTypes.some(([value])=>mode===value)?'schedule':'trigger';
glyphs.schedule='M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M12 6v6l4 2';
const labels={publishers:'Publishers',trigger:'Manual',schedule:'Scheduled',fresh:'New evidence',review:'Needs review',older:'Older entries',lookup:'Workspace',prior:'Project memory',extract:'Extraction',merge:'Consolidation',check:'Corroboration',resolve:'Reconciliation',saved:'Reconciliation',retire:'Forgetting',result:'Dream result',memory:'Project memory',notes:'Working notes',human:'Human review',
 index:'Embedding index',original:'Working notes',search:'Similarity search',peers:'Similarity search',current:'Current state',agent:'Project agent',existing:'Consolidation',overview:'Overview',sync:'Embedding index'};
// Each pair is a center in the wide and compact drawings. Let the inputs
// follow the branches, and leave the middle open for shared evidence.
const layout={
 trigger:[25,40,25,48],schedule:[52,40,70,48],
 fresh:[12,101,17,125],prior:[60,110,76,120],original:[32,124,41,200],
 older:[89,171,82,351],extract:[16,209,15,280],lookup:[51,213,50,329],review:[70,210,73,247],
 current:[45,311,48,436],agent:[80,284,76,459],search:[21,305,17,382],
 retire:[87,398,84,614],check:[67,395,56.5,591],merge:[14,490,17,676],index:[10,407,19,497],peers:[29,407,28,584],
 resolve:[29,564,16,783],publishers:[89,484,84,706],existing:[68,475,52,706],saved:[57,540,51,808],
 overview:[15,640,16,908],result:[47,660,49,915],human:[85,634,83,933],
 memory:[50,740,48,1020],sync:[22,760,17,1095],notes:[78,770,82,1080]
};
const outputs=['memory','notes','human','sync','overview'];
const instructions={
 trigger:'Process all pending chat at any time. The automatic trigger stays unchanged.',
 schedule:'Readiness runs at 100%. Time checks for unread chat at the chosen time. Delayed readiness checks for 100% at that time.',
 publishers:'The memory agent can add publishers it cites in a completed Dream. Every source still needs evidence for the specific fact.',
 lookup:'The first scan uses project agent hints when available. Both Consolidation and Reconciliation branches, Corroboration and Forgetting can research relevant files. Depth limits each node independently. Adjust file and documentation access in Budget.',
 index:'Embedded counts eligible memories with a compatible vector for this model. Disk size covers all saved models for this project. Changing the dream model does not require re-embedding.',
 original:'Current state uses the original text in STATE, DECISIONS and PREFERENCES. Generated sections are excluded.',
 current:'Atlas gathers dated chat updates, original notes and relevant file excerpts once. Dashed arrows show which checks can use that context. A version number alone cannot verify behavior.',
 agent:'Selected facts, decisions, procedures and episodes become lookup questions. An entry in both queues is asked once. If neither queue has questions, a comparison can request hints. Your working chat stays unchanged.',
 search:'Find saved memories related to each new claim. Combine keyword and vector results with model suggestions when available. Send matches to new-claim Consolidation.',
 peers:'Rare terms carry more weight. Flat cosine scores are discounted. Vector-only pairs must be a nearest match in one direction or in the top five in both directions. Keyword and model suggestions are independent. For small projects, an economy model also looks for opposing claims across the entire permitted list. Reuse earlier exclusions for unchanged pairs. Fresh model suggestions and review findings can bring a pair back.',
 existing:'Compare related memories with findings from Corroboration and Forgetting. Merge duplicates, combine complementary guidance and keep independent entries separate. Investigate uncovered pairs before deciding. Forward possible conflicts for reconciliation.',
 overview:'Show the latest cited status, blockers and next step. Keep the previous report when no new status is supported.',
 sync:'Refresh changed vectors after publication. Remove retired entries from every encoder. Disk size includes all saved models for this project.',
 prior:'Needs review and Older entries filter the same project memories. An entry in both is checked once. The two queues can run even when the chat covers a different topic.',
 fresh:'Unread chat through the start of this run. Working notes supply context separately.',
 review:'Eligible flags come from saved project memory. Priority reflects importance and time since the last check. A weak match cannot change a claim.',
 older:'Facts and procedures are due after 7, 30 or 90 days depending on volatility. Episodes are due after 90 days. Age alone never retires an entry.',

 extract:'Extract durable claims and dated status changes from chat only.',
 merge:'Compare meaning across categories. Research scope and exceptions, combine compatible guidance and send only possible conflicts to Reconciliation.',
 check:'Atlas can verify a concrete rule from current code or a procedure from project documentation. Your chat can settle design choices. Only unresolved choices need your judgment.',
 saved:'Compare saved entries about the same subject. Check scope and evidence before acting. A fresh user correction can supersede an inference. Unresolved conflicts go to human review.',
 resolve:'Investigate conflicting guidance. Apply a direct user correction, retain compatible scopes or flag the decision for review.',
 retire:'Compress removes incidental details and preserves the rule. Retirement removes an obsolete entry. Decisions, preferences and episodes need direct user corrections to retire. Approved entries stay protected. Age alone cannot retire a memory. Low-importance details may retire if easily recovered from current code.',
 result:'Write and check one memory per merge group, then validate access and save the batch. An interrupted dream leaves saved guidance intact.',
 memory:'New counts standalone additions. Each merged group counts as one update, even when its ID changes. Expand the output to inspect the originals.',
 notes:'After publication, sync changed managed sections of STATE, DECISIONS, PREFERENCES and FOCUS when connected. Preserve local edits. AGENTS.md stays unchanged.',
 human:'Conflicts and consequential choices come here. Missing evidence alone leaves the entry in Needs review.'
};
const number=n=>n.toLocaleString();
const amount=(n,word)=>number(n)+' '+word+(n===1?'':'s');
export const percentLabel=p=>(p.characters&&!p.percent?'<1':p.percent)+'%';
const message=s=>'<p class="df-description">'+esc(s)+'</p>';
const chip=(key,text,on)=>'<button type="button" data-flow="'+key+'" aria-pressed="'+!!on+'">'+text+'</button>';
const select=(name,title,options,value)=>'<label>'+title+'<select name="'+name+'">'+options.map(x=>{
 const [id,label]=Array.isArray(x)?x:[x,x];
 return '<option value="'+esc(String(id))+'" '+(id===value?'selected':'')+'>'+esc(String(label))+'</option>';
}).join('')+'</select></label>';

// The banner and node indicators use the same active work. Pagination
// belongs to assessment, never to the preceding workspace investigation.
const researchNodes={merge:'incoming',existing:'consolidation',check:'corroboration',retire:'forgetting',resolve:'reconciliation',saved:'saved'};
const researchFor=(f,id)=>f?.investigation?.branches?.[researchNodes[id]];
const roundsOf=report=>report?.rounds||Object.values(report?.branches||{}).flatMap(b=>b.rounds);
const fileReads=report=>(report?.scanned||0)+roundsOf(report).reduce((n,r)=>n+(r.scanned||0),0);
function activeSteps(run){
 const f=run?.flow;
 if(!f||run.status!=='running')return [];
 if(run.committing||f.phase==='validating')return ['result'];
 if(run.nodes){
  const active=Object.keys(run.nodes).filter(id=>run.nodes[id]==='running');
  if(f.agent==='running'&&!active.includes('agent'))active.push('agent');
  return active;
 }
 if(f.agent==='running')return ['agent'];
 if(f.phase==='researching')return Object.keys(researchNodes).filter(id=>researchFor(f,id)?.status==='running');
 if(f.phase==='investigating')return ['lookup'];
 if(f.phase==='extracting')return ['extract'];
 if(f.phase==='searching'||f.phase==='retrieving')return ['search'];
 if(f.phase==='analyzing')return [f.extracted&&'merge',f.corroboration?.length&&'check',f.forgetting?.length&&'retire',f.investigation?.branches?.reconciliation&&'resolve'].filter(Boolean);
 if(f.phase==='consolidatingSaved')return ['existing'];
 if(f.phase==='reconcilingSaved')return ['saved'];
 if(f.phase==='reconciling')return ['resolve'];
 if(f.phase==='validating')return ['result'];
 return [];
}
function turnLabel(report){
 const n=report?.rounds?.length;
 return n?'Turn '+n+' of '+report.depth:'Scanning files';
}

export function flowSteps(data,past,preview){
 const {settings:s,available,latest:r,names}=data;
 const f=past?r?.flow:null,stage=f?.phase,done=r?.status==='completed'&&!!f;
 const failed=f&&['failed','canceled'].includes(r.status);
 const state=!f||f.phase==='retrieving'?'Not reached':failed?'Stopped':done?'Complete':'Running';
 const selecting=r?.nodes&&past?r.nodes.current!=='done':['extracting','searching','retrieving','investigating'].includes(stage);
 const saving=done?'Complete':failed?'Not saved':stage==='validating'?'Validating':'Not reached';
 const steps={},put=(id,status,items=[],detail='')=>{steps[id]={status,items,detail};};
 const rows=(ids,action)=>ids.map(id=>[id,action]);
 const pool=f||available;
 const checks=f?.checks||[],flagged=f?.corroboration??checks.filter(id=>pool.review.includes(id)),
  due=f?.forgetting??checks.filter(id=>pool.older.includes(id)),outcomes=new Map(f?.outcomes.map(o=>[o.id,o.result]));
 const changed=done?r.items:[],corrections=changed.filter(id=>names[id]?.replaces);
 const confirmed=checks.filter(id=>outcomes.get(id)==='supported');
 const conflicts=changed.filter(id=>names[id]?.conflict);
 const batch=f||preview?.inputs||s.inputs;
 const evidence=!past&&s.checking?'Checking…':batch?.messages?amount(batch.messages,'message'):batch?amount(Object.values(batch.counts).reduce((a,b)=>a+b,0),'excerpt'):
  s.empty?'No unread chat':s.pressure?number(s.pressure.characters)+' chars':s.enabled?'New chat':'Recent chat';
 put('fresh',evidence,[],batch?chatSummary(batch):'');
 const verdict={supported:'Supported',unresolved:'Still open',conflict:'Human review',replaced:'Replaced',contradicted:'Contradicted'};
 for(const id of ['review','older']){
  const ids=pool[id],picked=id==='review'?flagged:due,held=ids.filter(k=>!picked.includes(k));
  const items=picked.map(k=>[k,verdict[outcomes.get(k)]||(done?'Checked':'Selected')]);
  put(id,!ids.length?'None eligible':f?picked.length+' of '+ids.length:ids.length+' eligible',items.concat(rows(held,f&&!selecting?'Deferred':'Eligible')));
 }
 const saved=f?.saved,selected=saved?.pairs.slice(0,saved.selected)||[];
 const prior=f?[...new Set([...f.compared,...checks,...(saved?.candidates||selected).flatMap(p=>[p.id,p.target])])]:available.permitted||[];
 put('prior',selecting?'Selecting…':number(prior.length)+(f?' selected':' eligible'),rows(prior,f?'Selected':'Eligible'));
 const domains=f?f.publishers?.domains:available.publishers?.entries.filter(e=>!e.blocked).map(e=>e.domain);
 const webOn=f?f.publishers?.enabled:s.webAvailable&&s.webEnabled;
 put('publishers',f&&!f.publishers?'Not recorded':!webOn?'Off':domains?.length?amount(domains.length,'site'):'No sites');
 steps.publishers.output=!webOn?steps.publishers.status:domains?.join(', ')||'No saved publishers';
 steps.publishers.routes={check:steps.publishers.status,retire:steps.publishers.status};
 put('lookup',stage==='investigating'&&!failed?'Running':f?f.investigation?.status||'':s.workspace?.enabled?'Read only':'Off');
 const enabled=f?f.baseline?.length||f.files?.length:s.notes&&!preview?.once;
 put('original',enabled?'Original':'Off',[],f?[...(f.baseline||[]),...(f.files||[])].map(n=>n+'.md').join(' · '):'');
 // The project switch is independent of the recorded consultation.
 // Consultation may finish before extraction when there are review leads.
 const setting=s.workspace?.consult?'On':'Off';
 const consultation=({off:'Off',unneeded:'Not needed',consulted:'Consulted',offline:consultationFailure[f?.agentFailure]||'No reply',running:failed?'Stopped':'Running'})[f?.agent];
 const fallback=!f||r.status==='running'?setting:failed&&selecting?'Not reached':'Not recorded';
 put('agent',consultation||fallback,rows(f?.agent==='offline'?[]:f?.questions||[],'Asked'),f?.hints!=null?amount(f.hints,'search hint'):'');
 put('index',encoderName(f?f.encoder:s.embedding),[],f?.index?f.index.reused+' reused · '+(f.index.indexed-f.index.reused)+' newly embedded':'');
 const matches=f?.matches||[];
 const hitCount=matches.filter(m=>m.ids.length).length;
 put('search',stage==='searching'&&!failed?'Running':f?.matches?hitCount+' matched':failed?'Stopped':'Not reached',
  matches.flatMap((m,i)=>{
   const target=names[m.candidate]?m.candidate:m.action==='duplicate'?m.target:m.candidate;
   const title='Claim '+(i+1);
   const header=names[target]?[ [target,title+(m.action==='duplicate'?' · Duplicate':m.ids.length?'':' · Unmatched')] ]:[];
   return header.concat(m.ids.filter(id=>id!==target).map(id=>[id,title+(f.compared.includes(id)?' · Compared':' · Matched')]));
  }),
  f?.matches?hitCount+' of '+matches.length+' claims matched':'');
 const related=saved?.candidates?.filter(p=>p.search)??f?.peerRanking?.pairs??f?.ranking?.pairs??[];
 put('peers',saved?amount(related.length,'pair'):'Not reached',
  related.flatMap(({id,target},i)=>[[id,'Pair '+(i+1)],[target,'Pair '+(i+1)+' · Suggested pair']]));
 const seedCount=f?.investigation?.initial??f?.investigation?.files.length??0;
 const status=f?.hasStatus?f.statusAt?date(f.statusAt):'Reported':'No status change';
 put('current',f?.staged&&!selecting?'Complete':'Not reached',[],
  f?.staged&&!selecting?[status,amount(f.baseline?.length||0,'baseline note'),amount(seedCount,'file excerpt')].join(' · '):
   stage==='investigating'||f?.agent==='running'?'Waiting for Workspace':'');
 const projected=done&&f.hasStatus&&s.projection?.id===r.id&&s.overview&&s.overview.asOf===f.statusAt?s.overview:null;
 put('overview',done?projected?'Updated':f.hasStatus?'Reported':'Unchanged':saving,[],
  projected?[status,projected.summary,projected.blockers&&'Blockers · '+projected.blockers,projected.nextStep&&'Next · '+projected.nextStep].filter(Boolean).join(' · '):done&&f.staged?status:'');
 const sync=done&&s.indexResult?.id===r.id?s.indexResult:null;
 put('sync',done?sync?sync.failed?'blocked':sync.indexed+' indexed':'Skipped':saving,[],sync&&!sync.failed?sync.missing+' missing · '+amount(sync.requests,'request'):'');
 const excerpts=batch?Object.values(batch.counts).reduce((n,v)=>n+v,0):0;
 // Proposals and checks share evidence. Publication waits for every page.
 const analyzed=done||stage==='validating'&&!failed;
 const pending=failed&&!(f.staged&&selecting)?'Stopped':'Not reached';
 const compared=f?.compared||[];
 const reasons={noCitation:f?.investigation?.status==='off'?'File research off · No citation':'No citation in verdict',indirect:'No independent evidence',repeated:'Same evidence as before',
  partial:'Only part of the claim is supported',history:'Past event unverified',intent:'Intent unconfirmed',
  disagreement:'Evidence disagrees',webQuote:'No matching quote',webAuthority:'Needs stronger sources',missing:'No relevant evidence',insufficient:'Insufficient evidence',protected:'Protected entry',citationLimit:'Citation limit reached'};
 const byId=new Map(f?.outcomes.map(o=>[o.id,o]));
 const checked=id=>{
  if(!outcomes.has(id)&&!analyzed)return failed?'No verdict':'Pending';
  const outcome=byId.get(id);
  if(outcome?.documentProposed&&outcome.result==='unresolved'&&!done)return failed?'Document correction · Not saved':'Document correction · Pending publication';
  const support={document:'Verified in project documents',web:'Verified against public sources',implementation:'Implementation verified',user:'Confirmed in chat',userAndFiles:'Verified in chat and code',files:'Verified in files'};
  const label=done&&f.combined?.some(c=>c.id===id)?'Merged':outcome?.result==='unresolved'?'Still open · '+(reasons[outcome.reason]||'Insufficient evidence'):
   outcome?.result==='supported'&&support[outcome.support]||verdict[outcome?.result]||'Checked';
  if(outcome?.file&&outcome.result==='contradicted'&&names[id]?.kind==='decision')return 'Implementation differs · '+fileLabel(outcome.file);
  return label+(outcome?.findings?' · '+amount(outcome.findings,'research lead'):'')+(outcome?.file?' · '+fileLabel(outcome.file):'');
 };
 put('extract',f?amount(excerpts,'excerpt'):'Not reached',rows(changed,'Saved'),
  f?amount(excerpts,'excerpt')+' prepared for comparison.'+
   (analyzed&&f.extracted!=null?' '+amount(f.extracted??matches.length,'candidate')+' passed the initial checks.':'')+
   (done?' '+changed.length+' saved.':''):'');
 const duplicates=new Set(f?.duplicates);
 const deduped=r?.duplicates??duplicates.size;
 const enriched=done?confirmed.filter(id=>compared.includes(id)):[];
 const combined=done?enriched.length?'Added evidence to '+enriched.length+' existing '+(enriched.length===1?'entry':'entries'):'No evidence merged into existing entries':'';
 const mergeRows=compared.map(id=>[id,!analyzed?failed?'Stopped':'Comparing':enriched.includes(id)?'Evidence added':duplicates.has(id)?'Already saved':'Compared']);
 mergeRows.sort((a,b)=>Number(a[1]==='Compared')-Number(b[1]==='Compared'));
 put('merge',analyzed?compared.length+' compared':f?state:'Not reached',mergeRows,
  analyzed?[combined,compared.length+' compared',amount(deduped,'duplicate')].filter(Boolean).join(' · '):'');
 const open=f?.staged?f.outcomes.filter(o=>o.human&&o.result!=='replaced').map(o=>o.id):flagged.filter(id=>['unresolved','contradicted'].includes(outcomes.get(id)));
 const support=flagged.filter(id=>outcomes.get(id)==='supported');
 const checking=ids=>!f||selecting||failed?pending:ids.length?'Running':'Skipped';
 const checkStatus=analyzed&&flagged.length?flagged.length+' checked':checking(flagged);
 put('check',checkStatus,flagged.map(id=>[id,checked(id)]),
  analyzed?flagged.length?flagged.length+' checked · '+support.length+' supported · '+open.length+' sent to human review.':'No flagged entries selected.':
  f&&!failed&&flagged.length?flagged.filter(id=>outcomes.has(id)).length+' of '+flagged.length+' checked.':'');
 const applied=corrections.filter(id=>!names[id].conflict);
 put('resolve',done?applied.length?amount(applied.length,'correction'):'No corrections':analyzed?'Validating':pending,
  corrections.flatMap(id=>[[names[id].replaces,'Previous'],[id,names[id].conflict?'Conflict':'Replacement']]),
  done?applied.length+' replaced · '+conflicts.length+' sent to human review.':'');
 put('saved',done?saved?saved.selected?'Complete':'Skipped':'Not recorded':pending,
  selected.flatMap(p=>rows([p.id,p.target],p.result||'Selected')));
 if(stage==='searching'&&!failed&&saved?.toScreen)steps.peers.summary=saved.screened+'/'+saved.toScreen+' pairs';
 if(stage==='reconcilingSaved'&&!failed)steps.saved.summary=saved.checked+'/'+saved.selected+' pairs';
 if(f?.staged&&saved&&saved.selected===0)steps.saved.status='Skipped';
 const retired=f?.retired||[],merged=(f?.combined||[]).map(x=>x.id);
 const candidates=(f?.existingActions||[]).filter(x=>x.action==='duplicate'&&!retired.includes(x.id)).map(x=>x.id);
 const pairs=[...new Set([...candidates,...merged])];
 const retention=id=>{
  const outcome=byId.get(id);
  if(!done){
   if(!outcome)return checked(id);
   return (outcome.compress?'Compression proposed':outcome.obsolete||outcome.recoverable?'Retirement candidate':'No retirement proposed')+' · '+checked(id);
  }
  if(retired.includes(id))return 'Retired';
  if(f.compressed?.includes(id))return 'Compressed · '+checked(id);
  if(outcome?.compress&&outcome.held)return 'Kept · '+(holdReasons[outcome.held]||'Compression skipped');
  if(merged.includes(id))return 'Combined';
  if(applied.some(next=>names[next].replaces===id))return 'Replaced';
  return 'Kept · '+checked(id);
 };
 put('retire',done&&due.length?retired.length+' retired':analyzed&&due.length?'Validating':checking(due),
  due.map(id=>[id,retention(id)]),
  done?due.length?due.length+(due.length===1?' older entry':' older entries')+' examined · '+retired.length+' retired.':'No older entries selected.':'');
 put('existing',done?pairs.length?merged.length+' combined':'Skipped':analyzed?'Validating':pending,
  pairs.map(id=>[id,merged.includes(id)?'Combined':'Kept separate']),
  done?pairs.length?amount(pairs.length,'candidate')+' · '+merged.length+' combined':'No duplicates to combine.':'');
 if(saved?.candidates){
  const n=saved.candidates.length;
  if(stage==='consolidatingSaved'&&!failed)steps.existing.summary=saved.classified+'/'+n+' pairs';
  if(saved.selected!=null)steps.existing.status=n||checks.length?'Complete':'Skipped';
 }
 if(f?.staged){
  if(stage==='extracting')steps.extract.status=failed?'Stopped':'Running';
  if(selecting)steps.merge.status=pending;
  if(!f.extracted&&!selecting)steps.merge.status='Skipped';
  if(done)steps.merge.detail=amount(f.extracted??matches.length,'candidate')+' · '+amount(deduped,'duplicate')+' · '+changed.length+' saved';
  for(const id of ['older','review'])for(const row of steps[id].items)if(f.deferred?.includes(row[0]))row[1]='Same evidence';
 }
 const writes=[...rows(merged,'Combined'),...rows(changed,'Saved'),...rows(confirmed,'Evidence added'),...rows(retired,'Retired')];
 const publication=done?writes.length?amount(writes.length,'change')+' saved to project memory.':'Project memory stayed unchanged.':failed?'No changes published.':'';
 put('result',done?writes.length?'Published':'No changes':saving,writes,publication);
 put('memory',done?amount(writes.length,'change'):saving,writes,publication);
 const projection=done&&s.projection?.id===r.id?s.projection?.status:null;
 const noteStatus={pending:'Sync in progress.',updated:'Managed notes updated.',unchanged:'Working notes stayed unchanged.',skipped:'No note sync performed.',blocked:'Sync blocked. Check local edits.'};
 put('notes',done?projection||'Not recorded':'Not reached',[],done?noteStatus[projection]||'The sync result was not recorded.':'');
 const savedConflicts=new Set(selected.filter(p=>p.result==='conflict').flatMap(p=>[p.id,p.target]));
 const human=done?[...new Set([...open,...conflicts,...savedConflicts])]:f?[]:available.human;
 put('human',f&&!done?pending:human.length+' open',human.map(id=>[id,savedConflicts.has(id)?'Saved conflict':names[id]?.conflict?'Conflict':done?checked(id):'Needs review']),
  done?human.length?open.length+' unresolved · '+amount(conflicts.length,'conflict'):'No referrals from this dream.':'');
 if(f?.staged){
  const active=activeSteps(r);
  if(!done){
   for(const step of Object.values(steps))if(['Running','Validating','running'].includes(step.status))step.status=failed?'Stopped':'Not reached';
   if(stage==='extracting')steps.search.status='Not reached';
   if(failed&&stage==='searching')steps.search.status='Stopped';
   if(stage==='investigating'&&!failed)steps.lookup.summary=turnLabel(f.investigation);
   if(stage==='researching'||r.nodes){
    for(const id of Object.keys(researchNodes)){
     const branch=researchFor(f,id);
     if(!branch)continue;
     const step=steps[id];
     if(id==='existing'&&branch.status==='done'&&saved?.classified!=null)continue;
     step.summary=branch.status==='running'&&!failed?turnLabel(branch):
      branch.status==='done'?(branch.findings==null?'Awaiting decision':amount(branch.findings,'research lead')):branch.status==='incomplete'?'Incomplete':'Stopped';
     if(id==='resolve')step.items=rows(branch.ids||[],failed?'Stopped':'Comparing');
    }
   }
   if(!r.nodes&&['researching','consolidatingSaved','reconcilingSaved','reconciling','validating'].includes(stage)&&!failed&&f.extracted){
     steps.merge.status='Complete';
     steps.merge.summary=number(f.compared.length)+' matched';
     steps.merge.output=amount(f.extracted,'claim')+' · '+amount(f.compared.length,'comparison');
     steps.merge.routes={resolve:amount(f.reconcile?.length||0,'comparison')};
     steps.merge.items=rows(compared,'Selected');
   }
   for(const id of active)steps[id].status='Running';
  }
  completedOutputs(steps,data,{flagged,due,support,human,confirmed,applied,conflicts,pairs,sync});
  const sources=questionSources(f);
  for(const [from,to] of diagramEdges(data,true)){
   if(to!=='agent'||!steps[from]?.routes)continue;
   steps[from].routes.agent=amount(sources.filter(ids=>ids.includes(from)).length,'question');
  }
  if(r.consultationRoute&&steps.agent.routes){
   // A late consultation happens after the initial workspace scan.
   delete steps.agent.routes.lookup;
   const consumer=r.consultationRoute[1][1];
   if(f.hints)steps.agent.routes[consumer]??=amount(f.hints,'hint');
  }
  if(r.nodes&&!done){
   const running=activeSteps(r);
   for(const [id,value] of Object.entries(r.nodes)){
    const step=steps[id];
    if(!step)continue;
    if(running.includes(id)){
     step.status='Running';
     if(id==='peers'&&saved?.toScreen)step.summary=saved.screened+'/'+saved.toScreen+' pairs';
    }else if(value==='failed'||value==='canceled'){
     step.status=value==='failed'?'Failed':'Stopped';
     step.summary=step.status;
    }else if(value==='waiting'){
     step.status='Not reached';delete step.summary;delete step.output;delete step.routes;
    }else if(value==='done'&&!['agent','lookup','publishers','fresh','original','older','review','prior','index'].includes(id)){
     step.status=(id==='saved'&&!saved?.selected||id==='resolve'&&f.incomingConflicts?.length===0)?'Skipped':'Complete';
    }
   }
   if(f.agent==='running'&&r.status==='running')steps.agent.status='Running';
  }
  // A failed publication does not undo the recorded decisions of earlier nodes.
  if(failed){
   for(const [id,summary] of Object.entries({human:'0 sent',memory:'0 written',overview:'Unchanged',notes:'Unchanged',sync:'No update'})){
    const output={human:'No referrals sent',memory:'No changes saved',overview:'Overview unchanged',notes:'Working notes unchanged',sync:'No post-run index update'}[id];
    steps[id]={status:'Skipped',summary,output,routes:{},items:[]};
   }
   if(r.nodes?.result==='done'){
    const status=r.status==='failed'?'Failed':'Stopped';
    Object.assign(steps.result,{status,summary:'Not published',output:status==='Failed'?'Publication failed · 0 changes saved':'Stopped before publication',routes:{}});
   }
  }else if(!done&&r.nodes?.result==='done'){
   Object.assign(steps.result,{status:'Validating',summary:'Validating sources'});
  }
  if(r.status==='failed'){
   for(const step of Object.values(steps)){
    if(step.status==='Stopped')step.status='Interrupted';
    if(step.summary==='Stopped')step.summary='Interrupted';
    for(const row of step.items)if(row[1]==='Stopped')row[1]='Interrupted';
   }
   if(f.failedNode&&steps[f.failedNode])steps[f.failedNode].status=steps[f.failedNode].summary='Failed';
  }
 }
 return steps;
}

// Project the recorded run only. A search hit, a check and a write are
// different units. The same memory can belong to both assessment queues.
function completedOutputs(steps,data,{flagged,due,support,human,confirmed,applied,conflicts,pairs,sync}){
 const {latest:r,names}=data,f=r.flow;
 const matches=f.matches||[],suggestions=f.peerRanking?.pairs??f.ranking?.pairs??[],combined=f.combined||[],retired=f.retired||[];
 const files=f.investigation?.files||[],reconcile=f.reconcile||f.compared;
 const entries=n=>n===1?'1 entry':number(n)+' entries';
 const hits=n=>n===1?'1 match':number(n)+' matches';
 const sum=(...parts)=>parts.filter(Boolean).join(' · ');
 const found=new Set(files.slice(0,f.investigation?.initial).flatMap(file=>file.targets));
 const coverage=ids=>ids.length?ids.filter(id=>found.has(id)).length+'/'+ids.length+' with file matches':'No checks';
 const referred=ids=>f.outcomes.filter(o=>ids.includes(o.id)&&o.human&&o.result!=='replaced').length;
 const published=r.status==='completed';
 const selectedWork=!!f.corroboration&&!!f.forgetting;
 const prepared=['researching','analyzing','consolidatingSaved','reconcilingSaved','reconciling','validating','completed'].includes(f.phase);
 const ready=new Set([...triggers,'fresh','original']);
 if(f.extracted!=null)ready.add('extract');
 if(r.nodes){
  for(const [id,status] of Object.entries(r.nodes))if(status==='done')ready.add(id);
  if(r.nodes.merge==='done')ready.add('search');
 }else if(selectedWork)for(const id of ['prior','review','older','index','search','peers'])ready.add(id);
 if(f.agent&&f.agent!=='running')ready.add('agent');
 if(!r.nodes&&prepared)for(const id of ['lookup','current'])ready.add(id);
 for(const [id,m] of Object.entries(f.timings||{})){
  if(steps[id])steps[id].cost=sum((m.ms/1000).toFixed(1)+' s',m.metered&&m.tokens.toLocaleString()+' reported tokens');
 }
 const show=(id,summary,detail,routes={})=>{
  if(!published&&!ready.has(id))return;
  const step=steps[id]??={items:[]};
  step.summary=summary;
  step.output=detail;
  step.routes=routes;
 };
 const saved=f.saved,selectedPairs=saved?.pairs.slice(0,saved.selected)||[];
 const members=[...new Set(selectedPairs.flatMap(p=>[p.id,p.target]))];
 const replaced=selectedPairs.filter(p=>p.result==='superseded');
 const disputed=selectedPairs.filter(p=>p.result==='conflict');
 const flaggedPairs=new Set(disputed.flatMap(p=>p.flagged||[]));
 const synthesized=new Set(f.synthesized||[]);
 const freshIds=new Set(matches.filter(m=>m.action==='merge').map(m=>m.candidate));
 const freshOutputs=new Set(combined.filter(c=>freshIds.has(c.id)).map(c=>c.target));
 const savedSources=combined.filter(c=>!freshIds.has(c.id));
 const savedParticipants=new Set(saved?.candidates?.filter(p=>p.joined).flatMap(p=>[p.id,p.target]));
 const savedMerges=savedSources.filter(c=>!freshOutputs.has(c.target)||savedParticipants.has(c.id));
 const freshMembers=combined.filter(c=>freshOutputs.has(c.target)).length;
 const savedCount=new Set(savedMerges.map(c=>c.target)).size;
 const savedLabel=savedCount&&savedMerges.length+' into '+savedCount;
 const compressed=f.compressed||[],shortened=compressed.length&&compressed.length+' compressed';
 const proposed=f.outcomes.filter(o=>o.compress).length;
 const compressLabel=published?shortened:proposed&&amount(proposed,'compression proposal');
 const mergeLabel=synthesized.size?combined.length+' into '+synthesized.size:combined.length+' merged';
 const old=new Set([...retired,...replaced.map(p=>p.superseded),...combined.map(c=>c.id),...applied.map(id=>names[id].replaces)]);
 const updates=new Set([...matches.filter(m=>m.evidenceAdded&&!old.has(m.target)).map(m=>m.target),...compressed,...confirmed.filter(id=>!old.has(id)),...applied,...replaced.filter(p=>p.updated).map(p=>p.winner),...combined.map(c=>c.target).filter(id=>!synthesized.has(id))]);
 const added=r.items.filter(id=>!updates.has(id)&&!conflicts.includes(id));
 const writes=[...[...synthesized].map(id=>[id,'Synthesized from '+entries(combined.filter(c=>c.target===id).length)]),...added.map(id=>[id,'Added']),...[...updates].map(id=>[id,compressed.includes(id)?confirmed.includes(id)?'Compressed and verified':'Compressed':applied.includes(id)?'Replaced prior entry':combined.some(c=>c.target===id)?'Merged evidence':'Evidence added']),
  ...savedSources.map(c=>[c.id,'Merged into another entry']),...retired.map(id=>[id,'Retired']),...replaced.map(p=>[p.superseded,'Superseded']),...[...flaggedPairs].filter(id=>!updates.has(id)).map(id=>[id,'Flagged for review']),...conflicts.map(id=>[id,'Saved for review'])];
 if(published)steps.memory.items=steps.result.items=writes;
 else{
  steps.memory.items=steps.result.items=[];
  if(selectedWork)steps.prior.status=number(steps.prior.items.length)+' selected';
 }
 // Rewriting a group gives it a fresh ID. Count its destination once,
 // including saved-only groups, and keep absorbed IDs as provenance.
 const headline=sum(added.length+' new',(updates.size+synthesized.size)+' updated',retired.length&&retired.length+' retired',replaced.length&&replaced.length+' superseded',flaggedPairs.size&&flaggedPairs.size+' flagged');
 const changes=sum(headline,shortened,combined.length&&mergeLabel,(conflicts.length+disputed.length)&&amount(conflicts.length+disputed.length,'conflict'));
 const overlap=flagged.filter(id=>due.includes(id)).length;
 const checked=new Set([...flagged,...due]).size;
 const newCount=f.extracted??matches.length;
 const compared=new Set(f.compared);
 const selected=matches.flatMap(m=>m.ids.filter(id=>compared.has(id)));
 const distinct=new Set(selected).size;
 const identified=matches.reduce((n,m)=>n+m.ids.length,0);
 const matched=matches.filter(m=>m.ids.length).length;
 const related=saved?.candidates?.filter(p=>p.search).length??(suggestions.length+(saved?.pairs.length||0));
 const exact=new Set(f.exactDuplicates||matches.filter(m=>m.action==='duplicate').map(m=>m.candidate));
 const repeated=matches.filter(m=>exact.has(m.candidate)).length;
 const draftRows=matches.filter(m=>m.action&&m.action!=='duplicate').map(m=>[m.candidate,
  {add:'Carry forward',merge:'Merge proposed',replace:'Correction',review:'Flag for review'}[m.action]]);
 const notes=f.baseline?.length||0,changed=f.files?.length||0;
 const status=f.hasStatus?'Status reported':'No status change';
 const projected=steps.notes.status.replace(/^./,c=>c.toUpperCase());
 const index=steps.sync.status;
 const resolved=flagged.filter(id=>old.has(id)||support.includes(id)).length;
 const combinedChecks=combined.filter(c=>flagged.includes(c.id)&&!support.includes(c.id)).length;
 const otherChanges=resolved-support.length-combinedChecks;
 const open=flagged.length-resolved;
 const rate=(count,total,verb)=>total?count+'/'+total+' '+verb:'Skipped';
 const missingLabel=ids=>{
  const n=f.outcomes.filter(o=>ids.includes(o.id)&&o.reason==='noCitation').length;
  return n?sum(amount(n,'verdict')+' without citations',f.investigation?.status==='off'&&'File research off'):'';
 };
 // Keep the output records first. Only reference text already in the report.
 if(matches.length||f.claimIds?.length){
  const claims=matches.length?matches:f.claimIds.map(candidate=>({candidate}));
  const incoming=claims.map((m,i)=>[m.candidate,'Claim '+(i+1)]);
  steps.extract.items=incoming.map(([key,label],i)=>[names[key]?key:claims[i].target||key,label]);
  if(published||r.nodes?.merge==='done'||!r.nodes&&steps.merge.status==='Complete'){
   steps.merge.items=claims.map((m,i)=>{
    const prefix='Claim '+(i+1)+' · ';
    if(exact.has(m.candidate)||f.incomingConflicts&&m.action==='duplicate')
     return [m.target||m.candidate,prefix+'Already saved'+(m.evidenceAdded||confirmed.includes(m.target)?' · Evidence added':'')];
    if(!f.incomingConflicts||m.conflicts?.length)return [m.candidate,prefix+'To Reconciliation'];
    const merged=m.joined&&combined.find(pair=>pair.id===m.candidate)?.target;
    const label=merged?'Merged':m.held?'Kept separate':({merge:'Merge proposed',add:'New claim',review:'Needs review'}[m.action]||'No verdict');
    return [merged||m.candidate,prefix+label];
   });
  }
  if(!published&&r.nodes?.resolve==='done')steps.resolve.items=draftRows;
  if(!published&&r.nodes?.result==='done')steps.result.items=draftRows;
  if(ready.has('current')||published)steps.current.items=steps.extract.items;
 }
 steps.resolve.items.push(...[...freshOutputs].map(id=>[id,'Merged']),...added.map(id=>[id,'Added']),...conflicts.filter(id=>!names[id]?.replaces).map(id=>[id,'For review']));
 steps.existing.items=steps.existing.items.flatMap(row=>{
  const merged=combined.find(c=>c.id===row[0]);
  return merged?[row,[merged.target,synthesized.has(merged.target)?'Synthesized':'Retained']]:[row];
 });
 for(const id of triggers){
  const fired=(r.ports||[triggerId(f.trigger)]).includes(id);
  show(id,null,fired?'1 range':'Did not trigger this dream',{fresh:fired?steps.fresh.status:'—',prior:fired?steps.prior.status:'—'});
 }
 show('fresh',steps.fresh.status,amount(f.characters||0,'character'),{extract:steps.fresh.status});
 show('original',notes||changed?amount(new Set([...(f.files||[]),...(f.baseline||[])]).size,'file'):'No input',steps.original.detail||'No working notes used',{...(changed?{extract:amount(changed,'changed note')}:{}),current:amount(notes,'baseline note')});
 show('prior',saved?number(saved.entries)+' searched':steps.prior.status,sum(checked+' distinct checks',overlap+' in both queues'),{search:sum(f.ranking?.status==='ranked'&&f.ranking.count+' ranked',entries(f.compared.length)+' compared'),peers:saved?entries(saved.entries)+' searched':steps.prior.status,review:flagged.length+' selected',older:due.length+' selected'});
 show('index',f.index?f.index.indexed+' indexed':steps.index.status,steps.index.detail||steps.index.status||'Index unavailable',{search:f.search?(f.search.vectorQueries===1?'1 vector query':(f.search.vectorQueries||0)+' vector queries'):'No query count',peers:f.index?f.index.indexed+' indexed':steps.index.status});
 show('review',steps.review.status,sum(entries(f.review.length)+' flagged',f.review.length-flagged.length+' deferred'),{check:entries(flagged.length)});
 show('older',steps.older.status,sum(entries(f.older.length)+' eligible',f.older.length-due.length+' deferred'),{retire:entries(due.length)});
 show('extract',amount(newCount,'claim'),sum(amount(newCount,'candidate'),f.extraction?.total>1&&amount(f.extraction.total,'part'),status),{search:amount(newCount,'claim'),current:status});
 show('search',hits(identified),
  sum(hits(identified),matched+' of '+matches.length+' claims matched',identified>selected.length&&(identified-selected.length)+' deferred'),
  {merge:sum(amount(matches.length,'claim'),hits(selected.length),distinct!==selected.length&&distinct+' distinct memories')});
 show('peers',amount(related,'pair'),sum(saved&&amount(saved.total,'candidate pair'),saved?.screened&&saved.screened+' screened',saved?.reused&&saved.reused+' exclusions reused',amount(related,'related pair')),
  {existing:amount(related,'saved pair')});
 if(f.agent&&f.agent!=='running'){
  const destinations={};
  if(f.hints)destinations.lookup=amount(f.hints,'search hint');
  for(const id of Object.keys(researchNodes)){
   const count=researchFor(f,id)?.hints;
   if(count)destinations[id]=amount(count,'hint');
  }
  show('agent',f.hints!=null?amount(f.hints,'hint'):steps.agent.status,
   f.agent==='consulted'?sum(amount(f.questions?.length||0,'question'),amount(f.hints||0,'hint')):f.agent==='offline'?sum(steps.agent.status,!consultationFailure[f.agentFailure]&&'Reason unavailable','Continued without hints'):steps.agent.status,destinations);
 }
 const initial=f.investigation?.initial??files.length;
 show('lookup',initial?amount(initial,'excerpt'):steps.lookup.status,sum(amount(initial,'initial excerpt'),amount(fileReads(f.investigation),'file read')),{current:amount(initial,'excerpt')});
 show('current',f.hasStatus?'Status reported':amount(initial,'excerpt'),steps.current.detail,{resolve:coverage(reconcile),check:coverage(flagged),retire:coverage(due),...(saved?{saved:coverage(members)}:{})});
 const forwarded=amount(newCount-repeated,'claim');
 const heldCount=matches.filter(m=>m.held).length;
 const mergedLabel=freshMembers>2*freshOutputs.size?freshMembers+' into '+freshOutputs.size:freshOutputs.size&&freshOutputs.size+' merged';
 const mergeStatus=published?sum(mergedLabel,heldCount&&heldCount+' kept separate'):freshIds.size&&amount(freshIds.size,'merge proposal');
 show('merge',mergeStatus||forwarded,sum(forwarded+' forwarded',amount(repeated,f.exactDuplicates?'exact duplicate':'duplicate'),mergeStatus),{resolve:forwarded});
 const actionCount=action=>matches.filter(m=>m.action===action).length;
 const carried=published?added.length:actionCount('add');
 const edits=published?applied.length:actionCount('replace');
 const forReview=published?conflicts.length:actionCount('review');
 const duplicates=matches.filter(m=>m.action==='duplicate'&&!exact.has(m.candidate)).length;
 const decisions=sum(mergeStatus,carried&&carried+' kept',edits&&amount(edits,'correction'),forReview&&forReview+' for review',duplicates&&amount(duplicates,'duplicate'))||'No changes';
 show('resolve',decisions,sum(mergeStatus,carried+' carried forward',amount(edits,'correction'),forReview+' for review',duplicates&&amount(duplicates,'duplicate')),{result:decisions});
 if(f.incomingConflicts){
  const disputed=matches.filter(m=>m.conflicts?.length);
  const separate=matches.filter(m=>!m.conflicts&&m.action==='add').length;
  const review=matches.filter(m=>!m.conflicts&&m.action==='review').length;
  const direct=sum(separate&&amount(separate,'new claim'),repeated&&amount(repeated,'exact duplicate'),
   duplicates&&amount(duplicates,'semantic duplicate'),mergeStatus,review&&amount(review,'ambiguous match'));
  const conflicts=disputed.length&&amount(f.incomingConflicts.length,'possible conflict');
  const verdict=sum(direct,conflicts)||'No claims';
  show('merge',verdict,verdict,{...(direct?{result:direct}:{}),...(conflicts?{resolve:conflicts}:{})});
  const count=action=>disputed.filter(m=>m.action===action).length;
  const resolved=sum(count('replace')&&amount(count('replace'),'correction'),count('add')&&count('add')+' compatible',
   count('review')&&count('review')+' for review')||'No conflicts';
  show('resolve',resolved,resolved,disputed.length?{result:resolved}:{});
  if(!disputed.length&&(published||ready.has('resolve')))steps.resolve.status='Skipped';
  steps.resolve.items=steps.resolve.items.filter(([id])=>disputed.some(m=>m.candidate===id||m.conflicts.includes(id)));
  if(steps.current.routes)steps.current.routes.merge=coverage(f.compared);
 }
 const joint=saved?.candidates;
 if(published||(joint&&saved.selected!=null)){
  ready.add('existing');
  const conflicts=saved?.pairs.length||0;
  const deferred=conflicts-(saved?.selected||0);
  const separate=joint?.filter(p=>p.relation==='separate').length||0;
  const related=joint?.filter(p=>['duplicate','complementary'].includes(p.relation))||[];
  const held=related.filter(p=>p.held);
  const breakdown=Object.entries({synthesis:'synthesis withheld',overlap:'overlapping changes',protected:'protected',scope:'scope mismatch',evidence:'earlier evidence rule',citations:'citation limit',text:'text check',duplicateFirst:'deferred for duplicate merge',independent:'independent group members'}).map(([code,label])=>{
   const n=held.filter(p=>p.held===code).length;
   return n&&n+' '+label;
  });
  const joined=related.filter(p=>p.joined).length;
  const count=related.length-joined;
  const changes=published?sum(shortened,savedLabel,count&&amount(count,'pair')+' kept separate',...breakdown):amount(related.length,'related pair');
  show('existing',sum(compressLabel,published?savedLabel:related.length&&amount(related.length,'related pair'),conflicts&&amount(conflicts,'conflict'))||(separate?separate+' independent':'No pairs'),
   sum(amount(conflicts,'possible conflict'),changes,separate+' independent',!joint&&'Earlier run'),
   {...(f.incomingConflicts?{result:sum(changes,support.length&&support.length+' verified',retired.length&&retired.length+' retired')||'No changes'}:{}),
    ...(!f.incomingConflicts||conflicts?{saved:sum(!f.incomingConflicts&&compressLabel,amount(saved?.selected||0,'possible conflict'),deferred&&deferred+' deferred')}:{})});
 }
 if(saved&&(published||ready.has('saved')||saved.selected&&saved.checked===saved.selected)){
  ready.add('saved');
  const summary=sum(replaced.length&&replaced.length+' superseded',disputed.length&&amount(disputed.length,'conflict'));
  const verdicts=sum(summary,...['compatible','uncertain','correction','replaced'].map(result=>{
   const n=selectedPairs.filter(p=>p.result===result).length;
   return n&&({correction:amount(n,'correction'),replaced:n+' replaced'}[result]||n+' '+result);
  }))||(saved.pairs.length?'Deferred':'No conflicts');
  show('saved',verdicts,verdicts,f.incomingConflicts?(saved.selected?{result:verdicts}:{}):{result:sum(summary,shortened,support.length&&support.length+' verified',savedLabel,retired.length&&retired.length+' retired')||verdicts});
 }
 if(!published){
  for(const [id,ids] of [['check',flagged],['retire',due]]){
   const results=f.outcomes.filter(o=>ids.includes(o.id));
   if(results.length!==ids.length||!ids.length&&!ready.has(id))continue;
   const verified=results.filter(o=>o.result==='supported').length;
   const candidates=results.filter(o=>o.obsolete||o.recoverable).length;
   const proposed=id==='check'?results.filter(o=>o.documentProposed&&o.result==='unresolved').length:0;
   const proposals=proposed?proposed+(r.status==='running'?' pending':' unsaved'):'';
   const checked=proposals?sum(verified&&verified+' verified',proposals):rate(verified,ids.length,'verified');
   steps[id].summary=id==='check'?checked:rate(candidates,ids.length,'to retire');
   if(id==='retire'&&compressLabel)steps[id].summary=compressLabel;
   steps[id].output=sum(id==='retire'&&compressLabel,id==='retire'&&amount(candidates,'retirement candidate'),verified+' supported',
    proposals&&(r.status==='running'?proposals+' publication':amount(proposed,'unsaved correction')),
    (results.filter(o=>o.result==='unresolved').length-proposed)+' unresolved',missingLabel(ids));
   steps[id].routes={existing:sum(amount(results.length,'check'),id==='retire'&&compressLabel)};
   steps[id].status='Complete';
  }
  return;
 }
 show('check',rate(support.length,flagged.length,'verified'),
  sum(support.length+' verified',combinedChecks&&combinedChecks+' merged',otherChanges&&otherChanges+' superseded or retired',open+' unresolved',missingLabel(flagged)),
  {existing:sum(amount(flagged.length,'check'),referred(flagged)&&referred(flagged)+' referred')});
 show('retire',shortened?sum(shortened,retired.length&&retired.length+' retired'):rate(retired.length,due.length,'retired'),sum(due.length+' checked',shortened,retired.length+' retired',missingLabel(due)),{existing:sum(amount(due.length,'check'),shortened,retired.length&&retired.length+' retired')});
 const changedIds=new Set([...synthesized,...added,...updates,...retired,...replaced.map(p=>p.superseded),...flaggedPairs,...conflicts]);
 show('result',changedIds.size?amount(changedIds.size,'change'):'No changes',sum(changes,Number.isInteger(f.reviewAfter)&&f.reviewAfter+' flagged after run'),{memory:changes,human:human.length+' referred',overview:steps.overview.status});
 show('memory',headline,changes,{sync:index,notes:projected});
 show('sync',sync&&!sync.failed?sync.indexed+' indexed':index,sum('Local index',sync&&!sync.failed&&Number.isInteger(sync.reused)&&amount(sync.indexed-sync.reused,'new vector'),steps.sync.detail));
 show('human',human.length+' referred',sum(human.length+' referred to you',Number.isInteger(f.reviewAfter)&&f.reviewAfter+' in Needs review'));
 show('notes',projected,steps.notes.detail);
 show('overview',steps.overview.status,steps.overview.detail||steps.overview.status);
}


// Report measured phases across pages and retain the result
// so even a request that finished between polls can be inspected.
export function dreamStatus(data){
 const r=data.latest,f=r?.flow;
 if(!r||r.status==='running'){
  const nodes=activeSteps(r);
  if(r?.nodes&&!r.stopping){
   const titles=nodes.map(id=>{
    const b=researchFor(f,id),s=f.saved;
    const progress=b?.status==='running'&&b.rounds?.length?b.rounds.length+'/'+b.depth:
     id==='extract'&&f.extraction?.total>1?Math.min(f.extraction.done+1,f.extraction.total)+'/'+f.extraction.total+' parts':
     id==='peers'&&s?.toScreen?s.screened+'/'+s.toScreen+' pairs':
     id==='result'&&f.synthesis?.rechecking?'· Checking '+amount(f.synthesis.rechecking,'rewrite'):
     id==='result'&&f.synthesis?.total?'· Synthesizing '+f.synthesis.done+'/'+f.synthesis.total:
     id==='existing'&&s?.classified!=null?s.classified+'/'+s.candidates.length+' pairs':'';
    return destination(id)+(progress?' '+progress:'');
   });
   return {state:'running',title:(f?.retryRange?'File changed · Retrying · ':'')+(titles.join(' · ')||(r.nodes.result==='done'?'Validating sources':'Preparing dream'))+'…',detail:recoverySummary(f)};
  }
  if(f?.phase==='researching'&&!r.stopping){
   const running=nodes.map(id=>{
    const b=researchFor(f,id);
    return (['resolve','saved','existing'].includes(id)?destination(id):labels[id])+(b.rounds.length?' '+b.rounds.length+'/'+b.depth:'');
   });
   return {state:'running',title:running.length?'Researching · '+running.join(' · '):'Preparing assessment…'};
  }
  const title=nodes.map(id=>['resolve','saved','existing'].includes(id)?destination(id):labels[id]).join(' · ')||'Preparing dream';
  const progress=f?.phase==='consolidatingSaved'?' · '+f.saved.classified+'/'+f.saved.candidates.length+' pairs':f?.phase==='searching'&&f.saved?.toScreen?' · '+f.saved.screened+'/'+f.saved.toScreen+' saved pairs':nodes.includes('lookup')?' · '+turnLabel(f.investigation):f?.phase==='analyzing'&&f.pages>1?' · Batch '+f.page+' of '+f.pages:'';
  return {state:'running',title:r?.stopping?'Stopping dream…':title+progress+'…',...(f?.resumedFrom?{detail:recoverySummary(f)}:{})};
 }
 if(r.status!=='completed'){
  if(r.status==='canceled')return {state:'canceled',title:'Dream stopped',detail:'Memory and unread position unchanged.'};
  const range=f?.changedRange||f?.investigation?.files?.[f.failedRange];
  const branch=f&&researchFor(f,f.failedNode);
  const action={search:'file search',request:'model request',open:'file read',compare:'source comparison',validate:'access check'}[branch?.operation];
  const node=f?.failedNode==='assessment'?'Review assessment':f?.failedNode&&labels[f.failedNode]?destination(f.failedNode):f?.phase==='researching'?'Project research':'';
  const where=[node,action&&action+' · Turn '+branch.rounds.length].filter(Boolean).join(' · ');
  const reviewIssue={json:'The model did not return readable JSON.',changes:'The changes list was malformed.',
   checks:'The model omitted the review list.',count:'The review count did not match the request.',
   id:'A review ID was missing, repeated or unknown.',result:'A review verdict was invalid.',
   related:'A related memory ID was invalid.',links:'The links list was malformed.'}[f?.reviewFailure];
  const reason={source:range?f.fileChanged?fileLabel(range)+(f.retryRange?' changed again during validation.':' changed during validation.'):'Could not recheck '+fileLabel(range)+'.':'Atlas could not recheck the source.',
   capacity:'The provider could not fit this request. Try a model with more capacity.',
   access:'The project, provider or permissions changed.',quota:'The provider reached its usage limit.',timeout:'The provider timed out.',
   format:reviewIssue||'The model returned an invalid response.',entry:'No valid entries were returned.',citation:'A citation could not be verified.',
   replacement:'The model selected an invalid replacement.',save:'Atlas could not save the result.',
   research:'Atlas could not complete the workspace lookup.',provider:f?.phase==='researching'?'The exact research error was not recorded.':'The provider request failed.'}[r.reason];
  return {state:'failed',title:'Dream failed'+(where?' · '+where:''),detail:[reason,'Memory and unread position unchanged.',recoverySummary(f)].filter(Boolean).join(' ')};
 }
 const elapsed=Number.isFinite(r.duration)?r.duration<1000?'under 1s':number(Math.round(r.duration/1000))+'s':'';
 const title=['Dream complete',elapsed,Number.isFinite(r.calls)&&amount(r.calls,'model call')].filter(Boolean).join(' · ');
 if(!f)return {state:'complete',title};
 const before=f.review.length,after=f.reviewAfter;
 const checked=f.corroboration?.length??f.checks.filter(id=>f.review.includes(id)).length;
 const movement=!Number.isInteger(after)?'':before!==after?number(before)+' → '+number(after):before?number(before)+' unchanged':'None eligible';
 const review=movement?'Needs review · '+movement:'Needs review';
 const steps=flowSteps(data,true),writes=steps.result.items.length;
 if(steps.result.output)return {state:'complete',title,review,detail:[steps.memory.output,recoverySummary(f),f.retryRange&&'Rechecked after '+fileLabel(f.retryRange)+' changed',checked&&steps.check.summary,f.forgetting?.length&&steps.retire.summary].filter(Boolean).join(' · ')};
 const detail=[before&&checked+' of '+before+(before===1?' flagged entry':' flagged entries')+' checked',
  number(f.compared.length)+(f.compared.length===1?' memory':' memories')+' compared',
  writes?amount(writes,'change')+' saved':'No changes saved'].filter(Boolean).join(' · ');
 return {state:'complete',title,review,detail};
}
function runStatus(data,writable=false){
 const r=data.latest;
 const stop=writable&&r?.id&&r.status==='running'&&!r.committing?
  '<button type="button" data-flow="stop" '+(r.stopping?'disabled':'')+'>'+(r.stopping?'Stopping…':'Stop dream')+'</button>':'';
 const {state,title,review,detail}=dreamStatus(data);
 return '<div class="df-run" data-state="'+state+'" role="status">'+
  '<div class="df-section"><strong><i class="df-dot"></i>'+esc(title)+'</strong>'+(review?'<span>'+esc(review)+'</span>':'')+stop+'</div>'+
  (detail?message(detail):'')+'</div>';
}

// Use ports on the facing edges. A waypoint bends a long wire through
// open space with a continuous tangent, including on the narrower drawing.
const routes={
 'prior-older':['r','t',null,[96,243]], 'prior-review':['b','t'],
 'prior-search':['b','t',[40,181],[56,223]],
 'original-current':['b','t',null,[34,332]],
 'extract-current':['r','l',null,[31,362]], 'current-resolve':['b','t'],
 'prior-peers':['b','t',[38,187]], 'index-peers':['r','l'], 'peers-existing':['r','l'], 'agent-saved':['b','t'],
 'agent-lookup':['l','b'], 'agent-resolve':['b','r'],
 'agent-merge':['b','r'],'current-merge':['b','r'],
 'search-agent':['b','b'],'merge-result':['b','t'],'existing-result':['b','t'],
 'search-merge':['b','t',[20,408],[1.5,497]],
 'review-check':['b','t',[66,300],[63,385]],
 'older-retire':['b','t',[95,288],[96,482]],
 'current-retire':['b','t',[71,350],[73,545]],
 'result-overview':['l','r'], 'result-human':['r','l'],
 'memory-sync':['l','r'], 'memory-notes':['r','l']
};
function connect(map,edges=[]){
 const svg=map.querySelector('.df-wires'),width=map.clientWidth;
 if(!width)return;
 const selected=map.querySelector('[aria-pressed=true]')?.dataset.node;
 const compact=width<830,buttons=[...map.querySelectorAll('[data-node]')];
 const scale=Math.max(compact && width >= 560 ? .86 : 1,...buttons.map(b=>b.offsetHeight/(compact?80:58)));
 const point=([x,y])=>[Math.round(x*width/100),Math.round((y+(y>=90?58:0))*scale)];
 const nodes=new Map();
 map.style.height=Math.ceil((compact?1208:880)*scale)+'px';
 for(const b of buttons){
  const id=b.dataset.node;
  const [x,y]=point(layout[id].slice(compact?2:0));
  b.style.left=x+'px';b.style.top=y+'px';
  nodes.set(id,{id,x,y,w:b.offsetWidth,h:b.offsetHeight});
 }
 const spread={review:{agent:1,check:-1},older:{agent:-1,retire:1},extract:{fresh:-1,original:1,search:-.3},current:{original:-1,lookup:1,check:.48,saved:-.4,resolve:-1.3,retire:1.3},saved:{current:-1,agent:0,existing:1},agent:{review:-1,older:1,resolve:-1.35,saved:-.5,check:.4,retire:1.3},check:{review:0,current:-1,agent:1},result:{saved:1,resolve:-1},retire:{older:1.35,agent:.48,current:-1.35,existing:-1},prior:{trigger:0,review:.5,search:-1,peers:-.25},search:{prior:.6,extract:-.6,index:-.7,merge:.5},peers:{prior:.7,index:-.7}};
 const port=(a,side,b,gap)=>{
  const offset=(spread[a.id]?.[b.id]??Math.sign(b.x-a.x))*a.w*.23;
  if(side==='l'||side==='r')return [a.x+(side==='l'?-1:1)*(a.w/2+gap),a.y];
  return [a.x+offset,a.y+(side==='t'?-1:1)*(a.h/2+gap)];
 };
 const tangent=([x,y],side,len)=>[x+(side==='l'?-len:side==='r'?len:0),y+(side==='t'?-len:side==='b'?len:0)];
 const marker=(id,color)=>'<marker id="df-'+id+'" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse"><path d="M1 1L7 4 1 7" fill="none" stroke="var(--ui-'+color+')" stroke-width="1.4"/></marker>';
 let html='<defs>'+marker('tip','muted')+marker('focus','accent')+'</defs>';
 const active=([a,b])=>a===selected||b===selected;
 const forkX=width*(compact?.465:.385),forkY=(compact?111:98)*scale;
 for(const pair of [...edges].sort((a,b)=>Number(active(a))-Number(active(b)))){
  const [from,to]=pair,a=nodes.get(from),b=nodes.get(to),hot=active(pair);
  if(!a||!b)continue;
  let [start,end,via,small]=routes[from+'-'+to]||(b.y>a.y?['b','t']:['t','b']);
  if(!compact&&from==='existing'&&to==='saved')end='r';
  if(compact&&from==='index'&&to==='peers'){start='b';end='t';}
  if(compact&&from==='peers'&&to==='existing')start='b';
  if(compact&&from==='extract'&&to==='current')end='t';
  if(compact&&to==='older')end='r';
  if(compact&&from==='agent'&&to==='lookup'){start='t';end='r';}
  if(from==='existing'&&to==='agent')start='t';
  const p=port(a,start,b,3),q=port(b,end,a,6);
  if(compact&&from==='search'&&to==='merge')p[0]=a.x-a.w*.25;
  if(compact&&to==='merge'&&from==='search')q[0]=b.x-b.w*.26;
  if(compact&&from==='extract'&&to==='current')q[0]=b.x-b.w*.32;
  if(compact&&from==='original'&&to==='current')q[0]=b.x;
  if(from==='result'&&to==='human')p[1]+=a.h*.22;
  const bend=compact?small:via;
  const length=Math.min(92,Math.hypot(q[0]-p[0],q[1]-p[1])*.38);
  let d;
  if(triggers.includes(from)){
   // An event fans out once. All trigger paths share the final two curves.
   const x=forkX,y=forkY;
   const aBottom=[a.x,a.y+a.h/2+3],bTop=[b.x,b.y-b.h/2-6];
   d='M'+aBottom+' C'+[a.x,y]+' '+[x,y-10]+' '+[x,y]+' C'+[x,y+12]+' '+[b.x,y+5]+' '+bTop;
  }else if(from==='publishers'&&to==='check'){
   const other=nodes.get('retire'),existing=nodes.get('existing');
   const top=Math.max(q[1],other.y+other.h/2);
   const y=(top+Math.min(p[1],existing.y-existing.h/2))/2;
   q[0]=b.x+b.w*.36;
   d='M'+p+' Q'+[p[0],y]+' '+[p[0]-10,y]+' H'+(q[0]+10)+' Q'+[q[0],y]+' '+q;
  }else if(compact&&from==='prior'&&to==='peers'){
   // Pass between Working notes and Needs review, then around Workspace.
   const notes=nodes.get('original'),review=nodes.get('review'),workspace=nodes.get('lookup');
   const x=(notes.x+notes.w/2+review.x-review.w/2)/2;
   const y=notes.y+notes.h/2;
   const left=Math.min(width*.335,workspace.x-workspace.w/2-8);
   const turn=workspace.y-workspace.h/2;
   const lead=Math.min(24,(turn-y)/2);
   d='M'+p+' C'+[p[0],p[1]+24]+' '+[x,y-40]+' '+[x,y-12]+
    ' C'+[x,y+lead]+' '+[left,turn-lead]+' '+[left,turn]+' S'+[left,q[1]-30]+' '+q;
  }else if(compact&&from==='review'&&to==='agent'){
   const older=nodes.get('older'),x=older.x-older.w/2-12;
   p[0]=Math.max(a.x-a.w*.12,Math.min(a.x,x));
   q[0]=b.x;
   d='M'+p+' C'+[p[0],p[1]+10]+' '+[x,p[1]+10]+' '+[x,older.y]+' S'+[q[0],q[1]-22]+' '+q;
  }else if(from==='existing'&&to==='agent'){
   const check=nodes.get('check'),retire=nodes.get('retire');
   const x=(check.x+check.w/2+retire.x-retire.w/2)/2;
   d='M'+p+' C'+[p[0],p[1]-22]+' '+[x,check.y+36]+' '+[x,check.y]+' S'+[q[0],q[1]+25]+' '+q;
  }else if(!compact&&from==='agent'&&to==='lookup'){
   const review=nodes.get('review');
   const y=Math.max(review.y+review.h/2+9,q[1]+10);
   d='M'+p+' C'+[p[0]-35,p[1]]+' '+[q[0],y+18]+' '+q;
  }else if(to==='merge'&&(from==='agent'||from==='current')){
   const peers=nodes.get('peers'),check=nodes.get('check');
   const x=(peers.x+peers.w/2+check.x-check.w/2)/2+(from==='agent'?5:-5);
   const y=compact?peers.y:peers.y+13;
   q[1]+=from==='agent'?7:-7;
   d='M'+p+' C'+[p[0],p[1]+22]+' '+[x,y-82]+' '+[x,y]+' C'+[x,q[1]-14]+' '+[q[0]+24,q[1]]+' '+q;
  }else if(to==='result'&&(from==='merge'||from==='existing')){
   const left=from==='merge',peer=nodes.get(left?'resolve':'saved');
   const x=left?(compact?peer.x+peer.w/2+22:peer.x-peer.w/2-23):peer.x+peer.w/2+22;
   if(left&&!compact)p[0]=a.x-a.w*.25;
   q[0]=b.x+(left?-1:1)*b.w*.38;
   const y=peer.y+peer.h/2+10;
   d='M'+p+' C'+[p[0],p[1]+15]+' '+[x,peer.y-peer.h/2-26]+' '+[x,peer.y]+' C'+[x,y+25]+' '+[q[0],q[1]-26]+' '+q;
  }else if((from==='agent'||from==='current')&&(to==='saved'||to==='resolve')){
   const merge=nodes.get('merge'),state=nodes.get('current'),check=nodes.get('check'),peers=nodes.get('peers');
   const gap=(Math.max(merge.x+merge.w/2,peers.x+peers.w/2)+check.x-check.w/2)/2;
   const lane=compact?gap+(to==='saved'?6:-6)+(from==='agent'?3:-3):
    width*(to==='saved'?(from==='agent'?0.56:0.49):(from==='agent'?0.44:0.405));
   const y=compact?peers.y:from==='current'?merge.y:(state.y+state.h/2+check.y-check.h/2)/2+17;
   const bend=compact?y-74:from==='agent'?y-41:Math.max(p[1]+8,y-32);
   d='M'+p+' C'+[p[0],Math.min(p[1]+32,y-14)]+' '+[lane,bend]+' '+[lane,y];
   if(compact&&to==='resolve'){
    const turn=merge.y+merge.h/2+12;
    d+=' S'+[lane,turn-14]+' '+[lane,turn]+' S'+[q[0],q[1]-28]+' '+q;
   }else if(from==='current'&&to==='resolve'){
    d+=' S'+[q[0],q[1]-18]+' '+q;
   }else if(to==='resolve'){
    d+=' S'+[lane,q[1]]+' '+q;
   }else{
    d+=' S'+[q[0],q[1]-48]+' '+q;
   }
  }else if(bend){
   const [x,y]=point(bend),horizontal=from==='current';
   const h=horizontal?Math.abs(q[0]-p[0])*.18:to==='peers'?(q[0]-p[0])*.09:to==='search'?(q[0]-p[0])*.16:0;
   const v=horizontal?0:Math.min(y-p[1],q[1]-y)*(from==='search'?1.05:.52);
   const c1=tangent(p,start,Math.min(length,Math.abs(start==='r'?x-p[0]:y-p[1])*.72));
   const c2=tangent(q,end,Math.min(length,Math.abs(end==='r'?x-q[0]:q[1]-y)*.72));
   d='M'+p+' C'+c1+' '+[x-h,y-v]+' '+[x,y]+' S'+c2+' '+q;
  }else{
   const t=start==='b'&&end==='t'?Math.abs(q[1]-p[1])*.58:Math.min(length,Math.abs(q[0]-p[0])*.58);
   const endLength=end==='t'?Math.min(t,Math.abs(q[1]-p[1])*.86):t;
   d='M'+p+' C'+tangent(p,start,t)+' '+tangent(q,end,endLength)+' '+q;
  }
  const dash=[...triggers,'current','agent'].includes(from)?' stroke-dasharray="4 4"':'';
  html+='<path d="'+d+'" class="df-clearance"/>';
  html+='<path d="'+d+'" data-from="'+from+'" data-to="'+to+'"'+dash+' class="'+(hot?'hot':'')+'" marker-end="url(#df-'+(hot?'focus':'tip')+')"/>';
 }
 const forkColor=triggers.includes(selected)||['fresh','prior'].includes(selected)?'accent':'muted';
 svg.innerHTML=html+'<circle cx="'+forkX+'" cy="'+forkY+'" r="3" fill="var(--ui-'+forkColor+')" />';
}

const typeBadge=kind=>kind?'<span class="memory-kind">'+esc(kind[0].toUpperCase()+kind.slice(1))+'</span>':'';
// Time is the next local check, which may find no eligible work.
export function scheduleSummary({mode,pressure,nextSlot,paused,projectPaused},now=Date.now()){
 if(projectPaused&&triggerId(mode)==='schedule')return 'Paused';
 if(triggerId(mode)!=='schedule'){
  const label={automatic:'Readiness',delayed:'Delayed',scheduled:'Time'}[paused?.mode];
  return label?label+' · Off':'Off';
 }
 const percent=pressure?percentLabel(pressure):'';
 if(mode==='automatic')return percent||'Readiness';
 const minutes=Math.ceil((nextSlot-now)/60000);
 const days=Math.floor(minutes/1440),hours=Math.floor(minutes/60)%24;
 const left=days?[days+'d',hours&&hours+'h']:[hours&&hours+'h',minutes%60&&minutes%60+'m'];
 const countdown=!nextSlot?'Ended':minutes<=0?'Due':'in '+left.filter(Boolean).join(' ');
 return mode==='delayed'&&percent?percent+' · '+countdown:countdown;
}
function triggerInfo(data,past){
 const {settings:s,latest}=data,run=past&&latest?.flow;
 const mode=run?run.trigger:s.mode;
 const p=mode==='scheduled'?null:run?run.pressure:s.pressure;
 const title=mode==='rerun'?'Rerun':mode==='once'?'Run once':mode==='manual'?'Manual':scheduleTypes.find(([value])=>mode===value)?.[1]||(s.enabled?'Legacy':'Off');
 const text=run?date(latest.started||latest.at):s.projectPaused?s.reason:s.calendar&&!s.restart?title+' · '+(s.nextSlot?'Next check '+date(s.nextSlot):'Schedule ended'):s.automaticNext&&(!s.reason||s.canPreview)?'Automatic dreams resume after '+date(s.automaticNext)+'. Manual runs are available.':s.reason||
  (!s.enabled?'Tracking is off.':!mode?'Earlier schedule active.':p?.due?mode==='manual'?'Ready to dream':'Ready after idle and power checks':p?.characters?number(p.limit.characters-p.characters)+' more characters until ready':'Waiting for new evidence.');
 return {title,text,p};
}
function chatSummary(inputs){
 const {counts,first,last,messages}=inputs;
 const time=first?date(first)+(last!==first?' – '+date(last):''):'';
 const split=messages!==(counts.user||0)+(counts.assistant||0);
 const unit=split?' excerpt':' message';
 return [split&&messages!=null?amount(messages,'message'):'',counts.user&&amount(counts.user,'user'+unit),
  counts.assistant&&amount(counts.assistant,'assistant'+unit),time,
  inputs.omittedImages&&amount(inputs.omittedImages,'image')+' excluded'].filter(Boolean).join(' · ')||'No chat in this batch';
}
const fileLabel=({path,start,end})=>path+' · L'+start+(end!==start?'–'+end:'');
function fileInventory(data,f,writable,row,branch){
 if(f){
  const report=branch||f.investigation;
  if(!report||report.status==='off')return row('lookup','Project files','Research off');
  if(report.status==='unneeded'&&!roundsOf(report).length)return row('lookup','Project files',report.guide?'Checked AGENTS.md · No code search needed':'No file check needed');
  const rounds=(report.rounds||[]).map((round,i)=>{
   const last=i===report.rounds.length-1;
   const progress=last&&report.status==='stopped'?'Interrupted':round.failed?'Unavailable':
    last&&report.status==='running'?(data.latest.status==='running'?'Running':'Interrupted'):
    round.requests?esc((round.tools||['search']).join(', '))+' · '+amount(round.added,'new excerpt'):'Finished';
   const input=Number.isSafeInteger(round.characters)?' · '+amount(round.excerpts,'excerpt')+' · '+number(round.characters)+' input characters':'';
   return '<code>Turn '+(i+1)+' · '+progress+input+'</code>';
  }).join('');
  const items=report.files.map(file=>'<code>'+esc(fileLabel(file))+'</code>').join('');
  const reads=fileReads(report),requested=branch?branch.ids.length:report.requested;
  const summary=[report.reusedQuestions&&'Reused evidence for '+amount(report.reusedQuestions,'question'),report.hints?amount(report.hints,'project agent hint'):'',report.guide?'Checked AGENTS.md':'',reads?amount(reads,'file read'):'',report.findings!=null?amount(report.findings,'research lead'):'',
   requested?report.covered+' of '+requested+' checks with file matches':'',report.limited?'Search limit reached':'',report.files.length?amount(report.files.length,'excerpt')+' selected':report.status==='running'?'':'No matching excerpts'].filter(Boolean).join(' · ');
  const log=rounds&&report.status!=='running'?'<details><summary>'+amount(report.rounds.length,'turn')+'</summary>'+rounds+'</details>':rounds;
  return row('lookup',branch?'Research':'Project files',summary,log+(report.files.length>4?'<details><summary>Matched excerpts</summary>'+items+'</details>':items));
 }
 const {workspace:w,pending}=data.settings;
 if(!w)return row('lookup','Project files','Unavailable · Link a project folder to the current conversation.');
 const edit=writable&&!pending&&data.latest?.status!=='running'&&w.provider;
 const depth=w.enabled&&edit&&data.settings.staged?'<div class="df-age"><label>Investigation depth <input type="number" name="depth" required min="0" max="20" step="1" value="'+(w.depth??6)+'"></label><button type="button" data-flow="depth">Save depth</button><small>0–20 turns per node · 0 uses local search only</small></div>':'';
 const docs=w.enabled&&edit?'<button type="button" data-flow="docs">'+(w.docs?'Exclude':'Include')+' documentation &amp; manifests</button>':'';
 const action=writable&&!pending&&data.latest?.status!=='running'&&w.provider?
  '<button type="button" data-flow="files" aria-pressed="'+w.enabled+'">'+(w.enabled?'Disable':'Enable')+' file checks</button>':'';
 return row('lookup','Project files',w.enabled?w.docs?'Guide, code, Markdown, text & manifests · Read only':'Guide & code · Read only':'Off',
  '<code>'+esc(w.folder)+'</code><div class="df-file-policy">AGENTS.md and source code. Optional files include Markdown, RST, TXT, VERSION, package.json, Cargo.toml and pyproject.toml. Relevant filenames and excerpts may go to '+esc(w.provider||'the memory provider')+', including automatic runs.</div><div class="df-actions">'+action+docs+'</div>'+depth);
}
function sourceInventory(data,past,preview,writable,id){
 const {settings:s,latest}=data,f=past&&latest.flow;
 const batch=f||preview?.inputs||s.inputs;
 const row=(symbol,label,value,extra='')=>'<div>'+icon(symbol)+'<strong>'+label+'</strong><span>'+esc(value)+extra+'</span></div>';
 const files=[...new Set([...(f?.baseline||[]),...(batch?.files||[])])];
 const value=files.length?files.map(n=>n+'.md').join(' · '):past?'None included':preview?.once?'Recent chat only':s.notes?'Current state only':'Off';
 const actions=id==='original'?row('notes','Working notes',value):fileInventory(data,f,writable,row,researchFor(f,id));
 return '<div class="df-sources">'+actions+'</div>';
}
const encoderNames={local:'Apple · On device',e5:'E5 · On device',openai:'OpenAI API',keywords:'Keywords only'};
const encoderName=id=>encoderNames[id]||id||'';
function metrics(rows){
 return '<dl class="df-metrics">'+rows.filter(([,value])=>value!=null).map(([label,value])=>
  '<div><dt>'+esc(label)+'</dt><dd>'+esc(String(value))+'</dd></div>').join('')+'</dl>';
}
function fileSize(bytes){
 if(bytes<1024)return number(bytes)+' B';
 const mb=bytes>=1024*1024;
 return (bytes/(mb?1024*1024:1024)).toLocaleString(undefined,{maximumFractionDigits:1})+(mb?' MiB':' KiB');
}
export function indexMetrics(stats){
 const {model,bytes,encoder,dimensions}=stats;
 const indexed=stats.reusable??stats.indexed,total=stats.eligible??indexed+stats.missing;
 const keyword=encoder==='keywords';
 return metrics([
  ['Embedded',keyword?'Off':number(indexed)+' of '+number(total)],
  ['Model',keyword?null:model==='apple-sentence'?'Apple sentence embedding':model==='multilingual-e5-small'?'Multilingual E5 Small':model],
  ['Dimensions',dimensions?.length?dimensions.map(number).join(' / '):null],
  ['Index on disk',bytes!=null?fileSize(bytes):null]
 ]);
}
export function searchMetrics(s,f,node='search'){
 const peers=node==='peers';
 const encoder=f?f.encoder:s.embedding,counts=f?.search;
 if(f&&!f.staged)return message('Search details were not recorded for this run.');
 const ranking=peers?f?.peerRanking??(f?.ranking?.pairs?f.ranking:null):f?.ranking;
 if(!peers&&counts?.queries===0&&!ranking)return message('No claims and memories to compare.');
 const keywords=encoder==='keywords'||!peers&&counts?.vectorQueries===0;
 const rows=[['Lexical search',f&&f.flatQueries===undefined?'Keyword overlap':'Weighted keyword overlap']];
 if(!keywords){
  rows.push(['Vector search','Cosine similarity'],['Ranking',peers?'Nearest neighbors':'Reciprocal rank fusion']);
  if(!peers&&counts)rows.push(['Claims using vectors',number(counts.vectorQueries)+' of '+number(counts.queries)]);
 }
 if(!peers&&f?.flatQueries)rows.push(['Low contrast',f.flatQueries+(f.flatQueries===1?' query':' queries')]);
 if(ranking){
  const ranked=ranking.status==='ranked';
  rows.push(['Project ranking',ranked?ranking.model+' · '+ranking.count+' memories':({context:'Input too large',unavailable:'No economy model',failed:'Provider unavailable',invalid:'Invalid response'}[ranking.status]||'Running')]);
  if(!peers&&ranked&&ranking.local!=null)rows.push(['Local candidates',String(ranking.local)],['Selection',ranking.union!=null?'Union · '+ranking.union+' distinct':'Ranker filter']);
  if(ranked)rows.push(peers?['Suggested pairs',String(ranking.pairs?.length||0)]:['Additional matches',String(ranking.recovered||0)]);
 }
 if(peers&&f?.saved){
  const a=f.saved;
  for(const [key,label] of Object.entries({total:'Saved pairs',lexical:'Keyword pairs',vector:'Vector pairs',ranked:'Model nominations',screened:'Screened',resumed:'Recovered pair checks',reused:'Reused exclusions'})){
   if(a[key]!=null)rows.push([label,number(a[key])+(key==='total'?' distinct':key==='screened'&&a.screenModel?' · '+a.screenModel:'')]);
  }
 }
 return metrics(rows)+(!peers&&f?.fallback?message(keywords?'Used keywords only.':'Some comparisons used keywords only.'):'')+
  (!f&&encoder==='openai'?message('OpenAI receives claims and memory excerpts for embedding. Separate charges apply.'):'');
}
function switchControl(action,label,on,locked=false){
 return '<button type="button" role="switch" class="df-switch" aria-checked="'+on+'" aria-label="'+esc(label)+'" data-flow="'+action+'"'+(locked?' disabled':'')+'>'+(on?'On':'Off')+'<span></span></button>';
}
function agentInspector(info,connection,{settings:s,latest},writable){
 const enabled=!!s.workspace?.consult;
 const client=connection?.client;
 const name=({codex:'Codex','claude-code':'Claude Code',antigravity:'Antigravity','grok-build':'Grok Build'})[client]||client;
 const ref=connection?.reference;
 const session=ref&&/^[a-z0-9-]+$/i.test(ref)?' · Session '+ref.slice(0,8):'';
 const reason=!connection?'No project agent connected.':!writable?'This project is read-only.':
  !s.canConsult&&!enabled?'Isolated questions are unavailable for this session.':!s.workspace?.enabled?'Enable file checks in Workspace to consult this agent.':'';
 const locked=reason||(s.pending||latest?.status==='running'?'Wait for this dream to finish before changing the project setting.':'');
 const toggle=switchControl('consult','Consult project agent for this project',enabled,locked);
 const row='<div class="df-agent"><span>'+(name?icon('agent')+esc(name+session):'No project agent')+'</span><span><small>Project setting</small>'+toggle+'</span></div>';
 info.querySelector('.df-section').insertAdjacentHTML('afterend',row+message(reason||'Manual and automatic dreams can share claims with an isolated session and send search hints to the memory model. Usage counts toward your plan.'));
 disabledHelp(info.querySelector('[data-flow=consult]'),locked);
}
function encoderSettings(s){
 const names=encoderNames;
 const choices=[['inherit','Atlas default · '+(names[s.inheritedEncoder]||s.inheritedEncoder)],...s.encoders.map(k=>[k,names[k]||k])];
 return '<div class="df-age">'+select('encoder','Embedding method',choices,s.encoder)+'<button type="button" data-flow="estimate">Review settings…</button></div><div class="df-estimate" role="status"></div>';
}
function evidenceDetails(data,past,preview){
 const s=data.settings,f=past&&data.latest.flow,batch=f||preview?.inputs||s.inputs;
 const session=!past&&s.threads?s.threads.map(t=>message(({'claude-code':'Claude Code',codex:'Codex',antigravity:'Antigravity'}[t.client]||'Project agent')+(t.surface==='desktop'?' desktop':'')+' · '+t.hint+(t.paused?(t.messages?' · '+amount(t.messages,'message')+' before switch':' · Paused'):t.offline?' · Unavailable, position kept':t.messages!=null?' · '+amount(t.messages,'message'):''))).join(''):!past&&s.sessionHint?message((s.client==='antigravity'?(s.surface==='desktop'?'Antigravity desktop session ':'Antigravity CLI session '):'Linked session ')+s.sessionHint+'') : '';
 if(!batch){
  if(!s.available)return message(s.projectPaused?s.reason:'Connect an active conversation with a supported history reader to inspect chat evidence.');
  const offer=!data.latest&&s.canPreview&&!s.pending?'<button type="button" data-flow="preview-recent">Preview recent chat</button>':'';
  return message(s.reason||(!s.enabled?'Tracking is off.':'No batch selected.'))+session+offer;
 }
 const recent=f?.trigger==='once'||preview?.once;
 const notes=batch.files?.map(name=>name+'.md').join(', ');
 const label=f?.trigger==='rerun'?'Replayed chat':s.threads&&!recent?'Linked chats':(recent?'Recent ':'Unread ')+(s.client==='antigravity'?(s.surface==='desktop'?'Antigravity desktop':'Antigravity CLI'):s.client==='claude-code'?'Claude Code':s.client?.startsWith('plugin:')?'project agent':'Codex')+' chat';
 return '<div class="df-sources"><div>'+icon('fresh')+'<strong>'+label+'</strong><span>'+esc([chatSummary(batch),queueSummary(f||{queue:s,trigger:recent?'once':''})].filter(Boolean).join(' · '))+'</span></div>'+
  (notes?'<div>'+icon('notes')+'<strong>Working notes</strong><span>'+esc(notes)+'</span></div>':'')+'</div>'+
  session+(batch.partial||preview?.partial?message('Some chat content could not be read.'):'');
}
// Unread batches can run directly. Replays and recent samples require confirmation.
function runSummary(settings,plan,inputs){
 const messages=inputs.messages?amount(inputs.messages,plan.rerun?'message':plan.once?'recent message':'unread message'):'';
 const notes=inputs.files?.length?amount(inputs.files.length,'note'):'';
 const model=modelName(plan.provider,plan.model)||plan.provider||'Default model';
 const summary=[messages,notes,model,plan.pairCalls?'Number of model calls varies':plan.maxCalls>1?plan.maxCalls+' estimated model calls':'1 estimated model call',plan.ranking&&'Economy ranking',plan.files&&(plan.depth?amount(plan.depth,'research turn')+' per node':'File checks on')].filter(Boolean).join(' · ');
 return '<span class="df-summary">'+esc(summary)+(settings.embedding==='openai'?'<small>OpenAI receives claims and memory excerpts for search. Separate charges apply.</small>':'')+'</span>';
}
const providerName=id=>({codex:'Codex','claude-code':'Claude Code',antigravity:'Antigravity','grok-build':'Grok Build'})[id]||id;
export function researchOptions(s,checkbox,documents){
 const w=s.workspace;
 if(!s.staged||!w?.key||!w.provider)return {};
 const enabled=checkbox?checkbox.checked:w.offer;
 const docs=enabled&&(documents?documents.checked:!w.enabled||w.docs);
 if(!w.offer&&(!checkbox||enabled===w.enabled&&docs===w.docs))return {};
 return {research:{key:w.key,provider:w.provider,enabled,docs}};
}
function researchNotice(s){
 return s.workspace?.offer?message(providerName(s.workspace.provider)+' will receive relevant guide, code and documentation excerpts for read-only research. Adjust in Budget.'):'';
}
function researchSetting(s){
 const w=s.workspace;
 if(!w?.provider||!w.key||!s.staged)return '';
 return '<label class="mem-check"><input type="checkbox" name="saveResearch"'+(w.enabled||w.offer?' checked':'')+'>'+
  'Research project files · '+esc(providerName(w.provider))+' may receive read-only guide and code excerpts. Applies to manual and scheduled runs.</label>'+
  '<label class="mem-check"><input type="checkbox" name="saveDocs"'+(!w.enabled||w.docs?' checked':'')+'>Include documentation and manifests in file research</label>';
}
const switchLabel=s=>'Switch to '+providerName(s.providerChange.to);
function checkingRun(){
 return '<span role="status"><button class="df-checking" type="button" data-flow="run" aria-busy="true" disabled><i class="df-dot" aria-hidden="true"></i>Checking unread messages…</button></span>';
}
function runAction(s,disabled){
 const direct=s.key&&!disabled;
 const summary=direct?runSummary(s,s.nextRun||s.settings,s.inputs):
  s.empty?'<span class="df-summary">0 unread messages</span>':'';
 const label=icon('play')+(s.canPreview?'Run once…':'Run once');
 return '<div class="df-launch">'+summary+(direct?researchNotice(s):'')+'<button type="button" class="primary" data-flow="run" '+(disabled?'disabled':'')+'>'+label+'</button></div>';
}
function recentConfirmation(s,preview){
 const rerun=preview.rerun;
 return '<section class="df-once"><div><strong>'+(rerun?'Rerun from the previous checkpoint?':'Use recent chat?')+'</strong>'+
  runSummary(s,preview,preview.inputs)+researchNotice(s)+
  message(rerun?'Replace the last dream’s memory changes only on success. New chat stays unread. Both runs count toward usage.':'This may repeat earlier messages. Tracking stays '+(s.enabled?'unchanged.':'off.')+(preview.partial?' Some text is unavailable.':''))+
  '</div><div class="df-actions"><button type="button" data-flow="cancel">Cancel</button>'+
  '<button class="primary" type="button" data-flow="confirm">'+icon('play')+(rerun?'Rerun':'Run once')+'</button></div></section>';
}
function olderSettings(data,past,writable){
 const pool=past?data.latest.flow:data.available;
 const age=pool.age;
 const edit=writable&&!data.settings.pending&&data.latest?.status!=='running';
 const change=edit&&past?'<button type="button" data-flow="next">Configure next dream</button>':'';
 if(!age)return message('This run used time limits only.')+change;
 const {percent,byTime,byRank}=age;
 const choices=[[0,'Time only'],...[10,25,50].map(n=>[n,'Time + oldest '+n+'%'])];
 const selectPolicy=edit&&!past?'<div class="df-age">'+select('olderPercent','Review candidates',choices,percent)+
  '<button type="button" data-flow="age" disabled>Save selection</button></div>':message(choices.find(c=>c[0]===percent)[1])+change;
 const overlap=byRank.filter(id=>byTime.includes(id)).length;
 const summary=[byTime.length+' due by time',percent&&byRank.length+' by rank',overlap&&overlap+' in both'].filter(Boolean).join(' · ');
 return selectPolicy+(pool.older.length?message(summary):'');
}

function nodeHelp(id,data,past,preview){
 const flow=past&&data.latest.flow;
 const age=(flow||data.available).age;
 let help=instructions[id];
 let more='';
 if(id==='older'&&age){
  help='Approval, new evidence or file verification can refresh a memory’s age. Viewing it or leaving a check open has no effect.';
  more=(age.percent?'Ranked across '+number(age.dated)+(age.dated===1?' dated memory. ':' dated memories. ')+'Ties stay together. The newest date is excluded. ':'')+
   'Facts and procedures are due after 7, 30 or 90 days. Episodes are due after 90 days. Age alone never retires an entry.';
 }
 if(id==='fresh'&&(flow?.trigger==='rerun'||preview?.rerun))help='Reruns use the previous batch and leave unread messages for the next dream.';
 else if(id==='fresh'&&(flow?.trigger==='once'||preview?.once))help='Up to 20 recent messages. Earlier messages may repeat. Tracking stays unchanged.';
 if(!help)return '';
 const name='df-help-'+id;
 return '<button class="claim-info" type="button" aria-label="About '+labels[id]+'" aria-describedby="'+name+'">'+icon('info')+'</button>'+
  '<span class="claim-tip" role="tooltip" popover="manual" id="'+name+'">'+esc(help)+(more?'<span>'+esc(more)+'</span>':'')+'</span>';
}

// Keep counts and consequences visible. Rules live beside the node title.
function nextWork(id,data,preview){
 const {settings:s,available}=data;
 const batch=preview?.inputs||s.inputs,plan=preview||s.nextRun;
 if(id==='existing')return message('Related pairs and findings from Corroboration and Forgetting.');
 if(id==='saved')return message('Possible conflicts from Consolidation'+(plan?.limits?.saved?' · Up to '+amount(plan.limits.saved,'pair'):''));
 if(id==='extract'&&batch)return message(number(batch.characters)+' characters · '+amount(batch.messages,'message'));
 if(id==='index'||id==='sync')return '<div class="df-index-stats" role="status">'+message('Checking index…')+'</div>';
 if(['check','retire'].includes(id)){
  const n=available[id==='check'?'review':'older'].length;
  return message(Math.min(n,plan?.limits?.[id]??n)+' of '+n+' eligible for this step.');
 }
 return '';
}
function detailRow(data,id,past,[key,state]){
 const claim=data.names[key],age=id==='older'?(past?data.latest.flow:data.available).age:null;
 const tags=[];
 let publicSources='';
 const before=past&&(claim?.beforeCompression||claim?.beforeDocument);
 const cuts=before&&data.latest.flow.outcomes.find(o=>o.id===key)?.cuts;
 const removed=cuts?cuts.map(c=>{
  const label={repetition:'Repetition',example:'Example',obsolete:'Superseded'}[c.reason];
  const citations=c.sources.map(s=>s.role==='user'?'User message'+(s.sourceAt?' · '+new Date(s.sourceAt).toLocaleString():''):fileLabel(s));
  return '<small>'+esc(label+' · '+before.slice(c.start,c.end))+'</small><small>'+esc(citations.join(' · '))+'</small>';
 }).join(''):'';
 const output=['check','retire','result','memory'].includes(id);
 const text=(output?claim?.text:before||claim?.text)||(past&&data.latest.flow.claimIds?.includes(key)?'Claim text unavailable for this run':'Entry removed');
 if(id==='agent'&&past){
  const r=data.latest,f=r.flow;
  const hints=r.hintRows||(data.settings.lastHints?.id===r.id?data.settings.lastHints.rows:null);
  const hint=hints?.find(row=>row.target===key)?.text;
  const files=f.investigation?.files.filter(file=>file.targets.includes(key))||[];
  const label=hint?'Hint':f.agent==='offline'?'No reply':f.agent==='running'?(r.status==='running'?'Asking':'Interrupted'):hints||!f.hints?'No hint':'Hint text unavailable';
  return '<div class="df-item">'+typeBadge(claim?.kind)+'<span>'+esc(hint||label)+
   (files.length?'<small>'+esc(files.map(fileLabel).join(' · '))+'</small>':'')+
   '<small>'+esc(text)+'</small></span><small>'+esc(hint?label:(files.length===1?'1 match':files.length+' matches'))+'</small></div>';
 }
 if(['prior','review','older'].includes(id)){
  const pool=past?data.latest.flow:data.available;
  for(const filter of ['review','older'])if(id!==filter&&pool[filter].includes(key))tags.push(labels[filter]);
 }
 if(['check','retire','resolve'].includes(id)&&past){
  const f=data.latest.flow;
  const outcome=f.outcomes.find(o=>o.id===key);
  if(f.publicResearch?.some(r=>r.mixed?.includes(key)))tags.push('Web research limited to public statements');
  if(outcome?.web?.length){
   const label=outcome.support==='web'?'Cited':outcome.webPartial?'Public statements supported':'Considered';
   publicSources='<small>'+label+' · '+outcome.web.map(publicCitation).join(' · ')+'</small>';
  }
  if(outcome?.documentUnavailable)tags.push('Document review unavailable');
  if(outcome?.documentIssue){
   const why={scope:'The documents do not establish the main claim',citation:'A citation could not be matched to the passage',coverage:'A document was missing from the correction or its citations',wording:'The proposed wording failed validation',limit:'Too many citations',meaning:'The correction changed the meaning',incomplete:'The citations did not support the entire correction'};
   tags.push(why[outcome.documentIssue]||'Document correction declined');
  }
  if(outcome?.documentProposed&&outcome.result==='unresolved'){
   if(data.latest.status==='running'&&claim?.proposedDocument)tags.push('Proposed correction · '+claim.proposedDocument);
   if(data.latest.status==='completed')tags.push('Document correction was not applied at publication');
  }
  if(outcome?.gapDetail)tags.push((outcome.documentProposed||outcome.support==='document'?'Outside the verified scope · ':'Still missing · ')+outcome.gapDetail);
  const cited=outcome?.file;
  const branch=researchFor(f,id);
  const files=branch?.files||f.investigation?.files||[];
  if(f.questions?.includes(key))tags.push(f.agent==='offline'?'No agent reply':f.agent==='running'?(data.latest.status==='running'?'Asking agent':'Consultation interrupted'):'Agent consulted');
  if(branch?.status!=='running'&&f.investigation?.requested&&!cited&&!files.some(file=>file.targets.includes(key))&&(branch?.ids||f.questions)?.includes(key))tags.push('No matching file');
  if(id==='retire'&&outcome?.retention&&outcome.retention!=='keep'){
   const label={owner:'Requires owner confirmation',weak:'Insufficient authority',historical:'Version-specific evidence required',intent:'Requires a user correction',older:'No newer user evidence',protected:'Protected entry'}[outcome.retention];
   if(label)tags.push(label);
  }
  if(cited)for(const file of outcome.files?.slice(1)||[])tags.push('Also cited '+fileLabel(file));
  if(f.retired?.includes(key))tags.push(outcome?.recoverable?'Low importance · Recoverable from code':'Outdated');
  if(!cited)for(const file of files)if(file.targets.includes(key))tags.push('Considered '+fileLabel(file));
 }
 if(claim?.versionScope)tags.push('Version-specific · '+claim.versionScope);
 if(age?.byTime.includes(key))tags.push('Due by time');
 if(age?.byRank.includes(key))tags.push('Oldest '+age.percent+'%');
 return '<div class="df-item">'+typeBadge(claim?.kind)+'<span>'+esc(text)+
  (before&&output?'<details><summary>Original</summary>'+esc(before)+removed+'</details>':'')+
  publicSources+(tags.length?'<small>'+esc(tags.join(' · '))+'</small>':'')+'</span>'+(id==='prior'?'':'<small>'+esc(state)+'</small>')+'</div>';
}
const destination=id=>labels[id]+(['search','merge','resolve'].includes(id)?' · New claims':['peers','existing','saved'].includes(id)?' · Existing entries':'');
// Node help explains the operation. Output help explains its actual labels.
const outcomesByNode={
 publishers:'Listed sites are preferred for this project. Blocked sites and their subdomains are excluded. Removing a site allows it to be discovered again.',
 trigger:'Run once processes the unread range. Ready means the unread threshold was met. A percentage over 100 shows the backlog.',
 schedule:'Readiness waits for enough unread text. Time waits for the next slot. Delayed readiness requires both. Idle means this trigger did not start the run.',
 fresh:'Each dream reads through the start of the run. Later messages stay queued. Only a successful save moves the read position.',
 prior:'Selected memories are available for comparison or review. Selection alone leaves them unchanged.',
 original:'Current state can use original notes as context. Only older runs could also send changed notes to Extraction.',
 review:'Selected entries go to Corroboration. Deferred entries stay eligible for a future run.',
 older:'Selected entries go to Forgetting. Deferred entries stay eligible. Age alone never removes a memory.',
 lookup:'Matched means the search found relevant excerpts. A file read counts a lookup. Only cited evidence can support a change.',
 agent:'Each question asks for filenames or symbols to check one claim. Counts overlap when a memory belongs to both queues. Hints guide searches. No reply means the isolated consultation failed. A missing hint leaves that claim without a lead.',
 index:'Reused vectors match the text and embedding method. Newly embedded entries needed fresh vectors. Missing vectors can still match by keyword.',
 extract:'Extraction combines claims from the selected range before search. Model size limits can require extra calls. Drafts stay unsaved until publication.',
 current:'Status reported means the batch included a project update. File excerpts and original notes help reviewers check it.',
 search:'Matches link new claims to saved memories. Selected matches go to new-claim Consolidation. Deferred matches exceeded the project limit.',
 peers:'Each pair links two saved memories. Keyword, Vector and Ranker identify how they were found. Existing-entry Consolidation checks whether they belong together or conflict.',
 merge:'Semantic duplicate means the saved entry already covers the claim. Several claims and saved memories can merge into one rule. Dream result audits the combined wording. Only possible conflicts need Reconciliation.',
 resolve:'A correction supersedes earlier guidance. Compatible scopes can coexist. Unresolved conflicts go to review.',
 existing:['Complementary means both entries add detail to the same rule. Pending publication means the result has not been saved.',
  'Duplicate repeats the same point. A group becomes one new memory after a separate check of the wording against every original. If either pass declines, the originals stay separate.',
  'Independent means both entries stand on their own.',
  'Possible conflict · To Reconciliation means the entries may disagree. The next step checks the evidence. Deferred pairs wait for a later run.'],
 saved:'Compatible means both can stand. Uncertain leaves the pair unchanged. A possible conflict may need human review. Superseded means stronger evidence selected the other entry.',
 check:'Verified in project documents confirms the documented instruction or correction. Expand Original to compare prior wording. Public facts require a relevant publisher and a matching passage. Web evidence cannot confirm private choices. Research leads point to evidence. Verification requires support for the whole entry. Implementation verified means the code follows the rule. Confirmed in chat means a user message supports it. Only a referral asks for your judgment.',
 retire:'Compressed entries keep the rule and citations. Expand Original to see what changed. Only independent evidence clears a review flag. Retired entries leave active recall.',
 result:'Proposed changes are drafts. Published means changes and the read position were saved. A failed or stopped run leaves both unchanged.',
 overview:'Updated means a new status report was saved. Unchanged keeps the previous report. Nothing is written on failure.',
 human:'Open entries need a human decision. An inconclusive check can wait for more evidence. Nothing is added to this queue on failure.',
 memory:'New counts standalone additions. Each group merged into one memory counts as one update. Original entries show where it came from. Retired removes an entry from active use. Only published changes count.',
 sync:'Indexed vectors match the saved memories. Reused entries needed no new embedding. A failed refresh leaves keyword search available.',
 notes:'Managed sections are generated from project memory. Updated means they were written. Skipped leaves the project files untouched.'
};
function outputHelp(id){
 const name='df-output-help-'+id,copy=outcomesByNode[id];
 if(!copy)return '';
 return '<button class="claim-info" type="button" aria-label="Explain '+destination(id)+' output" aria-describedby="'+name+'">'+icon('info')+'</button>'+
  '<span class="claim-tip" role="tooltip" popover="manual" id="'+name+'">'+[copy].flat().map((line,i)=>i?'<span>'+esc(line)+'</span>':esc(line)).join('')+'</span>';
}
const consultationFailure={timeout:'Timed out',auth:'Sign-in required',quota:'Quota reached',unsupported:'Isolation unavailable',
 context:'Context full',fork:'Fork failed',empty:'Empty reply',size:'Reply too large',unavailable:'Unavailable'};
function diagramEdges(data,past){
 const edges=[...(data.edges||[])],route=past&&data.latest?.consultationRoute;
 // Preserve the actual evidence path on runs recorded before notes became context only.
 if(past&&data.latest?.flow?.files?.length&&!edges.some(([a,b])=>a==='original'&&b==='extract'))edges.push(['original','extract']);
 return route?edges.filter(edge=>!edge.includes('agent')).concat(route):edges;
}
function questionSources(f){
 // Older runs retained only the queue selections and question targets.
 if(f.questionSources)return f.questionSources;
 const selected={review:new Set(f.corroboration),older:new Set(f.forgetting)};
 return (f.questions||[]).map(id=>Object.keys(selected).filter(k=>selected[k].has(id)));
}
function questionList(r,label){
 const sources=questionSources(r.flow);
 const both=sources.filter(ids=>ids.length>1).length;
 const questions=r.questions||[];
 return '<details class="df-questions"><summary>'+esc(label)+(both?' · '+number(both)+' in both queues':'')+'</summary>'+
  '<p>Which filenames or symbols would help verify each claim?</p><div tabindex="0">'+
  questions.map((q,i)=>'<div><strong>'+esc(q.id)+'</strong><span>'+esc(q.text||'Excerpt unavailable')+
   (sources[i]?.length?'<small>'+esc(sources[i].map(destination).join(' · '))+'</small>':'')+'</span></div>').join('')+'</div></details>';
}
function queueSummary(f){
 if(!f||['once','rerun'].includes(f.trigger))return '';
 const later=f.queue?.remaining-1;
 if(later>0)return number(later)+(f.queue.more?'+':'')+(later===1&&!f.queue.more?' later batch':' later batches')+' queued';
 return f.pressure?.characters>f.characters?'Later chat queued':'';
}
function recoverySummary(f){
 if(!f?.resumedFrom&&!f?.reusedCalls&&!f?.reviewRetries)return '';
 return [f.reviewRetries&&number(f.reviewRetries)+(f.reviewRetries===1?' review retry':' review retries'),f.resumedFrom&&'Resumed',f.extraction?.restored&&'Extraction restored',f.reusedCalls&&number(f.reusedCalls)+(f.reusedCalls===1?' reply':' replies')+' reused',f.saved?.resumed&&number(f.saved.resumed)+' pair checks reused',
  f.saved?.restoredClassifications&&number(f.saved.restoredClassifications)+' classifications reused'].filter(Boolean).join(' · ');
}
// Use the same ports as the graph. Each input opens the producer's records.
function inputPanel(data,steps,id,past){
 const r=data.latest,f=past&&r.flow;
 const sources=diagramEdges(data,past).filter(([,to])=>to===id).map(([from])=>from)
  .filter(from=>!f||!triggers.includes(from)||(r.ports||[triggerId(f.trigger)]).includes(from));
 const blocked=f&&['failed','canceled'].includes(r.status)&&outputs.includes(id);
 const external={trigger:'Manual request',schedule:'Schedule',original:'Project Markdown',index:encoderName(f?f.encoder:data.settings.embedding)||'Project vectors',
  publishers:'Project publisher list',fresh:'Agent chat',prior:'Project ledger',lookup:'Project files',agent:'Project questions'};
 let info=blocked?'Nothing published':external[id];
 if(f&&!blocked){
  if(id==='agent')info=amount(f.questions?.length||0,'project question');
  if(id==='prior'&&f.saved)info=number(f.saved.entries)+' saved memories';
  if(id==='merge'&&f.matches){
   const selected=new Set(f.compared);
   const links=f.matches.flatMap(m=>m.ids.filter(k=>selected.has(k)));
   const distinct=new Set(links).size;
   info=amount(f.matches.length,'claim')+' · '+amount(links.length,'comparison')+(distinct!==links.length?' · '+number(distinct)+' distinct memories':'');
  }
  if(id==='existing'&&f.saved?.candidates){
   const pairs=f.saved.candidates,extra=pairs.filter(p=>!p.search).length;
   info=amount(pairs.length,'candidate pair')+(extra?' ('+extra+' from checks)':'')+' · '+amount(new Set(f.checks).size,'distinct check');
  }
  if(id==='resolve'&&f.incomingConflicts)info=amount(f.incomingConflicts.length,'possible conflict');
  if(id==='saved'&&f.saved?.selected!=null)info=amount(f.saved.selected,'possible conflict');
 }
 const links=sources.map(from=>{
  const parent=steps[from],value=parent?.routes?.[id];
  const label=blocked||!past||id==='merge'||id==='saved'&&from==='existing'?'':value??(parent?.status==='Not reached'?'Waiting':parent?.summary||parent?.status);
  return '<button type="button" data-route="'+from+'">'+esc(destination(from))+(label?' <span>'+esc(label)+'</span>':'')+'</button>';
 });
 return '<div class="df-input"><strong>Input</strong>'+(id==='agent'&&r?.questions?.length&&past?questionList(r,info):info?'<span>'+esc(info)+'</span>':'')+(links.join('')||(!info?'No input':''))+'</div>';
}
function outputPanel(step,past,id){
 const fallback=past?step?.status==='Not reached'?'Waiting':step?.detail||step?.status:'Waiting for run';
 return '<div class="df-outcome"><div class="df-title"><strong>Output</strong>'+outputHelp(id)+'</div><span>'+esc([step?.output||fallback||'No output',step?.cost].filter(Boolean).join(' · '))+'</span></div>'+
  Object.entries(step?.routes||{}).filter(([,value])=>value!=='—').map(([id,value])=>'<button type="button" class="df-route" data-route="'+id+'"><span>'+esc(value)+'</span><span>→ '+destination(id)+'</span></button>').join('');
}

// Keep a claim with its hits, and a suggested pair with both members.
// Only saved text may be displayed. A discarded candidate can lack a record.
function searchGroups(data){
 const f=data.latest.flow;
 const groups=(f.matches||[]).map((m,i)=>{
  const key=m.candidate;
  const hits=m.ids.filter(id=>f.compared.includes(id));
  const count=hits.length===1?'1 match':hits.length+' matches';
  const text=data.names[key]?.text||(m.action==='duplicate'&&data.names[m.target]?'Saved match · '+data.names[m.target].text:'Claim text unavailable');
  const action=m.joined?'Merged':m.action==='duplicate'?'Duplicate':data.latest.items.includes(key)?
   data.names[key]?.conflict?'For review':data.names[key]?.replaces?'Replaced':'Added':'';
  const heading='<span>Claim '+(i+1)+'</span><span>'+esc(text)+'</span><small>'+[count,m.ids.length-hits.length?m.ids.length-hits.length+' deferred':'',action].filter(Boolean).join(' · ')+'</small>';
  if(!m.ids.length)return '<div class="df-group">'+heading+'</div>';
  return '<details class="df-group"><summary>'+heading+'</summary>'+
   m.ids.map((id,j)=>{
    const source={model:'Ranker',local:'Local',both:'Both',exact:'Exact'}[m.sources?.[j]];
    return detailRow(data,'search',true,[id,[source,hits.includes(id)?(data.latest.status==='completed'||f.phase==='validating'?'Compared':'Selected'):'Deferred'].filter(Boolean).join(' · ')]);
   }).join('')+'</details>';
 });
 return groups;
}
const holdReasons={duplicateFirst:'Duplicate merge takes priority',unconfirmed:'Retained rule unverified',synthesis:'No verified synthesis',overlap:'Another review or change',protected:'Protected entry',scope:'Different scope',evidence:'Earlier evidence rule',citations:'Citation limit',text:'Text check failed',independent:'Independent group members'};
function savedGroups(data,node){
 const {saved,combined,synthesized,compressed}=data.latest.flow,search=node==='peers',existing=node==='existing';
 if(!saved)return [];
 const result={uncertain:'Uncertain',compatible:'Compatible',conflict:data.latest.status==='completed'?'Human review':'Possible conflict',correction:'Pending validation',replaced:'Replaced by new claim',superseded:'Superseded'};
 const pairs=existing?saved.candidates:search?saved.candidates?.filter(p=>p.search)||saved.pairs:saved.pairs.slice(0,saved.selected);
 // Reviewable actions first. Pair numbers stay stable across the three inspectors.
 const candidateIndex=new Map(saved.candidates?.map((p,i)=>[p.id+'|'+p.target,i+1]));
 const order={conflict:0,duplicate:1,complementary:1,separate:2};
 const rows=existing?pairs.slice().sort((a,b)=>(order[a.relation]??3)-(order[b.relation]??3)):pairs;
 const drafts=new Set(data.latest.flow.matches?.map(m=>m.candidate));
 const written=existing?(synthesized||[]).filter(id=>combined.filter(c=>c.target===id&&!drafts.has(c.id)).length>1).map(id=>{
  const sources=combined.filter(c=>c.target===id);
  const item=key=>typeBadge(data.names[key]?.kind)+' '+esc(data.names[key]?.text||(drafts.has(key)?'New claim '+(data.latest.flow.matches.findIndex(m=>m.candidate===key)+1):'Entry removed'));
  return '<div class="df-group"><span>Merged</span><span>'+item(id)+'<details><summary>'+sources.length+' originals</summary>'+
   sources.map(c=>'<span class="df-peer">'+item(c.id)+'</span>').join('')+'</details></span><small>Saved</small></div>';
 }):[];
 const shorter=existing?(compressed||[]).map(id=>detailRow(data,'retire',true,[id,'Compressed'])):[];
 return shorter.concat(written,rows.map((p,i)=>{
  const pairNumber=candidateIndex.get(p.id+'|'+p.target)??i+1;
  const source=[p.lexical&&'Keyword',p.vector&&'Vector',p.model&&'Ranker'].filter(Boolean).join(' + ');
  const merged=p.joined||combined?.some(c=>[p.id,p.target].includes(c.id)&&[p.id,p.target].includes(c.target));
  const conflict=saved.pairs.findIndex(x=>x.id===p.id&&x.target===p.target);
  const decision={conflict:conflict>=0&&conflict<saved.selected?'Possible conflict · To Reconciliation':'Deferred',separate:'Independent',
   duplicate:'Duplicate',complementary:'Complementary'}[p.relation];
  const merge=['duplicate','complementary'].includes(p.relation);
  const held=holdReasons[p.held];
  const status=search?source+(saved.candidates?' · To Consolidation':''):
   existing?
    (decision||'Pending')+(merge?(merged?' · Merged':data.latest.status==='completed'?' · '+(held||'Kept separate'):' · Pending publication'):''):result[p.result]||'Pending';
  const entry=id=>typeBadge(data.names[id]?.kind)+' '+esc(data.names[id]?.text||'Entry removed')+
   (p.result==='superseded'&&!search?(id===p.winner?' · Retained':' · Superseded'):'');
  return '<div class="df-group"><span>Pair '+pairNumber+'</span><span>'+entry(p.id)+
   '<span class="df-peer">'+entry(p.target)+'</span></span><small>'+esc(status)+'</small></div>';
 }));
}
// Keep the output as the unit of pagination. Input matches stay under the
// claim they were compared with, even while other branches are still busy.
function claimGroups(data,id){
 const {names,latest:r}=data,f=r.flow;
 const matches=f.matches?.length?f.matches:(f.claimIds||[]).map(candidate=>({candidate,ids:[]}));
 return matches.flatMap((m,i)=>{
  const exact=f.exactDuplicates?.includes(m.candidate)??(m.action==='duplicate');
  if(id==='resolve'&&(exact||f.incomingConflicts&&!m.conflicts?.length))return [];
  const key=m.candidate;
  const merged=m.joined&&f.combined?.find(pair=>pair.id===key)?.target;
  const claim=names[key]||names[merged]||(m.action==='duplicate'?names[m.target]:null);
  const compared=id==='merge'?m.ids.filter(k=>f.compared.includes(k)):id==='resolve'&&m.conflicts?m.conflicts:id==='resolve'&&(m.target||claim?.replaces)?[m.target||claim.replaces]:[];
  const label=id==='extract'?'':m.invalidLink?'Needs review · Invalid comparison':merged?'Merged':m.held?'Kept separate · '+(holdReasons[m.held]||'Check failed'):
   m.action==='merge'?'Merge proposed':id==='merge'&&f.incomingConflicts?
    m.conflicts?.length?'Possible conflict · To Reconciliation':exact?'Exact duplicate':m.action==='duplicate'?'Semantic duplicate':
    m.action==='add'?'New claim':m.action==='review'?'Needs review':r.status==='running'?'Comparing':'No verdict':
   id==='merge'?(exact?'Already saved':'To Reconciliation'):
   m.action==='duplicate'?'Already saved':m.action==='review'||claim?.conflict?'Needs review':
   m.action==='replace'||claim?.replaces?'Correction':m.action==='add'||r.items.includes(key)?(m.conflicts?.length?'Compatible':'Carried forward'):'Awaiting decision';
  const text=claim?.text?(!names[key]?(merged?'Merged result · ':'Saved match · '):'')+claim.text:'Claim text unavailable for this run';
  const state=[label,m.evidenceAdded?'Evidence added':'',compared.length?amount(compared.length,id==='merge'?'comparison':'previous record'):''].filter(Boolean).join(' · ');
  const heading='<span>Claim '+(i+1)+'</span><span>'+(typeBadge(claim?.kind)||'')+' '+esc(text)+'</span><small>'+esc(state)+'</small>';
  if(!compared.length)return ['<div class="df-group">'+heading+'</div>'];
  const detail=compared.map(k=>{
   const link=m.links?.find(p=>p.target===k);
   const status=m.conflicts?.includes(k)?'Possible conflict':link?.held?'Kept separate · '+(holdReasons[link.held]||'Check failed'):
    link?.joined?'Merged':link?'Merge match':k===m.target?(m.action==='merge'?'Merge match':m.action==='duplicate'?'Already saved':'Prior memory'):'Compared';
   return detailRow(data,id,true,[k,status]);
  }).join('');
  const output=merged&&names[key]?detailRow(data,id,true,[merged,'Merged result']):'';
  return ['<details class="df-group"'+(merged||m.action==='duplicate'||m.action==='merge'?' open':'')+'><summary>'+heading+'</summary>'+output+detail+'</details>'];
 });
}
function publisherPanel(data,writable,past){
 const {entries,onlyListed}=data.available.publishers||{entries:[]};
 const editable=writable&&data.latest?.status!=='running';
 const action=(op,label,domain='')=>editable?'<button type="button" data-flow="publisher" data-op="'+op+'" data-domain="'+esc(domain)+'">'+label+'</button>':'';
 const added=past&&data.latest.flow.publishers?.added;
 return (added?.length?message('Added in this Dream · '+added.join(', ')):'')+
  '<div class="df-publishers">'+(past?'<strong>Current project list</strong>':'')+
  (!data.settings.webEnabled?message('Public research is off. Enable it in Budget.'):'')+
  (editable?'<div class="df-actions"><input name="publisherDomain" aria-label="Publisher domain" placeholder="example.org" autocomplete="off">'+action('add','Add')+action('block','Block')+'</div>':'')+
  '<div class="df-agent"><span>Only use listed publishers</span>'+switchControl('publisher-limit','Only use listed publishers',!!onlyListed,!editable)+'</div>'+
  message(onlyListed?'Only listed publishers and their subdomains can be read. General search and automatic additions are off.':
   'Atlas prefers listed publishers. It can send public topic keywords to Bing and add publishers it cites after a successful Dream.')+
  (!onlyListed&&!data.available.publishers?.initialized&&data.settings.webEnabled?message('The next Dream can suggest starting publishers from the project objective, saved memories and linked articles.'):'')+
  (past&&data.latest.flow.publishers?.selectionUnavailable?message('Publisher suggestions were unavailable. Atlas will try again next time.'):'')+
  entries.map(e=>'<div class="df-publisher"><div><strong>'+esc(e.domain)+'</strong><small>'+esc(e.blocked?'Blocked':e.by==='selected'?'Agent selected':e.by==='agent'?'Added by memory agent':'Added by you')+'</small>'+
   (e.reason?message(e.reason):'')+'</div><div class="df-actions">'+(e.blocked?action('remove','Unblock',e.domain):action('block','Block',e.domain)+action('remove','Remove',e.domain))+'</div></div>').join('')+'</div>';
}
export function details(data,id,past,page,preview,writable){
 const {settings:s}=data;
 const steps=flowSteps(data,past,preview),step=steps[id],f=past&&data.latest.flow;
 const claims=f?.staged&&(f.matches?.length||f.claimIds?.length)&&
  (id==='extract'||id==='merge'&&(step.output||f.compared.length)||id==='resolve'&&(step.output||data.latest.nodes?.resolve==='done'));
 const grouped=claims||id==='peers'&&!!step?.output&&!!data.latest?.flow.saved||id==='search'&&!!step?.output||id==='saved'&&past&&!!data.latest.flow.saved||
  id==='existing'&&past&&!!data.latest.flow.saved?.candidates;
 const rows=claims?claimGroups(data,id):grouped?id==='search'?searchGroups(data):savedGroups(data,id):step?.items||[];

 page=Math.min(page,Math.max(0,Math.ceil(rows.length/5)-1));
 const start=page*5;
 const {p,title,text}=triggerInfo(data,past);
 const active=triggerId(past?f.trigger:s.mode)===id;
 const triggerStatus=past?(active?title+' · '+text:''):id==='trigger'?'Run once':active?text:'Off';
 const explain=triggers.includes(id)&&active?(!past&&s.remaining>1?s.remaining+(s.more?'+':'')+' batches waiting. ':'')+
  (p?number(p.characters)+' unread characters · '+number(p.limit.characters)+' threshold':''):'';
 const stopped=past&&['failed','canceled'].includes(data.latest.status);
 let status=triggers.includes(id)?triggerStatus:step?.summary||(step?.status==='Not reached'&&!stopped?'Waiting':step?.status||'');
 const limit=(past?data.latest.flow.limits:preview?.limits||s.nextRun?.limits||s.settings?.limits||s.defaults?.limits)?.[id];
 if(limit)status+=' · Max '+number(limit);
 if(!past&&id==='agent')status='';
 if(!past&&id==='sync')status=encoderName(s.embedding);
 const snapshot=past&&(id==='index'?data.latest.flow.index:id==='sync'&&data.latest.id===s.indexResult?.id?s.indexResult:null);
 const overview=past&&(data.latest.overview||s.projection?.id===data.latest.id&&s.overview?.asOf===f.statusAt&&s.overview);
 const stateInfo=id==='extract'&&f?.last?message(['Chat through '+date(f.last),queueSummary(f),stopped&&f.trigger!=='once'&&f.trigger!=='rerun'&&'This batch stays unread'].filter(Boolean).join(' · ')):id==='current'&&past&&step.output?
  (overview?message([overview.summary,overview.blockers,overview.nextStep].filter(Boolean).join(' · ')):'')+
  (f.baseline?.length?message(f.baseline.map(file=>file+'.md').join(' · ')):'')+
  (f.investigation?.initial?'<details><summary>Workspace evidence</summary>'+f.investigation.files.slice(0,f.investigation.initial).map(file=>message(fileLabel(file))).join('')+'</details>':''):'';
 const publicReports=past&&['check','retire'].includes(id)?(f.publicResearch||[]).filter(r=>r.ids.some(k=>(id==='check'?f.corroboration:f.forgetting).includes(k))):[];
 const webStatus=publicReports.map(r=>message(['Public research',r.facts===0?'No eligible public facts':amount(r.sources.length,'relevant page'),r.mixed?.length&&number(r.mixed.length)+(r.mixed.length===1?' mixed entry':' mixed entries')+' with public statements',r.searches&&number(r.searches)+(r.searches===1?' web search':' web searches'),r.searchFailures&&'Web search unavailable',r.unavailable&&r.unavailable+' unavailable',r.failures&&r.failures+' assessments unavailable'].filter(Boolean).join(' · '))).join('');
 const heading='<div class="df-section"><div class="df-title"><strong>'+destination(id)+'</strong>'+nodeHelp(id,data,past,preview)+'</div><small>'+esc(status)+'</small></div>';
 return heading+(past||!triggers.includes(id)?inputPanel(data,steps,id,past)+outputPanel(step,past,id):'')+stateInfo+webStatus+(id==='publishers'?publisherPanel(data,writable,past):'')+(['lookup','original'].includes(id)||past&&researchFor(data.latest.flow,id)?sourceInventory(data,past,preview,writable,id):id==='fresh'?evidenceDetails(data,past,preview):explain?message(explain):!past?nextWork(id,data,preview):'')+
 (snapshot&&!snapshot.failed?indexMetrics(snapshot):'')+
 (grouped&&['search','peers'].includes(id)?'<details class="df-search-method"><summary>Search details</summary>'+searchMetrics(s,data.latest.flow,id)+'</details>':['search','peers'].includes(id)?searchMetrics(s,past&&data.latest.flow,id):'')+
 (!past&&['index','search','peers'].includes(id)&&s.encoders&&writable&&s.available&&!s.pending?encoderSettings(s):'')+
 (id==='older'?olderSettings(data,past,writable):'')+
 (id==='human'&&rows.length?'<button type="button" data-flow="memory">Review in Memory</button>':'')+
 rows.slice(start,start+5).map(row=>grouped?row:detailRow(data,id,past,row)).join('')+
 (rows.length>5?'<div class="df-pages">'+(start+1)+'–'+Math.min(start+5,rows.length)+' of '+rows.length+
 '<button type="button" data-flow="prev" '+(!page?'disabled':'')+'>Previous</button><button type="button" data-flow="more" '+(start+5>=rows.length?'disabled':'')+'>Next</button></div>':'');
}
export function previewBlocker(s,live=false){
 if(s.pending||live)return 'A dream is already running. Wait for it to finish.';
 if(s.canPreview||s.key&&!s.reason)return '';
 if(s.reason)return s.reason;
 if(s.enabled&&!s.mode)return 'Save a trigger or turn off the previous schedule to run a dream.';
 return 'Refresh Dream Flow to check whether a dream is available.';
}

// Native disabled controls can swallow pointer events. Use a focusable
// target with the same footprint and keep the actual control disabled.
function disabledHelp(control,reason){
 if(!control)return;
 const previous=control.closest('.df-disabled');
 if(previous)previous.replaceWith(control);
 if(!control.disabled||!reason)return;
 const doc=control.ownerDocument;
 const target=doc.createElement('span'),tip=doc.createElement('span');
 target.className='df-disabled';
 target.tabIndex=0;
 target.setAttribute('role','group');
 target.setAttribute('aria-label',control.getAttribute('aria-label')||(control.localName==='select'?'Effort':control.textContent));
 target.setAttribute('aria-disabled','true');
 tip.className='claim-tip';
 tip.id='df-tip-'+(control.dataset.flow||control.name);
 tip.popover='manual';
 tip.setAttribute('role','tooltip');
 tip.textContent=reason;
 target.setAttribute('aria-describedby',tip.id);
 control.replaceWith(target);
 target.append(control,tip);
 bindTip(target,tip);
}
function diagram(data,ui,writable){
 const {settings:s,latest:r}=data,live=r?.status==='running';
 const preparing=s.pending&&!live&&(!r?.flow||r.id===ui.previousRun);
 const past=!!r?.flow&&!preparing&&(live||ui.past),steps=flowSteps(data,past,ui.preview);
 const disabled=previewBlocker(s,live);
 const {p,title,text}=triggerInfo(data,past);
 // A replay would silently target the earlier successful dream. Replan
 // the unread range before retrying a stopped run, including new arrivals.
 const stopped=past&&['failed','canceled'].includes(r.status);
 const replay=data.rerun&&!s.pending&&!live&&(past&&!stopped||s.enabled&&s.empty&&s.canPreview);
 const launch=s.checking&&!past?checkingRun():!s.available||ui.preview?'':writable&&s.providerChange&&!s.pending?
  '<button type="button" class="primary" data-flow="provider">'+esc(switchLabel(s))+'…</button>':stopped&&s.key?
  '<div class="df-actions"><button type="button" data-flow="unread">Review unread chat</button>'+
  (writable&&s.resume?.id&&s.resume.id===r.id&&!s.pending?
   '<button type="button" class="primary" data-flow="resume" title="'+(s.resume.legacy?'Reuse matching saved pairs. Chat extraction and research run again.':'Reuse matching extraction and pair checks. Research can run again. Later messages stay queued.')+'">Resume</button>':'')+
  '</div>':replay?
  '<button type="button" data-flow="rerun">Rerun last successful dream…</button>':!past?runAction(s,disabled):'';
 const tabs=r?.flow?'<div class="df-tabs">'+chip('next','Next dream',!past)+chip('past','Last dream',past)+'</div>':'<strong>Next dream</strong>';
 const overview=(live||preparing?'':'<div class="df-section">'+tabs+launch+'</div>')+
  (preparing?runStatus({}):past||live?runStatus(data,writable):'')+
  '<div class="df-preview" aria-live="polite">'+(ui.preview?recentConfirmation(s,ui.preview):'')+'</div>';
 const nodes=Object.keys(layout).map(id=>{
  const trigger=triggers.includes(id),source=!!glyphs[id],sink=outputs.includes(id);
  const selected=triggerId(past?r.flow.trigger:s.mode)===id;
  const status=!trigger?steps[id].status:past?selected?title:'Idle':id==='schedule'?scheduleSummary(s):
   selected&&p?percentLabel(p):'Run once';
  const state=status==='Not recorded'?'skipped':status==='Not reached'?'waiting':/^(Running|Validating)$/.test(status)?'running':/^(Failed|Interrupted|Stopped|Not saved|blocked)$/.test(status)?'failed':status==='Skipped'?'skipped':source&&!sink?'input':'complete';
  const role={search:'New claims',peers:'Existing entries',resolve:'New claims',saved:'Existing entries',merge:'New claims',existing:'Existing entries',memory:'Write',prior:'Read',index:'Read',sync:'Update',notes:'Managed',original:'Original'}[id];
  const detail=steps[id]?.summary||(stopped&&(id==='agent'||status==='Not saved')?status:id==='original'&&status==='Off'?'Original · Off':role||(state==='waiting'||state==='running'||state==='skipped'?'':status));
  const name=labels[id]+(id==='schedule'&&selected&&!past?' · '+title:'')+(role?' · '+role:'')+' · '+(steps[id]?.summary|| (state==='waiting'&&!stopped?'Waiting':status));
  const symbol=state==='running'?'<i class="df-dot"></i>':trigger&&selected&&p?'<svg class="df-ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9" pathLength="100" stroke-dasharray="'+Math.min(100,p.percent)+' 100"/></svg>':source?icon(id==='trigger'?'play':id):'<i class="df-dot"></i>';
  return '<button type="button" class="df-node '+(sink?'df-out':source?'df-in':'df-step')+'" data-state="'+state+'" data-event="'+(trigger&&(selected||!past&&id==='trigger')?'on':trigger?'off':'')+'" data-node="'+id+'" aria-label="'+esc(name)+'" title="'+esc(name)+'">'+symbol+'<span><b>'+labels[id]+'</b>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</span></button>';
 }).join('');
 const key='<div class="df-key">'+[['waiting','Waiting'],['running','Running'],['complete','Done'],['skipped','Skipped']].map(([state,label])=>'<span data-state="'+state+'"><i class="df-dot"></i>'+label+'</span>').join('')+'</div>';
 return overview+'<div class="df-plane"><div class="df-map" role="group" aria-label="Project dream dependencies"><svg class="df-wires" aria-hidden="true"></svg>'+nodes+'</div><div class="df-caption"><span>'+esc(p?'Dream readiness · '+percentLabel(p)+' · '+text:text)+'</span>'+key+'</div></div><div class="df-info"></div>';
}

export function usageDays(history,days,now=new Date()){
 const byDay=new Map();
 for(let i=days-1;i>=0;i--){
  const d=new Date(now);d.setDate(d.getDate()-i);
  byDay.set(d.toDateString(),{label:d.toLocaleDateString(undefined,{month:'short',day:'numeric'}),calls:0,embeddings:0,consultations:0,tokens:0,metered:0,characters:0,checks:0,saved:0,failed:0});
 }
 for(const r of history){
  const bucket=byDay.get(new Date(r.at).toDateString());
  if(!bucket)continue;
  for(const key of ['calls','tokens','metered','characters','checks','saved','embeddings','consultations'])bucket[key]+=r[key]||0;
  if(r.status!=='completed')bucket.failed++;
 }
 return [...byDay.values()];
}
function usage(data,ui){
 const updates=new Map(data.settings.indexUsage?.map(e=>[e.id,e.count]));
 const days=usageDays(data.history.map(r=>({...r,embeddings:(r.embeddings||0)+(updates.get(r.id)||0)})),ui.days),peak=Math.max(1,...days.map(d=>d.characters));
 const sum=key=>days.reduce((n,r)=>n+r[key],0);
 const selected=days[ui.day??days.length-1];
 const tokens=({metered,calls,tokens})=>!metered?'Tokens unavailable':number(tokens)+' tokens'+(metered<calls?' · partial':'');
 const recent=data.history.slice(0,5);
 return '<div class="df-section"><strong>Dream usage</strong><div class="df-tabs">'+[7,30].map(n=>chip('days'+n,n+' days',ui.days===n)).join('')+'</div></div>'+
  (!recent.length?message('No dream runs recorded yet. Imports and rebuilds are excluded.') :
   '<div class="df-stats"><b>'+amount(sum('calls'),'call')+'</b><span>'+tokens({calls:sum('calls'),metered:sum('metered'),tokens:sum('tokens')})+'</span><span>'+sum('saved')+' saved</span><span>'+sum('failed')+' interrupted</span></div>'+
   (sum('embeddings')||sum('consultations')?message(amount(sum('embeddings'),'embedding request')+' · '+amount(sum('consultations'),'agent consultation')):'')+
   '<div class="df-metric">Daily input characters</div><div class="df-bars" aria-label="Daily input characters">'+days.map((d,i)=>'<button type="button" data-day="'+i+'" aria-pressed="'+(d===selected)+'" aria-label="'+esc(d.label)+' · '+d.characters+' characters"><i style="height:'+Math.max(3,d.characters*100/peak)+'%"></i></button>').join('')+'</div>'+
   '<div class="df-range"><span>'+esc(days[0].label)+'</span><span>Today</span></div>'+
   '<div class="df-day" aria-live="polite">'+esc(selected.label)+' · '+number(selected.characters)+' characters · '+amount(selected.calls,'call')+' · '+(selected.calls?tokens(selected)+' · ':'')+selected.saved+' saved</div>'+
   '<details><summary>Recent dreams</summary>'+recent.map(r=>'<div class="df-item"><span>'+esc(date(r.at))+' · '+(r.trigger==='scheduled'?'Time · ':r.trigger==='delayed'?'Delayed readiness · ':r.trigger==='automatic'?'Readiness · ':r.trigger==='rerun'?'Rerun · ':r.trigger?'Manual · ':'')+esc(modelName(r.provider,r.model)||r.provider)+(r.effort?' · '+esc(r.effort):'')+'<small>'+amount(r.calls,'call')+' · '+tokens(r)+' · '+number(r.characters)+' input characters</small></span><small>'+esc(r.status)+'</small></div>').join('')+'</details>');
}
const stepsWithLimits=['extract','merge','resolve','saved','check','retire'];
const limitTip={saved:'Pairs of saved memories to reconcile',extract:'New memories to extract from this chat batch',merge:'Related memories to compare with new evidence',resolve:'Possible conflicts to investigate',check:'Flagged memories to corroborate',retire:'Older memories to reassess'};
function limitFields(limits={}){
 return '<fieldset class="df-limits"><legend>Maximum per step</legend><div class="df-fields">'+stepsWithLimits.map(id=>
  '<label title="'+limitTip[id]+'">'+(id==='saved'?'Saved pairs':labels[id])+'<input type="number" min="1" step="1" inputmode="numeric" placeholder="Unlimited" name="max-'+id+'" value="'+(limits[id]||'')+'"></label>').join('')+
  '</div>'+message('Blank means unlimited. Large batches use additional model calls.')+'</fieldset>';
}
export function config(data,catalog,notes,inline=false){
 const s=data.settings;
 const compatible=!s.defaults||s.defaults.provider===catalog?.provider;
 const inherited=compatible&&(s.inherit??!s.enabled),legacy=s.enabled&&!s.mode;
 const current=(s.inherit||inherited?s.defaults:null)||s.settings||{};
 const disabled=s.pending||data.latest?.status==='running';
 const off=s.enabled?'<button type="button" data-flow="off">Stop tracking</button>':'';
 if(!s.available||!catalog||disabled)return message(disabled?'Wait for the current dream to finish.':!s.available?(s.projectPaused?s.reason:'Tracking requires an active project and a readable linked conversation.'):'Check your configured provider to edit the trigger.')+(!disabled?off:'');
 const provider=catalog.provider;
 if(s.providerChange&&provider!==s.providerChange.to)return message('Provider changed. Refresh to load available models.');
 const available=catalog.models.map(m=>[m.id,m.label]);
 if(!available.length)available.push([catalog.defaultModel||'','Provider default']);
 const selected=current.provider===provider&&available.some(([id])=>id===current.model)?current.model:catalog.defaultModel;
 const cal=s.calendar||s.paused?.calendar||{};
 const scheduled=triggerId(s.mode)==='schedule';
 const toggle=switchControl('scheduleOn','Enable scheduled dreams',scheduled);
 const trigger=select('mode','Schedule type',scheduleTypes,scheduled?s.mode:s.paused?.mode||'automatic')+
  select('threshold','Ready after',[['early','6,000 unread characters'],['balanced','12,000 unread characters'],['patient','20,000 unread characters']],current.threshold||'balanced')+
  select('repeat','Repeat',[['daily','Every day'],['weekly','Selected weekdays'],['once','Once']],cal.date?'once':cal.days?'weekly':'daily')+
  '<label>Local time<input name="clock" type="time" required value="'+esc(cal.time||'02:00')+'"></label>'+
  '<label>Retry until<input name="retryUntil" type="time" required value="'+esc(cal.retryUntil||((cal.time||'02:00')<'05:00'?'05:00':'00:00'))+'"></label>'+
  '<label>Date<input name="day" type="date" required value="'+esc(cal.date||'')+'"></label>'+
  '<div class="df-weekdays" role="group" aria-label="Days of the week">'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day,i)=>
   '<label><input type="checkbox" name="weekday" value="'+i+'" '+((cal.days||[0,6]).includes(i)?'checked':'')+'>'+day+'</label>').join('')+'</div>';
 const budget='<div class="df-fields df-model">'+select('inherit','Settings',[...(compatible?[['yes','Use Atlas defaults']]:[]),['no','Project override']],inherited?'yes':'no')+
  select('model','Model',available,selected)+'<div class="df-effort"></div></div>'+
  (inline?'':extractionField(s.extractionTokens)+(!s.enabled?'<button type="button" data-flow="batch">Save batch size only</button>':''))+limitFields(current.limits);
 return '<div class="df-settings">'+(inline?'':'<div class="df-section"><strong>Memory agent · '+esc(provider)+'</strong></div>')+
 (s.providerChange?message('Keep all unread messages and the current tracking position.'): '')+
 (legacy?message('The earlier schedule remains active until you save or stop it. Saving switches this project to Dream Flow.'):'')+
 (inline?toggle:'<div class="df-section"><strong>Scheduled</strong>'+toggle+'</div>')+
 '<div class="df-fields">'+trigger+'</div>'+
 '<div class="df-policy"></div>'+
 (inline?researchNotice(s):researchSetting(s)+(s.webAvailable?'<label class="mem-check"><input type="checkbox" name="webResearch"'+(s.webEnabled?' checked':'')+'>Check public facts against relevant publishers and original sources</label>'+message('Your memory provider can use the project objective, saved memories and linked article titles to select publishers. Atlas can send short public topic keywords to Bing unless you enable Only use listed publishers. The agent checks the original pages for each fact.') :''))+
 (!inline&&notes?'<label class="mem-check"><input type="checkbox" name="dfNotes"'+(!s.enabled||s.notes?' checked':'')+'>Use working notes for Current state</label>':'')+
 (inline?'<details><summary>Model and budget · '+esc(provider)+'</summary>'+budget+'</details>':budget)+
 message('Chat and project context go to '+provider+' using your plan or API credits.')+
 (inline&&s.embedding!=='openai'?'':searchNotice(s.embedding))+
 '<div class="df-actions"><button type="button" class="primary" data-flow="save">'+(s.providerChange?esc(switchLabel(s)):s.restart?'Restart tracking':inline?'Save trigger':s.enabled?'Save settings':'Start tracking')+'</button>'+
 (inline&&!s.restart&&!s.providerChange?'<button type="button" data-flow="enableSchedule" hidden>Save &amp; enable</button>':'')+
 (inline?'':'<button type="button" data-flow="defaults">Set Atlas defaults…</button>')+off+'</div><output class="df-saved" role="status"></output></div>';
}

export function mountDream(root,project,writable,onScheduleChange){
 if(project.formatVersion!==2){
  root.innerHTML='<p class="meta">Set up project memory in the Memory tab to use Dream Flow.</p>';
  return;
 }
 const connection=project.sessions.find(session=>session.id===project.currentSessionId);
 const ui={node:'trigger',days:7,page:0};
 const post=async(action,fields={})=>{
  const result=await projectApi('/'+project.id+'/long-term',{action,...fields});
  if(action==='schedule')onScheduleChange?.();
  return result;
 };
 const toolbar=()=>'<div class="df-top"><nav class="df-tabs" aria-label="Project dreaming">'+chip('flow',icon('trigger')+'Flow',!ui.budget)+chip('budget',icon('budget')+'Budget',ui.budget)+'</nav><button type="button" data-flow="refresh">Refresh</button></div>';
 root.innerHTML='<div class="df-panel"></div>';
 const panel=root.querySelector('.df-panel'),find=selector=>panel.querySelector(selector);
 let data,catalog,loadingModels,timer,observer,busy=false,epoch=0;
 // Model discovery is only needed for the settings editor.
 function settingsForm(inline=false){
  if(!writable)return message('This project is read-only.');
  const s=data.settings;
  if(s.checking)return message(s.reason);
  if(s.available&&!s.pending&&data.latest?.status!=='running'&&catalog===undefined){
   if(!loadingModels){
    const provider=s.currentProvider;
    loadingModels=projectApi('/memory-models').catch(()=>null).then(models=>{
     loadingModels=null;
     if(!alive())return;
     if(data?.settings.currentProvider===provider)catalog=models;
     if(data&&!ui.editing&&(ui.budget||ui.node==='schedule'))paint();
    });
   }
   return message('Loading models…');
  }
  return config(data,catalog,connection?.memoryFolder,inline);
 }
 function placeholder(failed=false){
  panel.setAttribute('aria-busy',String(!failed));
  panel.innerHTML=toolbar()+'<div class="df-plane df-placeholder"><div class="df-placeholder-state" '+
   (failed?'role="alert">Couldn’t load Dream Flow.<button type="button" data-flow="retry">Retry</button>':
    'role="status" data-state="running"><i class="df-dot" aria-hidden="true"></i>Loading Dream Flow…')+'</div></div>';
  for(const button of panel.querySelectorAll('.df-top button'))button.disabled=true;
 }
 const alive=()=>panel.isConnected&&!root.hidden&&!document.documentElement.hasAttribute('data-projects-hidden');
 const field=k=>find('[name="'+k+'"]');
 const scheduleEnabled=()=>find('[data-flow=scheduleOn]').getAttribute('aria-checked')==='true';
 const loadDefaults=()=>{
  const settings=data.settings.defaults||(data.settings.providerChange?{threshold:data.settings.settings?.threshold,limits:data.settings.settings?.limits}:{});
  field('model').value=settings.model||catalog.defaultModel||'';
  if(field('model').selectedIndex===-1)field('model').selectedIndex=0;
  field('threshold').value=settings.threshold||'balanced';
  for(const id of stepsWithLimits)field('max-'+id).value=settings.limits?.[id]??'';
  effort(settings.effort);
 };
 function refreshSize(){
  updateExtraction(panel,catalog.models.find(m=>m.id===field('model').value)?.extraction||catalog.extraction);
 }
 function effort(value){
  refreshSize();
  const levels=catalog.models.find(m=>m.id===field('model').value)?.efforts||[];
  const pick=levels.includes(value)?value:levels.includes(catalog.defaultEffort)?catalog.defaultEffort:levels[0];
  find('.df-effort').innerHTML=select('effort','Effort',levels.length?levels.map(e=>[e,e[0].toUpperCase()+e.slice(1)]):[['','Provider default']],pick);
  field('effort').disabled=levels.length<=1;
  disabledHelp(field('effort'),levels.length?'This model has only one effort level.':'This model uses its default effort.');
 }
 function explainTrigger(){
  const s=data.settings;
  const mode=field('mode').value,repeat=field('repeat').value;
  const timed=['scheduled','delayed'].includes(mode);
  for(const id of ['clock','retryUntil','repeat','day']){
   const hidden=!timed||id==='day'&&repeat!=='once';
   field(id).disabled=hidden;
   field(id).parentElement.hidden=hidden;
  }
  field('threshold').parentElement.hidden=mode==='scheduled';
  find('.df-weekdays').hidden=!timed||repeat!=='weekly';
  const save=find('[data-flow=save]'),enable=find('[data-flow=enableSchedule]');
  if(enable){
   const on=scheduleEnabled(),active=triggerId(s.mode)==='schedule';
   save.textContent=on?'Save trigger':active?'Save & turn off':'Save while off';
   enable.hidden=on||active;
  }
  const help={automatic:'Runs at 100% readiness.',
   delayed:'Runs at the scheduled time only if readiness has reached 100%.',scheduled:'Runs at the scheduled time with any unread chat.'};
  find('.df-policy').innerHTML=message((!s.enabled||s.restart?'Tracking starts at the current end of chat. ':'')+
    (scheduleEnabled()?help[mode]+' Atlas must be open, on AC power and quiet for 10 minutes. One automatic run per 24 hours.':
     (enable&&!enable.hidden?help[mode]:'Scheduling will be off after saving.'))+
    (timed?' Retry until limits late starts. An earlier time means the next day. Running Dreams can finish.':''));
 }
 function setupFields(){
  if(!field('model'))return;
  if(field('inherit').value==='yes')loadDefaults();
  else effort(data.settings.providerChange?undefined:data.settings.settings?.effort);
  explainTrigger();
 }
 const explainAge=()=>disabledHelp(find('[data-flow=age]'),'Change the review selection before saving.');
 // Anchor the visible graph through status changes. Reserve only the
 // space needed to avoid clamping scroll when a shorter inspector opens.
 function stable(update){
  const map=find('.df-map');
  const scroller=[panel.closest('article'),panel.closest('main'),document.scrollingElement]
   .find(el=>el&&el.scrollHeight>el.clientHeight&&getComputedStyle(el).overflowY!=='hidden');
  if(!map||!scroller||ui.budget)return update();
  const before=map.getBoundingClientRect().top,top=scroller.scrollTop;
  const required=Math.max(0,panel.offsetHeight-(scroller.scrollHeight-scroller.clientHeight-top));
  panel.style.minHeight=required+'px';
  update();
  const next=find('.df-map');
  if(!next){panel.style.minHeight='';return;}
  const offset=next.getBoundingClientRect().top-before+scroller.scrollTop-top;
  const target=top+(ui.anchoring||before<scroller.getBoundingClientRect().top+70?offset:0);
  panel.style.minHeight=Math.max(0,required+target-top)+'px';
  scroller.scrollTop=target;
 }
 async function showIndex(box,view){
  try{
   const stats=await post('dream-index-stats');
   if(!box.isConnected||!alive()||view!==data)return;
   const stale=stats.version!==view.available.version||stats.scheduleVersion!==view.settings.version||stats.encoder!==view.settings.embedding;
   box.innerHTML=stale?message('Index settings changed. Refresh to see current counts.'):indexMetrics(stats);
  }catch{
   if(box.isConnected)box.innerHTML=message('Index statistics unavailable. Refresh to retry.');
  }
 }
 const inspect=()=>{
  const past=data.latest?.flow&&(data.latest.status==='running'||ui.past)&&!(data.settings.pending&&data.latest.id===ui.previousRun);
  const info=find('.df-info');
  if(!info)return;
  for(const b of panel.querySelectorAll('[data-node]'))b.setAttribute('aria-pressed',String(b.dataset.node===ui.node));
  ui.editing=false;
  info.innerHTML=details(data,ui.node,past,ui.page,ui.preview,writable)+(ui.node==='schedule'&&!past?
   settingsForm(true):'');
  const toggle=info.querySelector('[data-flow=scheduleOn]');
  if(toggle)info.querySelector('.df-section small').replaceWith(toggle);
  if(ui.node==='trigger'&&!past){
   // Keep the same action accessible below a tall diagram. The panel
   // delegates clicks, so both buttons use the same launch checks.
   const launch=find('.df-panel > .df-section :is([data-flow=run],[data-flow=rerun],[data-flow=provider])');
   const status=info.querySelector('.df-section small');
   if(data.settings.checking)status.outerHTML=checkingRun();
   else if(launch?.disabled)status.textContent=previewBlocker(data.settings);
   else if(launch)status.replaceWith(launch.cloneNode(true));
  }
  if(ui.node==='agent')agentInspector(info,connection,data,writable);
  const box=find('.df-index-stats');
  if(box)void showIndex(box,data);
  for(const help of info.querySelectorAll('.df-title .claim-info'))bindTip(help,help.nextElementSibling);
  setupFields();
  explainAge();
  disabledHelp(find('[data-flow=prev]'),'You’re on the first page.');
  disabledHelp(find('[data-flow=more]'),'You’re on the last page.');
  connect(find('.df-map'),activeEdges());
 };
 function paint(){stable(render);}
 function render(){
  const questions=panel.querySelector('.df-questions[open] > div')?.scrollTop;
  const expanded=[...panel.querySelectorAll('details.df-group[open]')].map(el=>el.querySelector('summary span')?.textContent);
  const focus=panel.contains(document.activeElement)?document.activeElement.dataset:null;
  observer?.disconnect();
  panel.removeAttribute('aria-busy');
  panel.innerHTML=toolbar()+'<div class="df-error" role="alert"></div>'+
   (ui.budget?(data.latest?.status==='running'?runStatus(data,writable):'')+'<div class="df-usage">'+usage(data,ui)+'</div>'+settingsForm():diagram(data,ui,writable));
  if(ui.budget)setupFields();
  else{
   const map=find('.df-map');
   observe(map);
   if(!data.settings.checking)disabledHelp(find('[data-flow=run]'),previewBlocker(data.settings,data.latest?.status==='running'));
   inspect();
   const list=panel.querySelector('.df-questions');
   if(list&&questions!=null){list.open=true;list.querySelector('div').scrollTop=questions;}
   for(const group of panel.querySelectorAll('details.df-group'))if(expanded.includes(group.querySelector('summary span')?.textContent))group.open=true;
  }
  if(focus?.node)find('[data-node="'+focus.node+'"]')?.focus({preventScroll:true});
  else if(focus?.flow)find('[data-flow="'+focus.flow+'"]')?.focus({preventScroll:true});
 }
 function activeEdges(){return diagramEdges(data,ui.past||data.latest?.status==='running');}
 function observe(map){
  observer=new ResizeObserver(()=>{if(map.isConnected&&map.clientWidth)connect(map,activeEdges());});
  observer.observe(map);
 }
 function fail(e){
  const error=find('.df-error');
  if(error){error.textContent=e.message;}
  else placeholder(true);
 }
 // Watch only an open, idle diagram. Keep an edited form or an explicit
 // recent-chat decision stable even if the source changes underneath it.
 const watching=()=>!busy&&!ui.preview&&!ui.editing&&!ui.past&&!ui.budget&&
  document.visibilityState==='visible'&&!find('select:focus,input:focus,.claim-tip:popover-open');
 function follow(){
  if(!data.watch||ui.budget||!alive()||ui.past)return;
  timer=setTimeout(()=>{
   if(!alive())return;
   // Tick the saved schedule without replacing the user's draft or fetching chat.
   const {settings:s}=data;
   if(s.nextSlot&&!ui.past&&document.visibilityState==='visible'){
    const node=find('[data-node=schedule]'),summary=scheduleSummary(s);
    if(node&&node.querySelector('small').textContent!==summary){
     node.querySelector('small').textContent=summary;
     node.title=labels.schedule+' · '+triggerInfo(data,false).title+' · '+summary;
     node.setAttribute('aria-label',node.title);
     connect(find('.df-map'),data.edges);
    }
   }
   if(watching())void refresh(data.watch);
   else follow();
  },15000);
 }
 async function refresh(watch){
  if(!data)placeholder();
  clearTimeout(timer);timer=null;
  const request=++epoch;
  // Only request a saved view if history discovery is taking noticeable time.
  // A late snapshot must never overwrite a fresh report or a user's selection.
  if(data&&!watch&&!ui.past&&!ui.budget){
   for(const run of panel.querySelectorAll('[data-flow=run]'))run.outerHTML=checkingRun();
  }
  let waiting=!data;
  const slow=waiting&&setTimeout(async()=>{
   try{
    const saved=await post('dream-view',{snapshot:true});
    if(!waiting||data||request!==epoch||!alive())return;
    data=saved;
    ui.past=saved.latest?.status==='running';
    ui.node=triggerId(ui.past?saved.latest?.flow?.trigger:saved.settings.mode);
    paint();
   }catch{/* The complete view owns error reporting. */}
  },180);
  try{
   const response=await post('dream-view',watch?{watch}:{});
   const previous=data;
   if(request!==epoch||!alive())return;
   if(watch&&(response.unchanged||!watching()))return follow();
   data=response;
   ui.preview=null;
   if(!writable)data.settings={...data.settings,available:false,key:null};
   if(data.settings.enabled&&data.settings.empty&&data.latest&&!data.rerun&&data.settings.canPreview){
    data.settings.canPreview=false;
    data.settings.reason='No unread chat. The last checkpoint is unavailable after memory or source changes.';
   }
   const live=data.settings.pending||data.latest?.status==='running';
   if(live||previous&&data.latest?.flow&&previous.latest?.id!==data.latest.id)ui.past=true;
   if(!previous)ui.node=triggerId(live?data.latest?.flow?.trigger:data.settings.mode);
   if(!catalog||catalog.provider!==data.settings.currentProvider)catalog=undefined;
   if(request!==epoch||!alive())return;
   if(!live&&(previous?.settings.pending||previous?.latest?.status==='running'||ui.dispatched)){
    ui.dispatched=false;
    ui.past=!!data.latest?.flow;
   }
   ui.anchoring=live||previous?.latest?.status==='running'||previous?.settings.pending||ui.anchoring;
   if(!previous||!live||JSON.stringify(previous)!==JSON.stringify(data)||!find(ui.budget?'.df-usage':'.df-map'))paint();
   ui.anchoring=live;
   if(live)timer=setTimeout(()=>{if(alive()&&!busy)void refresh();},1600);
   else follow();
  }catch(e){if(request===epoch&&alive()){
   if(watch)follow();
   else{
    if(data?.settings.checking){
     data.settings.checking=false;
     data.settings.reason='Could not check chat. Refresh to retry.';
     data.settings.available=false;
     paint();
    }else if(data)paint();
    fail(e);
   }
  }}finally{waiting=false;clearTimeout(slow);}
 }
 function clearSaved(){
  const notice=find('.df-saved');
  if(notice)notice.textContent='';
 }
 panel.oninput=e=>{
  clearSaved();
  if(e.target.name==='extractionTokens')refreshSize();
 };
 panel.onchange=e=>{
  clearSaved();
  ui.editing=true;
  if(e.target.name==='encoder'){find('.df-estimate').replaceChildren();return;}
  if(e.target.name==='olderPercent'){
   find('[data-flow=age]').disabled=Number(e.target.value)===data.available.age.percent;
   explainAge();
   return;
  }
  if(['mode','repeat'].includes(e.target.name))explainTrigger();
  if(e.target.name==='inherit'){if(e.target.value==='yes')loadDefaults();return;}
  if(['model','effort','threshold'].includes(e.target.name)||e.target.name.startsWith('max-'))field('inherit').value='no';
  if(e.target.name==='model')effort();
 };
 panel.onclick=async e=>{
  const b=e.target.closest('button');
  if(b?.dataset.flow==='retry'){data=null;return refresh();}
  if(!b||!data||busy&&!['budget','flow'].includes(b.dataset.flow)||b.classList.contains('claim-info'))return;
  const {route,flow,day}=b.dataset,node=route||b.dataset.node,s=data.settings;
  if(flow==='scheduleOn'){
   clearSaved();
   const on=!scheduleEnabled();
   b.setAttribute('aria-checked',String(on));
   b.firstChild.textContent=on?'On':'Off';
   ui.editing=true;
   explainTrigger();
   return;
  }
  if(node){
   if(node!==ui.node){
    ui.node=node;ui.page=0;
    stable(inspect);
   }
   if(route){
    const title=find('.df-info .df-title strong');
    title.tabIndex=-1;
    title.focus({preventScroll:true});
   }
   return;
  }
  if(day!==undefined||flow?.startsWith('days')){
   if(day!==undefined)ui.day=Number(day);
   else{ui.days=Number(flow.slice(4));ui.day=null;}
   find('.df-usage').innerHTML=usage(data,ui);
   find(day!==undefined?'[data-day="'+day+'"]':'[data-flow="'+flow+'"]')?.focus({preventScroll:true});
   return;
  }
  if(flow==='prev'||flow==='more'){ui.page+=flow==='prev'?-1:1;stable(inspect);return;}
  if(flow==='unread'){
   ui.preview=null;ui.past=false;ui.node='fresh';ui.page=0;
   return refresh();
  }
  if(flow==='next'||flow==='past'){
   ui.preview=null;ui.past=flow==='past';ui.page=0;
   if(!ui.past)return refresh();
   paint();return;
  }
  if(flow==='provider'){
   ui.budget=true;ui.editing=false;ui.preview=null;
   panel.style.minHeight='';
   paint();
   find('.df-settings')?.scrollIntoView({block:'nearest'});
   field('model')?.focus({preventScroll:true});
   return;
  }
  if(flow==='budget'||flow==='flow'){
   ui.budget=flow==='budget';ui.editing=false;ui.preview=null;
   panel.style.minHeight='';
   paint();
   return;
  }
  if(flow==='refresh')return refresh();
  if(flow==='memory')return document.getElementById('memory-tab')?.click();
  if(flow==='cancel'){
   ui.preview=null;paint();
   find('[data-flow=rerun],[data-flow=run]')?.focus({preventScroll:true});return;
  }
  busy=true;b.disabled=true;epoch++;clearTimeout(timer);timer=null;
  find('.df-error').textContent='';
  try{
   if(flow==='batch'){
    const size=field('extractionTokens');
    if(!size.reportValidity())return;
    const saved=await post('dream-batch',{scheduleVersion:s.version,extractionTokens:size.value?size.valueAsNumber:null});
    Object.assign(s,saved);
    find('.df-saved').textContent='Batch size saved. Tracking stays off.';
    return;
   }
   if(flow==='stop'){
    b.textContent='Stopping…';
    try{await post('dream-stop',{runId:data.latest.id});}
    finally{await refresh();}
    return;
   }
   if(flow==='estimate'||flow==='embed'){
    const encoder=field('encoder').value,preview=flow==='estimate';
    const input={encoder,scheduleVersion:s.version,version:data.available.version,preview,confirm:b.dataset.encoder};
    const result=find('.df-estimate');
    result.textContent=preview?'Checking index…':'Updating search…';
    const stats=await post('dream-index',input);
    if(!alive()||!result.isConnected)return;
    if(!preview){ui.preview=null;await refresh();return;}
    const remote=stats.encoder==='openai',words=stats.encoder==='keywords';
    const info=words?'Keywords only. No model calls.':stats.eligible+' eligible · '+stats.reusable+' reusable · '+amount(stats.requests,'embedding request')+
     (remote?'. OpenAI receives missing memory excerpts and, during dreams, extracted claims. Separate charges apply.':'. Text stays on this device for embedding.');
    result.innerHTML=message(info)+'<button type="button" data-flow="embed" data-encoder="'+esc(stats.encoder)+'">'+(words||!stats.requests?'Apply':'Re-embed &amp; apply')+'</button>';
    return;
   }
   if(flow==='consult'){
    const {key,provider,consult}=s.workspace;
    await post('dream-consult',{key,provider,enabled:!consult,scheduleVersion:s.version});
    ui.preview=null;
    await refresh();
    return;
   }
   if(flow==='depth'){
    const input=field('depth');
    if(!input.reportValidity())return;
    const {key,provider,docs}=s.workspace;
    await post('dream-files',{key,provider,enabled:true,docs,depth:input.valueAsNumber,scheduleVersion:s.version});
    ui.preview=null;
    await refresh();
    find('.df-error').textContent='Investigation depth saved.';
    return;
   }
   if(flow==='files'||flow==='docs'){
    const {key,provider,enabled}=s.workspace;
    ui.preview=null;
    await post('dream-files',{key,provider,enabled:flow==='docs'||!enabled,docs:flow==='files'?!enabled:!s.workspace.docs,scheduleVersion:s.version});
    await refresh();
    find('[data-flow=files]')?.scrollIntoView({block:'nearest'});
    return;
   }
   if(flow==='publisher'||flow==='publisher-limit'){
    const operation=b.dataset.op||'restrict';
    const domain=b.dataset.domain||field('publisherDomain').value.trim();
    await post('dream-publishers',{version:data.available.version,operation,domain,onlyListed:!data.available.publishers?.onlyListed});
    ui.preview=null;
    await refresh();
    return;
   }
   if(flow==='age'){
    await post('older-policy',{version:data.available.version,percent:Number(field('olderPercent').value)});
    ui.page=0;
    await refresh();
    find('.df-age')?.scrollIntoView({block:'nearest'});
    return;
   }
   if(flow==='rerun'||(flow==='run'&&s.canPreview)||flow==='preview-recent'){
    const box=find('.df-preview');
    box.innerHTML=message('Checking sources…');
    try{
     const preview=await post('dream-preview',{rerun:flow==='rerun'});
     if(!box.isConnected)return;
     if(!alive()){box.replaceChildren();return;}
     if(!preview.once){
      await refresh();
      fail(Error('New chat arrived. Check the updated batch and choose Run once.'));
      return;
     }
     ui.preview=preview;if(!preview.rerun){ui.node='fresh';ui.page=0;}
     paint();
     if(flow==='preview-recent'||b.closest('.df-info'))find('.df-preview').scrollIntoView({block:'nearest'});
     find('[data-flow=cancel]').focus({preventScroll:true});
    }catch(e){box.replaceChildren();throw e;}
    return;
   }
   if(flow==='run'||flow==='confirm'||flow==='resume'){
    const unreadOnly=flow!=='confirm';
    const key=unreadOnly?s.key:ui.preview?.key;
    if(!key||!alive())return;
    const label=b.innerHTML;
    b.textContent='Starting…';
    ui.previousRun=data.latest?.id;
    try{await post('dream-now',{key,unreadOnly,...researchOptions(s),...(flow==='resume'?{resume:s.resume.id}:{}),rerun:!!ui.preview?.rerun});}
    catch(error){b.innerHTML=label;if(error.status===409)await refresh();throw error;}
    ui.anchoring=true;
    stable(()=>{const box=find('.df-preview');if(box)box.innerHTML=runStatus({});});
    ui.preview=null;ui.dispatched=true;ui.past=true;
    await refresh();return;
   }
   clearSaved();
   const options={scheduleVersion:s.version,defaultsVersion:s.defaultsVersion};
   if(flow==='off')await post('schedule',{...options,enabled:false});
   else{
    const limits={};
    for(const id of stepsWithLimits){
     const input=field('max-'+id);
     if(!input.reportValidity())return;
     if(input.value)limits[id]=input.valueAsNumber;
    }
    Object.assign(options,{provider:catalog.provider,model:field('model').value,effort:field('effort').value,limits,threshold:field('threshold').value});
    if(flow==='defaults'){
     if(!confirm('Apply this model, effort, threshold and step limits to projects following Atlas defaults? This can change usage. Each project keeps its own trigger mode and permissions.'))return;
     await post('dream-defaults',options);
     await refresh();
     find('.df-error').textContent='Atlas defaults saved.';
     return;
    }
    const size=field('extractionTokens');
    if(size){
     if(!size.reportValidity())return;
     options.extractionTokens=size.value?size.valueAsNumber:null;
    }
    Object.assign(options,researchOptions(s,field('saveResearch'),field('saveDocs')));
    if(field('webResearch'))options.webResearch=field('webResearch').checked;
    if(field('dfNotes'))options.notes=field('dfNotes').checked;
    if(s.providerChange){
     const {from,to}=s.providerChange;
     if(to!==catalog.provider)throw Error('Provider changed. Refresh Dream Flow.');
     if(!confirm(switchLabel(s)+' for this project? All unread messages stay queued. Future dreams will send chat and project context to '+providerName(to)+(options.research?.enabled?', including relevant guide, code and documentation excerpts.':'.')))return;
     options.switchFrom=from;
    }
    if(s.restart&&!confirm('Restart from the current end of the chat? Earlier unprocessed messages will require a rebuild.'))return;
    if(!field('clock').disabled){
     if(!field('clock').reportValidity()||!field('day').reportValidity())return;
     const calendar=options.calendar={time:field('clock').value,retryUntil:field('retryUntil').value};
     if(!calendar.retryUntil||calendar.time===calendar.retryUntil)throw Error('Choose a retry deadline different from the start time.');
     if(field('repeat').value==='once')calendar.date=field('day').value;
     if(field('repeat').value==='weekly'){
      calendar.days=[...panel.querySelectorAll('[name=weekday]:checked')].map(e=>Number(e.value));
      if(!calendar.days.length)throw Error('Select at least one weekday.');
     }
    }
    const scheduleType=field('mode').value;
    const mode=flow==='enableSchedule'||scheduleEnabled()?scheduleType:'manual';
    await post('schedule',{...options,flow:true,enabled:true,restart:!!s.restart,scheduleType,mode,inherit:field('inherit').value==='yes'});
   }
   ui.budget=false;ui.node=flow==='off'||s.providerChange?'trigger':'schedule';ui.past=false;ui.page=0;
   await refresh();
   const notice=find('.df-saved');
   if(notice&&s!==data.settings&&flow!=='off'){
    const saved=data.settings,on=triggerId(saved.mode)==='schedule';
    const label=scheduleTypes.find(([mode])=>mode===(on?saved.mode:saved.paused?.mode))?.[1];
    if(label)notice.textContent=label+' saved · '+(on?'On':'Off');
   }
   if(s.providerChange&&flow==='save')find('[data-flow=run]')?.scrollIntoView({block:'nearest'});
  }catch(e){
   if(flow==='save'||flow==='enableSchedule'){
    const notice=find('.df-saved');
    if(notice){notice.textContent=e.message;return;}
   }
   fail(e);
  }
  finally{busy=false;b.disabled=false;if(!timer&&alive())follow();}
 };
 const resume=()=>{
  if(busy||ui.budget)return;
  if(ui.editing||ui.preview){clearTimeout(timer);follow();}
  else void refresh();
 };
 panel.addEventListener('projects-resume',resume);
 void refresh();
 return ()=>{clearTimeout(timer);observer?.disconnect();epoch++;panel.removeEventListener('projects-resume',resume);};
}
