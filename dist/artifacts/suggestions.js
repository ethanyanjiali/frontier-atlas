// Per-view state preserves toggles while additional suggestions load.
const sessions=new WeakMap();
export async function showLinkSuggestions({root,api,item,nodeLabel=id=>id,trigger,onApply,initial=false}){
  let state=sessions.get(root);
  if(!state){state={choices:item.nodeIds.map(id=>({id,path:nodeLabel(id),reason:'Currently linked'})),chosen:new Set(item.nodeIds),busy:false};sessions.set(root,state);}
  if(state.busy)return;const icon=trigger?.innerHTML;let failed=false;state.busy=true;root.hidden=false;
  function paint(message){
    root.replaceChildren();const note=document.createElement('p');note.setAttribute('role','status');note.textContent=message;if(state.busy){const spinner=document.createElement('span');spinner.className='artifact-spinner';spinner.setAttribute('aria-hidden','true');note.prepend(spinner);note.className='artifact-working';}root.append(note);
    const group=document.createElement('div');group.className='artifact-suggestion-choices';root.append(group);
    for(const choice of state.choices){const b=document.createElement('button');b.type='button';b.className='artifact-button';b.textContent=choice.path.split(' / ').slice(-2).join(' › ');b.title=choice.path+' — '+choice.reason;b.setAttribute('aria-pressed',String(state.chosen.has(choice.id)));b.onclick=()=>{state.chosen.has(choice.id)?state.chosen.delete(choice.id):state.chosen.add(choice.id);b.setAttribute('aria-pressed',String(state.chosen.has(choice.id)));};group.append(b);}
    if(state.choices.length){const apply=document.createElement('button');apply.type='button';apply.className='artifact-button primary';apply.textContent='Apply selected links';apply.disabled=state.busy;apply.onclick=async()=>{apply.disabled=true;try{const updated=await api.update(item.id,{addNodeIds:[...state.chosen],removeNodeIds:state.choices.filter(s=>!state.chosen.has(s.id)).map(s=>s.id)});onApply(updated);}catch(error){note.textContent=error.message;apply.disabled=false;}};root.append(apply);}
  }
  if(trigger){trigger.disabled=true;trigger.setAttribute('aria-busy','true');trigger.setAttribute('aria-label','Finding topics');trigger.innerHTML='<span class="artifact-spinner" aria-hidden="true"></span>';}
  paint('Finding suggested topics…');
  try{
    const result=await api.suggestLinks(item.id,state.choices.map(s=>s.id),initial);if(!root.isConnected)return;
    const known=new Set(state.choices.map(s=>s.id),initial);let added=0;
    for(const s of result.suggestions){if(known.has(s.id))continue;known.add(s.id);state.choices.push(s);state.chosen.add(s.id);added++;}
    state.busy=false;paint(added?'Select topics to link.':result.reason||'No additional strong matches found. Your selections are unchanged.');
  }catch(error){failed=true;state.busy=false;if(root.isConnected){paint((error.message||'Topic suggestions are unavailable.')+' Your current links are unchanged.');const retry=document.createElement('button');retry.className='artifact-button';retry.textContent='Retry suggestions';retry.onclick=()=>showLinkSuggestions({root,api,item,nodeLabel,trigger,onApply,initial:false});root.append(retry);}}
  finally{state.busy=false;if(trigger?.isConnected){trigger.disabled=false;trigger.innerHTML=icon;trigger.removeAttribute('aria-busy');trigger.title=failed?'Retry topic suggestions':'Suggest more topics';trigger.setAttribute('aria-label',trigger.title);}}
}
