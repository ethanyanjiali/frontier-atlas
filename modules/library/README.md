# Portable Atlas library

Owns migration and presentation-state persistence, not feature records or their business rules. `lib/storage-paths.mjs` is the shared location resolver. Each graph is an independent workspace with its own graph, artifacts, discussions, Understanding records, layout history and UI preferences. The UUID registry in `Data/atlas.json` separates library identity from graph identity and from node UUIDs.

## Files and interfaces

- `migrate.mjs`: stopped-app copy/verify/activate migration; never deletes originals. Copies every artifact file, checks source/destination hashes and validates original/PDF metadata. Compares source hashes again before activation. Existing/partial destinations are not silently overwritten.
- `state.mjs`: atomic, serialized `PresentationStore` plus bounded layout/preference validators and HTTP routes. Disk schema `{schema:1,revision,value}`; GET/PUT `/api/presentation/tiles` and `/api/presentation/workspace` return/require graph ID and revision. A stale revision or different graph ID returns 409 without writing. Store initialization errors affect only these endpoints.
- `dist/portable-state.js`: vendor-neutral browser storage transport, revision-aware queued writes, no-op suppression and error reporting. Layout snapshots use strict whole-value saves; workspace settings use explicit-key saves rebased against the latest revision. Preference facade imports only approved legacy keys on first opening the migrated graph; another graph never imports those keys automatically. Read-only snapshots perform no private-state calls/writes; the tile client explicitly reads the published placement-only snapshot.
- `dist/graph-layout-session.js` belongs to Graph and supplies the layout value: current placements, last 20 re-layout snapshots/cameras, current camera and graph-record signature. Actual graph edits invalidate presentation history before durable graph Undo is used.

## Portable directory contract

`Data/atlas.json`: `{schema:1,libraryId,defaultGraphId,graphs:[{id,name,directory}],createdAt}`. Optional `legacyBrowserImport:true` belongs only to the graph migrated from the old installation. The directory is a validated relative path such as `Graphs/AI--11111111`; the full UUID remains the permanent identity. Renaming a graph does not require moving its folder. Legacy UUID-only directory entries remain readable.

Each `Data/Graphs/<readable-name>--<short-id>/` owns:

- `graph.json` — existing node schema, UUIDs and durable edit Undo history.
- `Artifacts/index.json`, `Artifacts/objects/` — flat artifact records, original/history bytes and PDF sidecars.
- `Discussions/discussions.json` — messages, threads and agent runs.
- `Understanding/understanding.json` — approved revisions, proposals, settings and evidence.
- `Layouts/tiles.json` — tile placements, re-layout Undo stack and camera.
- `Workspace/state.json` — recent node shortcuts, view choice, workspace selections and revision instruction drafts.

Desktop graph creation/switching is implemented by `catalog.mjs` and `dist/library/sidebar.{js,css}`. `listGraphs(location,graphId)` validates the registry and returns only IDs/names/current ID. `addGraph(location,name)` acquires a local registry lease, creates a new UUID-owned directory and empty graph, and atomically registers it last. Existing graph bytes and the default registry selection are unchanged. Interrupted creations may leave an unregistered directory; they never overwrite registered graphs. Failed registry creation is surfaced to the caller.

The native bridge (`graphs`, `createGraph`, `switchGraph`) owns installation/window selection, not the feature stores. Selection is per window; the last successful selection is remembered in machine-local settings for the next launch. Every graph gets its own artifacts, discussions, Understanding, layout and workspace state. Other windows remain on their selected graphs. Cross-graph sharing is not implied. Browser-only/snapshot pages do not show this native-only sidebar.

## Opening on another installation

Copy/materialize the complete Data folder, then set the new installation's `storage.json` to `{"dataRoot":"/absolute/path/to/Data"}`. `ATLAS_CONFIG_DIR` can point to a visible folder containing this small locator. No user content belongs in that locator or in the source repository. Sign in/configure credentials independently. Electron setup can select this folder; credentials/providers remain installation-local.

Run one writer at a time. This is a portable single-writer library, not a multi-computer merge engine or distributed database. Wait for cloud files to materialize before opening a copied library. Missing configured graph data fails rather than silently replacing it with seeds. Credentials and native model sessions are not copied. Temporary process/PDF work files remain disposable local runtime data.

