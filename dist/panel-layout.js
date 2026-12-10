import {icon} from './presentation/icons.js';
// Presentation only. No graph/artifact state or API mutations.
export function mountPanelLayout({workspace,graphButton,detailsButton,mobile=matchMedia('(max-width:700px)'),events=document}){
  let mode='split',hasSelection=false,nodeChat=false,pickMode=false,beforePick='graph';
  function set(next){
    const hasContent=hasSelection||nodeChat;
    mode=pickMode?'graph':mobile.matches?'split':hasContent?next:'graph';workspace.dataset.panel=mode;workspace.dataset.empty=String(!hasContent);
    graphButton.disabled=!hasContent;detailsButton.disabled=!hasContent;
    for(const [button,panel] of [[graphButton,'graph'],[detailsButton,'details']]){
      const expanded=mode===panel;button.innerHTML=icon(expanded?'split':'fit');button.setAttribute('aria-label',expanded?'Restore split view':`Expand ${panel==='graph'?'graph':'details'} panel`);button.title=button.getAttribute('aria-label');button.setAttribute('aria-pressed',String(expanded));
    }
  }
  graphButton.onclick=()=>set(mode==='graph'?'split':'graph');detailsButton.onclick=()=>set(mode==='details'?'split':'details');
  mobile.addEventListener('change',()=>set('split'));
  events.addEventListener('atlas:discussion-visibility',e=>{nodeChat=!!e.detail?.open&&e.detail?.surface!=='artifact'&&e.detail?.surface!=='workspace';events.querySelector?.('#details')?.classList.toggle('discussion-open',nodeChat);if(nodeChat){set('split');if(mobile.matches){events.querySelector?.('#details')?.classList.add('open');const scrim=events.querySelector?.('#scrim');if(scrim)scrim.hidden=false;}}else if(!hasSelection)set('graph');});
  events.addEventListener('atlas:details-dismiss',()=>{if(!mobile.matches)set('graph');});
  events.addEventListener('atlas:node-selected',e=>{hasSelection=!!e.detail?.id;if(!hasSelection&&!nodeChat)set('graph');else if(mode==='graph')set('split');else set(mode);});
  events.addEventListener('atlas:graph-pick-mode',e=>{const next=!!e.detail?.active;if(next&&!pickMode)beforePick=mode;if(next===pickMode)return;pickMode=next;workspace.dataset.graphPicking=String(next);if(events.body)events.body.dataset.graphPicking=String(next);set(next?'graph':beforePick);});
  events.addEventListener('keydown',e=>{
    if(pickMode||e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.repeat||mobile.matches||mode==='graph'||events.querySelector('dialog[open]')||workspace.checkVisibility?.()===false||e.target.closest?.('input,textarea,select,[contenteditable]'))return;
    e.preventDefault();set('graph');
  });set('split');
  return {set};
}
const workspace=globalThis.document?.querySelector('.workspace');
if(workspace)mountPanelLayout({workspace,graphButton:document.querySelector('#expand-graph'),detailsButton:document.querySelector('#expand-details')});
