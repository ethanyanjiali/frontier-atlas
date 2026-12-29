# Architecture and agent entry point

Read `AGENTS.md` first. Development is local; deployment is a separate, explicitly requested step. Browser UI/backend source is buildless; native Electron changes require a staged build and restart. Run npm install for pinned PDF/transcript dependencies (Node.js 24+).

## Feature boundaries

| Module | Owns | Public contract | Documentation |
| --- | --- | --- | --- |
| Shared presentation | Semantic light/dark tokens, outline controls, appearance state | Public assets under `dist/presentation/`; injected browser/native persistence ports | [Presentation](../modules/presentation/README.md) |
| Graph | Nodes, archive lifecycle, graph camera/rendering, selected-node panel | `/api/graph`, `/api/nodes/*`, `atlas:node-selected` event | [Graph](../modules/graph/README.md) |
| Import & Review | Durable media drafts, OCR/transcription review, graph glossary | `/api/import-review/*`, injected extraction/transcription/save interfaces; `atlas:import-review-open` | [Import & Review](../modules/import-review/README.md) |
| Artifacts | Artifact values, immutable content, tags/node references, capture, store dialog | `/api/artifacts/*`, `mountArtifactStore({button, api})` | [Artifacts](../modules/artifacts/README.md) |
| Shared LLM | Local configuration, provider registry, normalized generation | `status()`, `generateText(request)` | [LLM service](../modules/llm/README.md) |
| Workspace presentation | Desktop pane expansion and compact shell navigation | `mountPanelLayout`, `data-panel` | [Workspace](../modules/workspace/README.md) |
| Discussions | Entity threads/forks, questions, drafts, context and bounded research agent | `/api/discussions/*`, `atlas:discussion-open`, `atlas:discussion-visibility` | [Discussions](../modules/discussions/README.md) |
| HTTP infrastructure | JSON parsing/errors, loopback host and origin policy, static assets, route composition | `HttpError`, `readJson`, `sendJson`, `createApplication` | `lib/http.mjs`, `lib/application.mjs`, `server.mjs` |
| Desktop updates | Public release discovery, compatible version selection, verified download | Narrow Settings IPC; no library mutation | [Updates](../modules/desktop-updates/README.md) |
| Dashboard | Tile layout, per-tile discussions and generated visuals | `/api/dashboard/*`, injected conversation/readSource, `mountDashboard` same-window host | [Dashboard](../modules/dashboard/README.md) |
| Planning | Priorities/tasks, context timeline, graph-scoped assistant and archive | `/api/planning/*`, injected source search/read, `mountPlanning` | [Planning](../modules/planning/README.md) |
| Agents | One agent per role, local grants and scoped memory views | Injected owner projections, role-specific generation wrapper and guarded actions | [Agents](../modules/agents/README.md) |
| Embeddings | Local and remote vector implementations selected by the host | `embeddingProvider(options)` returns a public ID and batch encoder, or keyword-only mode | [Embeddings](../modules/embeddings/README.md) |
| Memory | Scoped revisions, revocations, run history, local preference copies and optional dreaming | Injected evidence, optional batch encoder, restricted generation, scoped recall and idle tick | [Memory](../modules/memory/README.md) |
| Projects | Context selection, one current agent connection, project state and progress | `/api/projects/*`, scoped live context bridge, injected knowledge/session/generation interfaces | [Projects](../modules/projects/README.md) |
| Agent sessions | Exact native session start/focus/resume, bounded report and activity adapters | `agentSessions`, injected runner/client definitions; no library ownership | [Agent sessions](../modules/agent-sessions/README.md) |
| Study | Source organization, notes, excerpts and source-grounded discussions | `/api/studies/*`, injected source extraction and models, independent reading page | [Study](../modules/studies/README.md) |
| Provider plugins | Trusted API-v1 manifests, approval, role wrappers, source/launcher definitions | `inspectPlugin`, `loadPlugin`; definitions injected by composition, no feature stores | [Plugins](../modules/provider-plugins/README.md) |
| Conversation runtime | Web-enabled provider transport and tool policy | `generateText(request)`; no feature persistence | [Conversation runtime](../modules/conversation-runtime/README.md) |
| Browser capture | Extension capture/download, transport and independently versioned package | Explicit user capture through authenticated Atlas endpoints | [Browser capture](../modules/browser-capture/README.md) |
| Journals / Understanding | Personal topic entries / reviewed synthesis with revision history | Independent routes/stores; injected source/approval interfaces | [Journals](../modules/notes/README.md), [Understanding](../modules/understanding/README.md) |
| Recent work | Workspace feeds, selection and hosting existing feature panes | Injected projections and public mount/release events | [Recent work](../modules/recent-work/README.md) |
| Inbox | Folder-envelope collection, staged review, unread receipts | `/api/inbox/*`, injected artifact capture/Keep/discard, UI mount/status events | [Inbox](../modules/inbox/README.md) |
| Desktop library | Graph registry, per-graph stores, archive import/export | `atlasPaths`, catalog/transfer/update modules | [Library](../modules/library/README.md) |
| Read-only release | Explicit private snapshot capture/packaging and Web Fetch serving | `buildSnapshot`, `createSnapshotHandler`, read-only existing APIs, `/api/release` | [Release](../modules/release/README.md) |

`server.mjs` initializes the graph and dispatches to separate routers. Artifact initialization has its own failure boundary: a bad artifact index returns 503 for artifact requests and does not stop graph requests. Browser entry points are independent module scripts; an artifact script error does not stop graph initialization. Artifact CSS owns its portable `.artifact-detail` surface, including buttons, links, focus and disabled states, wherever Store or Workspace hosts it. Host dialog selectors must not be required for those styles.

Journal uses the Discussions `messageHtml` renderer and `.atlas-prose` styles for entry bodies. Journal owns its title, timestamp and reading layout in node details and Workspace.

Declared browser assets are snapshotted once per backend process, including lazy imports. A page reload stays paired with that running backend; desktop **Refresh Atlas** restarts the graph backend and loads new source. During desktop refresh, the discussion and understanding stores check active runs after queued saves and expose a separate shutdown barrier. Neither operation copies conversation bodies or revision histories. Browser development requires a server restart after source edits. Missing packaged assets fail runtime startup explicitly; feature data initialization failures still remain feature-local. Native shell/preload changes require a staged rebuild/restart.

`lib/capture-errors.mjs` is shared error infrastructure for Artifact Store and source-plugin wrappers. It maps known structured failures to safe `HttpError` messages; it owns no source retrieval or feature state. Plugins may use this infrastructure without importing artifact storage. Native/extension transports forward the safe message through the existing protocol. See [Google Docs troubleshooting](GOOGLE-DOCS-TROUBLESHOOTING.md) for diagnostic limits.

The artifact router receives `getNodes` from the composition layer to validate references. It does not import GraphStore or modify graph data. The artifact client reads the documented graph API for node choices. Graph selection emits `{id, title}` through `atlas:node-selected`; artifacts may use this to preselect a node when creating an artifact. The graph does not wait for an artifact response.

