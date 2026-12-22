import {pollView} from '../presentation/activity.js';
import {updateInboxBadge} from './inbox-badge.js';
import {preferences as portablePreferences,preferencesReady} from '../portable-state.js';
await preferencesReady;
import { resolveSelection, findEntry, graphDestinations } from "./selection.js";
import {createQueueDismissals} from "./dismissals.js";
const dismissals=createQueueDismissals(portablePreferences);
import {updateFeed} from './feed-view.js';
import { workItem } from "./presentation.js";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const emit = (name, detail = {}) => document.dispatchEvent(new CustomEvent(name, { detail }));
const root = document.querySelector("#recent-workspace"), mobile = matchMedia("(max-width:700px)");
let viewVersion = 0, inboxIssueId=null,pendingArtifactId=null;
const visibleCounts={recent:20,discussions:20};
let feedObserver=null;
const dismissAnimations=new Map();
let renderedQueue=null;
let active = false, entries = [], discussions = [], queue = "recent", nodes = [], selected = null, node = null, threadId = null, owner = null, mode = "understanding", historicalRevision = "", epoch = 0;
const body = root.querySelector("[data-understanding-host]"), chatHost = root.querySelector("[data-workspace-chat]");
const preferences = { get(id) {
  try {
    return JSON.parse(portablePreferences.getItem("atlas.workspace." + id) || "{}") || {};
  } catch {
    return {};
  }
}, set(id, value) {
  try {
    portablePreferences.setItem("atlas.workspace." + id, JSON.stringify(value));
  } catch {
  }
} };
function releaseDetails(){
 emit('atlas:artifact-detail-release');emit('atlas:node-detail-release');
}
function selectInboxIssue(item){
 ++viewVersion;pendingArtifactId=null;inboxIssueId=item.id;selected=null;owner=null;node=null;threadId=null;mode='content';
 emit('atlas:discussion-close');releaseDetails();body.hidden=false;chatHost.hidden=true;title();url();list();
 emit('atlas:inbox-detail-mount',{host:body,item});
}
async function selectArtifact(id,options={}){
 const existing=entries.find(e=>e.owner.type==='artifact'&&e.owner.id===id);
 if(existing)return select(existing,{view:'content',...options});
 const version=++viewVersion;pendingArtifactId=id;try{const response=await fetch('/api/artifacts/'+encodeURIComponent(id));if(!response.ok)throw Error('Artifact unavailable.');const {artifact}=await response.json();if(!active||version!==viewVersion)return;
 await select({id:'artifact:'+id,type:'artifact',owner:{type:'artifact',id},title:artifact.title,nodeIds:artifact.nodeIds,threads:[]},{view:'content',...options});
 }catch(error){if(active&&version===viewVersion)body.textContent=error.message;}finally{if(version===viewVersion)pendingArtifactId=null;}
}
function url() {
  if (selected) preferences.set(selected.id, { view: mode, threadId });
  const q = new URLSearchParams();
  if (node) q.set("node", node.uuid || node.id);
  if (selected) q.set("item", selected.id);
  q.set("view", mode);
  if (queue !== "recent") q.set("queue", queue);
  if (threadId) q.set("thread", threadId);
  if (historicalRevision) q.set("revision", historicalRevision);
  history.replaceState({}, "", "/workspace?" + q);
}
function title() {
  root.querySelector(".recent-topic-header").hidden=mode!=="discussion";
  root.querySelector("[data-workspace-title]").textContent = selected?.title || "Choose something to work on";
  const artifact = owner?.type === "artifact";
  root.querySelectorAll("[data-mode]").forEach((button) => {
    button.hidden = artifact ? !["content", "discussion"].includes(button.dataset.mode) : button.dataset.mode === "content";
    button.disabled = !owner;
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  });
  root.querySelector("[data-workspace-threads]").disabled = !owner;
  root.querySelector("[data-workspace-threads]").hidden = mode !== "discussion" || !owner;
  root.querySelector("[data-topic-choices]").innerHTML = artifact ? (selected.nodeIds || []).map((id) => {
    const n = nodes.find((n2) => n2.id === id);
    return n ? `<button data-topic="${esc(id)}">${esc(n.title)}</button>` : "";
  }).join("") : "";
}
function list() {
  const feed = root.querySelector("[data-feed]");
  feed.hidden = queue === "inbox";
  const inboxHost=root.querySelector("[data-inbox-host]");inboxHost.hidden=queue!=="inbox";
  emit("atlas:inbox-mount",{host:queue==="inbox"?inboxHost:null,onOpenArtifact:id=>selectArtifact(id),onOpenIssue:selectInboxIssue,selectedReceipt:inboxIssueId,selectedArtifact:owner?.type==='artifact'?owner.id:null});
  root.querySelectorAll('[data-queue]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.queue === queue)));
  const items = (queue === 'discussions' ? discussions : entries).filter(e=>dismissals.visible(e,queue==='discussions'));
  const html = items.slice(0,visibleCounts[queue]||20).map(e => workItem(e, {discussion: queue === 'discussions', selected: queue === 'discussions' ? mode === 'discussion' && threadId === e.threadId : selected?.id === e.id})).join('') || (queue === 'discussions' ? '<p>No discussions yet. Start one from a topic or artifact.</p>' : '<p>No recent work yet. Add an artifact or start a discussion.</p>');
  const more=queue!=='inbox'&&Math.min(items.length,100)>visibleCounts[queue];
  const content=html+(more?'<button class="artifact-button" data-queue-more>Load more</button>':'');
  if(renderedQueue===queue&&dismissAnimations.get(queue))return;
  const changed=updateFeed(feed,content,queue);
  renderedQueue=queue;
  if(!changed&&feedObserver)return;
  feedObserver?.disconnect();feedObserver=null;const marker=feed.querySelector('[data-queue-more]');
  if(marker&&typeof IntersectionObserver!=='undefined'){const observedQueue=queue;const observer=new IntersectionObserver(rows=>{if(feedObserver!==observer||queue!==observedQueue||root.hidden)return;if(rows.some(row=>row.isIntersecting)){observer.disconnect();visibleCounts[queue]=Math.min(100,visibleCounts[queue]+20);list();}},{root:feed,rootMargin:'120px'});feedObserver=observer;observer.observe(marker);}
}
async function selectTopic(id, revision, options = {}) {
  const topic = nodes.find((n) => n.id === id || n.uuid === id);
  if (!topic) return;
  const entry = entries.find((e) => e.owner.type === "node" && e.owner.id === topic.id) || { id: "node:" + topic.id, type: "node", title: topic.title, owner: { type: "node", id: topic.id }, nodeIds: [topic.id], threads: [] };
  await select(entry, { ...options, view: revision ? "understanding" : options.view, revision });
}
async function select(entry, { savedThread, view, revision } = {}) {
  if (!entry) return;
  inboxIssueId=null;selected = entry;
  owner = entry.owner;
  node = owner.type === "node" ? nodes.find((n) => n.id === owner.id) : null;
  const next = resolveSelection(entry,{view,threadId:savedThread},preferences.get(entry.id));
  mode = next.view;
  threadId = next.threadId;
  historicalRevision = revision || "";
  list();
  await show(historicalRevision);
}
async function show(revision) {
 ++viewVersion;pendingArtifactId=null;
 emit('atlas:discussion-close');releaseDetails();body.replaceChildren();
 body.hidden=mode==='discussion';chatHost.hidden=mode!=='discussion';title();url();
 emit('atlas:discussion-default-host',{host:chatHost});
 if(mode==='discussion'&&owner){
  emit('atlas:discussion-open',{owner,title:selected.title,threadId,host:chatHost,surface:'workspace'});
 }else if(owner?.type==='artifact'){
  emit('atlas:artifact-detail-mount',{id:owner.id,host:body,onTopic:id=>selectTopic(id,null,{view:'artifacts'}),onDiscuss:()=>{mode='discussion';show();}});
 }else if(node){
  emit('atlas:node-detail-mount',{id:node.id,host:body,view:mode,revision,threadId});
 }else body.textContent='Choose an item on the left to resume your work.';
}
let refreshTimer = null;
async function refreshFeed() {
  if (!active || mobile.matches) return;
  const version = epoch;
  try {
    const response = await fetch("/api/recent-work");
    if (!response.ok) return;
    const fresh = await response.json();
    if (!active || version !== epoch) return;
    entries = fresh.entries;
    discussions = fresh.discussions || [];
    nodes = fresh.nodes;
    const updated = entries.find((e) => e.id === selected?.id);
    if (updated) selected = updated;
    list();
  } catch {
  }
}
async function open() {
  active = true;
  refreshTimer?.();
  refreshTimer = pollView(refreshFeed, 5000);
  const version = ++epoch;
  root.hidden = false;
  document.body.classList.add("recent-workspace-open");
  if (mobile.matches) return;
  try {
    const response = await fetch("/api/recent-work");
    if (!response.ok) throw Error("Recent work unavailable.");
    const data = await response.json();
    if (version !== epoch || !active) return;
    entries = data.entries;
    discussions = data.discussions || [];
    nodes = data.nodes;
    const q = new URLSearchParams(location.search);
    queue = ['discussions','inbox'].includes(q.get('queue')) ? q.get('queue') : 'recent';
    if(queue==='inbox'){
      ++viewVersion;pendingArtifactId=null;inboxIssueId=null;selected=null;owner=null;node=null;threadId=null;mode='content';
      emit('atlas:discussion-close');releaseDetails();body.hidden=false;chatHost.hidden=true;body.textContent='Choose an item from Inbox.';title();list();
      return;
    }
    const e = findEntry([...discussions, ...entries], null, q.get('thread')) || findEntry(entries, q.get('item'), null);
    if (e) await select(e.ownerTitle ? {...e,title:e.ownerTitle} : e, { savedNode: q.get("node"), savedThread: q.get("thread"), view: q.get("view"), revision: q.get("revision") });
    else if (q.get("node")) {
      list();
      await selectTopic(q.get("node"), q.get("revision"), { view: q.get("view"), savedThread: q.get("thread") });
    } else if (entries.some(e=>dismissals.visible(e))) await select(entries.find(e=>dismissals.visible(e)));
    else list();
  } catch (e) {
    root.querySelector("[data-feed]").textContent = e.message;
  }
}
let graphPicker=null;
function close() {
  graphPicker?.close();
  if (!active) return;
  active = false;
  emit("atlas:inbox-mount",{host:null});
  viewVersion++;
  refreshTimer?.();
  epoch++;
  emit("atlas:discussion-close");
  releaseDetails();
  emit("atlas:discussion-default-host",{});
  root.hidden = true;
  feedObserver?.disconnect();feedObserver=null;
  document.body.classList.remove("recent-workspace-open");
}
function returnToGraph(){
  close();
  history.pushState({}, "", "/");
  window.dispatchEvent(new PopStateEvent("popstate"));
}
// Bubble after feature controls so dialogs and handled Escape presses take precedence.
window.addEventListener("keydown", e => {
  if (!active || e.key !== "Escape" || e.defaultPrevented || e.isComposing || e.repeat ||
      document.querySelector("dialog[open]") || e.target.closest?.("select")) return;
  e.preventDefault();
  returnToGraph();
});
function jumpToGraph(destination){
  close();history.pushState({},'', '/node/'+encodeURIComponent(destination.uuid));
  window.dispatchEvent(new PopStateEvent('popstate'));
}
function chooseGraphDestination(destinations,message='Choose a topic to show in the graph.'){
  graphPicker?.close();const dialog=document.createElement('dialog');graphPicker=dialog;dialog.className='recent-graph-picker';
  dialog.innerHTML=`<h2>Show in graph</h2><p>${esc(message)}</p><div>${destinations.map((n,i)=>`<button type="button" data-destination="${i}"><strong>${esc(n.title)}</strong><small>${esc(n.path)}</small></button>`).join('')}</div><form method="dialog"><button>Cancel</button></form>`;
  dialog.addEventListener('close',()=>{dialog.remove();if(graphPicker===dialog)graphPicker=null;});
  dialog.addEventListener('click',e=>{const button=e.target.closest('[data-destination]');if(button){const destination=destinations[Number(button.dataset.destination)];dialog.close();jumpToGraph(destination);}});
  document.body.append(dialog);dialog.showModal();
}
async function locateEntry(entry,button){
  const token=epoch;button.disabled=true;
  try{
    // Resolve current links, including edits made since this feed was loaded.
    if(entry.owner.type==='artifact'){const response=await fetch('/api/artifacts/'+encodeURIComponent(entry.owner.id));const data=await response.json();if(!response.ok)throw Error(data.error||'Could not load linked topics.');entry={...entry,nodeIds:data.artifact.nodeIds};}
    if(!active||token!==epoch)return;
    const destinations=graphDestinations(entry,nodes);
    if(destinations.length===1)jumpToGraph(destinations[0]);
    else chooseGraphDestination(destinations,destinations.length?'Choose a linked topic to show in the graph.':'No active linked topic is available. Link this artifact to a topic first.');
  }catch(error){if(active&&token===epoch)chooseGraphDestination([],error.message);}
  finally{button.disabled=false;}
}
root.addEventListener("click", (e) => {
  const jump=e.target.closest('[data-jump]');if(jump){const discussion=queue==='discussions',entry=(discussion?discussions:entries).find(x=>(discussion?x.threadId:x.id)===jump.dataset.jump);if(entry&&!jump.disabled)locateEntry(entry,jump);return;}

  const dismiss=e.target.closest("[data-dismiss]");if(dismiss){
    const discussion=queue==='discussions';const entry=(discussion?discussions:entries).find(x=>(discussion?x.threadId:x.id)===dismiss.dataset.dismiss);
    if(!entry||dismiss.disabled)return;
    dismissals.dismiss(entry,discussion);
    animateDismiss(dismiss.closest('.recent-card'),queue);return;
  }
  if (e.target.closest("[data-workspace-threads]") && owner && mode === "discussion") emit("atlas:discussion-manage", { owner, title: selected.title, host: chatHost });
  if(e.target.closest('[data-queue-more]')){visibleCounts[queue]=Math.min(100,visibleCounts[queue]+20);list();return;}
  const queueButton = e.target.closest('[data-queue]');
  if (queueButton) { if(queue==='inbox'&&queueButton.dataset.queue==='inbox')emit('atlas:inbox-refresh');queue = queueButton.dataset.queue; list(); url(); }
  const discussion = e.target.closest('[data-discussion]');
  if (discussion) { const entry = discussions.find(d => d.threadId === discussion.dataset.discussion); if(entry) select({...entry,title:entry.ownerTitle}, {view:'discussion', savedThread:entry.threadId}); }
  const item = e.target.closest("[data-entry]");
  if (item) select(entries.find((n) => n.id === item.dataset.entry));
  const button = e.target.closest("[data-mode]");
  if (button) {
    mode = button.dataset.mode;
    show();
  }
  if (e.target.closest("[data-workspace-exit]")) {
    returnToGraph();
  }
  if (e.target.closest("[data-feed-refresh]")) {if(queue === "inbox")emit("atlas:inbox-refresh");else refreshFeed();}
});
document.querySelector("#workspace-button").onclick = () => {
  history.pushState({}, "", "/workspace");
  emit("atlas:workspace-open");
};
document.addEventListener("atlas:understanding-changed", refreshFeed);
document.addEventListener("atlas:discussion-activity", refreshFeed);
document.addEventListener("atlas:workspace-open", open);
document.addEventListener("atlas:workspace-close", close);
document.addEventListener("atlas:discussion-shown", (e) => {
  if (active && e.detail.surface === "workspace" && e.detail.owner.type === owner?.type && e.detail.owner.id === owner?.id) {
    viewVersion++;
    releaseDetails();
    threadId = e.detail.threadId;
    mode = "discussion";
    body.hidden = true;
    chatHost.hidden = false;
    title();
    list();
    url();
  }
});
mobile.addEventListener("change", () => {
  if (active) {
    emit("atlas:discussion-close");
    releaseDetails();
    emit("atlas:discussion-default-host",{});
    if (!mobile.matches) open();
  }
});

// Route public source links within Workspace without opening another page/modal.
document.addEventListener('atlas:artifact-open',e=>{if(!active)return;e.stopImmediatePropagation();selectArtifact(e.detail.id);},true);
document.addEventListener('atlas:node-open',e=>{if(!active)return;e.stopImmediatePropagation();selectTopic(e.detail.id,null,{view:'artifacts'});},true);
document.addEventListener('atlas:node-view-changed',e=>{if(active&&owner?.type==='node'){mode=e.detail.view;historicalRevision='';url();}});
document.addEventListener('atlas:artifact-changed',refreshFeed);
document.addEventListener('atlas:inbox-discarded',({detail})=>{
 if(!active||queue!=='inbox'||!(detail.receiptId&&inboxIssueId===detail.receiptId||detail.artifactId&&detail.artifactId===(pendingArtifactId||(owner?.type==='artifact'?owner.id:null))))return;
 inboxIssueId=null;selected=null;owner=null;node=null;threadId=null;historicalRevision='';mode='content';
 // show releases detail polling and invalidates pending selection/mount responses.
 void show();list();
});

// Keep proposal review and its originating discussion within the Workspace surface.
document.addEventListener('atlas:understanding-review',e=>{if(!active)return;e.stopImmediatePropagation();selectTopic(e.detail.nodeId,null,{view:'understanding'});},true);
document.addEventListener('atlas:understanding-discuss',async e=>{if(!active)return;e.stopImmediatePropagation();const {owner,threadId}=e.detail;if(owner.type==='node')await selectTopic(owner.id,null,{view:'discussion',savedThread:threadId});else await selectArtifact(owner.id,{view:'discussion',savedThread:threadId});},true);

document.addEventListener('atlas:inbox-status',({detail})=>{
 updateInboxBadge(document.querySelector('#workspace-button'),detail.count,'Workspace');
 updateInboxBadge(root.querySelector('[data-queue="inbox"]'),detail.count,'Inbox');
});
emit('atlas:inbox-status-request');

document.addEventListener('atlas:notes-changed',()=>refreshFeed());

// Navigation and restored panels do not revive dismissed work; newer feed activity does.

async function animateDismiss(card,sourceQueue){
 if(!card?.animate||matchMedia('(prefers-reduced-motion: reduce)').matches){list();return;}
 dismissAnimations.set(sourceQueue,(dismissAnimations.get(sourceQueue)||0)+1);
 card.style.pointerEvents='none';card.style.overflow='hidden';card.style.background='var(--ui-selected)';
 card.querySelectorAll('button').forEach(button=>button.disabled=true);
 const height=card.getBoundingClientRect().height+'px';
 try{
  await card.animate([
   {height,transform:'scale(1,1)',opacity:1,offset:0},
   {height,transform:'scale(1,.025)',opacity:1,offset:.5},
   {height,transform:'scale(0,.025)',opacity:0,offset:.72},
   {height:'0px',transform:'scale(0,0)',opacity:0,offset:1}
  ],{duration:340,easing:'ease-in-out',fill:'forwards'}).finished;
 }catch{/* Navigation or a canceled animation must not undo dismissal. */}
 finally{dismissAnimations.set(sourceQueue,Math.max(0,(dismissAnimations.get(sourceQueue)||1)-1));if(active)list();}
}
