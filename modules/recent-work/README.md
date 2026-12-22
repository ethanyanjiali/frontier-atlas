# Recent work workspace

Desktop-only `/workspace` utility surface. Recent work is organized around entities, not events: one entry per active topic or saved artifact, with separate conversations belonging to each entity. The left queue switches between Recent work (entities) and Discussions (individual threads). Workspace also hosts Inbox through its public module interface; Inbox owns its separate staged drafts and review receipts.

## Boundaries and contracts

- `feed.mjs` is a pure projection over injected nodes, artifacts, discussions and Understandings. It returns up to 100 entities ordered by their latest meaningful activity. No source store is rewritten or duplicated.
- Entity identity is `node:<internal-id>` or `artifact:<uuid>`. Entries carry owner, title, linked node IDs, latest activity timestamp/excerpt, running state, ordered thread summaries, latest thread ID and legacy activity IDs.
- New artifacts use captured creation time. Saving a composed text revision updates the same entry with textEditedAt and activity text-edit. Subsequent conversations can supersede that edit. Conversations use the latest user/assistant message; Understanding uses revision activity time. Metadata/settings edits do not bump activity. Archived branches, trashed artifacts, archived conversations and empty conversations are omitted; running/composer threads remain available.
- `routes.mjs` exposes `GET /api/recent-work` through injected readers and returns entries, an independent newest-100 discussions projection, and graph labels/UUIDs.
- `dist/recent-work/selection.js` owns pure mode/thread resolution and legacy-entry lookup. Explicit valid URL selection wins; otherwise latest meaningful activity selects Discussion, Understanding, or entity details. Browser preferences remember the conversation, not the opening tab. A foreign thread ID is never transferred to another owner.
- `presentation.js` owns escaped queue markup and distinct Topic/Artifact icons. Compact cards show entity kind, title, date and latest interaction (Discussion, Understanding revised, or Artifact added). Excerpts, linked-topic metadata and conversation counts are omitted.
- `index.js` composes surfaces, owns the current selection and URL, and cancels stale async reads. Feed refresh only repaints changed list markup, never the current editor or composer.
- Topic views: artifact timeline, Understanding, Discussion. Artifact views: saved Content, Discussion. Linked topic buttons explicitly select another entity; they never implicitly give an artifact the linked topic's Understanding or timeline.
- Shared details are hosted through `atlas:artifact-detail-mount {id,host,onTopic,onDiscuss}` and `atlas:node-detail-mount {id,host,view,revision,threadId}`; corresponding `*-detail-release` events restore each live feature-owned pane to its original home. Workspace does not render or mutate artifact/node internals. `atlas:node-view-changed` synchronizes the Workspace URL. `atlas:discussion-default-host {host}` routes the shared node toolbar into Workspace, and is cleared on exit. Discussion remains mounted through `atlas:discussion-open {owner,title,threadId,host,surface:'workspace'}`. `atlas:discussion-manage {owner,title,host}` opens the shared conversation manager from any view without creating a conversation. Workspace owns the entity heading and top controls; it hides the shared chat's duplicate owner header.

## Persistence and failure behavior

No workspace database or data migration. Threads retain their original IDs and owners. Presentation preferences alone are stored through the portable Workspace preference facade under `atlas.workspace.<entity-id>`; unavailable or corrupt storage falls back safely. Canonical URLs use `/workspace?item=<entity-key>&node=<node-uuid>&view=<mode>&thread=<thread-id>&revision=<revision-id>` with only applicable parameters. Legacy `thread:` and `understanding:` item links resolve through the feed and are replaced with entity URLs. Historical Understanding links retain revision IDs.

While open, refresh every five seconds and after discussion/revision activity. Failed feed refresh leaves the current view intact. Saved artifact previews never refetch the source website. Switching views cancels preview work but does not cancel agent runs or erase saved composers. Mobile entry remains disabled (<=700px).

## Verification

Pure tests cover aggregation, multiple conversations, activity ordering, immutable inputs, archive/Trash exclusion, entity-specific views, foreign-thread rejection, legacy links and escaped labels. Architecture checks reject direct imports of artifact/node internals; feature-owned mount/release events form the integration boundary. Chrome checks cover PDL discussion → topic timeline, artifact discussion → saved PDF content, and the compact header without “Topic: PDL”.

## Key revisions and motivation

