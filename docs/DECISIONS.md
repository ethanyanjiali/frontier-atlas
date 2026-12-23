# Key decisions and motivations

These summarize the user directions and implemented choices; they are not a transcript or an exhaustive commit log.

## 2026-11-15 — Local iteration; publish only on request

Local Node server, no install/build step, persistent files under `.local/`. Motivation: faster iteration and less deployment overhead. Keep data out of Git and leave the hosted version untouched during routine changes.

## 2026-11-15 — Two-panel workspace

Graph and selected-node details, with a full-width mobile bottom sheet. Do not revive the earlier tabs, lenses, scores, or workflows. The new artifact modal is explicitly requested and opens from a floating button rather than adding navigation tabs.

## 2026-11-15 — Replaceable modules and maintained Markdown

Each feature owns state, routes, UI/styles and saved data, with documented public contracts and meaningful tests. Every module README records purpose, boundaries, rationale and key revisions. Motivation: a future agent should be able to repair/rewrite one feature without breaking another. Existing graph files retain their locations; the routing adapter is extracted without changing graph storage.

## 2026-11-15 — Artifacts are values; graph links are references

A stable UUID maps to metadata plus immutable original content. Tags and graph node IDs organize artifacts without folders, content duplication, or coupling graph lifecycle to content lifecycle. Graph renames/archives preserve references. This is one local owner store, not an access-control or collaboration system.

## 2026-11-15 — Capture now; read locally later

Manual URL ingestion stores the returned response body, provenance and hash. File/text ingestion preserves submitted bytes. Reading a saved artifact uses local endpoints. Failed capture creates no URL-only placeholder. Complete website mirroring and automatic ingestion are deferred; HTML snapshots explicitly state their asset/dynamic-content limits.

## 2026-11-15 — Node-first capture, reusable LLM access

The user requested paste/drop in node details as the primary intake path and automatic low-cost model titles. Persist content and node references before requesting a title; use source/filename fallback when the model is unconfigured or unavailable. Late titles must not overwrite a manual rename. Reuse a saved URL across nodes rather than requiring another fetch. Preserve X's public post response rather than a login shell.

The user explicitly chose a local OpenAI key first, while requiring model-vendor replaceability for future features. The shared LLM module owns vendor credentials/configuration and adapter dispatch; the artifact module owns its own prompt/context. `.env.local` is ignored and reread on request. The initial key remains for the user to supply locally; no live model call was made without it. Automatic capture remains user-triggered, not a background ingestion feed.

## 2026-11-15 — Node information takes priority over intake

The user clarified that details primarily show relevant information for the selected node, to be designed later. Keep artifact capture in a compact row and retain panel-wide drop support. Do not let upload instructions, empty states, or configuration messaging consume the panel's main content area.

## 2026-11-15 — Direct graph organization, graph-only undo, desktop panes

The user requested moving an existing node under a better parent, then found the selector inefficient and requested branch drag/drop. Keep stable IDs and artifact links, reject cycles, and allow canceled drops without mutation. Undo records graph snapshots only; artifacts and pane/camera changes are outside its scope. Retain removed-by-undo node identities as archived records to preserve references. Pane expansion is presentation-only, defaults to 50/50, and does not change the mobile bottom sheet.

## 2026-11-15 — Summaries and Plus-backed local generation

The user requested title+summary generation, deferring raw audio/video storage work, and expected YouTube links to carry useful summaries. Save lightweight video metadata/captions, extract readable document text, and label incomplete evidence. Use one structured generation for title and summary, with persisted statuses and source-based retries. Dependencies are justified by PDF parsing and caption retrieval.

The first API test returned an exhausted-credit error; the user then topped up but explicitly chose Codex/Plus for local inference. Added a native CLI provider, verified the existing ChatGPT login and a live title+summary request, and kept API billing as an explicit alternative. Do not silently fall back to the API. A hosted deployment needs its own authentication decision.

## 2026-11-15 — Unit isolation, visual review and manual UX feedback

The user requested more unit tests to ensure modules are isolated and replaceable, while reserving manual UX testing/feedback for themselves. Cover contracts, persistence, failures, data safety and provider substitution offline. Inspect visual appearance when tools allow it; avoid long interaction automation and implementation-mirroring snapshots. Added an injected application handler and architectural dependency rules to make isolation testable.

## 2026-11-15 — Conservative compaction and predictable level visibility

Re-layout should remove large gaps after moves while preserving the root, nearby positions and branch shape where possible. Keep it an explicit undoable graph operation. The user also clarified that Undo must not appear in details, graph controls should be larger icons, and same-depth nodes should reveal/collapse together. Removed individual collision-based visibility rejection; clipping outside the viewport remains normal camera behavior.

## 2026-11-15 — Hierarchy clearance and revealing selected details

Shortening links alone left Software pointing inward across Technology/AI models. Re-layout now enforces outward descendant placement and separate sibling subtree lanes, retaining root position, top-level side and existing positions where constraints permit. Clearance can outweigh short links and require moving crowded branches. The saved graph changes only on an explicit Re-layout action and remains undoable.

Selecting a node while graph-only mode is active restores the split so details are visible. The workspace consumes the existing selection event, keeping this presentation change independent of graph data and undo.

## 2026-11-15 — Review checkpoint, private source and viewable data snapshot

Before adding the next major feature, the user requested a modularity/documentation/testing review, publication with saved data, and GitHub source sync. The user explicitly selected a viewable snapshot over hosted editing/uploads. Added a standalone read-only Worker build rather than a database or second mutable graph implementation. Source goes to a private GitHub repository; generated snapshot data is ignored by Git and sent only to existing private Sites hosting. Local credentials and Codex sessions are never exported; snapshots do not run models or source capture.

Review fixes include graph/Undo hierarchy validation before traversal, artifact-record validation, exact no-op handling, failed-write recovery tests and a shared public asset allowlist. Release contract tests use temporary fixture data and verify generated output, original bytes, absence of history/secrets, write rejection and download safety.

## 2026-11-15 — Initial entity discussions

User approved shared Discuss entry for nodes/artifacts with multiple threads, immutable forks, entity-owned questions and working drafts, explicit saved/latest sources and parent discovery through the current hierarchy. Implemented an independent local discussion store and bounded application agent tools through the existing vendor-neutral model service. Graph Undo does not touch discussions. Context/run evidence persists; graph browsing leaves the open chat pinned. Initial UX uses the existing details pane; publication remains explicit.

## 2026-11-15 — Simpler context and node-level questions

User removed snapshot/latest choices: all explicit sources resolve current content on each send; prior run evidence stays historical. Questions are visible in node details, each opening/resuming its own thread. Thread forks retain question identity. Removed the working-draft UI and agent tool; preserve existing draft data for compatibility.

## 2026-11-15 — Agent operations through conversation

User requested straightforward Discuss-to-chat navigation and fewer fine-grained UI controls. Removed question-entry/state controls, context picker/removal buttons, per-message fork and note-saving buttons; the agent now owns these operations through allowlisted application tools. Node questions and context chips remain visualizations. Added persisted last-used thread selection independent of modification time so background replies cannot steal focus. Chat offers readable formatting, Enter-to-send and a scrolling transcript with a visible composer.

## 2026-11-15 — General knowledge and explicit model selection

A workspace-only instruction caused a refusal to define CUTLASS without notes. Relaxed it: answer general questions from model knowledge, use saved sources for workspace-specific claims and avoid fabricated citations. Added a ChatGPT-style model selector through the shared provider metadata contract, with per-thread persistence, run-level pinning and model labels on replies. Native Codex models come from local metadata and are explicitly selected rather than labeled as an unknown default. Historical records remain unchanged.

## 2026-11-15 — Visible effort, rich replies and popup thread management

User requested explicit effort controls, ChatGPT-like clickable links/diagrams and removal of the inline chat dropdown. Added per-conversation supported effort selection and native/API propagation, safe external/internal source badges, strict locally bundled Mermaid plus sanitized SVG, and a compact thread popup. Delete is recoverable archiving; current runs cannot be deleted, archived threads are excluded from automatic discovery/reopening, and questions/source references survive. Mermaid/DOMPurify/esbuild are justified by offline diagram rendering and generated SVG handling.

## 2026-11-15 — Markdown, simpler node details and stable page URLs

User requested proper Markdown/code rendering and removal of node open/closed question lists, then stable major-page URLs that survive refresh. Added local Marked/highlight.js rendering with safe HTML/link handling, labeled/copyable code and standard GFM structures. Detached question UI and promotional prompts while preserving records/compatibility APIs. Added modular public-event history orchestration, shared route parsing and allowlisted server/snapshot shell fallbacks; node/artifact/chat/library views now have stable addresses.

## 2026-11-15 — UUID addresses for every node

User explicitly requested UUID URLs, including top-level nodes. Added permanent node.uuid to every node and Undo snapshot while retaining existing internal IDs so cross-feature references and history remain intact. Existing saved graphs are backed up before atomic additive migration. Names/hierarchy never determine URLs; legacy ID routes canonicalize with replaceState. Artifacts and threads already use UUID identities.

## 2026-11-15 — Compact detail pane chrome

User requested moving Discuss alongside node actions as an icon and eliminating the Node details caption row to free space for chat/future artifact timelines. Title and pane controls now share a compact header; chat pane controls align with the chat header. Accessible labels and existing event/DOM contracts are retained.

## 2026-11-15 — Hex map prototype and confirmed artifact intake

Replace the browser tree layout with a pure derived hex-territory map. Parent containment communicates hierarchy, roads are shown around selection, and sibling reveal thresholds depend on available label space. This supersedes global depth visibility. Persisted IDs/coordinates and graph Undo remain compatible; no migration. Re-layout is now presentation-only; local geographic stability and organic territory packing remain follow-up work.

