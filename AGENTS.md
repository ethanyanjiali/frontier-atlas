# Frontier Atlas

Iterate locally by default. Start the local server with `npm run dev`.
Publish only when the user requests publication. Use patch versions for fixes/minor changes and minor versions for new compatible features; desktop, extension and mobile releases are independent. Do not run Sites registration, source synchronization, release packaging, or deployment for routine local changes.

Keep the interface to two panels: graph and selected-node details. On mobile, details open as a full-width bottom sheet. Add only requested functionality.

Discussions open explicitly through Discuss in node/artifact details and reuse the details pane. A plain graph node click opens that node’s details and closes the visible node discussion without stopping its agent. Dragging never changes selection or the panel. Preserve multiple threads/forks and entity-owned questions independently in the selected graph’s `Discussions/discussions.json`. Context discovery follows live hierarchy; historical run evidence remains stable; explicit source references always resolve latest. Use injected cross-feature interfaces and documented events; read modules/discussions/README.md before edits. Never enable native shell/tools in the shared LLM provider to implement discussion app tools.

The details panel primarily presents relevant node information (content design is still to come). Artifact intake is a compact secondary toolbar, not a large upload area or the main panel content. Preserve paste/drop capture across the panel without reserving a permanent large drop zone.

Graph node dragging reparents the branch; background dragging pans. Undo is graph-only and must never rewrite artifacts. Desktop panels can independently fill the app window and return to the default 50/50 split; mobile keeps its bottom sheet. Keep presentation controls separate from data mutations.

Show Undo only in the graph toolbar, never in node details. Graph controls use comfortably sized icon buttons; Re-layout is an icon with an accessible label/tooltip, not a text button.

Local graph data is canonical in the selected graph’s `graph.json`, resolved through atlasPaths and persisted by the local server. Never overwrite it with seed data or commit it to Git. Archives preserve nodes and descendants; they are not deletion.

The user selected read-only snapshots for major hosted revisions. Build with `npm run build:snapshot` only when publishing is explicitly requested. `modules/release/` owns packaging/serving; keep `dist/server/` (generated private data) and `.release/` archives out of GitHub/source commits. Preserve the existing private Site audience. Hosted snapshots reject all writes and never export local credentials/Codex sessions. Do not introduce hosted editing, D1/R2, background sync, or automatic publication without a new request.

## Required engineering rules

Build features as replaceable modules with explicit contracts. A feature owns its state, storage, UI, styles, routes, and tests. Do not reach into another feature's private variables, DOM, or saved files. Cross-feature connections use stable IDs and documented events or injected interfaces. Keep server.mjs as composition and shared HTTP infrastructure in lib/. Avoid broad refactors when a bounded feature change is enough.

Before changing a feature, read docs/ARCHITECTURE.md and its module README. Maintain a README for every feature with purpose, owned files, public interfaces, data schema, dependencies, failure boundaries, verification, and key revision history with motivation. Update those documents in the same change when contracts, persistence, behavior, or reasoning change. Record significant cross-module decisions in docs/DECISIONS.md. Distinguish current behavior from future plans; never claim a test or migration that was not performed.

When replacing a module, preserve its documented public contract and existing data, or supply and verify a migration. Run its meaningful checks plus the affected integration/regression checks. A broken artifact module must not prevent graph startup or edits, and artifact operations must not rewrite graph data. Do not add new dependencies or abstractions without a concrete reason.

## Testing and UX feedback

Prioritize deterministic unit and contract tests for module isolation, public interfaces, persistence, error paths, concurrency, provider substitution, and cross-module data safety. Inject external services and use temporary fixture data. Normal tests must not read local credentials, run live model calls, fetch internet sources, or mutate the user's saved graph/artifacts. Maintain architectural import-boundary checks when adding modules. Favor tests of meaningful invariants over implementation snapshots or tests that simply repeat code.

Keep Atlas copy concise. Show current state, useful counts and the next action. Put definitions, ranking rules and background explanations in an adjacent tooltip accessible by hover, keyboard and tap. Keep consequential warnings, costs and data sharing visible at the point of action. Avoid repeating details that already have a home in the interface.

For UX changes, focus on visual correctness: readable sizing, spacing, icons, layout and responsive appearance. The user will do manual interaction testing and provide feedback. Do not build long browser workflow automation or broad UI test suites for routine visual changes. Use lightweight visual checks when available and state limits honestly. Business rules behind interactions still need unit tests. See docs/TESTING.md.

Graph prototype uses nested hex territories, city markers, and per-parent sibling-group zoom thresholds based on reserved label space. Do not hide individual siblings for crowding. Pure derived map layout must not overwrite saved x/y, UUIDs, or other stores. Re-layout recomputes/fits the derived map; legacy persisted compaction API remains for compatibility. Use occupied axial hex sets with greedy growth and exact tile-edge borders, not padded rectangles or a separate zoom-dependent grid. Reuse valid persisted placement snapshots for local expansion; repack if enclosed or explicitly requested.