Artifacts now mount their primary intake/list in the node-details extension slot. Paste/drop requests carry the selected node ID at submission; no graph internals are imported. The shared LLM service is injected into an artifact-specific title adapter by the server. Other features can reuse the same normalized LLM service without depending on artifact code. OpenAI HTTP details live only in its provider adapter. `.env.local` holds local configuration and any API credentials, is ignored by Git, is not served, and is read at request time. The user selected native Codex/Plus for local generation; its adapter uses native ChatGPT sign-in and strips API-key environment variables. Summaries/title prompts stay in artifact enrichment, not the shared LLM module.

## Durable data

- `Graphs/<name>--<short UUID>/graph.json`: graph nodes; existing file and IDs retained.
- `Discussions/discussions.json` under the selected graph: independently persisted entity threads/questions, drafts, source context and agent run history.
- `<artifactDirectory>/index.json`: versioned flat artifact metadata dictionary.
- `<artifactDirectory>/objects/<artifact-id>`: original content bytes, independent of title, type, tags, or graph links.

`.local/` is ignored by Git and is not statically served. Back up the portable Data library while the server is stopped or after writes finish; .local is only the installation locator plus legacy backups. Run one server per data directory. Atomic renames protect committed JSON; each store serializes its own mutations. A crash between object creation and metadata commit can leave an unreferenced object; it cannot publish a partial artifact record. There is no cross-process transaction manager.

For explicitly requested publication, the release builder reads and validates a consistent saved-data snapshot and packages it into `dist/server/index.js`, ignored by Git. Private Sites hosting serves that captured data and frontend through a standalone read-only Worker. Source GitHub contains no user data or credentials. There is no hosted database or automatic sync in this revision. See the release module for data limits and publishing contracts.

## Replacement procedure

1. Read the module README and tests. Identify its routes, events, storage format, and DOM ownership.
2. Replace internals behind the existing interfaces. Keep unrelated files untouched where possible.
3. Preserve stable IDs, content bytes, provenance, and schema versions. If necessary, provide a separate backed-up migration; never reseed saved data.
4. Verify module behavior and the graph/artifact boundary. Update its README and relevant decision record.

## Verification

`npm test` protects module import boundaries, public contracts, persistence, provider substitution, failure isolation and cross-store data safety. It is offline and uses injected services/temporary data. `lib/application.mjs` accepts injected handlers/asset reading so request behavior can be tested without starting the real server. Architecture checks require explicit module ownership and READMEs; unknown features do not inherit composition privileges. Literal relative and browser-root imports, including cache suffixes, are checked. Deliberate shared-renderer exceptions remain specific public files, not permission to access foreign stores. Runtime-injected interfaces and computed imports still require contract tests/code review. Full policy and coverage map: [TESTING.md](TESTING.md).

For UX, the agent checks visual appearance when available; the user manually tests interactions and supplies feedback. Do not replace this with lengthy browser workflow automation or brittle UI snapshots. A passing unit suite does not establish UX quality.

## Key revisions

- 2026-11-15: Local-first development and disk-backed graph editing, following the user's request for faster iteration and persistence across sessions.
- 2026-11-15: Separate semantic-zoom calculation from graph UI so density rules can change independently.
- 2026-11-15: Introduce independent artifact storage/routes/UI, documented contracts, and mandatory module documentation. Motivation: replace or repair one feature without breaking others.
- 2026-11-15: Move primary artifact capture to the node panel and add save-first/background titles through a reusable, vendor-replaceable LLM module. Motivation: paste or drop a source and immediately connect it, without manual titling or filing.

- 2026-11-15: Added safe reparenting, branch drag/drop, graph-only durable undo, and independent desktop pane expansion. Motivation: the user's categories evolve and direct manipulation should be reversible without touching artifacts.
- 2026-11-15: Added structured title+summary enrichment, PDF text extraction, lightweight YouTube captions, and native Codex/Plus generation after the user explicitly selected it. Preserve saved source evidence and expose partial/unavailable coverage.

- 2026-11-15: Expanded unit/contract/architecture checks under the user’s manual-UX-feedback policy. Added conservative re-layout and synchronized hierarchy-depth visibility; Undo stays only in the graph toolbar.
- 2026-11-15: Pre-release review strengthened saved-state validation and no-op/recovery invariants. Added isolated read-only snapshot composition after the user explicitly chose it over hosted editing.

Stable navigation uses public feature events plus shared dist/page-routes.js (HTTP infrastructure) and dist/navigation.js (workspace). No feature writes history or imports another feature. Node/artifact/chat/library routes are recognized shell fallbacks; reload/popstate restore the entity view. Current question UI is paused; legacy data/APIs are preserved. Markdown/highlight and Mermaid vendors are locally generated by npm install.

Node identity: every node (including root/top-level categories) has a permanent public uuid used in URLs. Existing id/parent fields remain cross-feature references. GraphStore performs an additive backed-up migration across current/Undo snapshots; artifact and discussion files are unchanged. Workspace navigation maps UUIDs to internal owners and canonicalizes legacy URLs.

Hex-map prototype: graph-map.js is pure derived territory/visibility logic and graph-map-render.js is escaped SVG rendering. app.js composes them with existing graph interactions; legacy persisted coordinates are untouched. Artifact suggestions add an artifact-owned injected service and independent UI, using getNodes and the shared LLM contract; no graph imports or automatic metadata writes.

Local artifact directory is configurable through .local/storage.json (lib/storage-paths.mjs), currently the user-provided iCloud Atlas/Artifacts folder. Both server composition and future snapshot capture resolve it. Store relocation is artifact-owned, verified before activation, and retains the old source backup. Upload UI is a separately replaceable module; Word extraction is a bounded local adapter.

Conversation runtime is a separate module (`modules/conversation-runtime/README.md`) with dependencies only on shared LLM transport/configuration and HTTP infrastructure. Server composition injects it into discussions and continues injecting the restricted LLM client into artifact enrichment/suggestions. Native web activity crosses the boundary via the request's onActivity callback; only discussions persist it. No runtime access to feature stores is allowed by architecture tests.

Artifact conversation hosting uses the public asynchronous `atlas:artifact-chat-host` event (id plus resolve/reject callbacks). Discussions owns its renderer and moves it into the returned host; artifacts owns the host lifecycle and releases chat before replacing details. Surface-aware discussion visibility leaves node panel layout independent. The composition root injects restricted discussionTitles separately from the web-enabled conversation runtime.

Chrome capture is a standalone module in modules/browser-capture, with no graph/LLM/store imports. Its extension transfers a bounded PDF through desktop native messaging. The legacy adapter uses the exact local Atlas origin. Local HTML goes directly from the selected tab to PDF with URL-free upload metadata. Published Claude artifacts use a sanitized copy of the identified report frame and preserve the viewer URL. The existing artifact upload endpoint owns provenance validation and persistence. No new unauthenticated cross-origin endpoint or hosted ingestion is introduced. See modules/browser-capture/README.md for installation, permissions and limits.

## Understanding workspace prototype (2026-11-16)
`modules/recent-work` owns the derived desktop feed and navigation, `modules/understanding` owns independently persisted proposals/approved topic revisions, and `modules/revision-agent` owns a bounded injected read/propose agent. Composition in server.mjs supplies graph/artifact/discussion interfaces. Browser Understanding views receive safe Markdown/diagram renderers; workspace uses the discussion renderer's explicit external-host event. These modules never write other feature stores. Understanding is local-only and not currently exported in snapshots. New module ownership/import allowances are enforced in architecture.test.mjs; README entry points live alongside each module.