## Recovery and limitations

The migration leaves legacy sources intact and writes its report/config/record backups under sibling `Backups/migration-<timestamp>/`. A failed migration does not switch the locator. It leaves partial destination files for inspection; do not blindly rerun into that destination. Layout backup and migration data are not published or pushed to GitHub.

Presentation saves are queued to the server; a successful server response means the atomic file replacement completed, not that iCloud finished uploading. A 409 asks the stale tab to reload and preserves its current in-memory view. Reload only after saving any unsaved text elsewhere. Debounced camera saves are 150 ms; abrupt process/browser termination before a pending write completes can lose that last gesture.

## Verification and revision history

`node --test modules/library/*.test.mjs graph-layout-session.test.mjs architecture.test.mjs` covers verified migration, source preservation, hash-corruption rejection, config portability, graph isolation/path rejection, atomic restart persistence, stale-tab rejection, allowed preference keys, persisted layout Undo/camera and architectural imports. Tests use temporary fixtures and no personal data/network/models.

2026-11-18: Replace fragmented project/browser storage with one user-visible iCloud library. Motivation: prevent layout loss on refresh, keep recovery/Undo durable, and allow a future standalone app or second computer to open the same data independently of installation paths. Multiple graphs are modeled now to avoid a second namespace migration later.

## Desktop folder adapter — 2026-11-18

`location.mjs` adds `inspectLibrary({type:'folder',path})` and `createLibrary(parent,name)`. It uses the existing manifest resolver/graph validator, not a cloud vendor SDK. Electron setup can now choose/create a library; graph switching within one library is provided by the native sidebar. This supersedes the source-only installation limitation above. Local, materialized iCloud Drive and Google Drive folders share the same contract; concurrent multi-device merging is still out of scope. New-library creation is exclusive and writes its manifest last. The original library is never reseeded or moved.

### Local writer coordination — 2026-11-18
`writer-lock.mjs` acquires process-shared leases for canonical graph and artifact directories before any store initializes or recovers jobs. Lock directories are under the OS temporary directory, scoped to the local user and hashed canonical path; they never enter the synced library. Uses proper-lockfile's atomic directory acquisition, heartbeat, stale-owner recovery and process-exit cleanup. Different graph libraries can run concurrently on unrelated ports; symlink aliases and shared legacy artifact paths cannot bypass the lock. Startup failures and graceful close release acquired locks. A duplicate writer reports `ATLAS_LIBRARY_IN_USE` rather than a misleading port error. This coordinates cooperating updated processes on one machine, not separate computers or old binaries; retire legacy writers before handing off a live library. Do not delete live lease directories manually.

2026-11-18 — Graph catalog and independent windows: existing UUID storage namespaces now have a floating graph dock and New graph popover. Register last to preserve existing data on failure; never initialize a new graph from AI seeds. Registry lease is distinct from graph writer leases, allowing a graph to be created while another graph is running. Catalog tests verify ID/store isolation, source preservation, invalid names and duplicate-name independence.

2026-11-18 — Dock visual alignment: use the graph's public allowlisted line-icon catalog (plus a local golf symbol), the existing 48×46 flat toolbar treatment, separators and a restrained active marker. Removed gradients, blur, raised shadows, initials and magnifying hover. Native tooltips identify graphs. Dock remains an overlay and does not change canvas dimensions or saved placements.

2026-11-18: Tile camera accepts optional finite `rotation` in [0,360), including history cameras. Older cameras omit it and render at zero degrees. Orientation is graph-owned presentation state, never graph-record or library-wide state.

2026-11-18 — Hide the graph dock while Workspace is open so it cannot cover the recent-work queue. The sidebar consumes public workspace-open/close events and checks the initial /workspace route; returning to the visualizer restores it. Opening Workspace also dismisses the New graph popover.

2026-11-18: Workspace preferences allow `atlas:graph-read-only` for the graph editing lock. It is graph-scoped, portable and defaults to editable when absent; no graph-data migration is needed.

2026-11-18 — read-only.mjs is an injected request guard over the graph's saved preference. It rejects non-read content requests with 423, allows presentation persistence/unlock, and resolves existing discussion opens without mutation. Server composition places it before every feature route, including extension capture. Enabling the lock checks active content work; previously running jobs are not silently cancelled. Tests verify all content route families and read-only discussion access.