Artifact paste/drop URLs now require explicit confirmation, overriding the earlier immediate-submit preference. Publisher verification failures remain failures, with a manual capture alternative. Suggested artifact links use the shared configured provider and a small available model; only active leaf topics are candidates. Suggestions are offered after preservation and applied only by explicit user choice, keeping model failure separate from saving content.

## 2026-11-15 — Simple upload and user-owned artifact folder

Use one source intake and automatic title/summary/topic suggestions, with metadata controls collapsed after capture. Explicit URL confirmation remains. Configure artifact storage in the user’s iCloud Atlas/Artifacts folder through ignored storage.json; keep graph/discussion state independent. Verify copies before activation and retain the old source. Loose existing files are not automatically ingested. Native textutil provides local Word extraction without new dependencies; remote storage and a portable converter are future work.

## 2026-11-15 — Replace rectangular territory reservations

Use one city tile per node plus minimal connection paths; parent territory is the union of actual occupied cells. Draw grid and boundaries from identical axial geometry at every zoom. Larger tiles, compact greedy growth, and reusable browser placement snapshots address empty land, artificial squares, border mismatch and unnecessary rearrangement. Re-layout explicitly repacks; normal boundary growth preserves existing cities when possible. Enforce gradual generation thresholds in addition to label separation.

## 2026-11-15 — Explicit directed roads and readable detail levels

Render all visible parent→child connections by default, with arrowheads outside labels. Paths must have occupied hex land, avoid unrelated city centers, and grow junction capital footprints when fanout requires more ports. Use branch hue plus stronger depth/sibling shading. Replace exponential depth zoom delays with collision-aware sibling thresholds and bounded additive depth steps. A new presentation cache version rebuilds old geometry once; saved entities and references are unchanged.

### 2026-11-15 — Separate tile and mind-map presentations

User approved two replaceable presentations with shared immutable hierarchy. Tile parent/child ownership must touch directly; aggregate containment alone was insufficient. Replace crossing tile roads with short directional boundary gates. Allocate from parent-owned land with bounded wider-clearance repacking if enclosed. This can increase area, accepted for the first prototype. Mind map independently derives tree positions and full directed curves. Shared helpers own only city/theme presentation. Hide all connectors during dragging, keep terrain fixed, and rebuild after drop. View preference is browser-local; cameras are separate in-memory state. Graph edits still use existing persistence/Undo. User explicitly requested no Chrome validation; use geometric unit tests and local manual feedback.

### 2026-11-15 — Broaden parent regions and restore mind-map geometry

The direct-adjacency prototype overused thin corridors and its new single-sided tree regressed the former map. Broaden parent-owned regions through free axial-envelope cells while preserving connected ownership and exact boundary gates. More filled area is preferable to tentacle-shaped parent roads for this prototype. Reuse the previous pure conservative compactor in browser/server, preserving saved geometry as read-only input, add two-sided overview lanes, and anchor directed curves by actual branch direction. Fit the top-level overview instead of all hidden descendants. Browser checks are requested again; an extension panel blocked the final framing recheck, so numerical viewport checks supplement the completed Chrome inspection.

### 2026-11-15 — Restore actual pre-tile Graph, defer tile LOD redesign

Restore commit 975266c renderer semantics rather than approximating them with an alternate tree. Saved graph coordinates determine positions; compaction is explicit, not automatic. Restore original badges, overview-relative zoom, curves and durable Re-layout. Keep the new shared feature integrations and hide connections while dragging. Rename visible mode to Graph. Multi-resolution tile subdivision remains proposed pending agreement on region transitions and hex boundaries.

### 2026-11-15 — Implement semantic hex subdivision

Replace the fixed-grid Tile runtime with a separate nested-region layout and renderer. Hidden descendants no longer leave unlabeled cells behind. Each child hex fits within a larger parent region; detail reveal follows actual label geometry in complete sibling groups. Parent selection intentionally zooms to immediate children. A breadcrumb supplies ancestry when high zoom puts ancestors offscreen; enclosing borders use decreasing stroke weights by hierarchy. Restore directed roads with gentle flow and reduced-motion support, routing around visible cards and omitting offscreen-endpoint roads. Preserve Graph mode and canonical data. Regular hexes are nested, not claimed to form an exact recursive tessellation. Local parent space remains for its city and roads.

### 2026-11-15 — Reject nested hex regions; restore shared grid and trim filler

User requested rollback of semantic subdivision. Restore the shared axial tile renderer; remove blanket envelope filling and obsolete cached route cells rather than substituting arbitrary parent hex shapes. Reduce top-level spacing. Preserve connected ownership/direct contacts. Use continuous river-like roads with subtle directional ripples and no arrowheads. Keep geometric sibling reveal, ancestor borders, breadcrumbs and selection focus.

### 2026-11-15 — Separate conversation runtime from enrichment

Discuss web refusal came from explicit no-web prompts plus a restricted Codex tool policy. Introduce an independently injectable conversation provider registry with native web search/read and normalized persisted activity; preserve the Atlas application tool loop. The installed CLI requires its code-mode host for working web calls, verified by public probes. Artifact enrichment retains disabled tools, subscription billing choice is preserved, and explicit API mode is supported independently. Native logs/reasoning are never UI activity. Current-date prompts and source-linked answers make recent-news research possible without claiming local workspace search is internet search.

- 2026-11-15: Artifact discussion uses the same renderer in a host supplied by the artifact store, via an explicit asynchronous event contract. Surface-aware visibility avoids opening node details. Conversation title enrichment uses a separately injected restricted small-model service; it cannot browse or fail the answer. Mobile artifact selection owns the full remaining body instead of sharing a short column with the list.

- 2026-11-15: Reserve compact full-ring capital footprints before descendants, then penalize parent distance and crowding during greedy tile placement. Larger parent hubs supply perimeter for direct adjacency; do not create arbitrary territory shapes or post-layout filler. Tile cache v7 refreshes derived geometry only.
- 2026-11-15: Store source event dates independently of capture time with explicit precision and provenance. Unknown dates stay unknown. Publication dates are labelled as such. Manual correction or clearing wins over automatic estimation; local one-time backfill never overwrites existing titles/summaries.

- 2026-11-15: Artifact date research is separately injected and web-enabled; artifact title/summary generation remains restricted. Only title/public source URL go to search, with observed citation provenance required. Unknown/coarse dates may be refined without replacing saved summaries or manual dates.
- 2026-11-15: Tile roads retain offscreen endpoints and paint network-wide layers to avoid cut-off junctions. Earlier whole-sibling reveal uses scaled labels; card size reflects reserved hub area.

- 2026-11-15: Official X API lookup is credential-driven. X_BEARER_TOKEN enables authenticated full note text; absent credentials use explicitly partial embeds. Configured API failure is an error, never a silent downgrade. Tokens stay server-side and authenticated requests never follow redirects.
- 2026-11-15: Fixed screen-size tile cards supersede zoom-scaled labels. Reveal sibling groups using currently visible card geometry rather than constraints from hidden branches. Root/category overview labels remain persistent.

- 2026-11-15: Center collapsed parent labels in represented occupied territory. Reconnect incoming roads through that territory. Apply overview-only compaction when centered cards still collide; ordinary detail cards keep full screen size.
- 2026-11-15: Explicit X refetch retains a stable artifact identity and immutable prior capture blobs. An atomic contentKey change activates the new capture; failures preserve old data. Summary regeneration uses the new saved full text.

- 2026-11-15: Separate terrain shade detail from node-label visibility. Show descendant ownership at ordinary zoom even while labels are collapsed; aggregate only when hexes become tiny on screen. Keep a branch's hue constant and encode depth with stronger lightness differences. Selection must not wash out hierarchy shades.

### 2026-11-15 — artifact metadata and topic timeline
Keep frequent topic selection inline beside artifact actions, with incremental suggestions and explicit Apply. Use atomic link deltas so unrelated concurrent edits survive. Other metadata edits belong in owner-scoped chat tools. Node details visualize linked artifacts by event date on a vertical timeline; missing event dates remain unknown, never inferred from upload timestamps.

## 2026-11-16 — separate archive from hosted delivery
Keep iCloud as the local artifact archive. The present read-only release still embeds verified active bytes under its 20 MiB guard. Propose a separate private R2 blob adapter and versioned manifest for growth; do not expose iCloud sharing links or add remote editing as a side effect. See STORAGE.md for contract, authorization and retention considerations. This is a documented proposal, not an activated migration.

## 2026-11-16 — Understanding approval and hierarchy
Workspace is desktop-only and begins with recent work, not a spatial workbench or automatic ingestion. Understanding documents are topic-owned and shared with node details. A separate special-purpose agent proposes full Markdown; users review additions/removals, refine through one instruction box, and explicitly approve immutable official revisions. No manual document editor, Preview tab or visible revision-agent chat log. Parent documents cite child Understanding while storing exact evidence versions; updating children never silently updates parents. Separate recent-work, understanding, and revision-agent modules protect replaceability. See their READMEs for limits and contracts.

2026-11-17: Workspace recent activity is grouped by entity, while conversations remain separate persisted records. Topics offer timeline/Understanding/Discussion; artifacts offer Content/Discussion. This removes duplicated queue entries and implicit artifact-to-topic redirection. Pure selection rules, public saved-content renderer, and a conversation-manager event keep storage, presentation and chat replaceable. No data migration is required.


### 2026-11-17 — Shared Workspace detail views

Workspace hosts feature-owned artifact/node detail panes instead of maintaining reduced copies. Public mount/release events preserve ownership and handlers; Workspace owns only selection and navigation. Initial view follows latest meaningful activity, with explicit deep links overriding it. This keeps future detail changes consistent across entry points.