Workspace entity projection (2026-11-17): recent-work aggregates artifact/discussion/Understanding activity into one row per owner. Pure selection rules own allowed entity views and resume validation; feature-owned mount/release events host the same live artifact-store and node detail panes; Workspace no longer maintains simplified content/timeline renderers. Discussions exposes a manager event with an explicit mount host, so Workspace can supply a single header without reaching into chat state. Earlier descriptions of independent thread feed rows are superseded; persisted threads remain independent.

Understanding figures now support versioned HTML/CSS/SVG JSON blocks rendered in no-script sandboxed frames with restrictive CSP. The revision-agent diagram specialist validates generated markup independently; the browser never inserts it into the parent DOM. Legacy Mermaid remains supported. No new dependency or storage migration.

## Portable library (2026-11-18; supersedes old .local data locations)
`atlasPaths` resolves a versioned library manifest and graph UUID into isolated graph/artifact/discussion/Understanding/layout/workspace paths. The server and snapshot builder share this resolver. Feature stores keep their schemas and ownership; the library module owns copy/verify migration and presentation persistence only. Browser features use the shared HTTP transport in portable-state.js instead of private localStorage as canonical storage. Graph's layout-session owns re-layout history; the server validates and atomically persists it with optimistic revisions. Layout state failure must not prevent graph/artifact startup. See modules/library/README.md for current versus future multiple-graph scope.

Understanding research (2026-11-18): composition injects the web-enabled conversation runtime into revision synthesis and the restricted LLM client separately into its HTML diagram specialist. Revision proposals retain normalized web activity alongside local evidence snapshots, with inline external source links. Artifact enrichment remains restricted; no changes to approval or graph storage.

## Electron composition — 2026-11-18

`desktop/` owns native lifecycle/setup and the authenticated renderer session. `server.mjs` now exports `startAtlas(options)` without import-time startup; command-line development still works. A utility process receives machine-local configuration through IPC and injects separately selected generation/conversation registries. `modules/desktop` owns encrypted installation settings, `modules/provider-plugins` owns versioned trusted local adapter loading, and `modules/library/location.mjs` owns folder selection validation/creation. See their READMEs for failure boundaries and current prototype limits. No graph/rendering schemas changed; portable data remains independent of the installed application.

## Provider contracts and global settings — 2026-11-18

All LLM purposes are defined in `modules/llm/contracts.mjs` and typed in `contract.d.ts`. Features inject `models/status/generateText`, declare purpose/cost class, and own their request schemas and result validation. Only adapters know vendor transport/model conventions. Generation and conversation registries remain distinct, including direct Muse/Claude/Gemini and OpenRouter. A two-pass API research formatter retains observed web evidence without enabling tools in generation.

Desktop Settings has Library/LLM provider tabs, a graph gear and native menu shortcut. The schema-driven credential section uses the same descriptors for built-ins and trusted plugins. Provider settings normalize fields before persistence, omit secret fields from readable JSON, and scope credentials by provider ID. Exported developer kits include an agent-ready feature matrix, executable example and fake-transport contract tests. Desktop job checks now use public agent `isBusy()` contracts to include automatic thread titles before switching settings.

## Desktop graph catalog and sessions — 2026-11-18
Library catalog (`modules/library/catalog.mjs`) owns graph registration; native `graphs/createGraph/switchGraph` IPC supplies `dist/library/sidebar.js`. Each BrowserWindow has its own runtime association. The pure desktop SessionPool shares one utility backend per graph and deduplicates concurrent startup. Electron backend-host owns process/authentication lifecycle. Graph features keep their existing same-origin APIs, with all paths resolved from that runtime's graph ID. Settings remain global; graph selection is window-local.


### 2026-11-18 — Shared Understanding revision flow
Understanding revision composition now injects `modules/understanding/discussion-tools.mjs` into the existing discussion agent. The legacy revision agent is no longer instantiated. Understanding owns validation, persistence and human approval; Discussion owns conversation context, model selection, research and proposal requests. Shared view events route review/resume inside either node details or Workspace, without feature-private DOM or store access.

Library transfer/update (2026-11-18): transfer.mjs owns bounded archive decoding and integrity checks; update.mjs owns one-way graph replacement via staged directories and atomic registry commit. Electron composition confirms the operation, stops only affected graph runtimes, and resumes their windows. The library module does not import native lifecycle code or mutate live feature stores. Pre-update archives retain recovery data; UUIDs remain stable. Desktop restart coordination shares the quit guard and restores graph routes using one-use installation state.

### Phone Inbox (2026-11-19)
`modules/inbox/` owns graph review receipts and an installation-enabled fixed-folder collector; `dist/inbox/` owns the injected Workspace queue host. Composition injects artifact capture/Trash and read-only policy. No import into graph or artifact private state. The artifact URL API's internal optional `{intakeId}` commits an idempotency receipt with source metadata. See [Inbox](../modules/inbox/README.md).

## 0.6.0 boundary review (2026-11-20)

| Feature | Owner and interface | Regression coverage |
| --- | --- | --- |
| Source capture / Chrome | Browser-capture owns rendering and native protocol; desktop capture-actions calls fixed authenticated artifact routes. A committed artifact ID acknowledges save before window navigation. | Native protocol/read-only tests, deferred-window acknowledgement, hung-page progress tests |
| Provider readiness | Desktop main owns approved sidecars and encrypted credentials; backend requests scoped readiness over utility-process IPC only when invoking an adapter. | Deferred-provider operations, fresh credentials, failed bridge isolation, packaged backend smoke |
| Artifact enrichment | Artifact store owns durable state; bounded summary/date/suggestion services are injected. Runtime processing labels are read projections, not index fields. | Known-date preservation, parallel estimation, FIFO suggestions, retry persistence, source-version races |
| Supplemental sources | Artifact supplements module streams immutable files, appends attachment records, schedules combined evidence summary. UI uses artifact API only. | Byte preservation, limits/cleanup, refetch retention, reopen, endpoint/download and stale-summary tests |
| Inbox | Receipt store and collector own review/read/cleanup. Capture, publication, discard and processing status are injected; no direct artifact-index reads. | 36-link batch, three-worker bound, same-URL serialization, review during capture, selection/polling |
| Graph navigation/catalog | Graph selection emits public events; discussion owns closing its view. Library catalog reconciles names without changing IDs. | Click versus drag, rename/icon/Undo, UUID routes and persistence |
| Distribution | Desktop-release owns bundle validation/copy; operator script composes tests, builds, verified uploads, source tags and iCloud copies. | Relative framework links survive removal of staging; public archive/data boundary tests |

No new runtime dependency or library schema migration is needed. `server.mjs` remains composition. The artifact module still owns several concerns behind its store API; this release extracts supplemental-file handling rather than introducing another cross-feature store. Automatic generation remains restricted; discussion keeps its separate tool-capable runtime. Historical sections above describe earlier milestones, not the current limits.