- 2026-11-16: initial recent-work feed and shared Understanding/Discussion surface, to resume parallel investigations without adding another always-visible chatbot.
- 2026-11-17 (earlier prototype): separate artifact/discussion/Understanding entries and topic timeline navigation. This exposed confusing duplicate owners and incorrectly put topic controls on artifacts.
- 2026-11-17 entity refactor: supersedes the separate-entry design. Merge only presentation activity by owner, preserve all conversations, make artifact Content independent from linked topics, persist per-entity resume preferences, and put conversation management beside view controls. Removes redundant owner headings and unnecessary artifact timelines.

- 2026-11-17 shared detail hosting: replaces simplified Workspace-only previews/timelines with the actual artifact-store and node panes, preserving all actions and avoiding divergent implementations. Last meaningful activity selects the initial tab; explicit URL modes still win. Source links stay inside Workspace.

- 2026-11-17 compact queue: remove excerpts and secondary metadata so more recent items fit on screen; retain activity type to explain what will resume.

- 2026-11-17 read indicator: the feed projects the artifact’s current `read` flag even when discussion is its latest activity. A green checkmark identifies read artifacts; marking unread removes it. Existing artifact-change refresh updates the queue without changing activity order or duplicating persistence.

- 2026-11-17 status visibility: read artifacts use a filled green check badge and left accent. Active discussion/revision runs show a spinner with Working text, independently of read status. Existing feed refresh removes it when the run finishes; reduced-motion preferences disable rotation.

### 2026-11-18 — Portable data location
The current storage contract supersedes historical `.local`/browser-only paths above: atlasPaths resolves the selected graph's files under the visible Atlas/Data/Graphs/<UUID> library. Feature schemas and IDs stay unchanged. Presentation preferences/drafts and tile Undo now persist through the library state endpoints. Credentials remain local; legacy sources remain recovery copies. See [library documentation](../../modules/library/README.md) for migration, graph isolation, failure boundaries and portable installation setup.

### 2026-11-18 — Workspace startup after portable-state migration
Alias the imported storage facade as portablePreferences so it cannot collide with Workspace's entity preference adapter. The duplicate binding prevented module evaluation and left the Workspace button without its handler. Architecture checks now parse all first-party browser modules, covering DOM-dependent entry points that pure logic tests do not import.


### 2026-11-18 — Shared Understanding revision flow
Understanding proposal review and return-to-discussion use public events handled within Workspace. Returning from a proposal resumes the exact originating thread through `savedThread` selection validation; other topic conversations remain available. The shared Understanding pane has no separate revision composer.

### 2026-11-18 — Separate discussion queue
Recent work retains its entity aggregation and 100-entity limit. `recentDiscussions` projects every eligible thread before that limit, ordered by meaningful message activity; deleted/archived owners and empty threads follow the same exclusion rules. Cards show the thread title and owner name, with per-thread running state and artifact read status. Clicking supplies the exact thread ID rather than an entity’s last conversation. Queue selection is carried in `?queue=discussions`, independently of right-panel selection. Switching queues does not remount content or chat.

Future Inbox should be another queue source, with explicit persisted review/accept/discard state owned by ingestion. It must not be inferred from recency, unread state, or conversation records. No Inbox tab or ingestion state exists yet. The queue selector and thread projection do not alter canonical stores.

Tests cover older discussions outside the entity limit, multiple conversations, exact-thread selection, owner labels/escaping, per-thread running state, and immutable input data.

### 2026-11-19 — Inbox queue implemented
Supersedes the earlier future-only Inbox notes. Third queue `?queue=inbox` mounts an independent Inbox-owned host via `atlas:inbox-mount`, leaving the right pane intact. Saved Inbox artifacts use existing Workspace artifact selection. Status refresh stops when switching queues/leaving Workspace; backend collection continues independently. Review receipts belong to modules/inbox, not recent work or unread state.

### 2026-11-19 — Inbox notification
Workspace consumes the public `atlas:inbox-status {count}` event and owns small red dots on its launcher and Inbox tab. The button's accessible label/title states the waiting count. Viewing the queue does not silently accept items; dots clear when review/error items are accepted/discarded. `inbox-badge.js` is a replaceable presentation helper with no intake or artifact dependencies. Tests cover count updates, badge reuse/clearing, per-entry checks, and background status failures.

Unread notification refinement: the red badge displays the unread count (99+ visually above 99; exact count in accessible label/title). Reading an item clears its contribution to the count without processing/removing it. A compact 18px badge replaces the unnumbered dot; no counts are inferred from discussion activity or artifact read flags.