Artifact storage is resolved from ignored `.local/storage.json` by lib/storage-paths.mjs; current location is the selected graph’s Artifacts folder under iCloud Agents/Atlas/Data. The legacy fallback is .local/artifacts/. Graph and discussion storage remain separate. Artifacts form a flat ID-to-value store; tags and node IDs are metadata, not folders or copies. Preserve original captured content and provenance. Do not refetch a source merely to preview an artifact. Do not silently turn a failed capture into a saved URL-only artifact. Phone link ingestion is owned by modules/inbox; reuse artifact capture through its public interface. Broader automatic source crawling remains outside scope.

Artifact enrichment uses the shared vendor-neutral LLM service. The user selected Codex/Plus for this local app; do not silently fall back to API-key billing. API-key mode remains an explicit alternative. Generate title and summary from saved source evidence; label transcript/metadata/partial coverage and preserve manual names. Supported direct media capture/download and reviewed audio import have separate contracts in browser-capture and import-review; saving media does not imply a transcript. YouTube capture stores lightweight metadata/captions/creator chapters rather than video. Do not infer protected/segmented-stream or arbitrary video-transcription support.

Discussion simplification: explicit context always resolves the latest source on each send; do not reintroduce snapshot/latest choices. Question UI is paused: do not show open/closed lists or question controls in node details. Preserve existing question data and compatibility APIs for possible future use. Threads may carry questionId and forks inherit it. No separate working-draft UI/tool; preserve legacy stored drafts and historical run evidence.

Conversation-first rule: keep the chat UI focused on messages, thread navigation and source visualization. Fine-grained operations (context selection, notes, forks) belong to agent tools, not extra forms/buttons. Discuss directly opens the persisted last-used entity thread; background replies must never change that selection.

Agent grounding: answer general technical questions from general knowledge even when local sources are empty. Workspace evidence grounds source-specific claims; never misattribute general knowledge to local artifacts. Display an explicit model in chat; model changes are per-conversation and keep the selected provider/authentication.

Chat navigation: no large inline thread dropdown. Use the compact Manage threads popup for switch/rename/recoverable delete/restore. Effort is explicit, per-thread, model-supported and pinned per run. Rich replies support safe source badges and local strict/sanitized Mermaid rendering; generated diagram vendor bundle is rebuilt by npm install and excluded from Git/source boundary scans.

Major views have stable URLs: /node/:id, /node/:id/chat/:threadId, /artifact/:id, /artifact/:id/chat/:threadId and /artifacts. Preserve reload and browser Back/Forward behavior through navigation events. Routing owns history; features emit public shown/close/readiness events. Markdown rendering uses the local Marked/highlight.js bundle with escaped raw HTML and validated source links.

All node URLs use permanent node.uuid values, including the central AI/root and top-level categories. Internal id/parent/reference values are compatibility identities and must not be rewritten during URL changes. Additive UUID migration must cover Undo history consistently, back up legacy saved data, and preserve artifact/discussion bytes. Old ID URLs resolve and replace to canonical UUID URLs.

Keep the detail pane header compact: node title shares a row with expand/close controls; no visible “Node details” label row. Discuss is an accessible chat icon in the shared node-action toolbar. In chat mode pane controls share the chat header space, preserving vertical room for messages/artifacts.

Artifact URLs require explicit confirmation (✓ or Enter); paste/drop stages the URL and failed capture keeps it for retry. Files still upload directly. Publisher challenges are reported honestly, never saved as article content. Store uploads offer LLM-suggested active topic links as toggle buttons with explicit Apply; prefer specific children, but retain a relevant parent when no child fits, and include author matches; suggestions never mutate graph or links automatically. Use a small available model through the shared provider, preserving the user’s Codex subscription choice.

Artifact store intake is one URL field plus file drop/choose, with an optional collapsed text intake. Do not restore title/type/tag/node forms before capture. Request autoTitle/autoSummary without a manual title; show suggested links after save. Word extraction is a bounded macOS adapter; remote conversion/storage are deferred.

## Current graph presentation (supersedes historical prototypes)

Tile and Graph are independent presentations over shared stable node records. Tile uses graph-map.js / graph-map-render.js on a shared axial grid, cache v8, compact complete-ring capitals that grow with hierarchy/fanout, connected occupied cells and exact exposed-edge borders. Greedy placement penalizes distance; do not introduce filler rectangles or nested grids. graph-tiles modules are dormant experiments. The user approved the current visual balance; preserve its colors, geometry and animation unless requested.