### Study prototype — 2026-11-22
`modules/studies` and `dist/studies` own the standalone artifact reading workspace at `/study.html?artifact=<UUID>`. The artifact toolbar links to that URL only. Composition injects source extraction, restricted organization generation, conversation-provider access and explicit derived-artifact creation. Study owns `/api/studies/*` and `Studies/studies.json`; source stores remain untouched. Its API and schema are documented in `modules/studies/README.md` so its UI or service can be replaced independently. Study jobs participate in restart/read-only busy checks. Library transfer includes the graph's Studies file. It is not part of hosted read-only snapshots.

### 0.7.0 interface review — 2026-11-22
Study owns source-offset preserving transcript formatting and reading-level projections in `dist/studies/`; backend organization reuses the pure transcript helper within the same feature boundary. Its reader never edits artifact bytes, and transfer includes `Studies/studies.json`. Discussion and Study depend on shared `lib/conversation-images.mjs` for bounded raster normalization, not on each other's stores. Understanding's injected discussion tool resolves exact-message visual proposals and still delegates approval to Understanding.

Artifact capture owns supported chart decoding/rendering and immutable downloaded image attachments; chart workers have time/memory/input bounds and no external data loader. Browser capture remains an independently versioned module. Library deletion is a library-owned operation composed with desktop session shutdown/confirmation; it does not add deletion behavior to graph rendering. Workspace queue navigation and dismissal remain presentation/feed concerns. New public assets are explicit in `lib/assets.mjs` and exercised by source and packaged startup tests.

## Dashboard — 2026-11-22
`modules/dashboard` owns graph-scoped tile configuration, per-tile conversations and latest visuals. `dist/dashboard` owns the separate window. Composition injects the conversation client and read-only policy; no other feature stores are imported. Add creates blank tiles; Discuss directs the tile agent; title/size, arrangement/undo and deletion are independent of conversation. Two bounded background jobs run per graph. No dataset/routine controls, sample creation or ingestion scheduler remain. See [Dashboard](../modules/dashboard/README.md) for persistence, API and current transfer limitations.

### Current Study and PDF interfaces — 2026-11-23
Study's source adapter optionally exposes `pdfPages:[{page,start,end,url}]` and `images`. Artifacts owns PDF text extraction, page ranges and bounded page rendering; Study owns organization, reader placement and annotations. Neither imports the other's storage. Source-version checked page URLs are composed in server.mjs. Native Study-window reuse is desktop-owned, keyed by graph runtime and artifact ID. The current Understanding editor is shared discussion plus user-approved proposals; the earlier revision-agent descriptions above are historical, not a current separate agent.

Study PDF alternative (2026-11-23): the artifact page endpoint can provide bounded text geometry as well as original page pixels. Study's standalone `pdf-reader.js` validates pinned text equality and projects its existing source-offset annotations over pages. Both readers share the same Study annotation/thread store and discussion panel; neither modifies the saved PDF. The alternative is limited to saved primary PDFs, preserving the structured view for comparison.


### Canonical artifact conversations — 2026-11-23
Study and ordinary artifact discussion use the same DiscussionStore thread IDs, messages, run state, title and archive status. Study stores immutable source, highlight anchors, insertions and thread references only. Its injected threadStore contract imports legacy conversations idempotently by annotation ID, backs up the old Study file, then removes duplicate messages from Study persistence. Replaying migration never overwrites newer canonical replies. The normal conversation manager and Workspace read the canonical discussion catalog; opening a Study-origin conversation uses the ordinary discussion panel and does not open a Study window. Study hydrates its reading view from canonical threads, including conversations started elsewhere. Tests cover migration replay, shared edits, archive/restore, reopening and concurrent-run rejection.

Study also projects the shared thread’s model and effort. The composer reads the injected conversation catalog through `GET /api/studies/:artifactId/models` and uses the shared Discussion option renderers. Study validates optional choices on send and records them with the message in the same DiscussionStore update. Each run retains its resolved pair for queued turns.

## Native read-only iOS companion
`mobile/` is a separately built SwiftUI app, not an Electron renderer/backend variant. Its standalone Swift core reads the existing documented library schema with no shared-write interface. The only shared presentation implementation is the pure tile renderer bundled for WKWebView. Local caches/preferences belong to the app container. See [mobile contracts and limitations](../mobile/README.md). No mobile build or signing step is introduced into desktop startup or release.

2026-11-26: Artifact linked-page capture is an artifact-owned bounded service, injected into Discuss as `captureArtifact`. It discovers explicit contents URLs, captures only the requested set, archives exact source HTML and atomically publishes supplements/PDF while preserving original bytes. Discussion runtime permissions are unchanged. Dashboard now exports a presentation-only `mountDashboard` host for the desktop launcher; the existing renderer runs in a same-window iframe with authenticated-origin active/close messages. Native title mapping recognizes the embedded Dashboard. Dashboard entry checks and configuration mutations reread saved config, preserving intervals across stale caches; revision-bound edits reject conflicts.

### 0.10.0 readiness review — 2026-11-26
See [release review](REVIEW-2026-11-26.md) for the current ownership/contract map, verification and remaining limits. Dashboard may import only the public Discussion UI entry point; its state/agent/store are not dependencies. Local and public installers share the Desktop bundle-copy implementation. Import & Review drains source processing and artifact commits before shutdown releases the backend writer lease. Library transfer preserves Dashboard UUID JSON records as well as configuration; it validates JSON/checksums without importing Dashboard runtime or rewriting records.

## Planning — 2026-11-26
Planning is graph-scoped, matching Workspace. `modules/planning` owns priorities, ordered tasks, context timelines, archive and one continuous conversation at `atlasPaths(...).planning/planning.json`. Each graph backend injects its own source resolver and conversation client. Source resolution rejects other graph IDs; opaque item IDs cannot access sibling stores. Same-graph windows share state; AI and Life have independent lists, chat and agent runs. The graph read-only guard applies before Planning routes, and active planning jobs prevent enabling read-only or changing provider configuration.

`dist/planning/host.js` mounts a same-window modal surface with Back/Esc and title restoration. Composition mounts its launcher and topic shortcut through public selection events. Artifacts emit `atlas:planning-open` with a staged source pill. Neither shortcut creates a task. The native title includes the current graph. No new provider SDK, IPC credential access, automatic release or app-version increment is introduced. See the [Planning contract](../modules/planning/README.md).

Planning UI polish: metadata-only mention search is a library-owned injected projection, never a renderer-selected filesystem path. Topic/artifact pills navigate through a checked same-origin/frame host message and the public app router. Shared Discussion model-control helpers are presentation-only; Planning retains its own graph-scoped chat and provider lifecycle. Optional priority intent is persisted on submitted messages, not on staged composer pills.

Planning refinement uses pure view projections for archive paging and linked sources. Explicit item pills are validated by Planning's transaction against its own graph store and passed to its configured provider as permanent IDs; ranks are legacy data only. Study now consumes the same public safe stored-message renderer as Discussion, including source pills. No provider-specific UI branch or new cross-feature writer is introduced.

### Planning mobile projection and priority review (2026-11-26)
Native Planning is a read-only Swift projection of the graph-local schema-1 Planning store, with library/graph-scoped private caches and stale-load rejection. It has no provider execution or mutation path. iPad uses a list/detail split and iPhone pushes selected items. Deferred assistant/queue choices are recorded in [MOBILE-PLANNING-WRITES.md](MOBILE-PLANNING-WRITES.md).