Badge positioning correction: toolbar's more specific position:static rule previously overrode the badge anchor, and negative offsets were clipped by the segmented queue container. Buttons now explicitly establish relative positioning with inherited float offsets reset, keep their original padding, and float counts over their top-right corners without affecting layout. Isolated Electron geometry checks cover both controls (including 99+) using the actual stylesheets.

2026-11-19: Graph library shortcuts stack vertically at the right edge above the bottom graph toolbar. They retain their button-anchored unread badges and no longer spread left into navigation controls when node details narrow the graph.

Journal entries contribute topic-owned recent activity and open the Journal tab. Graph shortcut stack now shares the desktop graph controls' 24px bottom inset, with Workspace and Artifacts below settings/refresh. Topic discussion view controls follow the same Discussion + grouped Artifacts/Journal/Understanding ordering as details.

2026-11-21: Inbox failed/pending receipts can occupy the right panel without inventing an artifact or discussion owner. Workspace releases the prior detail/chat view, clears stale entity URL state, and delegates rendering to Inbox via `atlas:inbox-detail-mount`. Selecting a saved artifact/topic restores normal entity views.

### 2026-11-21 — Bounded queues
Recent work and Discussions each return the newest 100 entries. The browser initially renders 20 cards and adds 20 when the bottom approaches the viewport, with a Load more fallback. Expanded counts survive polling and queue switches. This is lazy rendering of a bounded response, not server cursor pagination; older records remain in their owning stores. Inbox owns the same presentation policy independently.

### 2026-11-22 — Dismiss completed work from queues
`dist/recent-work/dismissals.js` owns queue visibility through the existing graph-scoped portable Workspace preferences (`atlas.workspace.queue-dismissals`). Keys are entity IDs for Recent work and thread IDs for Discussions; values record the dismissed activity timestamp. Dismissing never deletes/archives content, changes read flags, or affects Inbox. Entries return on newer meaningful feed activity, not navigation or restored panels. Polling unchanged entries does not revive them. Each card has a separate accessible archive-style dismiss control (not nested in the navigation button); active work can be dismissed without canceling its run. The currently open right pane stays intact. Tests cover persistence, queue independence, source immutability, unchanged polling, new activity, navigation and sibling-button markup. Filtering applies within each existing newest-100 projection.

2026-11-22 startup regression: Workspace dismissal module must be included in `lib/assets.mjs`, the explicit public asset allowlist. Missing it prevents module evaluation and launcher registration. The asset integration test recursively traverses Workspace's relative imports and requests each through the actual HTTP application handler, without starting a server or reading user data.

2026-11-22: Dismissal uses a 340 ms TV-off animation: vertical compression, horizontal collapse, then closing the card space. Visibility is persisted before animation; cancellation/navigation cannot undo it. Same-queue polling defers repaint until animations finish. Reduced-motion skips animation.

2026-11-22: Dismiss remains enabled while loading/running. Running status alone does not revive a dismissed card; a new message still does. This initially reset dismissal on explicit open requests; the 2026-11-24 correction below removes navigation-based resets entirely.

2026-11-22 — Each Recent work/Discussion card has a separate Show in graph icon beside Dismiss. Topic owners resolve directly; artifact owners fetch their latest linked topics through the public artifact API. One active link navigates immediately, multiple links open a native modal with topic names and hierarchy paths, and no links show guidance without moving the current view. Archived branches and missing links are excluded. Navigation releases Workspace hosts and uses canonical `/node/<uuid>` routing, which selects and reveals the node in Graph/Tiles. It neither dismisses the card nor changes artifact links. Async lookup is canceled by Workspace epoch changes; the picker supports Escape/Cancel and closes on Workspace exit. Pure tests cover owner resolution, UUIDs, duplicate/missing/archived links and sibling action markup.

2026-11-22 — Background polling preserves the first visible queue card and its offset when cards change or reorder; at the top it stays at the top. `feed-view.js` caches generated markup instead of comparing browser-normalized innerHTML, so unchanged polling does not replace DOM or restart lazy-load observation. Browser scroll anchoring is disabled for this explicitly managed list. Switching queues starts at the top.

2026-11-22 — Keeping a staged Inbox artifact is meaningful recent activity. Artifact projection uses its durable `keptAt` timestamp, falling back to `createdAt` for ordinary/older captures. This moves newly accepted old captures into the newest-100 queue; capture and event dates remain unchanged. Unreviewed pending artifacts are excluded even if supplied by a caller. Existing artifact-changed events refresh the feed immediately. Tests cover old captures accepted ahead of 101 newer items and pending exclusion.

