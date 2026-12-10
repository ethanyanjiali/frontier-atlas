export function resolveSelection(entry, requested = {}, remembered = {}) {
  const allowed = entry.owner.type === "node" ? ["artifacts", "notes", "understanding", "discussion"] : ["content", "discussion"];
  const view = [requested.view, entry.activity === "thread" ? "discussion" : entry.activity === "understanding" ? "understanding" : entry.activity === "notes" ? "notes" : allowed[0]].find((v) => allowed.includes(v));
  const threads = new Set((entry.threads || []).map((t) => t.id));
  const threadId = [requested.threadId, remembered.threadId, entry.threadId].find((id) => threads.has(id)) || null;
  return { view, threadId };
}
export function findEntry(entries, item, threadId) {
  return entries.find((e) => e.id === item || e.legacyIds?.includes(item) || e.threads?.some((t) => t.id === threadId));
}

// Resolve active graph destinations without changing the queue or its selection.
export function graphDestinations(entry, nodes) {
  const byId=new Map(nodes.flatMap(n=>[[n.id,n],...(n.uuid?[[n.uuid,n]]:[])]));
  const live=n=>{const seen=new Set();while(n){if(n.archivedAt||seen.has(n.id))return false;seen.add(n.id);n=byId.get(n.parent);}return true;};
  const ids=entry.owner?.type==='node'?[entry.owner.id]:(entry.nodeIds||[]);
  return [...new Set(ids.map(id=>byId.get(id)).filter(n=>n&&live(n)))].map(n=>{
    const parents=[],seen=new Set([n.id]);let parent=byId.get(n.parent);
    while(parent&&!seen.has(parent.id)){seen.add(parent.id);parents.unshift(parent.title);parent=byId.get(parent.parent);}
    return {id:n.id,uuid:n.uuid||n.id,title:n.title,path:[...parents,n.title].join(' › ')};
  });
}
