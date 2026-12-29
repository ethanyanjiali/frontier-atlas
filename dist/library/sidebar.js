import {ICONS,defaultIcon} from '../graph-icons.js';
// Native catalog bridge. The shell supplies a public mount slot, not feature state.
const api=window.atlasDesktop;
if(api?.graphs){
 const host=document.createElement('aside');host.className='library-sidebar';host.setAttribute('aria-label','Graphs');
 host.innerHTML='<div class="library-shortcuts"></div><button class="library-trigger" aria-label="Switch graph" title="Switch graph" aria-expanded="false" aria-controls="graph-catalog"><span class="library-glyph"></span><svg class="library-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button><section id="graph-catalog" class="library-popover" hidden><h2>Graphs</h2><nav aria-label="Choose graph"></nav><button data-add title="Create graph"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg><span>New graph</span></button><form hidden><label for="new-graph-name">Graph name</label><input id="new-graph-name" required maxlength="80" placeholder="e.g. Golf" autocomplete="off"><div><button type="button" data-cancel>Cancel</button><button type="submit">Create</button></div></form><p role="status" aria-live="polite"></p></section>';
 (document.getElementById('graph-catalog-slot')||document.body).append(host);document.body.classList.add('has-graph-sidebar');
 const trigger=host.querySelector('.library-trigger'),popover=host.querySelector('.library-popover'),nav=host.querySelector('nav'),form=host.querySelector('form'),status=host.querySelector('[role=status]'),input=host.querySelector('input');let pending=false;
 const close=()=>{popover.hidden=true;form.hidden=true;trigger.setAttribute('aria-expanded','false');};
 trigger.onclick=()=>{if(!popover.hidden){close();return;}popover.hidden=false;trigger.setAttribute('aria-expanded','true');(nav.querySelector('[aria-current=true]')||nav.querySelector('button')||host.querySelector('[data-add]')).focus();};
 const setWorkspace=open=>{host.hidden=open;if(open)close();};setWorkspace(location.pathname==='/workspace');
 document.addEventListener('atlas:workspace-open',()=>setWorkspace(true));document.addEventListener('atlas:workspace-close',()=>setWorkspace(false));
 const run=async action=>{if(pending)return;pending=true;status.textContent='Opening graph…';host.querySelectorAll('button,input').forEach(el=>el.disabled=true);try{await action();close();}catch(e){status.textContent=e.message.replace(/^Error invoking remote method '[^']+': Error: /,'');}finally{pending=false;host.querySelectorAll('button,input').forEach(el=>el.disabled=false);}};
 host.querySelector('[data-add]').onclick=()=>{form.hidden=false;input.focus();};
 host.querySelector('[data-cancel]').onclick=()=>{form.hidden=true;input.value='';status.textContent='';host.querySelector('[data-add]').focus();};
 form.onsubmit=e=>{e.preventDefault();if(input.value.trim())void run(()=>api.createGraph(input.value.trim()));};
 const glyph=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(/golf/i.test(name)?'M7 21V3l11 4-11 4M3 21h9M17 19a2 2 0 1 0 4 0 2 2 0 0 0-4 0':ICONS[defaultIcon(name)])+'"/></svg>';
 const shortcuts=host.querySelector('.library-shortcuts');
 let polling=false;
 async function activity(){
  if(!api.graphActivity||polling||document.hidden||host.hidden)return;
  polling=true;
  try{
   const active=new Set(await api.graphActivity());
   for(const button of host.querySelectorAll('[data-graph-id]')){
    const running=active.has(button.dataset.graphId);
    button.classList.toggle('agent-active',running);
    button.title=button.dataset.name+(running?' · Agent running':'');
    button.setAttribute('aria-label',button.title);
   }
  }catch{/* A restarting backend can be checked on the next tick. */}
  finally{polling=false;}
 }
 function identify(button,id,name){
  button.dataset.graphId=id;button.dataset.name=name;button.title=name;
  button.setAttribute('aria-label',name);
 }
 async function render(){
  try{
   const catalog=await api.graphs();
   nav.replaceChildren();shortcuts.replaceChildren();
   for(const graph of catalog.graphs){
    const current=graph.id===catalog.currentGraphId,button=document.createElement('button');
    identify(button,graph.id,graph.name);
    button.setAttribute('aria-current',String(current));
    button.innerHTML='<span class="library-glyph">'+glyph(graph.name)+'</span>';
    const label=document.createElement('span');label.className='library-label';label.textContent=graph.name;
    button.onclick=()=>{if(!current)void run(()=>api.switchGraph(graph.id));else{close();trigger.focus();}};
    if(current){
     trigger.querySelector('.library-glyph').innerHTML=glyph(graph.name);
     identify(trigger,graph.id,'Switch graph: '+graph.name);
    }else{
     const shortcut=button.cloneNode(true);
     shortcut.onclick=button.onclick;shortcuts.append(shortcut);
    }
    button.append(label);nav.append(button);
   }
   status.textContent='';void activity();
  }catch(e){status.textContent=e.message;}
 }
 if(api.graphActivity){
  setInterval(activity,5000);
  document.addEventListener('visibilitychange',activity);
  document.addEventListener('atlas:workspace-close',activity);
 }
 // Capture before graph Escape handlers: dismiss this chooser, not the node pane.
 document.addEventListener('keydown',event=>{if(event.key!=='Escape'||popover.hidden||event.isComposing)return;event.preventDefault();event.stopImmediatePropagation();if(!form.hidden){form.hidden=true;host.querySelector('[data-add]').focus();}else{close();trigger.focus();}},true);
 document.addEventListener('pointerdown',event=>{if(!host.contains(event.target))close();});
 document.addEventListener('atlas:graph-changed',()=>void render());void render();window.addEventListener('focus',()=>{if(!pending)void render();});
}