## Single-file transfer — 2026-11-18
`transfer.mjs` owns versioned `.atlas-library` export/import, independently of desktop dialogs and feature store mutation. Settings → Library offers graph checkboxes and Export selected graphs; first-run setup also offers Import library. Export uses the currently saved library, not an unsaved folder selection. Credentials, installation settings, plugins, process locks and arbitrary extra files are excluded. Saved source bytes (including PDF sidecars and historical object versions), graph UUIDs, discussions, Understanding history/proposals, layouts/Undo and Workspace state are preserved.

Format v1 is gzip over a big-endian 4-byte JSON-header length, the UTF-8 header, then concatenated file bytes. Header fields: format=atlas-library, version=1, createdAt, manifest, files[{path,size,sha256}]. Paths are normalized to Graphs/<full UUID>/ with allowlisted feature files. Export hashes source files, streams them with verification, and rechecks the registry and inventory before publishing an atomic completed archive. Concurrent changes abort rather than produce an inconsistent snapshot. Export checks current/PDF/history object references; source files and credentials are never modified. This is a portable archive, not an encrypted backup or cross-device merge protocol.

Import previews graph names, asks for a parent folder, then creates a new uniquely named library. It streams into a private staging folder, validates path/size/format constraints, every SHA-256, graph schemas and artifact references, and publishes the library only after success. Errors remove staging without touching other libraries. Repeated imports make separate folders, retaining graph/node IDs but assigning a new library ID. Settings must be saved to switch to the restored library. Missing credentials/providers are configured on the receiving installation.

Limits: 20 GiB uncompressed total, 100,000 files, 16 MiB header, 128 MiB per metadata JSON file. Symlinks, duplicate paths, traversal, truncated/trailing bytes and unsupported versions are rejected. Fully materialize cloud files first. Unknown feature files are not exported; future data features must extend the format allowlist/version deliberately.

Tests verify multi-graph/subset round trips, exact saved bytes and presentation state, exclusions, repeated import isolation, corruption/truncation/path rejection and symlink refusal. Isolated native smoke tests exercise the preload/IPC and graph picker using fixture data and controlled dialogs. Native bridge/Settings changes require a rebuilt app and restart; source-only Refresh cannot add IPC methods.

## Repeated one-way graph updates — 2026-11-18
Import now offers Update current library alongside Restore as new library. `update.mjs` owns preview and atomic registry replacement; desktop composition owns stopping/reopening affected backends/windows. `planGraphImport` matches permanent graph UUIDs, never names. Matching IDs are updated (including all feature stores and layout); new IDs are added; unmentioned graphs/default selection remain unchanged. This is replacement, not bidirectional merge. Native confirmation names the affected graphs and explains local edits will be replaced.

`updateLibrary` first fully validates the incoming archive in a temporary directory. It acquires registry and affected graph writer leases, then exports the previous matching graphs to a verified `Backups/Before-update-*.atlas-library` archive. Each incoming graph moves into a new unique registered directory. One atomic atlas.json replacement makes all selected versions current together. Before that commit, failures leave the original registry/current files intact. After commit, old directories are retired; an unsuccessful cleanup leaves unregistered old data rather than rolling back a successful import. Backups are retained and can themselves be imported to restore a previous version. They are not silently pruned.

The confirmation binds the archive header fingerprint, which covers every file checksum; changing the archive after approval rejects the update. Corrupt archives, held writer leases and insufficient write permissions fail safely. No graph/node UUID migration or credential import occurs. Existing schema paths are resolved through atlasPaths, so presentation and artifact code do not know about directory replacement.

Tests cover repeated updates, graph rename/UUID matching, independent same-name graphs, backup restoration, unrelated graph preservation, corrupt archives, confirmation fingerprint mismatch and active-writer rejection. The isolated Electron smoke checks the actual update IPC with a running graph backend and an unaffected sibling window. Whole-graph delete is still not implemented; it is unnecessary for updates.

### 2026-11-19 — Portable Inbox review
Selected-graph exports include `Inbox/state.json`. Library-level intake folders and installation enablement/path configuration remain excluded. Imported review survives, while a different installation must explicitly enable its collector.