### 2026-11-17 — HTML-first Understanding visuals

Prefer HTML/CSS/SVG for Understanding diagrams instead of mandating Mermaid flowcharts. Keep the document Markdown and store each self-contained figure as structured JSON, maintaining existing revision/diff semantics. Use no-script sandboxed frames so generated layout/styles cannot reach Atlas state or alter its UI. Existing diagrams remain readable and change only through an approved revision; ordinary Discussion diagrams are unaffected.

### 2026-11-18 — Portable, graph-scoped library and durable presentation history
Recovering a tab-only layout exposed two failures: pre-load rendering erased the cache, and presentation history was memory-only. Data is now stored under a user-visible iCloud library with stable graph UUID directories, independent of installation. Each graph owns artifacts and conversations as well as layout/history/preferences; sharing across independent graphs is deferred. Keep old sources, verify copies and content hashes, then switch the locator. Browser saves use graph IDs/revisions; stale writes fail. Tile alternatives keep category directions, and Undo restores placements/camera across sessions. This is single-writer portability, not cloud database concurrency or a delivered graph-switching UI.

## 2026-11-18 — Publish metadata/text while keeping binary storage local
The artifact collection outgrew the snapshot’s embedded-file guard. The user explicitly chose metadata and text previews for this release. Add --text-only as an explicit release mode; never silently drop files from a normal build. Keep originals/PDFs in the portable iCloud library, show the hosted limitation, and defer remote object storage. Include saved tile placement but exclude Undo/camera/preferences. This keeps release composition independent of future storage-provider selection.

## 2026-11-18 — Desktop shell, portable folders, per-installation providers

Choose Electron to reuse Node capture/agent modules and browser UI across Mac and eventual Windows. Keep privileged operations in main/utility processes. Store credentials encrypted with the OS on each computer; store user content in a selected folder with a vendor-neutral location contract. iCloud/Google Drive perform file synchronization; Atlas assumes one writer and does not attempt distributed merging. External trusted provider plugins implement versioned generation/conversation adapters and declare setup fields, allowing unknown private providers on other machines without feature rewrites. Keep phone/email capture and a versioned extension wake/capture bridge separate from the first shell prototype.

## 2026-11-18 — Direct API providers plus OpenRouter

Add OpenRouter as a single-account option while retaining direct Muse, Claude and Gemini adapters and existing Codex/OpenAI. Centralize economical model selection instead of matching vendor names in feature modules. Global settings are editable after installation; provider-scoped credentials/endpoints and prior profile values prevent accidental cross-provider credential forwarding. Ship an exportable agent developer kit rather than relying on repository discovery. Preserve strict separation of restricted enrichment and web research; where API citation/tool output conflicts with JSON schemas, use a research pass followed by tool-free formatting on the same configured provider. This increases calls for structured research, but avoids silently dropping grounding or weakening feature schemas.

### 2026-11-18 — Public desktop binaries with private source
Use a separate public downloads repository, never the private application checkout/history. Publish an unsigned macOS Apple Silicon preview with explicit installation limits and SHA-256 checksum. Build an isolated, minified runtime tree; exclude credentials, library records, snapshots, tests and internal documentation. ASAR/minification only deter casual inspection. Provider kits intentionally remain readable. First-run setup stays on one page; tabs belong to post-setup settings opened through the visualizer gear.

### 2026-11-18 — Isolated debug windows and source refresh
Keep the production instance lock, but give each explicit debug launch a new temporary profile/library and port 0. This avoids focusing the user's window or introducing concurrent writers. Debug has no copied credentials/plugins and model calls are disabled. A native-confirmed source-folder override plus idle backend restart enables normal frontend/backend iteration via Refresh; the Electron shell remains immutable until restarted. Developer settings updates are independent of credential/provider updates. Also normalize Electron's async decryption object at the native adapter boundary to fix Settings reopening without a credential migration.

### 2026-11-18 — Separate port allocation from data ownership
The fixed desktop port unnecessarily blocked startup when the older browser development server occupied 4173. Desktop now requests an ephemeral port, while the shared backend acquires local process-shared graph/artifact writer leases before initialization. proper-lockfile is a runtime dependency for atomic acquisition/heartbeat/crash recovery rather than implementing fragile stale-lock removal. Leases stay outside iCloud data, and distinct libraries may run concurrently. Old processes do not participate; the verified idle legacy Node backend was retired for the initial handoff. No public release was made.

## 2026-11-18 — Independent graph windows and graph-owned artifacts
Expose the existing UUID graph registry through a floating graph dock and creation popover. New graphs start empty; artifacts/discussions/Understanding/layout/workspace are scoped to their graph directory. Keep each window's selection independent (AI and Golf can be open side by side). Share a writer backend only between windows of the same graph; use distinct authenticated local origins for different graphs. Keep visited backends warm to avoid cancelling jobs on navigation. Registry additions are atomic and never change existing graph data. Normal New window replaces the UI's isolated-debug action; temporary debug profiles remain an agent-only command. No publication/release is triggered by these local changes.

## 2026-11-18 — Dock without canvas reflow
Replace the menu-like graph sidebar with a floating translucent icon dock. It consumes no canvas layout width. Fix the existing resize callback that automatically fitted the graph: resize now preserves world center and zoom. This addresses framing changes without altering saved tile placements or the packing algorithm. Coalesce repeated native quit requests and test graceful shutdown; observed crash diagnostics point to blocked test startup rather than shutdown.

## 2026-11-18 — Shared sandboxed HTML visuals and explicit refresh boundary
Enable designed HTML/CSS/SVG visual explanations in both node and artifact discussion through explicit atlas-html fences, while preserving ordinary HTML as code. Extract the existing Understanding iframe renderer into a shared pure module, preserving sandbox/CSP rather than injecting generated markup into the app.

Refresh remains a backend and renderer reload; it cannot replace the running Electron main/preload. Add active-source/time feedback and a build-time shell fingerprint so source changes requiring restart are distinguishable from refreshable UI/backend changes. Verify actual edited-file refresh with a copied checkout rather than testing only a new port.


### 2026-11-18 — Shared Understanding revision flow
Unify Understanding work with discussions. The separate revision agent duplicated conversation context and confused users. Keep one proposal slot and one approved history per topic, shared by all discussions. An unapproved proposal may be overwritten by another thread, but its ID and approved-base guards prevent stale approval. After approval, subsequent proposals require the new base. Only the user approves; model tools cannot. Preserve existing documents/history and legacy data without migration.


### 2026-11-18 — Workspace queue views
Use Recent work / Discussions segmented navigation because the row identity differs: entity versus individual conversation. Queue switching preserves the right-hand view; selecting a discussion opens that exact thread. Keep a future ingestion Inbox separate: it requires durable review state, whereas these two queues are read-only projections of existing activity. Do not add a placeholder Inbox or conflate unread artifacts with ingestion review.

### 2026-11-18 — Selective portable library archive
Export selected graphs as one versioned streaming file; retain stable internal IDs and every feature-owned saved record/byte. Exclude machine credentials/configuration. Restore into a separate library folder rather than invent merge/conflict semantics for equal graph IDs. Verify source stability and archive checksums before publishing; failed imports must not expose partially restored libraries. Use built-in compression/streams to avoid loading whole artifact collections into memory or adding an archive dependency.

### 2026-11-18 — Actionable app restart
Replace passive shell-change messaging with explicit native confirmation and graceful relaunch. Reuse quit coordination so active jobs/transfers and child-process shutdown remain guarded. Preserve current graph routes in one-use installation state; do not restart automatically without user confirmation. Whole-graph deletion and same-UUID in-place archive replacement remain unimplemented: current transfer restores a separate library, leaving the existing library intact.

### 2026-11-18 — Update a receiving computer from the authoring computer
The user's recurring transfer workflow requires replacing same-UUID graphs in the current library, without delete/reimport. Extend Import with an explicit update choice and confirmation, a verified pre-update archive, and atomic registry switching to newly staged graph directories. Do not merge local edits or match by title. Keep unrelated graphs/windows untouched. This supersedes the initial restore-only limitation; deletion remains a separate future capability.

## 2026-11-19 — Fixed-folder phone link intake
Use a share-sheet Shortcut with a folder chosen once, not a recurring Save to Files picker. A graph owns durable review receipts; iCloud transport files are removed only after artifact and receipt commits. Inject the existing artifact pipeline and persist intake IDs with artifacts for crash-safe replay. Poll five minutes with serial bounded capture; no background native daemon/build. Enablement stays local and disabled on another installation. Opening a graph activates its backend while Atlas is running. First version accepts links and documents one-time Shortcut setup; signed Shortcut distribution remains future work.

## 2026-11-19 — Never restart-prompt on load
Shell signature mismatch can persist after restart because restart does not compile a bundle. Only explicit developer Refresh may offer the restart prompt; loading windows must remain quiet. Regression test checks repeated loads and both explicit Refresh branches.

## 2026-11-19 — Refresh must not imply compilation
A packaged restart reloads its bundled native shell, not modified main/preload source. Separate rebuild-required from genuinely restartable source shells and preserve normal UI/backend refresh for both old and new installed clients. Resolve Settings from the explicitly approved source at open time, with per-window exact-URL IPC authorization; exclude Settings assets from native shell fingerprints. One new bundle is required to adopt that loader, but later Settings content edits no longer need native builds.

## 2026-11-19 — Inbox requires no second enable step
After the user configured a fixed-folder Shortcut, a separate Enable collection gate made successful phone sharing look broken. Collection is automatic for an opened graph, remains serialized/bounded and respects read-only mode. Keep setup help in Settings and review cards/errors in Workspace; reuse the Workspace header refresh instead of duplicating controls.