2026-11-22 — Navigation is not work. Clicking/opening topics, artifacts or existing discussions never records ranking timestamps. The brief visit-based experiment is removed; any previously stored recent-visits preference is ignored. Ranking uses substantive discussion messages, journal edits, Understanding activity and capture/Keep time. Explicit navigation leaves dismissed cards hidden and does not change activity timestamps. A regression test ensures even future-dated navigation preferences cannot add topics or outrank actual work.

### Study conversations in Workspace — 2026-11-23


### Canonical artifact conversations — 2026-11-23
Study and ordinary artifact discussion use the same DiscussionStore thread IDs, messages, run state, title and archive status. Study stores immutable source, highlight anchors, insertions and thread references only. Its injected threadStore contract imports legacy conversations idempotently by annotation ID, backs up the old Study file, then removes duplicate messages from Study persistence. Replaying migration never overwrites newer canonical replies. The normal conversation manager and Workspace read the canonical discussion catalog; opening a Study-origin conversation uses the ordinary discussion panel and does not open a Study window. Study hydrates its reading view from canonical threads, including conversations started elsewhere. Tests cover migration replay, shared edits, archive/restore, reopening and concurrent-run rejection.

### 2026-11-24 — Escape to graph
Escape in Workspace uses the same exit/navigation path as Back to graph, releasing hosted panels without stopping agents or changing saved data. Open dialogs, native select controls, IME composition, and already-handled Escape events take precedence; held-key repeats cannot dismiss Workspace after closing a dialog. The Back to graph tooltip advertises the shortcut.

2026-11-24: Reopening Workspace restores the selected discussion through discussion-open, which previously cleared its dismissal. Removed navigation-based dismissal resets. Only newer meaningful feed activity revives cards; restoring a panel or opening an existing thread does not. Dismissal persistence tests cover reopening and unchanged activity.

### 2026-11-26 — Read markers and discarded Inbox selection
Read checkmarks and green read borders belong to artifact entity cards, including entities whose latest activity was a conversation. Cards in the Discussions queue never inherit the artifact read mark; their agent-running spinner remains independent.

`atlas:inbox-discarded {receiptId,artifactId}` clears a matching selected receipt/artifact or pending artifact load while viewing Inbox. It releases detail hosts and increments the view generation, preventing late selection/mount responses from reopening discarded content. Unrelated/new selections are preserved. VM event-contract tests exercise selection release and late-response races; Inbox tests exercise failed discard and stale poll handling.

2026-11-26 — Workspace topic Planning shortcuts retain explicit 44px icon geometry after the node pane is reparented. Conversation-management controls are visible only on the active conversation surface; selecting a topic alone does not reveal them. Hidden node controls override display-grid button styling.

### Shared presentation contract (2026-11-29)
Workspace owns pane placement, not artifact-control appearance. Its generic button color rule excludes `.artifact-button`; Artifacts owns styles that travel with the shared `.artifact-detail` root. The shared-pane Electron fixture checks the actual mount/release event contract and computed link/button styles in both hosts. This closes a CSS boundary gap that JavaScript import checks could not detect.

### UI refresh — 2026-12-09

Workspace list/detail chrome consumes public presentation tokens. Reused artifact controls remain artifact-owned, including their dark appearance. The drag preview uses the selected-surface token rather than a fixed light fill. See [shared presentation](../presentation/README.md) for tokens and appearance ownership.

2026-12-09 — Hosted artifact details inherit Workspace’s canvas through the component’s transparent root. Feature controls/summary surfaces retain their own semantic styling; Workspace does not override private artifact markup. The shared-host fixture verifies this contract in light/dark mode.

2026-12-10 button-theme correction: Workspace button colors are scoped to owned header/tab/feed controls. They must not override hosted discussion composers or other feature buttons. The former broad button selector matched the send control and made its foreground equal its green fill in light mode. `scripts/desktop-button-theme-smoke.mjs` checks representative production buttons across Workspace, Planning, Study, Projects, Dashboard and native Settings in both themes and on hover, with synthetic markup and no private data.

The view uses presentation/activity.js pollView to pause refreshes while hidden and reduce polling on battery or in an unfocused window. This only affects display refreshes. Verify with modules/presentation/activity.test.mjs.