### 2026-11-20 — Graph rename consistency
The central world node title is now canonical for graph display names. Catalog reads reconcile valid saved root names into atlas.json under the registry lease, repairing older stale “My knowledge” labels. UUIDs, directories, default graph selection and graph content remain unchanged. Invalid/unavailable sibling graphs retain their registered label. Add-graph avoids nested registry acquisition. Sidebar listens for the graph mutation event to recompute its name-derived icon immediately; Undo reconciles the restored title too.

### 2026-11-22 — Delete graph from root controls
The central/root detail pane exposes Rename, Add top-level node and a native Delete graph control; ordinary topics keep their content tabs. `atlasDesktop.deleteGraph()` identifies the calling window's graph rather than accepting a renderer-supplied path. A native warning names the graph, lists deleted data, defaults to Cancel and requires explicit Delete. Active work and read-only graphs block deletion. All windows attached to the graph leave its backend before it stops; surviving windows open another graph. Deleting the last graph creates an empty New graph after confirmation.

`delete.mjs` owns the stopped-library transaction: validate the registry, refuse aliased graph roots, acquire registry and graph writer leases, atomically remove the registry entry/update the default, then remove the entire graph directory and library-owned intake folders for its ID. Failed file cleanup is reported with paths, never presented as fully deleted. Custom external intake folders and existing exported backups are not removed. This is permanent deletion, not node archive or graph Undo. Native preload/main changes require a staged local build. Tests cover file removal, surviving graph bytes, default selection, last-graph guard, active writer exclusion and alias refusal.

2026-11-22: Graph library transfers also preserve `Studies/studies.json` (owned by the Study module), including pinned extracted-source snapshots, annotations and contextual conversations. Import verifies JSON and retains the file with the graph; Study handles its own schema. No installation credentials or model provider state are included.

### 2026-11-22 — Dashboard transfer boundary
Before 0.10.0, single-file exports preserved `Dashboard/config.json` (dashboard names, tile title/size/order and layout undo). UUID-named tile conversation/result files are excluded: this was a transfer limitation, not an intentional knowledge-retention policy. Whole-folder copies retain these files. 0.10.0 supersedes this limitation below.

2026-11-24: Selected-graph archives also include `Imports/drafts.json` (graph glossary and unfinished review drafts) and UUID original/normalized image blobs under `Imports/`. The strict archive path allowlist excludes temporary files. A round-trip fixture verifies glossary and source preservation. Audio API credentials remain installation-local.

Import review archives include temporary source blobs and compact `.jpg` previews alongside legacy `.png` previews; approved new image imports keep their imagery in the artifact PDF instead of duplicate draft blobs.

2026-11-26 — Library transfer now includes Dashboard UUID-named JSON files (tile conversations, rendered history, fetch plans and freshness metadata). Bytes and checksums round-trip unchanged alongside configuration; arbitrary names, temporary files and secrets remain excluded. Dashboard owns record semantics; transfer validates JSON and integrity without loading its service. Older archives missing these files remain readable, but cannot reconstruct previously omitted content. New archives with these files require 0.10.0 or later; earlier strict allowlists reject them. Use the current app on both sides of a transfer.

### 2026-11-26 — Per-graph Planning
`atlasPaths` exposes `planning`, the selected graph's `Planning` directory. Graph transfers preserve `Planning/planning.json`, including task/priority timelines, archived items and chat. The source adapter `planning-context.mjs` is a read-only projection injected by composition: it validates the current graph ID before reading topic/artifact snapshots and cannot traverse sibling graph stores. Planning owns its schema/transactions; library transfer owns bounded path/JSON/checksum validation. No existing artifact or graph records are mutated.

Planning mention discovery uses the injected `planningSources({paths})` metadata-only adapter. It searches active topics and accepted artifacts from those fixed current-graph paths, excluding deleted/pending Inbox records, returning at most 30 matches. An unavailable artifact index leaves topic search usable; it never falls back to another graph or downloads content.

2026-11-29: Presentation preferences accept `atlas:graph-detail`, the bounded graph label-density setting. This is graph-local presentation state, not graph content.

2026-12-04: `planningSources({paths})(query, {type?,sort?})` is the read-only metadata projection shared by Planning mentions and assistant search. Optional type filters topics/artifacts; recent sorts artifacts by `createdAt`, while relevance preserves title-prefix ordering. Whitespace-separated terms match title plus bounded summary. Results are limited to 30 and expose no original blobs, credentials or other graph records. The existing one-string call remains supported. `planningContext` continues to read selected source content separately.