### 2026-11-19 — App update boundary
Implement the unsigned interim updater: public compatible-release discovery and verified download, with explicit manual app replacement. Do not add a bespoke unsigned installer or pretend restart installs downloaded bytes. Updates are disabled in developer mode, never mutate library/profile stores, and remain separate from graph import. Release metadata is generated from the built app and mirrored with the same binaries.

### 2026-11-19 — Authenticated capture and configurable conversation providers
Capture authenticated Google editor PDFs and Slack/GitHub loaded content within Chrome's authorized session, not a public proxy. Expand loaded nested scroll panes only for printing and restore afterwards; explicitly disclose partial/virtualized coverage. Private provider conversation policies may enable internal research without enabling tools in artifact generation. Understanding remains a tool in ordinary discussions; provider configuration cannot approve revisions. Plugin entry loading is digest-keyed for approved upgrades/downgrades.

### 2026-11-19 — Topic notes and optional provider capture
Topic notes get their own list/editor inside node details, while reusing immutable artifact blobs and library transfer. They are excluded from artifact browsing and represented as topic activity. Explicit saves, history and optimistic content/version checks prevent competing editors from silently losing changes. Discussion contributes through an injected tool, not another agent.

Trusted custom providers may opt into authenticated source capture using exact host declarations and a bounded text result. Plugin capture precedes dedicated APIs for claimed URLs; errors do not silently fall back, and restricted enrichment remains tool-free.

2026-11-19 follow-up: Rename topic notes to Journal; use Edit → Save → read with automatic last-edited time and economical titles. Remove revision-history controls and discussion-selection UI; topic discussions automatically receive bounded recent Journal evidence. Existing objects and compatibility APIs are preserved.

Chrome alternate capture remains an optional v2 capability. One-click defaults stay unchanged; explicit print/screenshot/selection/custom modes address incompatible source layouts. Custom files share one artifact and portable attachment storage; screenshot coverage is explicitly visible viewport only.

## 2026-11-19 — Bridge lifecycle, tool availability, and immediate journal saves
Keep provider transport private and independent: optional generic sidecar metadata lets Atlas probe/reuse or spawn a bridge with inherited environment, import a user-owned private token into OS-encrypted credentials, and stop only owned children. No product-specific integration is bundled. Conversation agents may use their implemented/authenticated tools; restricted generation remains separate. Persist journal content before asynchronous title enrichment and compare content versions when applying titles to prevent stale jobs from rewriting newer saves.

Google export failures must not be equated with lack of document ownership. Preserve account selection and offer a labeled rendered-area capture fallback. Scrolling screenshots are bounded, crop overlap, and restore the original view. Update discovery is separate from installation: GitHub unpacked extensions need file replacement plus reload; no claim of silent self-update.

2026-11-19: General source integrations are independent of LLM providers: installed code translates private CLI/API responses, while Atlas validates common content/metadata/comments. Deterministic metadata is preferred; uncertain textual evidence can be interpreted by existing enrichment without inventing event dates. A sidecar is optional, not required for simple CLI reads.

2026-11-19: Gmail browser capture uses a sanitized loaded-conversation PDF without additional account authorization; attachment files and unloaded messages are explicitly excluded. Journal titles regenerate only at double the length of the last title baseline, preserving immediate saves and version-checked asynchronous updates.


### 2026-11-19 — Source metadata and capture feedback
Source attribution and date display: preserve authorship roles and comment replies explicitly; never infer original authors from ownership or invent omitted commenter emails. Display document lifecycle dates with their own labels when event dates are absent, without changing event-date semantics. Long native imports expose visible progress while allowing the backend request to finish independently of the page.


### 2026-11-20 — Date preservation and Inbox throughput
2026-11-20: Preserve existing artifact dates during summary regeneration and separate interactive date work from the summary queue. Promote date-bearing source metadata before the bounded body excerpt. Drain Inbox batches with bounded capture concurrency and keep completed review actions usable, rather than imposing a global collection lock. Tests use a 36-link batch and controlled parallel model responses; no live private API inference is claimed.

### 2026-11-20 — Provider readiness must not gate local data
Move bridge startup from graph/session acquisition to provider-operation IPC. Native host retains process and credential ownership; backend receives refreshed scoped credentials only when invoking that provider. Separate artifact-index readiness from background model discovery. This prevents slow authentication/model catalogs from delaying graph opening, extension capabilities, or cached URL saves. Source downloads still must complete before reporting capture success; enrichment is asynchronous.

### 2026-11-22 — Study structure and conversation image boundary
Study keeps an immutable source and models boilerplate cleanup as reversible section visibility. Headings, one-sentence summaries and optional parent groups provide a collapsed top-down outline without generating unsolicited explanations. Offsets remain source-owned so organization cannot invalidate reader annotations. Discussion and Study share raster normalization in `lib/conversation-images.mjs`; neither feature imports the other's persistence or runtime.

## 2026-11-22 — Study is a replaceable source-reading module
Study owns its window, API, snapshot and annotations; it receives source extraction, organization, conversation and artifact-export capabilities by injection. Atlas's artifact toolbar supplies only an entry link. This keeps a future reader replacement independent of the graph and discussion stores. Preparation is lazy, and a spinner replaces unfinished UI. Model organization may classify boilerplate but must cover every original source block exactly once; Original view preserves recovery. Reader granularity is a projection over explicit source ranges, not a rewrite or a new model call. Transcript turns preserve source offsets, so styling and grouping cannot move annotations.

## 2026-11-22 — Useful review queues without deleting knowledge
Recent-work dismissal records an activity watermark instead of deleting its source or thread; a later interaction makes the item visible again. Keep/discard is Inbox-specific. Full-card selection and sibling action controls prevent competing click targets. Queue windows are bounded and incrementally displayed to avoid rendering all conversations at once. Navigation uses public graph routes and explicit artifact topic resolution, never feature-private state.

## 2026-11-22 — Preserve source visuals at capture boundaries
Chrome snapshots computed SVG styling and displayed image proportions before sanitization and printing. Server capture renders supported saved Vega-Lite chart specifications in a bounded worker with network loading disabled; it does not execute publisher JavaScript or use an LLM to invent missing chart data. X API photos use the public-media fetch path without bearer credentials, then immutable artifact attachments. Failed captures retain the prior saved source and manual supplements. Version-release dates remain evidence-based estimates, not invented publication dates.

## 2026-11-22 — Exact Understanding transfers still require review
A discussion may reference its own assistant message and visualization index to propose the exact HTML fence, avoiding model retyping and oversized escaped tool arguments. Cross-thread references and ambiguous arguments are rejected. This is still a pending proposal, not an approval path. Invalid provider JSON gets bounded retries within the existing agent budget; persisted errors record the failure stage. HTML presentation drops the redundant wrapper while retaining sandboxing and accessible frame titles.

## 2026-11-22 — Graph deletion is an explicit library operation
Root controls request native confirmation before deletion. The library layer checks active writers and aliases, updates the catalog before removing owned files, and preserves sibling graphs and external intake folders. The library refuses to remove its final graph; the desktop flow first creates an empty replacement when deleting the last graph. Cleanup failures are reported instead of claiming successful file removal. Runtime shutdown and replacement-window selection remain desktop responsibilities.

## 2026-11-22 — Fail visibly when source code and running assets differ
A development backend can retain an earlier public asset map while serving newer UI files. Study now catches module-import failures and reports Refresh/reopen recovery instead of leaving the initial spinner forever. Both source-route tests and packaged backend smoke require Study's module dependencies; a fixture intentionally withholds a module and verifies recovery. Release packaging updates UI and backend together.

## 2026-11-22 — Initial monitoring design (superseded)
Dashboard uses its own window and graph-scoped store. A rule produces a dataset; many tiles and reusable routine bindings can consume that dataset. Tile arrangement never runs a model or rewrites observations. Cache-first opening, per-key fetch deduplication, bounded queues and viewport-mounted visuals prevent one agent per tile from blocking the app. The initial provider is explicitly fictional so the prototype does not imply unconfigured live financial data. Portable exports include definitions/layouts but omit transient observations and runs. Connecting authenticated live feeds and promoting monitoring output into artifacts are separate future integrations.

2026-11-22 Dashboard simplification supersedes the initial monitoring prototype: direct tile discussions own instructions and resulting visuals. Remove sample creation, dataset/routine configuration and scheduling. Preserve layout controls and add explicit deletion. No legacy migration is required.

2026-11-22: Dashboard tiles now configure width only and use natural content height. HTML visuals opt into an opaque-origin frame with a nonce-authorized measurement script; generated scripts remain CSP-blocked. This avoids nested scroll areas while preserving the existing strict renderer for Study/Understanding.

## 2026-11-23 — Study coverage and source fidelity
Technical PDF headings were mistaken for speaker labels, collapsing 96 blocks into 11 and producing impossible section targets. Document/article sources now avoid named-speaker inference, targets are bounded by actual blocks, and invalid boundaries escalate from economy to main/default before a deterministic partition fallback. Main/default also performs global topic grouping. The source snapshot and annotations never change during organization.

Complete extracted-text coverage does not imply complete visual coverage. PDF chart pages can expose only Source captions as text. Original page rendering therefore belongs to Artifacts behind a source-hash-bound endpoint, with Study consuming page-offset metadata through its injected source contract. Page images are lazy and bounded; native canvas rendering is a justified runtime dependency. This preserves original figures without AI reconstruction or guessing positions, while keeping text selection separate. Cross-page lowercase continuations are joined conservatively; visual pages remain authoritative when text extraction or the original capture is imperfect.

