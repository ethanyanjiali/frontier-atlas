# Understanding documents

## Purpose and ownership
A topic-owned, agent-maintained Markdown document with deliberate official revisions. No direct document editor, per-keystroke history, or automatic approval. Owns the selected graph’s `Understanding/understanding.json`, `store.mjs`, `routes.mjs`, and `dist/understanding/{view,index,diff,figures,style}`. This storage is separate from graph, artifacts and ordinary discussions. A missing/broken Understanding store does not block the other features.

## Contracts and schema
Schema 1: `documents[nodeId] = {nodeId,revisions,proposal,run,conversation,settings?,activityAt?}`. Reading a missing document returns an empty view without creating a record. Stable internal node IDs are storage identities; public navigation uses UUIDs. Node renames/moves do not rewrite documents. Archived topics remain readable, but must be restored to revise.

`UnderstandingStore` serializes clone/persist/atomic-rename mutations. `propose` atomically replaces the topic’s pending proposal, requiring an exact latest approved base revision ID and recording its originating discussion. Legacy `start`/`complete` remain for saved-data compatibility, but are not used by server composition. `approve(nodeId,proposalId)` checks exact proposal identity and its base revision, rejects running/stale work, appends an immutable numbered official revision, and clears the proposal conversation. `discard` checks proposal identity. `restore` creates a reviewable proposal from an old revision and never deletes later history. Startup marks unfinished runs interrupted, preserving pending changes.

Revision fields: ID, number, Markdown, short summary/rationale, model/provider, evidence snapshots, base revision ID, created/approved time. Evidence captures source identity, URL, version/hash, text excerpt, partial coverage and read time; child Understanding references include exact revisionId. Current links open latest; Version used opens historical. Newer referenced revisions are flagged without rewriting approved content. Evidence may include supporting material read but not cited; it is a run provenance record, not a claim of exhaustive citation relevance.

API: GET `/api/understanding/:nodeId`; POST suffixes `approve {proposalId}`, `discard {proposalId}`, `restore {revisionId}`. UUIDs and internal IDs resolve at the route boundary through injected graph reads. Legacy `/options`, `/settings`, and `/revise` return 410 in current server composition. Discussion receives the injected `understandingTools({store,getNodes})` interface with only `read` and `propose` actions. Artifact discussions must supply a target node. Approval is an explicit user endpoint, unavailable to the agent.

Current proposals record `originThreadId` and a bounded originating-discussion evidence snapshot; links and citations in the document retain supporting references. Historical proposal/evidence schemas are preserved without migration.

## UI and dependencies
`mountUnderstanding({root,renderMarkdown,renderDiagrams,onTopic})` is shared by node details and Workspace. Safe Markdown/Mermaid renderer functions are injected; `index.js` imports only the existing public renderer helpers. Read mode shows the approved document/history. Revision mode shows block-level additions/removals with color and +/− labels, a short change summary, and explicit Approve/Discard controls. Instructions and model/effort selection belong to the normal discussion view; there is no separate instruction box or revision agent. Mermaid fences stay intact so changed diagrams render as removed/added versions. Large documents fall back to whole-block removal/addition rather than unbounded diff work. Pending proposals survive navigation. Discussion composers retain their own persistence. The document view polls for shared proposal changes without discarding another thread’s work.

Current prototype is desktop only. Node details exposes Artifacts/Understanding tabs; mobile retains the existing artifact/discussion experience. Historical revisions cannot be edited; restoration requires approval. Incoming queue, automatic ingestion, manual editing, and hosted publication are not implemented. The release module deliberately does not export this store yet.

## Verification and revision reasoning
2026-11-16: User requested concrete understanding, not another chat-only workspace. Approval is the sole official revision boundary; this prevents every instruction/refinement from becoming a noisy revision. Persist exact source revisions so hierarchy changes and later conversations cannot rewrite historical reasoning. Tests cover durable approval/restore, concurrency/stale protection, restart recovery, preserved evidence and diagram-aware diffs. Future editor replacement must preserve these storage and approval contracts.


2026-11-16 UI refinement: empty documents enter revision mode automatically. Model/effort controls and a compact Discussions picker sit above the instruction box; switching from a selected workspace thread attaches it automatically. The picker accepts multiple threads, including artifact discussions. Settings are disabled while a revision runs. Proposal approval uses a scoped high-contrast style, and immutable approved documents return to read mode. `figures.js` renders the diagram specialist's structured figures into workflows beside linked code bubbles; selecting a bubble or workflow step highlights its counterpart, including namespaced sanitized SVG IDs. Historical Mermaid-only revisions remain supported.

The view emits `atlas:understanding-changed {nodeId}` after work begins/completes or approval/restoration; Workspace can refresh its feed without remounting the document. `activityAt` records revision work independently of model/context settings.

2026-11-17: node detail Artifacts/Understanding is a single segmented toggle with icons and labels in the Add Child action row, with pressed state, accessible labels and hover tooltips. Its height shares the row’s 42px control-height variable. It no longer occupies a separate row. Desktop-only and discussion-mode visibility rules are unchanged.


### 2026-11-17 — HTML-first Understanding visuals