### Projects projection and transfer — 2026-12-04

`project-context.mjs` accepts injected graph, artifact and approved Understanding read APIs and returns canonical topic IDs, existing artifact summaries, coverage/dates, topic paths and file inventories. Its text/file readers never mutate source stores or fetch originals online. Projects performs live scope checks before invoking these readers. Pending/discarded Inbox records and Trash are excluded. `atlasPaths.projects` resolves `Projects/` in the selected graph; transfer preserves only `Projects/projects.json`, not temporary files or connection credentials. See the [Projects contract](../projects/README.md).

The library rail respects the public `data-graph-picking` presentation flag and hides during graph-only Projects branch selection; graph choice and library data remain unchanged.

Projects revision detection (2026-12-05): catalog and text responses expose `contentRevision`, derived from full node description/content plus approved Understanding, or full artifact summary/source/blob/attachment metadata. This catches edits beyond the shortened summary index without re-extracting every artifact. Saved immutable file hashes identify blob changes; out-of-band corruption of blob files is not a supported edit path. Graph coordinates are excluded. No generated summaries or source records are changed.

Projects sync audit (2026-12-05): `project-sync.test.mjs` composes real temporary GraphStore/ArtifactStore instances with the library projection and Projects. In-memory HTTP requests exercise the authenticated agent bridge and streaming endpoints without opening network listeners. Tests follow saved additions, link removal, Trash/restore/purge, branch/subtopic moves, rename/archive/Undo, explicit selections/exclusions, summaries/attachments, Inbox promotion, graph isolation, pagination and disk reopen. Original store bytes are checked where graph-only operations must not rewrite artifacts/projects. The catalog supplies optional `inactiveNodes: [{id,parentId}]` exclusively for exclusion resolution, so archiving an excluded branch cannot reveal an explicitly selected or multiply linked artifact; archived titles/content remain absent from source discovery.

## Dotted workspace preferences — 2026-12-08

Workspace preference names may contain nonempty dot-separated segments after `atlas.workspace.`, with the existing 200-character suffix limit and string-value bounds. This fixes per-project agent choices (`project-agent.<UUID>`) being rejected as invalid workspace preferences. No storage migration or graph data changes are needed. Arbitrary namespaces, path separators, empty segments and oversized keys remain invalid. Tests cover client saves through real validation, disk reopen, multiple project choices, invalid keys, and a production-route Projects renderer probe.

### Topic codebase navigation — 2026-12-08

Graph owns the Codeviz shortcut UI/validation and stores `atlas.workspace.node-codebase.<UUID>` in the existing workspace preferences. It is a local folder-path string (empty means removed), not graph content or an artifact. The existing graph ID/revision and value limits apply. Published snapshots omit it along with all workspace preferences. `read-only.mjs` permits only `POST /api/nodes/:id/codebase/open` as navigation to an already-saved shortcut; Graph validates the node/source and performs no data writes. Other content writers remain blocked.

### UI refresh — 2026-12-09

The graph selector remains a floating compact control and now uses shared presentation shades. Graph identity, library selection, transfer and per-window isolation are unchanged. See [shared presentation](../presentation/README.md) for tokens and appearance ownership.

The catalog is collapsed into one button below the right-edge navigation rail. Search keeps the top row; opening the chooser never resizes the graph canvas.

## Collapsed graph chooser — 2026-12-09

The native catalog mounts into the public `#graph-catalog-slot` below the right-side shell rail. One current-graph icon opens a labeled graph list and Create action. Escape first cancels the create form, then closes the chooser and returns focus; it must not dismiss the underlying node pane. Outside clicks close the chooser. Switching/creating still uses native `graphs`, `switchGraph`, and `createGraph`; storage and window isolation are unchanged.


## Concurrent workspace preferences — 2026-12-09

