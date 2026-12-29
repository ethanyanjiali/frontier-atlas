import {projectApi} from './api.js';
import {messageHtml,escape as esc} from '../discussions/message-view.js';
export {esc,messageHtml as documentHtml};
export function publicCitation(ref){
 try{
  const u=new URL(ref.url);
  if(u.protocol==='https:'&&!u.username&&!u.password){
   const role={primary:'Primary source',report:'Reporting',interview:'Interview',preprint:'Preprint'}[ref.basis];
   const link='<a href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+esc(ref.publisher||u.hostname)+'</a>';
   return link+(role?' · '+role:'')+(ref.reason?' — '+esc(ref.reason):'');
  }
 }catch{}
 return 'Source unavailable';
}
export const label=s=>s[0].toUpperCase()+s.slice(1),date=v=>v?new Date(v).toLocaleString():'';
const paths={pause:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM10 9v6m4-6v6',resume:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM10 8.5l5 3.5-5 3.5Z',dream:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11ZM17 2v6m-3-3h6',artifact:'M4 3h11l5 5v13H4ZM14 3v6h6M8 13h8M8 17h6',edit:'m16 3 5 5L9 20l-6 1 1-6ZM14 5l5 5',complete:'M22 11v1a10 10 0 1 1-6-9M22 4 12 14l-3-3',abandon:'M19 5 5 19M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',reopen:'M3 10a9 9 0 1 1 1 8M3 4v6h6',export:'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',revoke:'m4 4 16 16M10 7l2-2a5 5 0 0 1 7 7l-2 2M14 17l-2 2a5 5 0 0 1-7-7l2-2',refresh:'M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6',external:'M14 3h7v7M21 3 10 14M10 3H3v18h18v-7',automatic:'M12 8v4l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0'};
export const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
export const iconButton=(id,name,title,attrs='')=>`<button id="${id}" class="icon" title="${title}" aria-label="${title}" ${attrs}>${icon(name)}</button>`;
export const badge=status=>`<span class="project-status ${esc(status)}" title="${label(status)}"><span aria-hidden="true"></span>${label(status)}</span>`;
function outcome(entry){
 const artifacts=entry.artifacts||[];
 return `<section class="project-outcome">
  <div class="heading"><h3>${entry.outcome==='completed'?'Completed':'Abandoned'}</h3><time class="meta" datetime="${esc(entry.at)}">${esc(date(entry.at))}</time></div>
  ${entry.text?`<div class="progress-text">${messageHtml(entry.text)}</div>`:''}
  ${entry.previousOutputs?.length?`<h4>Previous graph outputs</h4><p>${entry.previousOutputs.map(esc).join(' · ')}</p>`:''}
  ${artifacts.length?`<h4>Deliverables</h4><div class="output-pills">${artifacts.map(a=>`<a class="output-pill" data-output-artifact="${esc(a.id)}" href="/artifact/${encodeURIComponent(a.id)}">${icon('artifact')}<span>${esc(a.title)}</span></a>`).join('')}</div>`:''}
 </section>`;
}

function statusSummary(project,latest){
 const state=project.currentState;
 const note=project.progress.findLast(e=>e.kind!=='closure'&&e.actor==='user'&&e.text);
 const at=state?.asOf||state?.checkedAt;
 const saved=state?.summary&&(!note||Date.parse(at)>=Date.parse(note.at));
 const when=saved?at:note?.at;
 if(!when||latest&&Date.parse(when)<=Date.parse(latest.at))return '';
 const report=saved?state:null;
 const summary=saved?state.summary:note.text;
 const session=report?.sessionId;
 const previous=session&&session!==project.currentSessionId;
 const rows=[['Blockers',report?.blockers],['Next step',report?.nextStep]].filter(([,v])=>v?.trim());
 return `<section class="current-state" aria-label="Project status">
  <div class="heading"><h3>${previous?'Previous session':saved?'Current status':'Latest update'}</h3>
   <time class="meta" datetime="${esc(when)}">${saved&&state.origin==='dream'?'Dream Flow · ':''}${esc(date(when))}</time></div>
  <p>${esc(summary)}</p>
  ${rows.length?`<dl>${rows.map(([name,value])=>`<div><dt>${name}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`:''}
 </section>`;
}

export function projectOverview(project,status,canWrite){
 const records=project.progress.filter(e=>e.kind==='closure').reverse();
 const closed=['completed','abandoned'].includes(project.status);
 const entry=closed?records.shift():null;
 const main=entry?outcome(entry)+(entry.outcome==='completed'&&canWrite?`<button id="add-outputs">${icon('artifact')} Add output artifacts</button>`:'')+
  finalAnalysis(entry,status,canWrite):statusSummary(project,records[0]);
 const earlier=records.length?`<details class="previous-outcomes"><summary>Previous outcomes · ${records.length}</summary>${records.map(row=>outcome(row)+(row.analysis?finalAnalysis(row,'idle',false):'')).join('')}</details>`:'';
 return main+earlier;
}

export function finalAnalysis(entry,status,canWrite){
 if(!entry)return '';
 const a=entry.analysis,running=status==='running';
 const message=running?'Analyzing project…':status==='error'?'Analysis failed. Your project and any previous analysis are saved.':a&&a.outputCount!==entry.artifacts.length?'Outputs have changed since this analysis.':'';
 const action=status==='error'?'Retry analysis':a?'Refresh analysis':'Generate analysis';
 return `<section class="final-analysis" aria-label="Final analysis"><div class="heading"><h3>Final analysis</h3>${canWrite&&!running?`<button id="analyze-project">${action}</button>`:''}</div>
 ${message?`<p role="status" class="meta">${message}</p>`:''}
 ${a?`<p>${esc(a.outcome)}</p><h4>Decisions & lessons</h4><p>${esc(a.decisions)}</p><h4>Follow-up</h4><p>${esc(a.followUp)}</p><small class="meta">${esc(a.model||'Atlas')} · ${esc(date(a.at))}</small>`:''}</section>`;
}


export function modelName(provider,model){
 if(provider==='claude-code'&&['opus','sonnet','haiku'].includes(model))return 'Claude '+model[0].toUpperCase()+model.slice(1);
 return model;
}

// The project session and the provider that reads its evidence are independent.
export function searchNotice(mode){
 if(mode==='openai')return '<p class="meta">OpenAI also receives source excerpts and eligible project memories for similarity search. Embedding charges are separate.</p>';
 const method=mode==='e5'?'Multilingual E5 on device and keyword matching':mode==='local'?'On-device embeddings when available and keyword matching':!mode||mode==='keywords'?'Keyword matching':esc(mode)+' and keyword matching';
 return '<p class="meta">Search · '+method+'</p>';
}
export function extractionField(value,policy){
 return '<label class="mem-batch">Extraction batch size (tokens)'+
  '<input data-extraction="'+esc(JSON.stringify(policy||null))+'" name="extractionTokens" type="number" inputmode="numeric" min="1024" step="1" value="'+esc(value??'')+'" placeholder="Auto">'+
  '<small class="meta" data-batch-hint></small></label>';
}

export function updateExtraction(root,policy){
 const input=root.querySelector('[name=extractionTokens]');
 if(!input||!policy)return;
 const count=n=>n.toLocaleString();
 input.placeholder='Auto · '+count(policy.auto);
 input.title='Estimated input tokens per extraction request. Clear for Auto. All messages are processed. Smaller batches use more requests.';
 const ceiling=policy.max;
 const limited=ceiling&&input.valueAsNumber>ceiling;
 const window=policy.contextWindow?count(policy.contextWindow)+' token context':'Context size unknown';
 root.querySelector('[data-batch-hint]').textContent=window+' · '+(limited?'Using '+count(ceiling)+' for this model':input.value?'Target per request':'Auto uses '+(policy.contextWindow?'25%':'32,000 tokens'));
}

export function bindExtraction(root){
 const field=root.querySelector('[name=memoryModel]');
 const input=root.querySelector('[name=extractionTokens]');
 if(!input)return;
 const update=()=>updateExtraction(root,JSON.parse(field?.selectedOptions[0]?.dataset.extraction||input.dataset.extraction||'null'));
 field?.addEventListener('change',update);
 input.addEventListener('input',update);
 update();
}

export async function memoryModelField(preferred,{showRemote=true,batch=false}={}){
 const {models,provider,defaultModel,embedding,extraction}=await projectApi('/memory-models').catch(error=>{
  if(error.status===404)throw Error('Restart Atlas to load the memory model settings.');
  throw error;
 });
 const notice=showRemote&&embedding==='openai'?searchNotice(embedding):'';
 const size=batch&&extraction?extractionField(preferred?.extractionTokens,extraction):'';
 if(!models.length)return size+notice;
 const selected=preferred?.provider===provider&&models.some(m=>m.id===preferred.model)?preferred.model:defaultModel;
 const choices=models.map(({id,label,extraction})=>'<option data-extraction="'+esc(JSON.stringify(extraction||null))+'" value="'+esc(id)+'"'+(id===selected?' selected':'')+'>'+esc(label)+(id===defaultModel?' · Default':'')+'</option>');
 return '<label class="memory-model">Memory model<select name="memoryModel" data-provider="'+esc(provider)+'">'+choices.join('')+'</select></label>'+size+notice;
}

export function memoryTarget(root){
 const field=root.querySelector('select[name=memoryModel]');
 const size=root.querySelector('[name=extractionTokens]');
 return {...(field?{provider:field.dataset.provider,model:field.value}:{}),...(size?{extractionTokens:size.value?size.valueAsNumber:null}:{})};
}

const agentMarks={
 codex:'M12 2 21 7v10l-9 5-9-5V7z M7 9l3 3-3 3m6 0h4',
 antigravity:'M2 18C7 18 8 5 12 5s5 13 10 13M8 18l4-6 4 6',
 'claude-code':'M12 2v20M2 12h20M7 3l10 18M3 7l18 10M3 17 21 7M7 21 17 3',
 grok:'M21 3 3 21M6 17a8 8 0 0 1 11-11M18 7a8 8 0 0 1-11 11',
 other:'M3 5h18v12H9l-6 4zM8 10h8M8 13h5'
};
export function conversationInfo(s,adapters,launchLabel,stats={}){
 const type=Object.hasOwn(agentMarks,s.client)?s.client:'other';
 const adapter=adapters.find(a=>a.id===s.client);
 const agent=launchLabel(s.client,(s.surface||stats.surface)==='desktop');
 const title=stats.title||s.conversationTitle||(s.label!==s.client&&s.label!==adapter?.label&&s.label);
 const ref=s.reference||s.url;
 const id=(s.reference||s.url.split(/[?#]/)[0].split('/').filter(Boolean).at(-1)||'').slice(0,8);
 const identity=[title&&agent,id,!['codex','antigravity','claude-code'].includes(s.client)&&!adapter?.capabilities.incrementalRead&&'History unavailable'];
 const at=stats.lastAt||s.openedAt||s.createdAt;
 const when=at?new Date(at).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}):'';
 const count=stats.transcript?'Saved transcript':stats.total==null?'':stats.total.toLocaleString()+(stats.partial?'+':'')+
  (stats.saved?' saved':'')+(stats.total===1?' message':' messages');
 const breakdown=stats.total!=null&&!stats.transcript?stats.users+' from you · '+(stats.total-stats.users)+' from the agent':'';
 const stamp=stats.lastAt?'Last message':s.openedAt?'Opened':'Linked';
 return `<span class="thread-icon" data-client="${type}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${agentMarks[type]}"/></svg></span>
  <div class="thread-title"><strong>${esc(title||agent)}</strong>
   <div class="meta" title="${esc(ref)}">${esc(identity.filter(Boolean).join(' · '))}</div></div>
  <div class="thread-stats">${count?'<span title="'+esc(breakdown)+'">'+esc(count)+'</span>':''}
   ${when?'<div class="meta">'+esc(stamp+' · '+when)+'</div>':''}</div>`;
}