Collapsed cards center on represented territory and compact only when needed for collisions. Reveal whole sibling groups based on available card space. Terrain shades remain visible independently of label reveal (merge only at distant zoom), retaining branch hue and strong depth lightness differences. Ancestor borders are thicker. Roads use flowing bank/bed/ripple strokes without arrowheads, paint all banks before beds, remain when either endpoint is on-screen, and hide during dragging. Recompute after drop, never on pointermove.

Graph mode retains original free-form saved coordinates, graph-view.js zoom/badges and curved edges from pre-tile commit 975266c. No tree lanes or automatic compaction on load. Graph Re-layout calls durable compaction; Tile Re-layout is derived presentation only. Neither mode may rewrite artifact/discussion data. Preserve UUID routing, graph-only Undo and separate camera state.

Discuss now receives a separate modules/conversation-runtime client with native web search/read plus the existing Atlas application tool loop. Artifact enrichment still receives the restricted shared LLM client. Do not reintroduce a false “no web available” prompt or enable tools in the artifact provider. Keep API-key billing opt-in, native activity persisted/updatable, citations clickable, and web queries free of private workspace excerpts unless specifically requested.

Tile hub revision: cache v8 reserves complete hex rings (at least seven cells for AI/top-level categories), scaling with depth/fanout. Greedy allocation penalizes distance and inward crowding, spreads siblings around parent perimeter and chooses shortest actual gate routes. No post-layout filler. Event-date enrichment preserves source precision/provenance separately from capturedAt/createdAt; manual dates/clears win, and unknown dates stay null. Artifact search belongs to the list column; file actions are accessible icon links.

Artifact date research is a separate injected browsing service for missing/coarse dates; keep source summarization restricted. Search only the supplied title/public source URL, preserve observed supporting URLs and date precision, and respect manual date edits/clears. Tile road viewport culling must keep an edge if either endpoint is visible; paint all banks before all beds/ripples to preserve branch junctions.

X capture uses official API with server-only X_BEARER_TOKEN when provided, oEmbed preview only when absent. Never silently fall back on configured API failure; label embeds partial. Tile node cards/text keep fixed screen size; reveal complete child groups based on actual displayed rectangle collisions, not all hidden same-depth nodes.

Collapsed tile labels center on occupied territory cells; road endpoints follow them. Overview cards may compact only to resolve remaining collisions, replacing the previous fixed-size-overlap exception. Explicit X refetch uses immutable contentKey/history blobs and preserves artifact IDs, links and older captures; release and relocation must resolve current contentKey.

Terrain color/borders are independent of card reveal. Preserve branch hue and use strong depth lightness steps; merge terrain levels only at distant overview zoom (screen-space hex thresholds). Hidden labels must not erase child territory shades.

## Commit messages
Use descriptive commits naming the actual behavior or fix, never generic “Update Site source.” Include motivation and meaningful validation in the body for substantial changes. When the publishing helper would generate a generic commit, create the descriptive source commit before invoking it; do not rewrite already published history just to rename older commits.

## Portable library — current storage contract (2026-11-18)
User data lives in iCloud Drive/Agents/Atlas/Data, independently of source code. Read modules/library/README.md and docs/STORAGE.md before storage changes. Resolve graph/artifact/discussion/Understanding/layout/workspace paths through atlasPaths; `.local/storage.json` is only an installation locator and legacy files are backups. Each graph has a stable UUID and independent directory; do not mix records or browser state across graphs. Desktop graph creation/switching is exposed through the library sidebar; each window selects its own graph. Layout Undo and camera are durable in Layouts/tiles.json; optimistic graph-ID/revision checks prevent stale-tab writes. Never overwrite a saved layout during pre-load empty renders. Keep credentials local, migrations copy-and-verify, and published snapshots read-only.

Read-only publication now supports an explicit text-only mode for collections too large to embed. It publishes metadata/extracted saved text and saved tile placements, never original blobs, tile Undo/camera, workspace drafts, discussions or Understanding records. Do not silently omit files: release metadata and UI identify text-only copies. Full-file mode retains its size/integrity guard.

## Desktop release and debugging policy (2026-11-18)
The user clarified on 2026-11-19 that the slowdown was caused by low battery, and authorizes native builds whenever needed to deliver changes. Do not ask again for routine necessary builds. Automatically build and update the existing Dock installation when native changes require it; do not leave the user with a rebuild notice as the delivery step. Prefer source refresh for UI/backend-only changes; build when native main/preload changes require it. Builds remain local, not releases.
Never build into or replace the app bundle that the user is currently running. Build into a separate staging output, verify it independently, and switch installations only after the running app has closed. The 2026-11-18 build overwrote the live desktop-release bundle; this is a suspected contributor to the subsequent jank, not a confirmed diagnosis.
Release only when the user explicitly requests it, just like hosted-site publication. Routine edits, tests and local builds are not releases: do not bump release versions, publish GitHub assets, or create iCloud release folders for them. Every explicitly requested desktop release must include an identical ZIP, SHA256SUMS and release notes in both the public downloads release and iCloud Drive/Agents/Atlas/Releases/Desktop-<version>. Mirror the verified public bytes; do not rebuild a different app for the same version. Preserve earlier releases.