Graph windows and embedded Projects/Planning views load preferences independently. Saving a whole stale map caused one view to block permanently after another view changed an unrelated key, leaving a stale-tab warning visible during node navigation. The preference facade now calls `createStateClient.saveKeys(changes)`. It reads current workspace state, overlays only explicitly changed keys, and submits the existing graph-ID/revision-checked PUT. A racing revision is retried up to four attempts; business-rule conflicts without a revision change are reported immediately. Failed writes do not permanently disable later preference saves. Same-key changes follow explicit save order; unrelated saved keys are preserved. Existing validation and atomic storage are unchanged.

This policy applies only to flat workspace preferences, including recent-node shortcuts and legacy preference import. Layout snapshots, camera/Undo history and graph mutations retain strict conflict rejection. Cross-graph reads and read-only snapshots cannot write. Tests use two independent clients and a real temporary PresentationStore to exercise stale caches, concurrent/queued changes, business-rule errors, later recovery and graph identity isolation.

Local intake catalog (2026-12-10): `intake-catalog.mjs` reads graph names and persisted read-only policy without starting graph backends or synchronizing registry labels. The last opened writable graph is preferred; otherwise use the first writable graph, or null. Malformed/unreadable policy fails closed for that graph. The receiving backend rechecks policy before writing. Catalog tests verify destination selection and unchanged registry bytes.

### Reader and intake fixes — 2026-12-10

Planning source projection resolves canonical or legacy .pdf object filenames, lists associated files, and supports fileKey, offset/limit and pageStart for originals and supplements. Responses supply continuation and explicit partial-coverage notices rather than silently clipping at 24k characters. It remains read-only and graph-scoped.

Planning artifact reads expose sourceCoverage, pagesRead and totalPages separately from text continuation limits when available. Existing library files need no migration.

### Writing drafts
`writing-drafts.mjs` and `dist/writing-drafts.js` share the graph-scoped recovery API for Journal, Markdown artifacts and text supplements. GET/PUT `/api/writing-drafts/:key` uses graph ID and optimistic revision checks. Each key has a private atomic `Workspace/Writing/<hashed-key>.json` record. Clearing writes a null value with a new revision to reject stale updates. Drafts are working copies in the selected graph directory and are excluded from graph transfer archives, public snapshots, AI enrichment and project context. First input saves immediately, then 900 ms after a pause or within four seconds of continuous edits. Blur, hide and editor exit flush pending changes. Check with `node --test modules/library/writing-drafts.test.mjs` and the notes, writing and capture desktop probes.

Private library transfer includes versioned Projects/conversation-<project UUID>-<revision UUID>.json transcript archives. Treat these backups as sensitive. Working-folder files and live connection files remain external. Project metadata also passes through explicit authoredByUser for ranking within selected scope.

The project catalog passes derived agent excerpts separately from source records. Projects filters the map by resolved scope before rendering a handoff. Cache changes alone do not invalidate source revisions.

The project catalog prefers generated shortSummary over fallback excerpts. Both forms stay outside the revision fingerprint and the detailed source page.

Startup and settings use registeredGraphs for registry labels and IDs without reading sibling graph contents. listGraphs reconciles labels for the sidebar. Project knowledge exposes scopeCatalog(items) for maintenance using only live hierarchy, aliases and candidate artifact links, avoiding file inspection and Understanding reads. See catalog.test.mjs and project-sync.test.mjs.

### 2026-12-26 — Private project memory transfer

Private library transfer includes graph-local `Memory/<UUID>.json` and the matching initialization marker to preserve review, recovery and history across moves. These records can contain sensitive text, including unfinished proposals. Temporary files, machine-local dreaming opt-ins and shared preference directories stay outside the archive. No public snapshot interface is added. See transfer.test.mjs for a private round trip and [Memory](../memory/README.md) for schema ownership.

## 2026-12-28 · Transfers and graph activity

`graph-move.mjs` exposes list, preview and apply to the desktop host. It receives project and memory transfer adapters. A preview key covers the source selection and destination revisions. Apply rechecks the plan under ordered writer locks. Project moves clear context. Topic and artifact transfers keep originals by default, preserve links inside the selection, and reject conflicting IDs. The optional archive step protects project references. `move-files.mjs` owns file preparation, backups, verified object copying and rollback. See `graph-move.test.mjs` for both transfers and injected write failures.

`dist/library/sidebar.js` groups sibling shortcuts and the active graph in one control and polls graphActivity for active graph IDs while visible. Project source catalogs and reads include authorship and read flags. A missing read mark makes no assertion about offline reading.