Desktop `modules/planning/priority-links.mjs` uses the injected conversation provider for bounded semantic matching when a priority is created. Store transactions validate item versions before linking unlinked active tasks. Removing a priority clears active relationships atomically with history; closing it preserves review markers. No cross-feature stores are written.

Hugging Face Space capture is a bounded artifact-source adapter: resolve one observed HTTPS hf.space iframe via the existing public-network capture interface, preserving wrapper and resolved provenance. Inbox and browser automatic import reuse that backend. The extension separately owns temporary article-tab scrolling and local screenshot byte decoding; it does not duplicate backend content extraction or relax CSP. Its only added host permission is hf.space.

### Portable UI ownership (2026-11-29)

A shared feature pane owns its presentation as well as its markup and behavior. Component styles must apply from the feature root when hosted elsewhere; dialog-only ancestors must not be required for buttons, links, form controls, focus, disabled, hidden or selected states. Hosts may size and position the pane but must not override its internal control colors or shapes with broad descendant selectors. A host class must not be borrowed merely to repair another feature's styles.

The Artifact Store/Workspace review exposed this gap: both used the same live pane through the documented mount/release events, but `.artifact-dialog`-dependent CSS dropped out when the pane moved. Workspace also applied an ID-specific button color. Artifact detail now carries its control styles in either host, and Workspace excludes artifact-owned controls from that override. `desktop-artifact-host-smoke.mjs` checks computed geometry, colors, borders, selected, disabled and focus states using the real mounted component in both hosts; it runs in CI. Import-boundary tests alone cannot guard this presentation contract.

### Projects context handoff — 2026-12-04

`modules/projects` owns graph-local context scopes, status, external session references and progress, with a feature-owned same-window host under `dist/projects`. The library supplies a read-only metadata/text/file projection; no source store is copied or edited. Project summaries reuse artifact enrichment. A separate read-only localhost capability server exposes selected sources and, where enabled, project memory and linked history. The desktop session token stays private. Graph exposes generic context-pick events; Projects owns its picker and confirms branch commits. Agent Sessions supplies linked conversation reads and isolated consultations. Dream derives project updates from the authorized chat. Native sessions never become tools of the shared generation provider. See [Projects](../modules/projects/README.md). Library transfer includes Projects/projects.json, while live capabilities remain process-local and private handoff files outside the portable library carry the connection token. Shutdown marks those files offline; reopening the graph renews the same paths without injecting a new agent prompt.

Projects presentation/progress revision (2026-12-05): selection mode is a public presentation state used to hide graph/app/library controls while preserving picker pills. Status derives from session start with explicit terminal overrides. Projects owns a backend-lifetime scheduler (three-day/activity thresholds), current summaries and delta-only timelines. The agent-sessions adapter optionally returns exact-session file metadata; it does not own scheduling or read unrelated transcript content. Source changes never count as session activity.

Projects live document (2026-12-05): one pure Markdown generator serves export, the credential-free UI preview and the authenticated `/context.md` endpoint. Preview reads have no connection/persistence side effects. The library projection supplies full-content fingerprints so changes beyond bounded summary excerpts invalidate project/source revisions. The renderer uses the public safe Markdown helper and owns its switch/tab/document styles.

Projects Terminal launch (2026-12-05): the renderer invokes a versioned Projects route; Projects persists one prepared/opened session and issues the scoped handoff. The injected agent-sessions terminal adapter owns folder selection, native session creation, private local CONTEXT.md and macOS Terminal dispatch. It cannot query project stores. Interactive clients use their normal native permissions; report-only progress calls retain separate restrictions. No native tools are enabled in the shared LLM provider.

YouTube creator sections (2026-12-05): Artifacts parses saved creator-description chapters and maps caption timestamps to exact text offsets. Composition forwards optional chapter metadata through Study's readSource contract. Study validates coverage and builds its outline deterministically before considering AI organization. Existing identical snapshots can gain structure without changing source or annotation offsets; no new cross-feature store access or network fetch is introduced.

Context exclusion regression (2026-12-05): the library projection optionally supplies inactive topic identities/parents alongside active sources. Projects uses those identities only when traversing excluded branches, never when including/discovering source content. This preserves explicit exclusion rules after archival without copying archived content or making another module read graph internals. Source chapter metadata is likewise invalidated at the Artifacts extraction boundary whenever supplemental text changes its coordinate space.

Projects agent focus (2026-12-05): agent-sessions owns exact native process/TTY discovery and selecting the existing Terminal tab. Projects calls its optional `focus` interface before preparing a new process, preserves active handoff credentials and uses `refreshContext` only when the connection needs renewal. Native process metadata never enters project persistence or UI. Focus failures are not permission to spawn another interactive client. No project schema or desktop IPC change is required.

Projects refresh correction (2026-12-05): native first-start and resume are distinct operations. Only `fresh` launches send setup input; later resumes receive no positional prompt. `open` and `refreshContext` return the non-secret context-file pointer for Projects to persist, while native validation/atomic replacement remain inside agent-sessions. This additive pointer keeps the same handoff available after a silent resume and another backend restart; it contains no connection credential.

External agent registry (2026-12-05): the trusted plugin loader optionally returns a declarative native launcher. Desktop composition injects enabled definitions into agent-sessions; Projects receives only public client metadata and the existing session interface. Plugin IDs remain stable in project history. Disconnect revokes access and clears only the current pointer. Grok progress uses an exact-session export plus the configured summarizer because its headless mode would persist a turn.

### Runtime asset consistency — 2026-12-06

`lib/asset-snapshot.mjs` captures the explicitly registered public assets when the backend first starts. `server.mjs` serves this immutable in-memory reader for that module/process lifetime. Renderer reloads and lazy imports cannot observe newer source files while routes still use older imported code. Developer Refresh starts a new backend and loads the new UI/API together; browser Reload alone stays on the running revision. Snapshots include only the public asset map, never library data or credentials. Missing public assets fail startup before stores or jobs open.

2026-12-06 — Artifact chat supplemental text uses an injected `supplementArtifact(owner,input)` contract. Discussions resolves exact-copy message IDs within its own thread; Artifacts validates ownership/text and saves through the existing supplement lifecycle. Composition resolves Inbox versus saved storage and enforces read-only/promotion locks. No discussion module writes artifact files or creates a replacement note for this action.


2026-12-07 — Study receives `artifactStudySources({ready})` through composition. Artifact owns the source catalog, per-file extraction and version-bound PDF page endpoints; Study owns independent `<artifactId>:<attachmentKey>` snapshots and reader state. Canonical discussion ownership remains the artifact UUID, with optional sourceKey provenance. This is additive to the existing default aggregate snapshot and library transfer format.

Study image placement (2026-12-07): Artifacts exposes saved, hash-verified normalized image pixels through the injected Study-source adapter. Study owns bounded contextual matching via `study.images`, its derived layout state and offset-preserving inline rendering. Authoritative source offsets take precedence; contextual matches are identified as estimates. The shared artifact toolbar consumes Study's public filtered excerpt projection, with no cross-feature storage/DOM access.