HTML figures are preferred for new revisions. `figures.js` renders format=html figures inside an empty-sandbox iframe with escaped srcdoc and a restrictive CSP: no scripts, same-origin access, network resources, forms or embeds. Inline styles and SVG allow responsive architecture layouts, timelines and integrated code callouts without affecting the application. Height is bounded to 240–1200px with internal scrolling for larger/narrow content. CSS respects reduced motion. Existing Mermaid/callout figures retain their old renderer; no saved revisions are rewritten. The full document remains Markdown with versioned structured figure blocks, so proposal diffs and approval history continue unchanged.

### 2026-11-18 — Portable data location
The current storage contract supersedes historical `.local`/browser-only paths above: atlasPaths resolves the selected graph's files under the visible Atlas/Data/Graphs/<UUID> library. Feature schemas and IDs stay unchanged. Presentation preferences/drafts and tile Undo now persist through the library state endpoints. Credentials remain local; legacy sources remain recovery copies. See [library documentation](../../modules/library/README.md) for migration, graph isolation, failure boundaries and portable installation setup.

### 2026-11-18 — Discussion picker proximity ranking
The existing Discussions picker receives hierarchy-distance-ranked options from the revision agent: same topic, direct parents/children, siblings, then farther topics; artifact threads use their nearest topic link. Recency breaks ties. This changes ordering only, preserving selected discussions and the compact UI.

### 2026-11-18 — Dismiss discussion choices on outside click
The Discussions picker closes when clicking outside it and stays open for selections inside. Its capture listener exists only while the shared Understanding view is open and is removed on close; it resolves the current picker after repaints. Closing changes presentation only, preserving selected evidence.

2026-11-18: HTML iframe construction moved to the shared rendering primitive dist/html-visual.js. Understanding re-exports htmlFigure for compatibility and retains its existing figure classes, validation, dimensions and history contract. Discussion uses the same sandbox boundary without importing Understanding state or UI.

### 2026-11-18 — Discussion-driven revisions (supersedes the dedicated-agent UI above)
Multiple discussions contribute to one topic document, one pending proposal and one immutable approved history. Any thread can replace an unapproved proposal. Every proposal specifies its latest approved base; approval checks both proposal identity and base so an outdated review cannot approve a replacement. Subsequent proposals after approval must reread that new base. No model tool can approve. `atlas:understanding-review {nodeId}` opens the shared diff; `atlas:understanding-discuss {owner,title,threadId}` resumes its originating thread. Workspace handles these events within its own right panel. Empty documents offer Discuss changes. HTML visuals use the same sandboxed renderer as chat; old structured figures remain supported.

Tests cover cross-thread replacement, stale approvals/base rejection, persistence, artifact-thread targeting, provenance and pinned discussion model settings. Isolated Electron smoke checks the empty view offers discussion entry without a separate composer/settings panel.

2026-11-22 — Document typography isolation: Understanding body paragraphs and lists explicitly inherit its 16px dark body typography in approved and diff modes. This overrides the node panel's generic 12px muted helper paragraph rule, which previously made added prose look disabled beside figures. Proposal metadata stays secondary; diff backgrounds and +/− markers carry change meaning without fading document text. A lightweight isolated style check loads the real competing stylesheets and verifies computed typography in both hosts/modes.

2026-11-22 — Remove redundant visual chrome in Understanding: scoped styles hide the renderer's outer figure caption and remove its border, background and padding, including the iframe border. The visual's own content/title and accessible iframe title remain. Diff markers/backgrounds remain on the containing change block. Discussion rendering is unchanged.

2026-11-22: `understanding propose` optionally accepts `sourceMessageId` and `visualIndex` (zero-based, default 0) instead of markdown. It resolves an atlas-html fence from an assistant message in the current thread and copies it byte-for-byte, excluding surrounding prose. This supports requests to save an existing visualization without generating another long escaped JSON document. Missing/foreign messages, invalid indices, ambiguous markdown plus reference, and stale bases are rejected. The shared pending proposal/explicit approval contract is unchanged; no automatic approval or history mutation occurs.

2026-11-22: Inline HTML styling covers both legacy structured figures (`understanding-html-figure`) and discussion-authored atlas-html fences (`chat-html-figure`). The latter retained the shared chat renderer's generic “Visual explanation” caption and border; Understanding now hides that caption and removes the outer box in read/review/history modes. Iframe sandbox and accessible title remain intact, as does any heading authored inside the visual. The isolated style probe checks both representations in node/workspace hosts and added/removed/approved content.

### UI refresh — 2026-12-09

Presentation colors now follow the shared light/dark tokens. Generated HTML defaults are adaptive; author-defined colors and saved evidence are not rewritten. Proposals, approvals and history are unchanged. See [shared presentation](../presentation/README.md) for tokens and appearance ownership.

### Content-sized HTML diagrams — 2026-12-10
HTML visuals now expand to their rendered content height in Understanding and discussions, including existing saved figures. The historical 560px height is only an initial placeholder; it is not a scrolling viewport. The shared nonce-protected measurement script reports size after layout and width changes. Only the matching iframe window may resize its frame; duplicate listeners are prevented. Generated scripts, same-origin access, network and popup privileges remain blocked. No saved revisions are rewritten.