### 2026-11-23 — Compare a PDF-first Study reader without replacing the structured reader
User feedback favored reading original pages over AI-organized text. Add a toggle, original-page pixels plus selectable PDF text, and persistent annotation overlays using existing exact-source offsets. Keep the discussion in the same right panel. Store no duplicate conversation or rewritten PDF; a changed/mismatched source disables selection rather than guessing anchor locations. Reuse the bounded artifact rendering workers instead of introducing a second PDF library/runtime. PDF overlays are Atlas-specific, and non-PDF conversion/OCR remains future work.

### 2026-11-23 — One artifact conversation store
Rejected joining a separate Study conversation catalog into Workspace: it made conversations appear inconsistent across surfaces. DiscussionStore owns all messages and runs. Study owns source anchors and derived insertions, with injected canonical-thread access. Legacy import is backed up and idempotent; there is no ongoing conversation synchronization. Dashboard provider integrations use the existing conversation adapter and dashboard.routine schema; the developer kit includes a verification example. Study secondary toolbar actions use accessible icons while the reading-mode switch remains visible.

### 2026-11-23 — Dashboard refresh without a routine editor
Keep refresh interval and optional fixed public source in each tile’s existing configuration. Backend scheduling is bounded and paused by graph read-only state. Compare extracted source hashes before invoking a model; unchanged evidence retains the last visual with zero model calls. Changed data and research-only tiles use the existing provider-neutral conversation contract with compact context. Deterministic data-to-template rendering and authenticated fixed-source adapters remain future work.

### 2026-11-24 — Agent learns tile retrieval
Users choose refresh frequency; the tile agent records a reusable declarative fetch plan from its actual research. Public URLs can be checked without a model; private or dynamic sources retain a provider-neutral research recipe. No executable model-generated fetch code is introduced. Plan changes invalidate the comparison baseline. Weekly schedules retain their seven-day minimum even after failures.

### 2026-11-24 — Dashboard freshness on entry only
Removed backend scheduling at the user’s request to avoid unnecessary token use. Opening/returning to Dashboard explicitly checks due tiles; ordinary background polling and app startup do not fetch. Intervals are freshness thresholds. Existing in-flight work finishes, and due jobs queue under the shared two-worker bound.

### 2026-11-24 — Reuse conversation UI across Dashboard
Replace the tile-specific chat renderer with the public Discussions component using an injected API adapter. This keeps model controls, attachments, rich rendering and composer behavior consistent while leaving tile update execution and data ownership in Dashboard. One tile retains one conversation; irrelevant thread/context tools are hidden by capabilities, not duplicated UI.

### 2026-11-24 — Review media before artifact creation
Import & Review owns durable per-graph drafts and glossary, with injected image extraction, audio transcription, correction and artifact-save interfaces. This prevents unapproved OCR from entering artifact summaries or queues. Image extraction reuses the configured economical model; timestamped audio has an explicit, separately encrypted API credential rather than silently borrowing the chat provider's billing. Original media/raw text remain evidence; user-reviewed text is canonical for downstream enrichment. Multiple photos produce a local PDF in user-selected order. No new dependencies or automatic cloud-service fallback.

### 2026-11-25 — Import review is a staged transaction
Extract at original resolution, store compact JPEG pages, and assemble the preview PDF locally. Keep temporary originals through review/retry; delete temporary copies only after a successful artifact commit. Cleanup uses the main model over the combined document with glossary descriptions, including cross-page overlap, and requires approval. Pages/raw extraction remain intact. The earlier saved-artifact cleanup experiment is superseded: only final Save enters the artifact store. Keep the PDF iframe mounted during cleanup polling to preserve reading position. Page chips support drag reordering and immediate hover removal; source files outside Atlas are untouched.

### 2026-11-25 — Topic aggregation is derived, not inherited storage
Parent timelines default to descendant artifacts with an icon-only direct/descendant toggle. Deduplicate by artifact identity and show linked topic paths without adding parent links. Use current hierarchy and exclude archived branches. Omit counts and reserve a scrollbar gutter to prevent toolbar shifts when the scope changes.

### 2026-11-25 — Restored navigation is not new work
Workspace restoration emits the same discussion-open event as ordinary navigation. Clearing dismissal on that event caused archived queue cards to return on reopening. Queue visibility now depends only on newer meaningful feed activity; navigation does not reset dismissal. Source discussions remain intact.

### 2026-11-25 — Read-only iOS companion before cross-device editing
The user chose read-only iPhone and iPad first, deferring discussion, editing leases and synchronization writes. Desktop remains the only writer. iPhone uses bottom tabs and a topic tree; iPad defaults to Tiles. A native SwiftUI shell reads the selected Files/iCloud Data folder through a read-only adapter and keeps offline caches in its private container. The iPad view reuses pure desktop tile modules without desktop editing handlers. Cloud snapshots are eventually synchronized files, not a distributed transaction; last refreshed reports a local read timestamp only. Physical-device sync/signing are separate validation gates.

2026-11-26 — The user reversed the standalone Dashboard decision: it should behave like Workspace within the current window and dismiss with Esc. Keep one Dashboard renderer behind a presentation host, preserve the underlying view, and prioritize nested-dialog Esc. The user reaffirmed Daily for Stock; do not silently change missing/manual intervals or let unrelated configuration writes reset explicit intervals.

2026-11-26 — Multi-page report ingestion remains explicit rather than automatic crawling. A discussion tool collects URLs from a saved contents list, retains source provenance and the prior PDF, and reports static/partial coverage. Provider read-only execution directories are not Atlas storage permissions; no general shell-write grant is needed.

## 2026-11-26 — Pre-feature desktop release contract review
Publish desktop 0.10.0 after the explicit release request. Keep mobile version/build unchanged. Tighten Dashboard's cross-feature import to the public injected Discussion component and consolidate bundle copying in Desktop. Preserve Dashboard conversations/results in library archives rather than treating them as disposable datasets; old archive files remain readable, new extended archives need a current importer. Import shutdown must await accepted approval persistence before releasing library ownership; reads expose snapshots. Add provider-kit CI and isolated UI/packaged-executable release gates. No broad storage migration or redesign is required for the next feature; remaining seams are recorded in the review document.

### 2026-11-26 — Planning belongs to a graph
The user corrected the initial library-wide proposal: AI tasks are unrelated to Personal Life. Each graph therefore has its own priorities, A/B/C/D tasks, archive and one continuous assistant conversation. Source pills can reference only topics/artifacts in the same graph. Different graphs can run their planning assistants independently. Same-graph windows retain existing shared-backend behavior. No personal data had been written to the proposed library-wide location, so this change needs no user-data migration.

Task references A1/B2/etc and priority references P1/P2/etc renumber as the list changes. Priority rank P0/P1/P2 is separate, explicitly labeled “Rank”. UUIDs remain internal for relationships/history. Submission binds visible references; stale UI revisions are rejected, and a later move cannot retarget a running instruction. Completion/abandonment retain history, deletion hides invalid items, and closing a priority marks its remaining tasks for review without closing them.

### 2026-11-26 — Equal-level priorities and unified source presentation
User feedback supersedes priority ranking: P1/P2/etc identify items only. Legacy stored ranks are preserved but ignored for sorting and task placement; no automatic data rewrite is needed. Discuss stages explicit permanent-ID item pills instead of editing the user's text. Archived is a filtered/paginated modal over the graph's existing history. Provider-normalized source references use the same safe pill renderer in Study and Discussion so custom-provider output does not take a separate visual path.

### 2026-11-26 — Read-only mobile Planning before assistant writes
Implement the native Planning reader now. Defer queues, direct mobile writes and mobile assistant execution until the execution/conflict strategy is chosen. Preserve the user's requirement for assistant-driven task creation on the phone; a manual form is not an agreed substitute. Document queued Mac execution, phone provider execution and hosted alternatives in MOBILE-PLANNING-WRITES.md. Planning remains graph-local.

New desktop priorities review existing active tasks for semantic links, preserving existing parents and manual placement. Priority deletion removes active badges while retaining history; completion/abandonment retains the previous review marker without closing tasks.

### 2026-11-28 — Inbox owns unpublished capture bytes
A hidden pending flag in the artifact index was insufficient: same-URL imports could publish an Inbox item and deletion then broke review. Use a physically separate draft store, reuse the capture engine, and publish only through Keep. Preserve IDs through verified copy-first transfer; discard never produces saved-store Trash. The shared preview API resolves drafts by ID, while saved listings/search remain independent.

## 2026-11-29 — Highlights are explicit excerpts, not question anchors

Study annotations retain source offsets for conversations and notes, but only an explicit `highlighted:true` action creates a visible highlight and an Excerpts entry. No historical questions are reclassified as excerpts. Personal Add note uses a separate save dialog with no LLM call. Artifact Store aggregates through Study's graph-scoped public read API, filtering against active saved artifacts; it does not own a second quote store. Added sorting uses capture time, independent of source publication date or later enrichment.

## 2026-12-04 — Projects manages context, not work files

The user rejected storing intermediate project files in Atlas and requested interchangeable external clients. First-version Projects therefore owns graph-scoped source selections, status (no stages), session pointers and append-only progress. Sources follow selected live branches with explicit exclusions and expose existing artifact summaries plus file inventories before full reads. New branch sources appear automatically; downloaded handoffs show changes since the previous export.

The integration boundary is a portable CONTEXT.md and project/session-specific localhost capability API. It supports source discovery/read/download and progress append, without configuration or knowledge-store writes. Client switching preserves project context and checkpoints. Native client session discovery, automatic progress polling and remote relay are deferred; the current UI records honest session references and lets an agent report progress through a copied request. Atlas keeps no drafts, code or build outputs.

## 2026-12-04 — Graph curation and one LLM-checked project session

The initial flat source selector and manual checkpoint workflow were too indirect. Project context now starts from graph branch selection, staging changes until explicit commit and including descendants by default. Graph consumes generic pick-mode events; it does not import Projects or change source data during picking. Existing exclusions remain authoritative.

