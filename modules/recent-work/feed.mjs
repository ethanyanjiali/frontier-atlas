export function recentWork({ nodes, artifacts, threads, understandings = [] }, { limit = 100 } = {}) {
  const index = new Map(nodes.map((n) => [n.id, n]));
  const isActive = (n) => {
    const seen = /* @__PURE__ */ new Set();
    while (n) {
      if (n.archivedAt || seen.has(n.id)) return false;
      seen.add(n.id);
      n = index.get(n.parent);
    }
    return true;
  };
  const active = new Map(nodes.filter(isActive).map((n) => [n.id, n])), sources = new Map(artifacts.filter((a) => !a.deletedAt && a.inboxState !== "pending").map((a) => [a.id, a]));
  const entries = [...sources.values()].filter(a=>!a.source?.note).map((a) => ({ id: "artifact:" + a.id, type: a.textEditedAt ? "text-edit" : "artifact", artifactId: a.id, title: a.title, at: a.textEditedAt || a.keptAt || a.createdAt, excerpt: a.summary || "", nodeIds: a.nodeIds.filter((id) => active.has(id)), owner: { type: "artifact", id: a.id } }));
  for(const a of sources.values())if(a.source?.note)for(const id of a.nodeIds)if(active.has(id))entries.push({id:'note:'+a.id,type:'notes',title:active.get(id).title,at:a.updatedAt,nodeIds:[id],owner:{type:'node',id}});
  for (const t of Object.values(threads)) {
    const messages = t.messages.filter((m) => ["user", "assistant"].includes(m.role));
    if (t.archivedAt || !messages.length && !t.composer?.trim() && t.run?.status !== "running") continue;
    const entity = t.owner.type === "node" ? active.get(t.owner.id) : sources.get(t.owner.id);
    if (!entity) continue;
    entries.push({ id: "thread:" + t.id, type: "thread", threadId: t.id, title: t.title, owner: t.owner, ownerTitle: entity.title, at: messages.at(-1)?.createdAt || t.createdAt, excerpt: messages.at(-1)?.text || t.composer || "", running: t.run?.status === "running", nodeIds: t.owner.type === "node" ? [t.owner.id] : entity.nodeIds.filter((id) => active.has(id)) });
  }
  for (const d of understandings) {
    const n = active.get(d.nodeId), latest = d.proposal || d.revisions?.at(-1), at = d.activityAt || latest?.approvedAt || latest?.createdAt;
    if (!n || !at) continue;
    entries.push({ id: "understanding:" + d.nodeId, type: "understanding", title: n.title, at, excerpt: latest?.summary || "Preparing an Understanding revision", nodeIds: [d.nodeId], owner: { type: "node", id: d.nodeId }, running: d.run?.status === "running" });
  }
  const grouped = /* @__PURE__ */ new Map();
  for (const activity of entries) {
    const key = activity.owner.type + ":" + activity.owner.id;
    const entity = activity.owner.type === "node" ? active.get(activity.owner.id) : sources.get(activity.owner.id);
    let entry = grouped.get(key);
    if (!entry) {
      entry = { id: key, type: activity.owner.type, title: entity.title, owner: { ...activity.owner }, nodeIds: activity.nodeIds, threads: [], legacyIds: [], at: "", running: false };
      if (activity.owner.type === "artifact") entry.read = !!entity.read;
      grouped.set(key, entry);
    }
    entry.legacyIds.push(activity.id);
    if (activity.type === "thread") entry.threads.push({ id: activity.threadId, title: activity.title, at: activity.at, running: !!activity.running });
    entry.running ||= !!activity.running;
    if (activity.at >= entry.at) {
      entry.at = activity.at;
      entry.excerpt = activity.excerpt;entry.activity = activity.type;
    }
  }
  for (const entry of grouped.values()) {
    entry.threads.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
    entry.threadId = entry.threads[0]?.id || null;
  }
  return [...grouped.values()].sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)).slice(0, limit);
}

// Separate thread projection: never truncate owners before collecting discussions.
export function recentDiscussions(input) {
  return recentWork(input, {limit: Infinity}).flatMap(entry => entry.threads.map(thread => ({
    ...entry, title: thread.title, ownerTitle: entry.title, at: thread.at,
    threadId: thread.id, running: thread.running, activity: 'thread',
    threads: [thread]
  }))).sort((a,b) => b.at.localeCompare(a.at) || a.threadId.localeCompare(b.threadId)).slice(0,100);
}