Projects closure (2026-12-07): Projects selects existing Artifact Store records through its injected library catalog. Final timeline entries own only `{id,title}` references and an optional note; file bytes remain solely in Artifacts, and agent scope is unchanged. The host validates same-origin iframe navigation before dispatching `atlas:artifact-open`. No cross-feature storage writer or upload client is added.

### 2026-12-08 — Topic Codeviz shortcuts

Graph owns `graph-codebase.js/.css`, the shared pure `graph-codebase-link.js` URL contract and `modules/graph/codebase.mjs` POST dispatcher. The module consumes the public node-selection event and a composition-supplied toolbar slot; `app.js` gains no integration state. Composition injects graph and workspace-preference readers. Library persists per-UUID shortcuts through its existing workspace API; no graph/artifact schema changes or new stores are introduced. OS dispatch is narrowly fixed to Codeviz on Mac, never a generic shell runner. The published release neither exports workspace paths nor permits launch requests.

Planning ↔ Projects (2026-12-08): server composition injects the owning `Projects.planning.search/read` projection into Planning. Project discovery, saved summary/status and timeline are read-only application evidence, shared by provider tools and @ pills. No private-store imports, native session queries or capability/working-folder exposure. Timeline snapshots preserve provenance; later reads resolve current project state. Navigation uses the public `atlas:projects-open` event.

## UI refresh ownership — 2026-12-09