One current agent connection replaces multi-session UI. Historical references remain only for checkpoint attribution; changing connection revokes old context access. The Check progress button launches an LLM-composed question to the exact native session and summarizes its reply through the configured Atlas provider. Native session adapters remain separate from restricted generation, enforce bounded report-only calls, and advertise unsupported clients honestly. A failure yields an error, never a guessed checkpoint. Status remains a direct user-controlled button group; no stages or automatic completion.

### 2026-12-05 — Projects state and progress follow the connected session

Replace the dedicated status switcher/cards with a colored derived status, plain connection row, current summary and delta timeline. A connected existing session marks work started; context curation alone stays Planned. Explicit Complete/Abandon wins over later reports. User chose connected-agent activity, not source churn, for automatic checking. Use coarse exact-session log growth (initially 64 KiB, reduced to 32 KiB on 2026-12-07 at the user’s request), one-hour cooldown (reduced from six hours on 2026-12-07) and five quiet minutes alongside a three-day fallback, with 24-hour error backoff and a per-project off switch. Native activity probing is metadata-only and best effort; the actual LLM/agent report still determines meaningful changes. Keep branch-picking presentation isolated from ordinary graph/app controls while preserving selected-node pills.

### 2026-12-05 — Agent context is a live projection, downloaded files remain snapshots

Use one Markdown generator for the read-only Agent context tab, export and an authenticated live document endpoint. Previewing should never issue/rotate credentials or mark sources as shared. Keep dynamic context client-neutral: compare full-content/source revisions and re-read changes on resume, instead of trying to mutate external agent conversations or manage their working files. The adapter hashes complete source metadata/content rather than only shortened summary text.


### 2026-12-05 — Bound long reading passages without discarding captions

A caption stream is not necessarily a semantic paragraph. Split oversized Study units at exact source offsets instead of rejecting a complete source solely for lacking blank lines. Artifact capture/extraction owns caption-entity normalization, marked explicitly for plain-text snapshots; Study only consumes the injected result. A narrow recovery for the legacy paragraph-limit error requires unchanged original provenance, exact decoded-text equivalence and no persisted annotations (rechecked atomically). It resets preparation without modifying artifact bytes. This is not general source refresh or annotation migration; those remain outside the Study contract.

## 2026-12-05 — Creator chapters and direct project launch

Creator-authored YouTube timestamp chapters are stronger evidence of intended section boundaries than AI grouping. Preserve their titles/times at capture, recover them from already saved descriptions, and use them in Study when exact caption coverage can be mapped. Missing or invalid chapter metadata falls back to existing organization. This changes structure only; source text and anchored reader work remain intact.

The manual project session form required users to discover client-internal identifiers. Replace it with a selected-client Start/Resume action that opens Terminal in the external working folder and supplies the live context handoff. Persist the exact native ID before dispatch so failures can retry one session. Codex creates a durable empty thread without a model turn; Claude uses its explicit session-ID flag. Atlas stores only the folder/session pointer and temporary connection material, not project intermediates. Native authentication, interactive permissions and agent behavior remain with each client.

## 2026-12-05 — Regression tests cover live context transitions

Static catalog tests did not verify the full graph/artifact mutation path. Add integration fixtures using the real stores, library projection and agent HTTP handlers, including source/file access with the original capability after scope changes. They exposed an exclusion bypass when an excluded branch became archived; retain only inactive hierarchy identities for exclusion traversal, keeping archived content unavailable. Exclusions win over explicit artifact selection and other included links even while archived.

Malformed source chapters must fall back without breaking Study. Reject null/sparse metadata and boundaries inside Unicode code points/CRLF; omit absent timestamps consistently across persistence. Combining supplemental text changes original chapter coordinates, so the extractor drops those mappings instead of forwarding misleading offsets. Tests preserve plain-source literal entities rather than applying caption-specific decoding indiscriminately.

### 2026-12-05 — Open the running project agent before resuming

Remembering a native session ID is insufficient: invoking resume again can create concurrent processes for the same conversation. Match the interactive CLI's exact UUID and TTY, focus that Terminal tab, and resume only after the process exits. Reject ambiguous focus failures rather than creating a duplicate. Keep this OS knowledge in agent-sessions, behind Projects' injected launcher. Preserve a valid context capability during focus; after backend restart/expiry renew the original private handoff file without injecting a command into the agent's current turn. The button is Open once connected, covering both focus and resume without implying that every click launches a process.

### 2026-12-05 — Opening an agent must not submit another setup turn

Refreshing Atlas can outlive its in-memory launch state and bridge credentials. Match the exact interactive process/TTY before any launch, focus it without input, and resume exited sessions without a positional prompt. Only the first start gets the setup prompt. Persist the non-secret temporary context path so a new backend can renew the document the agent already knows without sending another message. Keep native file validation in agent-sessions, session metadata in Projects, and all credentials outside the portable library. Generated-command/disk-reopen regression tests cover both Codex and Claude Code, including legacy records and failed-resume rollback.

2026-12-05 — Separate Disconnect from access-only revoke. Keep historical progress and source selections when switching external agents. Model providers and external native clients are independent; compatible private clients inherit a protocol through the existing trusted-plugin manifest. Do not invent Grok ephemeral flags: use its saved-session export for non-interrupting progress evidence, then the existing Atlas LLM summary pipeline.

2026-12-05 — Progress must not compete with the interactive Codex writer. `exec resume --ephemeral` still acquires that lease; use an exact-ID ephemeral fork for report-only queries. Keep the original session as the project connection/evidence identity. Native fixture verification supplements injected command tests because mocks did not expose the writer-lock contract.

### 2026-12-06 — Pair renderer assets with the running backend

An Inbox supplement delete showed generic “Not found” because the active backend predated the route, while the renderer loaded newly edited UI from disk. Direct route and mocked UI tests had not covered this combination. Freeze public renderer assets in memory at backend startup, and refresh UI/routes together through explicit developer Refresh. This trades disk hot-reloading for consistent contracts; no automatic reload or interruption of user work is introduced. Unit tests simulate source edits and lazy imports; the isolated copied-checkout desktop fixture verifies Reload retains old assets, Refresh loads new ones and the real deletion API works.

### 2026-12-06 — Expose supplemental text as an application tool

Artifact chat previously had only metadata editing and standalone-note creation, so a request to attach a passage could not be fulfilled. Add a dedicated provider-neutral supplement tool that writes a text/Markdown attachment on the same artifact. Keep metadata editing and note creation separate. Exact-message copying avoids model retranscription when a complete existing message is requested; file deduplication makes repeated tool calls safe. Unsaved Inbox artifacts remain staged.

### 2026-12-06 — Tighten review guards without rewriting feature ownership

The pre-release audit retained Projects/knowledge projection/native sessions/provider adapters as separate injected contracts. Unknown feature paths must fail architecture checks instead of inheriting composition status; browser-root imports must obey the same boundaries as relative imports. Shared renderer exceptions remain explicit. Add the full source-refresh fixture to CI because separate route and UI mocks cannot catch mismatched running revisions. Keep screenshots optional to avoid making headless correctness gates depend on GPU capture.

The exportable provider example must propagate caller cancellation while retaining its timeout and sanitizing body errors. Real loader/client fixtures complement transport tests; this changes neither API v1 nor installed private code. Consolidate current guides rather than appending contradictory new specifications. The dated [review](REVIEW-2026-12-06.md) records verification, justified deferrals and publication follow-through separately.

### 2026-12-07 — Diagnose source failures without exposing private documents

Both Chrome Automatic capture and Add URL can use the same installed source integration. Replacing every exception with “Could not fetch the URL” hid the distinction between executable, bridge, authentication, timeout, network and malformed-result failures. Centralize safe classification in shared HTTP/error infrastructure, preserving only known structured reasons and bounded causes. Keep raw messages, source URLs and CLI output on the authorized machine. Preserve authoritative plugin routing, failed-write safety and protocol v1. Unknown exit codes remain unknown; the troubleshooting guide separates browser export, direct CLI and GUI environment checks instead of claiming that classification fixes private access.


### 2026-12-07 — Study a PDF supplement independently

The user wants to choose a PDF supplement instead of the artifact's combined reading text. Treat each attachment as a distinct Study source, keyed by stable artifact and file IDs. Preserve the existing default snapshot and annotation offsets, rather than splitting or migrating previous combined text. Keep original page access in Artifact with membership and content-hash guards; Study receives source data through injection. Store per-source notes and reading position, but retain canonical artifact-owned conversations. PDF viewing does not require LLM organization; Structured view prepares an outline on demand. Selecting/reading a file does not change its artifact or bytes. OCR and combining selected PDFs into a new document remain outside this revision.

### 2026-12-07 — Contextual image placement without source rewriting
The X API supplies article text and images without paragraph locations. Keep those captures intact. Study may match saved images to existing paragraph ends through the configured vision provider, label that placement as contextual, and retain unmatched images separately. Source-provided positions always win. Store derived offsets in Study, validate them before rendering, and preserve source/highlight offsets across image boundaries. This replaces the blanket end-gallery rule for matchable images without claiming recovery of the publisher's exact layout.

### 2026-12-07 — Project closure references saved outputs

Closing a project selects existing Artifact Store records only. Store artifact IDs and historical titles in a final timeline entry, atomically with the completed/abandoned status. Do not create a second upload workflow, copy files into Projects, or automatically add outputs to agent scope. Closed projects reject new progress entries; in-flight checks may finish but cannot append past closure. Reopening retains the prior final entry.

### 2026-12-08 — Persist agent selection and add Antigravity through its native protocol

