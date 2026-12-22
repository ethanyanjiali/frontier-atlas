const escape = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const symbols = {
  artifact: '<path d="M5 3h9l5 5v13H5ZM14 3v6h5M8 13h8M8 17h6"/>',
  "artifact-discussion": '<path d="M4 3h9l4 4v4M13 3v5h4M4 3v16h4"/><path d="M11 12h10v7h-5l-4 3v-3h-1Z"/>',
  "topic-discussion": '<path d="M3 4h18v13H10l-5 4v-4H3Z"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="10" r="1"/><circle cx="16" cy="10" r="1"/>',
  understanding: '<path d="M12 5C9 3 5 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-3-1-7-1-10 1v16"/>'
};
export function workKind(entry) {
  return entry.owner?.type === "node" ? { key: "understanding", label: "Topic", ownerLabel: "Topic" } : { key: "artifact", label: "Artifact", ownerLabel: "Topics" };
}
export function workItem(entry, { selected = false, discussion = false } = {}) {
  const kind = workKind(entry), date = new Date(entry.at).toLocaleDateString(void 0, { month: "short", day: "numeric" });
  const activity = entry.activity === "thread" ? "Discussion" : entry.activity === "understanding" ? "Understanding revised" : entry.activity === "notes" ? "Journal edited" : entry.activity === "text-edit" ? "Text edited" : "Artifact added";
  const isRead = !discussion && entry.owner?.type === "artifact" && entry.read;
  const read = isRead ? '<span class="recent-read-indicator" role="img" aria-label="Read" title="Read"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 8 2.5 2.5L12 5"/></svg></span>' : '';
  const working = entry.running ? '<span class="recent-working" role="status" aria-label="Agent working"><span class="recent-spinner" aria-hidden="true"></span>Working…</span>' : '';
  return `<div class="recent-card"><button class="recent-item recent-${kind.key}${selected ? " selected" : ""}${isRead ? " recent-is-read" : ""}" ${discussion ? `data-discussion="${escape(entry.threadId)}"` : `data-entry="${escape(entry.id)}"`} aria-pressed="${selected}"><span class="recent-kind-row"><span class="recent-kind-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${symbols[discussion ? (entry.owner.type === "node" ? "topic-discussion" : "artifact-discussion") : kind.key]}</svg></span><span class="recent-kind-label">${discussion ? kind.label + " discussion" : kind.label}</span>${read}<small>${escape(date)}</small></span><strong>${escape(entry.title)}</strong><span class="recent-activity-row"><span>${discussion ? escape(entry.ownerTitle) : activity}</span>${working}</span></button><button class="recent-jump" data-jump="${escape(discussion ? entry.threadId : entry.id)}" title="Show in graph" aria-label="Show in graph"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="12" cy="18" r="3"/><path d="M9 6h6M7.5 9l3 6M16.5 9l-3 6"/></svg></button><button class="recent-dismiss" data-dismiss="${escape(discussion ? entry.threadId : entry.id)}" title="Dismiss until new activity" aria-label="Dismiss from queue"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v4H3ZM5 8v12h14V8M9 12h6"/></svg></button></div>`;
}