Features share presentation tokens and the public theme/icon entry points; they retain their DOM/layouts, event handlers, APIs and storage. The architecture check permits these public imports without permitting private cross-feature imports. Native appearance is installation-local, browser appearance uses localStorage, and standalone extension/mobile surfaces follow system appearance. Source media and saved records are never recolored or migrated. See [implementation and validation](UI-REFRESH-PLAN.md#implementation-checkpoint--2026-12-09).

2026-12-09 — Codeviz integration stays Graph-owned: preferences project a linked badge into pure graph renderers, while an injected `codebases.catalog/tool` interface exposes scoped read/ask evidence to Discussions. The external gateway adapter owns discovery, authentication, limits and polling; it cannot edit Atlas stores. No shared generation tools or cross-feature private imports are introduced. Artifact visual evidence normalization is likewise artifact-owned and never rewrites source files.

2026-12-09 — Project progress follows verified native Claude continuations through Agent Sessions, which owns bounded local history fingerprinting and native identity resolution. Projects receives only a resolved reference, activity metadata and the report; it does not inspect native logs or workspace files. Prior Atlas checkpoints are explicitly supplied to both report stages. UI activation refresh and backend scheduling remain independent.

Local application intake (2026-12-10): desktop main composes `modules/inbox/local-intake.mjs` (loopback auth/discovery), `modules/library/intake-catalog.mjs` (read-only destination discovery), and the existing graph session pool. The fixed authenticated backend route delegates to Inbox's injected draft writer; Inbox does not import ArtifactStore. Artifact routes accept an injected Codeviz launcher from composition. Artifact Markdown previews share the prebuilt safe Markdown vendor renderer with discussions/study, an explicit rendering-only dependency; no discussion state or DOM is accessed.

Codeviz capability: machine-local `codevizEnabled` defaults on. The shared HTTP adapter `lib/integration-settings.mjs` reads this nonsecret setting for capability discovery and launch/intake guards; composition injects the same reader into Graph’s agent interface. `dist/codeviz-integration.js` is the shared browser capability projection for Graph and Discussion. Disabling does not mutate library records.

### 2026-12-15 — Artifact writing and X threads

Artifact Store, timeline and supplements share one on-demand rich text editor. The artifact module owns Markdown persistence and revision checks. Projects continue to resolve current source text and attachments by artifact ID. The desktop writing fixture exercises the public artifact routes in an isolated temporary library.

The artifact capture adapter accepts an optional thread flag. The desktop autoFetchXThreads setting defaults off. Both stores receive the same lazy setting reader for authenticated X intake. When enabled, the initial capture can expand a verified numbered thread before enrichment. The X toolbar button uses the standard refetch transaction. Preview and model extraction share the same ordered thread reader.

### CLI subscription providers
Desktop composition registers the same restricted text adapters for generation and conversation. Settings queries account status without exposing raw identity data. No credentials move between providers.

Presentation owns view polling and road animation lifetimes in dist/presentation/activity.js. Desktop supplies read-only power state through preload. Features retain control of active and busy state, data and background jobs.

The server injects the GPT-Transcribe adapter into Artifact Store for audio and video. Artifact Store owns the local FFmpeg extraction, confirmation and supplement write. No capture credential is exposed to the renderer.

### Project memory and agent switching
Projects owns explicit switches, the private graph-local conversation archive, scoped reading and workspace memory. Agent Sessions owns exact native history readers and optional provider plugin migration. Ordinary refresh, progress checks and disconnect do not export history. Native IDs remain independent, with one active bridge session and a cumulative transcript for continuity. See modules/projects/README.md for storage and recovery boundaries.

Project formatVersion is distinct from both the store schema and optimistic edit version. Workspace memory and agent switching require v2. Legacy v1 projects enable memory individually. The upgrade queues analysis of available history and preserves closed status.

### Artifact short summary counts
The Maintenance tab queries the window's graph through authenticated desktop IPC. Artifacts owns eligibility and batch revisions. Projects resolves membership using the Library ID projection. Graph-wide counts skip Projects entirely. A read of saved scope can complete while agent connections are still being restored.


### Memory and dreaming · 2026-12-26

The graph backend composes Memory and Projects. Projects mediates all project identity, archive, workspace, UI and connection operations. Agent Sessions supplies bounded discovery and exact conversation reads. Memory receives scoped rows and hashes, owns a private ledger per project and returns accepted guidance to the scoped bridge. A generated proposal has no write privileges. Projects queues consolidation after a disclosed import, enablement, switch or completion. The renderer previews rebuild usage. The graph backend owns the running job and checkpoints independently of any Projects panel. A reviewed generation model comes from the provider catalog. Projects supplies a bounded re-read of the selected history so later appends wait for another run. Memory validates the provider, model, evidence and attribution before commit. Scheduled dreaming requires separate opt-in. The scheduler shares the existing idle check, runs only after startup and never launches a coding agent. The UI remains usable without a coordinator. See [plan and checkpoints](AGENT-MEMORY-PLAN.md).

### 2026-12-27 · Eligibility and recall

Memory owns review status, proposals, corrections and the selection of prior guidance. It supplies eligibility flags to Projects and Agents. The private project bridge exposes a bounded, searchable page with a revision and optional next offset. Directory grants are filtered again at dispatch. Working notes project eligible entries only during safe sync. Review never widens a grant or edits native conversations. Agent Sessions streams individual Claude Code and Codex logs with separate bounds on rows and extracted text.

### 2026-12-26 · Memory ownership

The graph server composes the modules. Projects supplies [one source per scope](../modules/projects/dream-source.mjs), including session eligibility, activity and revalidation. Memory owns scheduling policy and consolidation. It imports no Atlas feature module. It still uses local filesystem storage, common error and redaction helpers and injected generation. Agents consumes owner summaries on demand and forwards specific actions. It cannot launch sessions or manage communications. See the [standalone check](../modules/memory/portable.test.mjs).

### 2026-12-27 · Selective memory and desktop agents

Memory owns retention and the advisory review flag. Projects owns the optional workspace connection, including the static AGENTS.md pointer and bounded FOCUS.md. The project directory comes from the attached session. The connection works without a native agent launch, private access token or chat export. An existing agent must consult the files to see later changes. See the Projects and Memory module contracts for verification and failure handling.

### Dream Flow · 2026-12-27

Memory consumes an authorized source, generation and encoding capabilities and host-selected storage roots. Its [policy](../modules/memory/flow.mjs) and [scheduler](../modules/memory/flow-schedule.mjs) have no Projects dependency. The project owner supplies access, user actions and optional post-commit note sync. Per-project opt-in and limits remain local. [The design](AGENT-MEMORY-PLAN.md#dream-flow) identifies later capabilities that require separately scoped adapters.

Dream Flow has its own project tab. The Projects renderer owns dependency layout, inspection and Budget. Memory computes readiness from pending text alone. The project connection can pass a task to local recall, which ranks permitted guidance without invoking a provider. The GUI working-notes projection contains guidance and evidence dates but no connection credentials. See [decision state and task context](AGENT-MEMORY-PLAN.md#decision-state-and-task-context).

The Trigger node owns enrollment and readiness controls. Next dream displays the current unread batch and effective model. Run once sends its checked key to Memory with `unreadOnly`. If inputs change, Memory rejects the attempt before generation. Processing recent chat instead requires an explicit local read and confirmation. Only Projects resolves a pinned recent range to a linked native chat through Agent Sessions.

Project memory is a source for Consolidation. It shows eligible entries for the next batch and selected IDs during or after a run. Shared sources holds the chat, working notes and file access. Memory updates shows publication results. New evidence displays the message breakdown. The Projects renderer uses measured Memory phases and recorded counts for the last result, with no minimum phase duration. The before and after comparison covers the eligible review pool for that run.

Memory owns age ranking and check reasons. Projects edits the policy through the versioned memory interface and displays independent outcomes for corrections, flagged memories and older memories. Memory pages the permitted union across bounded calls and publishes atomically. Version-specific observations carry a verification hint in recall and managed notes. A linked repository grants Dream Flow no general filesystem access.

### 2026-12-27 · Project evidence capability

Dream Flow can request targeted file references from an optional host adapter after checking the local grant and selecting related leads. Projects owns folder validation, bounded search, redaction and reopening. Memory owns check eligibility, permissible use, generation pages and atomic revalidation. Its portable checkpoint reader uses the same host capabilities for repeat runs. It imports no project file reader. The provider receives only selected excerpts as untrusted data and has no execution tools. See [Dream Flow](AGENT-MEMORY-PLAN.md#dream-flow).

Memory derives age from evidence and successful verification dates at read time. Projects explains the existing run eligibility and next available time using the scheduler's assessment. Disabled controls have hover and keyboard help without a separate model or source request.

Dream Flow separates local preview, explicit execution and automatic dispatch. Memory reports `automaticNext` as schedule information. Only automatic dispatch checks or reserves that allowance. Memory applies the AC power check to automatic runs only, including between generation pages. Projects displays both trigger types in Budget. Local assessment works independently of power and the automatic cooldown. The open diagram checks a metadata token for tracked chat changes and skips evidence reads while that token matches.

Agent Sessions distinguishes deliberately omitted Codex images from gaps in conversation text. Projects accepts tracked ranges with complete text and passes an optional image count to Memory. Dream Flow displays that count and keeps incomplete text from advancing a tracked range. The memory engine never receives native image data.

### Project Overview and bounded dream reads · 2026-12-27

Projects replaces Timeline and Agent with Overview and stops issuing manual and automatic progress questions. The bridge rejects agent report submissions. Projects removes legacy agent entries from the progress list when opening the graph for writing. The host clock coalesces ticks for the Memory scheduler. An optional host capability requests a short status report in the existing dream call. Memory validates references to chat evidence and returns a transient value after successful publication. Projects owns the versioned currentState write, closure records, deliverables and final analysis.

Agent Sessions streams pinned Codex ranges and can supply a smaller verified endpoint at a message boundary. Projects passes it to Memory, which pins that endpoint through the last batch. Readiness counts usable characters. Project memory supplies both review filters and the direct comparison set.

### Connected Dream Flow · 2026-12-27

[Dream Flow](DREAM-FLOW-REVIEW.md) describes the project graph. Projects supplies a staged source, scoped file lookup and optional isolated consultation. Agent Sessions owns the fork. Atlas supplies encoder adapters at composition. Memory owns claim extraction, ranking, review selection, the stateless consolidation operation, publication and an independent private vector cache under the local graph schedule directory. The project overview is a projection. It never feeds a second proof into extraction. The renderer separates original notes, other files and the two directions of each store. Wide and compact layouts share a single edge list. The renderer measures each node to route curves without changing execution dependencies. Older run records remain readable. No project format change, grant expansion, automatic agent consultation or live data migration is required.

Projects requests index diagnostics through Memory’s read-only `indexStats(id)` when an index inspector opens. This keeps vector reads out of ordinary Dream Flow polling. Only aggregate counts, dimensions, size, profile labels and revision identifiers cross the boundary. Recorded search coverage is per run and remains independent of the current project configuration.

The Dream Flow project switch writes a versioned local workspace grant through `dream-consult`. Memory resolves it on each dispatch, including automatic dreams and replays. Only Projects knows the linked agent and workspace identity. Existing consolidation handles related pairs and collects findings from both checks. Proposed retirements pass through to the same guarded publication transaction.

### Project Dream ranking and evidence · 2026-12-27

Atlas injects an optional economy model selector into Memory. Only permitted project memories and extracted candidate text go to the same provider for ranking. Memory unions keyword, vector and ranker candidates independently for new claims and saved pairs. Consolidation compares related saved pairs alongside findings from Corroboration and Forgetting. Only possible conflicts need separate research and reconciliation. This path works without a related new claim. Memory validates handles and keeps publication separate. Projects owns safe workspace lookup. Agent Sessions can supply scoped search terms before lookup through an authorized disposable fork. File selection is independent per lead and identical line ranges share a single reference. Only the selected assessment page receives those excerpts. Memory reopens evidence through the host before committing. See [the Dream Flow review](DREAM-FLOW-REVIEW.md).

### Optional on-device multilingual embeddings · 2026-12-27

The desktop backend discovers a separately installed E5 runtime through Embeddings. It registers this optional project encoder alongside Apple and configured remote options. Only the host owns installation and native processes. Memory still receives plain encoder adapters, isolates index generations and can pass ordered local match handles to its economy ranker.

### Dream search and output inspection · 2026-12-27

Memory combines local and model-ranked candidates per claim, records optional match origins and shares distinct comparisons across claims. The model can add a candidate while the assessment step decides whether it warrants a change. The Projects UI maps each completed staged report onto the diagram and inspector using the saved IDs and same-run projection status. Agent hints feed workspace lookup. Search routes related saved pairs to Consolidation together with findings from Corroboration and Forgetting. The candidate union reuses the existing index.

### Dream research agent · 2026-12-27

Memory runs a project-scoped agent through the generation port and injected workspace actions. Projects owns the allowed file tree, consent and validation on reads. The LLM module registers `memory.investigate`. No Atlas runtime or project database dependency enters the research loop. The optional project-session fork remains a distinct source of leads. The agent receives only selected project context, may follow file references autonomously and returns transient findings. Independent assessment checks source handles and publishes verified changes through the existing guarded revision path. Both automatic and manual dreams use this path.

### Dream activity · 2026-12-27

Projects passes the live run ID to Memory for cancellation. Memory owns the publication boundary and abort signal. Provider adapters propagate cancellation to the transport. Completed node output is available during a run, with transient draft text and machine-local consultation hints separated from the shared ledger.

### Per-node Dream research · 2026-12-27

The project adapter shares an initial scoped file scan and optional isolated consultation. The Project agent switch reflects the current grant independently of a run’s consultation result. The initial scan and each active research branch receive the corresponding filename and symbol hints directly. Only counts are recorded per branch in the shared ledger. The memory provider may see redacted hints alongside its questions. Findings still require scoped citations. Memory runs concurrent research loops for eligible Corroboration, Forgetting and new-claim Reconciliation work. Saved-entry Reconciliation can research potential conflicts once Consolidation classifies the pairs. Each loop has a private history and independent depth. The shared assessment receives branch-attributed findings with original per-target source references. Publication and cancellation stay project-wide. Projects displays activity on each processing node.

### Dream Flow execution

Memory owns the portable dependency graph, scheduler and trigger rules. Projects consumes the grouped edges and task states and owns layout, scoped project access and the Overview and working note transaction. The execution engine validates a graph before starting sources, releases each operation when its inputs settle, and aborts sibling work on failure. A single publication joins both reconciliations. The index refresh and project projections can proceed independently after the checkpoint. See [Dream Flow](DREAM-FLOW-REVIEW.md).

### Extraction request sizing · 2026-12-28

LLM adapters may report a model’s context window in tokens. Memory owns the input estimate, batch boundaries, validation and recovery. Projects passes an optional project setting from Import or Budget and displays the policy supplied by Memory. Foreground builds checkpoint each successful part. A tracked Dream pins one range, runs extraction in parts as needed, then sends the combined output to the rest of the graph. A batch boundary never advances the unread position.

### Resuming imports with another provider · 2026-12-28

For paused foreground builds, Projects retains the original conversation cutoff and asks Memory for a new preview. Memory checks the source selection, content, revision and access independently of the chosen model. The confirmation binds the new request to the saved checkpoint. Memory reuses validated claims, sizes only the unread suffix for the new provider and publishes a single revision. Scheduled Dream recovery has its own rules.

### Artifact date research · 2026-12-28

Artifacts owns date eligibility. Library initialization resumes pending summaries and skips date discovery. The first summary of a source revision can include a date request. Explicit Estimate Date uses an independent task. Summary regeneration omits date estimation and preserves saved metadata.

## Desktop graph coordination

The desktop host discovers local recurring Dream schedules every five minutes. It starts missing graph sessions without opening windows for readiness tracking or when a calendar slot is within ten minutes or due. Each graph owns its queue and writer. Within a graph, each project owns its Dream schedule. Projects records the outgoing conversation boundary at a switch. Memory uses the same per-conversation positions for the Dream Flow preview and the scheduler, including pending messages up to that boundary. Graph shortcuts receive active IDs only. Capture selects a writable graph at the native handshake and uses its UUID for the rest of that capture.

The Settings transfer bridge coordinates Library with the Projects and Memory transfer adapters. It closes the two affected sessions, obtains both writer leases, rechecks the preview and reopens the affected windows. The separate project and content operations give users control over which context becomes available to an agent.

## Public sources in Dream review

The server injects Memory’s `publicReader` and `publicSearch` with the existing public-address-checked capture transport and text extraction. The Publishers input supplies Corroboration and Forgetting with the project’s public reader and domain preferences. Projects supplies project metadata and the scoped artifact titles and links. The tool-free agent can propose starter domains once. It can select short keywords from eligible public facts for Bing. Atlas validates terms, sends requests to a fixed endpoint and ranks the resulting titles and links. Restricted mode bypasses both proposals and search. Domain rules apply before every feed, home page, reference and identifier request. Only a successful memory publication can add a newly cited site. Memory ranks public links and feed titles locally and reads exact URLs without redirects. It can follow one level of relevant public references. The feed index only helps discovery. The agent judges the competence of each source for the specific statement and must identify its role, explain its authority and supply a matching quote. The provider receives a single fact and untrusted excerpts through a separate tool-free assessment. Only the local verifier constructs citations. Only locally checked article links can lead to another request. Neither the reviewer nor a downloaded page can authorize a memory edit.

Corroboration can verify a documented project correction after a partial assessment. The document reviewer sees only the target fact and matching document excerpts. For named corrections, Atlas can draft from the amendment notices and audit against the full cited passages. One retry can repair citations or isolate instruction sentences. The independent audit must still establish that the proposal preserves the actionable meaning, including conditions and exceptions. Dream result commits eligible corrections after conflict resolution and merges, retaining the previous revision. Public discovery can evaluate separate public sentences of a mixed fact without authorizing a change to the whole entry.

Projects accepts an explicit desktop choice on first launch for supported macOS memory projects. A prepared Codex thread points to BRIEF.md and FOCUS.md and survives app dispatch failure. The Antigravity app launcher returns `needsLink`. Only the existing desktop import preview and confirmation can attach a chat. Neither first-start path creates a Terminal bridge token.

### Graph shutdown during a settings change

Chromium can open a spare connection without sending a request. During shutdown, the graph server stops listening, closes connections still waiting for their first request and drains requests already in progress before releasing its writer lease. Settings reports when the configuration is saved, when scheduled Dreams are being updated and when the graph windows reopen. The progress channel sends only a stage name.

Agents requests saved project summaries only when opened. Its scope list uses the same early project index as the project list, so restoring agent connections and loading the artifact catalog cannot hold up that read. Actions still wait for Projects initialization.

For Antigravity desktop switches, Projects checks the selected chat’s workspace both in the picker and when starting the handoff. A conversation outside a workspace can use the current project directory after explicit confirmation. The server resolves the directory from the versioned project record. A conflicting directory blocks the switch before any memory processing.

Projects scopes the progress-report migration reminder to the conversation that received a legacy Atlas context file. A first connection records readOnlyContext even on an existing thread. Linking a different chat or sharing the same working folder does not carry the reminder forward.

The Projects workspace adapter can recognize a saved file permission from another linked conversation by reconstructing its key from the current folder identity. Memory checks the provider and keeps consultation scoped to the current chat. The scheduler advances its next scan for imminent calendar slots and quiet-period deadlines. The host clock and one-at-a-time graph execution remain unchanged.

## Desktop recovery and project scheduling

The desktop supervises graph availability independently of the renderer. Each graph retains its single writer and starts its Dream clock when the project index opens. The desktop may restart a failed service. Only Memory can reserve usage and publish a result. See [the missed schedule investigation](DREAM-RECOVERY.md) for the failure boundaries, design alternatives and verification procedure.