Project agent selection used a dotted per-project key that Library rejected. Extend the bounded workspace-key grammar and test production validation/persistence from the Projects renderer rather than duplicating a permissive endpoint in the smoke fixture.

Use Antigravity's documented `agy acp` to create a native conversation and verify its persistence before opening it with `--conversation`. Keep the existing one-session context/Terminal workflow, including silent resume and Show for an already-running session. Do not fabricate IDs, use most-recent-session fallbacks, or claim progress inspection without a verified non-disruptive contract. This initial adapter supports Terminal/context handoff; live signed-in acceptance requires an installed Antigravity CLI.

### 2026-12-08 — Open a topic's codebase without importing it

Treat Codeviz as a per-topic navigation shortcut. Accept a folder path or the user's documented `codeviz://open?source=…` link, store the normalized path by stable topic UUID in private workspace preferences, and dispatch a fixed encoded URL through macOS `open`. This avoids arbitrary command configuration, native-shell changes, copying code into Atlas, and leaking local paths in public graph exports. Keep opening available under the editing lock while hiding configuration; retain the association across graph rename/reparent operations.

2026-12-09: Codeviz's current integration contract also includes dev-box and diagram destinations. Preserve its known `backend`, `path` and `sel`/`select` parameters in a normalized full URL instead of stripping them to a folder. Existing path preferences remain valid. Only local folders receive a local filesystem check; Codeviz owns remote/Git resolution. This corrects Atlas rejecting valid links generated by Codeviz while keeping OS dispatch restricted to one literal Codeviz URL.

### 2026-12-08 — Planning can discover saved Projects
A project mention was incorrectly reported as absent because Planning searched only topics and artifacts. Extend its existing source search/read and @ picker with `project`, backed by a narrow owning-module projection. Keep project mutation/session execution outside the Planning tool set. Read saved summaries and paginated deltas with timestamps/failure state, and reread before current-progress claims. Link task context using permanent project IDs and captured evidence; do not infer task completion from project state. This preserves provider interchangeability and feature isolation without copying project stores or querying running agents on every chat turn.

## 2026-12-08 — Stable external-agent connection discovery

A running external project session must not need another pasted handoff after Atlas restarts. Keep its original local connection path, overwrite it with an offline notice on shutdown, and renew its scoped capability on writable graph startup. New paths live in local Application Support rather than disposable OS temp. Preserve legacy paths for agents that already received them. Projects owns authorization/lifecycle; the injected native adapter only validates and writes private files. Persist revocation separately from process-local tokens to prevent startup from restoring revoked access. Atlas must remain running for live reads/checkpoints; no daemon, project output storage, new model turn or Terminal input is introduced.

### 2026-12-09 — Shared appearance without feature consolidation

Use a small presentation module for semantic palettes, controls, focus, motion and generic icons. Keep feature state, APIs and handlers separate. This prevents host-specific button drift without a framework or storage rewrite. Retain Atlas's tile-map metaphor and green identity; use Codeviz 0.9.2's neutral hierarchy and compact Settings composition. Persist desktop appearance at installation scope and broadcast through trusted narrow IPC; protect it from stale provider forms. Source PDFs/images/authored figures keep their original colors.

## 2026-12-09 — Right-edge navigation and presentation boundaries

User feedback moved the shell rail to the middle of the right edge and reduced infrequent graph switching to a popover beneath it. Workspace supplies a public catalog mount slot; Library owns chooser state and dismissal. Screen-space collision spacing in Graph mode is derived only, preserving saved coordinates and Tile layouts. A single vector mark generates desktop/extension icons. Portable artifact detail roots inherit the hosting canvas, avoiding host-specific styling forks. Documentation and asset contracts now guard local links, unregistered test files, shared CSS imports and platform CI theme filters.

### 2026-12-09 — Scoped Codeviz questions and visual artifact evidence

Use Codeviz's authenticated, read-only knowledge gateway instead of embedding vendor-specific MCP configuration in Atlas. Enable questions per linked topic, bind permission to its exact destination, and preserve evidence provenance in ordinary chat tool history. Exact machine/folder matching prevents accidental questions against a similarly named repository. Graph owns access policy; Discussions consumes an injected interface and remains provider-neutral.

Saved images are evidence without requiring an OCR pass. Normalize bounded copies for model input, distinguish unavailable/omitted images from those supplied, and never describe an image as unread merely because its text field is empty. Regeneration uses the saved sources, not a previous generated summary that may repeat the bug.

### 2026-12-09 — Follow proven conversation continuations, not newest sessions
The Codeviz project remained attached to a pre-login Claude UUID, producing repeated v0.1 reports while later work continued under a new UUID. Match the complete ordered history prefix (turn UUID, role, cwd and content hash), allow a unique linear continuation, and reject divergent branches. Keep one logical project connection and preserve actual native evidence IDs. Feed Atlas’s checkpoint directly into the native report request and suppress repeat deltas from unchanged history. Repository recency alone is not permission to select another conversation.

## 2026-12-09 — Signed updates and a clean public source boundary

Use Electron/Squirrel.Mac for signed replacement and restart after Atlas's existing trusted-feed and checksum verification. Atlas owns active-job shutdown and restored window routes, not a custom app-copy helper. Do not weaken signing or remove quarantine to enable updates.

Prepare public source as an audited snapshot in the existing downloads repository. Never turn the private development repository public or push its history. Preserve public releases/feed and keep hosted snapshot registration out of the source export. Signing, notarization and signed installation acceptance remain release gates; see RELEASE-1.0-READINESS.md.


### 2026-12-09 — Read Antigravity progress through ACP replay

Use exact-session `session/load` history replay for Antigravity progress evidence, summarized by Atlas's configured model. Never run a headless prompt in the user's active conversation or assume a private database format. Agent Sessions owns bounded replay and protocol failures; Projects keeps its existing current-session attribution, scheduler, summary and timeline storage. Manual/three-day checks work without a native activity-log adapter. Plugin launchers inherit the declared Antigravity protocol.

### 2026-12-09 — Dashboard parallel research with restricted synthesis
Refresh prompt guidance alone did not stop sequential research. Dashboard now owns a bounded, provider-neutral worker pool rather than relying on client-specific subagent support. A cached restricted planning call partitions the retrieval recipe, up to three conversation workers gather independent current evidence, and restricted generation renders the existing visual schema. The graph-wide cap prevents two active panels from multiplying worker counts. A failed worker preserves the complete old tile rather than publishing a mixture of old and new values. The tradeoff is additional model calls for parallel latency; the provider, selected model/effort, user data and refresh schedule are unchanged. No native shell/MCP delegation mechanism or fallback billing is introduced.

### 2026-12-10 — Reuse fixed-table visuals during data refresh
Live measurement showed HTML regeneration dominated a nine-row watchlist refresh (42.2 s of 62.8 s). For validated fixed-row/source-linked tables, a cached eligibility decision now routes refresh to parallel structured row retrieval and local escaped text updates. A successful isolated run took 25.3 s including eligibility. Preserve complete old output on any malformed or failed worker; changing lists, rich cells and charts keep the general pipeline. Existing styles/structure remain, while stale quote prose is replaced by current observation notes. This avoids imposing a new universal template format on all dashboard visuals.

### 2026-12-10 — Prefer verified direct fields over additional model concurrency
The user selected economy retrieval and direct structured fetching before increasing worker count. Research workers now use the existing provider-neutral economy selection. A narrow Stock Analysis adapter reads scalar quote records and labeled metrics through the existing public capture boundary, without executing scripts or asking a model to interpret prices. Known-route failures retain the old tile rather than falling back to model values. This trades broad source coverage for explicit validation and substantially less latency: one nine-source fetch/parser probe took 0.809 s with zero model calls. Other sources continue through model-based research, whose accuracy cannot be guaranteed by model class or citation presence alone.

### 2026-12-10 — Update recognized Economy charts from FRED data
Table-only refresh cannot handle SVG time series, causing the Economy tile to regenerate its entire visual with a model. The recognized existing four-chart FRED layout now uses bounded public CSV downloads and deterministic monthly transformations/rendering. Missing observations remain gaps and invalid source data preserves the old chart. The fixed-host curl transport is separate from general archival capture because the live FRED endpoint stalled with that transport; no arbitrary shell or URL capability is added. A one-run isolated fetch-and-render measurement was 1.186 seconds with zero model calls.

### 2026-12-10 — Spread Graph clusters while retaining curved connectors
User feedback rejected orthogonal connector routing: crowded node placement was the main issue, and the original curves were preferred. Removed that experimental router and restored cubic connectors. Derived screen-space packing now reserves 72 pixels of breathing room rather than 18, moving crowded nodes farther apart while preserving clear anchors and saved data. No Tile changes or promise of eliminating all crossings.

### 2026-12-10 — Keep Graph sibling footprints together

Per-card separation made dense Graph views legible but allowed unrelated branches between children of one parent. Reserve and translate whole sibling footprints below the root branches; compact a family when scattered or crowded. This retains the broad free-form graph and curved edges while giving local branches cohesion. The change is derived only and never persists graph coordinates or changes Tile geometry. Synthetic multi-branch tests verify compactness, non-interleaving, clearance and determinism across zoom levels.

### 2026-12-10 — Queue follow-ups in existing conversation runs

Planning, Study and Discussion accept saved follow-ups while working. Delivery is an explicit queued/delivered state with atomic admission and finalization. Atlas tools consume at loop boundaries; provider-native steering uses optional non-consuming read and exact-ID acknowledgement callbacks. Codex uses a private ephemeral app-server turn, not terminal keystrokes or a user's external session. Unsupported transports retain queued messages until the next provider call. Bounded continuation and failure/restart preservation prevent silent loss without replaying completed tools.