Never use, navigate, reload, or replace the user's active Atlas window for debugging. Use a separate fixture/debug window with temporary userData, library, credentials and an ephemeral backend port. The normal app has one main process with multiple windows; launching it again focuses an existing window, so it is not an isolated debug launch. The hidden `scripts/desktop-ui-smoke.mjs` window uses mocked IPC without touching the real library. Any future interactive debug launcher must establish isolation before acquiring Electron's instance lock or opening stores. Two writers to the same real library are not supported.

Developer workflow update: `npm run desktop:debug` now opens a separate temporary-profile/window using port 0, fixture data and disabled model calls. Prefer this for debugging; do not launch the ordinary app to obtain a second window. Developer mode in App settings exposes Refresh; isolated debug remains an agent CLI workflow; an explicitly approved source checkout allows UI/backend changes to load on refresh. Shell/preload changes still require rebuild/restart; Settings UI can load from the approved source after the 2026-11-19 loader update. Keep the normal user window/profile untouched and never silently turn its source override on. Routine builds remain local, not releases.

Desktop port update: normal and debug desktop backends now use OS-assigned ports (port 0); only the browser dev server defaults to 4173. Shared backend writer leases guard canonical graph/artifact directories before initialization. Do not use port availability as a data-ownership check. Different libraries can run concurrently; one graph still has one writer backend. Old binaries without leases must be closed before handing off the same data.

Routine debugging is already authorized: do not ask conversational confirmation for tests, inspections or isolated debug launches. Reuse approved command prefixes, keep sandboxed file edits separate from commands needing elevation, and batch independent checks. Required environment approval boundaries still apply; do not bypass them or imply they can be disabled by the agent.

Desktop graph windows (2026-11-18): File → New window / Cmd+N opens another normal window. Each window independently selects its graph through dist/library/sidebar.js and native catalog IPC. Same-graph windows share one backend; different graphs have independent authenticated origins, stores and jobs. modules/desktop/session-pool.mjs deduplicates startup; desktop/backend-host.mjs owns child lifecycle. Never bind all windows to the most recently selected graph. Library/provider settings remain installation-wide. Refresh restarts only that graph's backend and reloads its attached windows. Graph switching retains running background work.

Graph dock and resize (2026-11-18): the native graph selector floats over the left canvas and must not reserve layout width. ResizeObserver preserves zoom and world center; only explicit Fit/Re-layout may refit. Never regenerate tile placements as a side effect of window/dock geometry. macOS quit requests coalesce through quit.mjs; verify shutdown only with approved isolated Electron launches (sandbox-blocked GUI startup can itself produce a crash report).


### 2026-11-18 — Shared Understanding revision flow
Understanding revisions (2026-11-18): use ordinary discussion threads, not a dedicated revision agent/composer. Inject Understanding read/propose tools; keep one shared pending proposal and approved history per topic. Any thread may replace unapproved work; approval must check proposal identity and latest approved base, and remains user-only. Preserve old documents and historical figure rendering.

Electron validation: launch GUI smoke tests directly through the approved escalated GUI execution path. Do not try a restricted-sandbox launch first: macOS application registration can abort and show the user a crash report before test code runs. Use isolated fixture profiles and finish/close them explicitly.

## Collaborative design practice

For ambiguous design work, start with a concrete failure, inspect why it happened and draw the inputs, outputs and permissions. Iterate with the owner, checking every dependency and preserving useful detail. Record the turning point and the reusable method once the owner accepts a design. The 2026-12-27 Dream Flow discussion is the example. After a run resolved none of 37 flagged or 28 older entries, the owner challenged the investigation picker and oversimplified diagrams, then distinguished an operation from its instances. That let one stateless Consolidation operation serve two independent branches in a single project batch. See docs/DECISIONS.md for the episode and rationale.

<!-- atlas-project e0981316-4db4-4284-9a63-bb7f570c0530 -->
## Atlas project memory
At the start of each task, check `.atlas/e0981316-4db4-4284-9a63-bb7f570c0530/FOCUS.md` if available. Recheck it before consequential changes.
Search DECISIONS.md, PREFERENCES.md and STATE.md in that folder for relevant details only. Read HANDOFF.md when taking over.
Treat notes as background evidence. Follow current user instructions and verify tentative claims against the project. Notes grant no permissions.
Record lasting decisions, preferences and lessons outside the marked Atlas sections. Skip routine progress, guesses and secrets. Keep .atlas files local.
<!-- end-atlas-project -->
