import {mountUnderstanding} from './view.js';
import {messageHtml} from '../discussions/message-view.js';
import {renderDiagrams} from '../discussions/diagrams.js';
const root=document.querySelector('#node-understanding'),tabs=document.querySelector('#node-knowledge-tabs');
let selected=null,mode='artifacts',revision=null,threadId=null;
const view=mountUnderstanding({root,renderMarkdown:messageHtml,renderDiagrams,onTopic:(id,revision)=>{history.pushState({},'','/workspace?node='+encodeURIComponent(id)+(revision?'&revision='+encodeURIComponent(revision):''));document.dispatchEvent(new CustomEvent('atlas:workspace-open'));}});
function show(){const enabled=!!selected&&document.documentElement.dataset.readOnly!=='true';tabs.hidden=!enabled;root.hidden=!enabled||mode!=='understanding';document.body.classList.toggle('node-understanding-active',enabled&&mode==='understanding');tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.nodeView===mode)));view.close();if(!root.hidden)view.open(selected,revision,{threadId});}
document.addEventListener('atlas:node-selected',e=>{selected=e.detail;show();});
document.addEventListener('atlas:node-clear',()=>{selected=null;show();});
tabs.onclick=e=>{const b=e.target.closest('[data-node-view]');if(!b)return;mode=b.dataset.nodeView;revision=null;document.dispatchEvent(new CustomEvent('atlas:node-view-changed',{detail:{view:mode}}));document.dispatchEvent(new CustomEvent('atlas:discussion-close'));show();};

document.addEventListener('atlas:node-view',e=>{mode=['understanding','notes'].includes(e.detail.view)?e.detail.view:'artifacts';revision=e.detail.revision;threadId=e.detail.threadId;show();});

document.addEventListener('atlas:understanding-review',e=>{document.dispatchEvent(new CustomEvent('atlas:discussion-close'));document.dispatchEvent(new CustomEvent('atlas:node-open',{detail:{id:e.detail.nodeId}}));document.dispatchEvent(new CustomEvent('atlas:node-view',{detail:{view:'understanding'}}));});
document.addEventListener('atlas:understanding-discuss',e=>document.dispatchEvent(new CustomEvent('atlas:discussion-open',{detail:e.detail})));