## 2026-12-10 — Codeviz exports enter the existing Inbox
Use a separate authenticated loopback intake, discovered via a private local file, to route Codeviz conversations/diagrams into graph-owned Inbox drafts. This supports unopened graph backends without exposing renderer credentials or introducing another artifact entity. Keep/Discard retain existing semantics and stable IDs; dedup receipts survive restart and do not resurrect discarded exports. Untrusted provenance is data, never attachment paths or app authority. SVG originals are preserved with a conservative static preview. Settings owns enable/rotate controls. No automatic publication or graph mutation is added.

### 2026-12-12 — Ground artifact summaries in image-page evidence

Saved image posts can contain the entire article, so a short post caption is not a sufficient fallback. Artifacts now reads images in bounded vision batches through the existing restricted generation interface, validates per-page coverage, and passes ordered text/visual evidence to summary synthesis. Summary generation enumerates every saved image without a total count cutoff, decodes only the current batches, and never sends an unbounded image payload to one request. Other extraction consumers retain their four-image default. Failed reading is retryable; existing source bytes and previous summaries remain intact. Custom providers share the registered `artifact.read-images` contract.

### 2026-12-12 — Render Markdown sources without rewriting annotation anchors

Study uses the shared Marked lexer for full Markdown source presentation, rather than treating tables as a special case while leaving other syntax raw. Artifacts supplies format metadata; Study owns rendering and maps visible characters back to original UTF-16 offsets. Original text, saved sections, highlights and discussions remain unchanged. Unsafe HTML/links stay inert and images come from saved attachments. The shared lexer is a presentation contract, not access to Discussion state. Tests verify source selection and search across formatting, decoded entities, tables, persistence and Original-view recovery.

### 2026-12-14 — Separate long PDF preview from text extraction

Long original PDFs in Artifact Store use the locally bundled PDF.js viewer to prioritize visible and neighboring pages and reuse rendered pages across scrolling. The existing authenticated byte-range endpoint serves the source, so a partial summary or Study snapshot cannot truncate the preview. The native viewer remains accessible on the current page. The browser dependency is a build-time alias to keep the existing server extractor independent. The synthetic book check exercises navigation past page 200 and return to the native viewer.

### 2026-12-14 — Explicit Claude Code session selection

Projects keeps the selected scope, working folder and timeline when a user changes the attached Claude Code ID. A new connection record preserves attribution and isolates live credentials. Agent Sessions checks for one nonempty local log by exact UUID and honors the explicit pin across Terminal and progress operations. Existing automatic continuation discovery could otherwise redirect a user's branch selection. The switch itself sends no agent input. Live context can be shared through a fresh export.

### 2026-12-14 — Read-only Calibre linking and Study

Calibre owns the master files. Atlas browses metadata and snapshots only selected books, matching by library and book UUID and reusing identical local files. EPUB is the preferred reading source. PDF remains independently selectable with its original Study history. Passage anchors refer to a specific text revision and format.

Atlas keeps book management in Calibre and passage study in Atlas. Kindle transfer and excerpt collection belong to the separate Leafmark project. Removing the dedicated Oasis workflow leaves previously saved annotations intact.

### 2026-12-14 — Link Calibre books from the open artifact

The artifact toolbar fixes the destination and suggests books from the current title and filename. Library-wide search supports large catalogues and title or filename search for a specific existing artifact. Readers confirm every link. The optional topic picker appears only when matching by file or creating an artifact. Existing artifacts already have topic controls on their detail page. The installation-wide Calibre toggle is independent of Codeviz. It controls catalogue access, linking and opening while preserving the reading files and Study history in Atlas.

### 2026-12-14 — Reading and discussing captured articles

Preserve visible linked card groups, captions and full-size figures in reading copies. Leave linked pages and additional interactive states unopened. PDF discussions get a distinct visual marker, with Excerpts reserved for explicit highlights. Hosted generation remains available with optional Codex analytics and feedback disabled on restricted calls.

### 2026-12-14 — Study discussion preferences

Keep model and effort on the existing artifact conversation so both readers of the thread agree. Study commits choices on send because a passage may remain only a highlight or personal note. Resolve supported options once per run so queued follow-ups keep the original settings.

### 2026-12-14 — Print reports at their rendered source

A local report can be printed by Chrome without granting the desktop a path to read. Allow URL-free print provenance for these PDFs and retain the existing web URL checks. A published Claude artifact can be taller than its embedded viewer. Request optional access on capture and print the single matching loaded frame in the isolated print tab. Preserve the published URL and fail clearly if the frame cannot be identified. Both routes use the existing bounded PDF upload and enrichment pipeline.

### 2026-12-15 — Keep related evidence under one artifact ID

Use portable Markdown for rich writing so existing project readers can use new notes and revisions. The entry point determines whether a note is an independent source or supplemental evidence. Keep journal ownership separate. Reply searches can use credits. Require an explicit request or opt-in preference. Automatically save the root alone if the complete numbered chain cannot be verified. Keep previously expanded threads intact on failed refresh.

### CLI account isolation
Keep subscription IDs separate from API providers. Use the local signed-in CLI in an empty workspace with restricted tool access. Omit native browsing and reject unsupported image requests explicitly to avoid billing fallback and misleading source coverage.

## 2026-12-19 — Reduce idle work and bound tile re-layout

Pause decorative road movement after interaction and slow idle polling to avoid continuous rendering and unnecessary requests. Keep background processing independent. Preserve major hubs on dense maps and reject re-layout candidates that would force a large zoom change.

## 2026-12-19 — Explicit paid transcription for saved media

Use GPT-Transcribe for saved audio and video. The initial prototype used Whisper. [OpenAI recommends GPT-Transcribe for recordings](https://developers.openai.com/api/docs/guides/speech-to-text) and [lists Whisper for retirement on February 26, 2027](https://developers.openai.com/api/docs/deprecations). At the review date the price was $0.0045 per minute versus $0.006. Preserve the separate timestamped Whisper path for Photos / audio draft review until segment timing has a tested replacement.

Allow direct audio uploads and attachments. Keep video capture and supplemental video files under the owning artifact. Opening a file never authorizes paid transcription. Show the duration, provider and estimate, then require explicit Mandarin or English selection and confirmation. Revalidate the quote before billing. Extract audio locally to avoid uploading video frames or private filenames. Keep credentials separate from chat subscriptions.

Use a UTF-8 text supplement to reuse existing readers, summary generation and project context. Keep the original intact. Bind duplicates to the source object and language. No partial file or automatic paid retry after failure. A failed later chunk can still incur charges for earlier requests.

Keep the dialog, local FFmpeg work, recording adapter and artifact writes separate. The server composes them so a future provider change cannot silently change the approved price or require a storage migration.

## 2026-12-19 — Keep visual evidence with the selected provider

Text-only subscription adapters previously rejected a whole topic request before generation whenever a saved image was present. Send native image blocks over stdin using Claude Code stream JSON or ACP for Antigravity and Grok Build. Avoid passing images as command arguments, granting file access or silently using a separately billed model. Keep the selected model and reject an incompatible session explicitly. Preserve topic selections on failure and expose only sanitized guidance. Use automatic OpenAI image detail to keep small diagram labels legible where supported.

## 2026-12-19 — Download only selected Calibre formats

Cloud placeholders have a logical file size but no local blocks. Check the size limit independently and request the catalogue from iCloud when opening it. Request book files only during an explicit link or format refresh. Start both transfers together to avoid sequential waits. Preserve the read-only catalogue and per-format fallback so a missing alternate does not prevent reading the available copy.

## 2026-12-19 — Prefer publisher structure for books

Use Calibre descriptions and EPUB navigation instead of automatically summarizing books. Keep offsets in one snapshot for search, notes and passage discussions, but render one spine section at a time and restore a source-bound passage. Large files still incur an initial extraction and snapshot transfer. Unchanged Study polls omit that payload and account for shared thread activity.

## 2026-12-19 — Distinguish text saves from metadata updates

Use textEditedAt as the activity time for a composed artifact across Store, topic timelines and Recent work. Using updatedAt would also promote background enrichment and read or star changes. Preserve captured and publication dates for provenance.

### 2026-12-21 — Preserve clustered maps and source boundaries
- Pack fallback tiles as rotated subtrees around each capital. An acceptable aspect ratio alone could still leave all children on one side of the root. Recover old shelves without writing graph records.
- Notify mounted details after Inbox promotion using the stable artifact ID. A list refresh alone leaves draft controls visible.
- Separate recent X comments from verified author threads. Limit interactive chart rendering to isolated offline copies of recognized Reflection figures because the saved article markup includes captions but no chart pixels.

## Capture scope, assistant math and Planning completion evidence

A fully processed PDF proves only that the saved pages were processed. Prefer explicit authenticated readers during automatic capture, preserve the browser print option, and report capture, extraction and summary limits independently. A failed refresh must preserve the last saved copy. Apply math rendering only at presentation time so stored messages and Study anchors stay stable. Planning completion uses a host-controlled link reader and a tool-free synthesis step. This keeps partial saves retryable and prevents model claims alone from conferring verification.

External agents and chat models have independent identities. An executable picker assumed a compatible CLI protocol. Replace it with a trusted plugin adapter that owns creation, launch and resume, plus optional inspection. Atlas retains scoped context files, access revocation and project history. A provider may implement both roles.

### Desktop 1.3.1 — Article recovery
Preserve the original HTML and do local extraction first. A split-layout failure exposed that a successful PDF render says little about source coverage. Use the shared article scope for text and PDF. Only send bounded structural hints for plausible omissions, never accept generated source text, and reject recommendations that discard existing blocks. Keep automatic recovery configurable. Manual repair works from saved bytes, verifies the replacement before swapping, and keeps the old PDF. Script-driven figures may still require Chrome.
