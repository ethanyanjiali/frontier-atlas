# Read-only publication

## Purpose and ownership

Publish an explicitly requested major revision for private mobile/desktop viewing, without changing the local development/storage workflow. The user selected a **viewable snapshot**, not hosted editing or uploads. This is a composition module, not a second graph or artifact implementation.

- `build.mjs`: validate/capture saved state, verify original artifact hashes, collect explicitly public assets, generate an isolated Worker.
- `snapshot.mjs`: pure Web Fetch handler for the snapshot; no filesystem, network, model or mutation dependency.
- `snapshot.test.mjs`: offline release/HTTP/integrity tests using temporary data.
- `scripts/build-snapshot.mjs`: explicit build entry point; resolves the selected library only when invoked.
- `scripts/preview-snapshot.mjs`: optional loopback-only preview of an already built snapshot.
- `dist/server/index.js`: **generated private data**, ignored by Git; packaged for Sites only.
- `.openai/hosting.json`: existing Site identity and Worker hosting mode, no database/storage bindings.
- `lib/assets.mjs`: shared allowlist of public frontend assets. Local server and snapshot builder both use it.

## Contract and data

`npm run build:snapshot` reads the graph and artifact index resolved by atlasPaths directly, without starting the stores, models or recovery jobs. It validates hierarchy/metadata, excludes graph Undo history, sets `canUndo:false`, and includes the saved original artifact bytes and safe text previews. It rejects dangling artifact links, missing/changed objects, or concurrent graph/index edits. Original local files are never written.

The generated Worker embeds only allowlisted assets and this captured dataset. `GET`/`HEAD /api/graph`, `/api/artifacts`, `/api/artifacts/:id`, and saved preview/content/download endpoints retain the UI's read contract. Downloads support byte ranges. Active HTML/SVG originals download as attachments with a sandbox policy. `/api/release` reports capture time, revision and record counts. All writes return 405, including graph edits, re-layout, Undo, uploads, metadata and analysis. No source URL is refetched; no LLM runs. A missing asset/data endpoint returns 404.

The hosted HTML declares `data-read-only="true"`. Existing graph/artifact modules honor it: mutation controls are marked `data-edit-control`, hidden in the snapshot, and node dragging pans rather than reparents. Selection, details, desktop pane controls, mobile sheet, zoom, artifact browsing and downloads remain available. Local HTML has no read-only flag and retains editing/ingestion. This attribute is presentation only; the server rejects writes independently.

## Publication and failure boundaries

Build/package through the Sites workflow only on explicit publication requests. Preserve existing Site identity/audience. Package the generated Worker; never push it, `.local/`, `.env*`, credentials or an artifact archive to GitHub. GitHub stores source, tests, lockfile and documentation; the private hosted version contains the captured data. Snapshots do not update automatically after local edits. Publishing a later revision replaces the viewable snapshot.

The standalone Worker has no dependency on local Node/Codex availability. Packaging failures preserve the current hosted version and local data. To remain within Worker size/memory constraints, snapshot artifacts are capped at **20 MiB combined original and reading-PDF bytes**; larger collections need D1/R2 storage design. A snapshot is not cross-device editing, a full backup (Undo history omitted), or an offline-installable PWA. Local Codex/Plus sign-in is never exported.

## Verification and revisions

`node --test modules/release/snapshot.test.mjs` verifies actual generated Worker import, saved-node data and exact artifact bytes, no secrets/history, no local mutations, read-only HTTP enforcement, ranges, attachment policy, missing data and failed integrity checks. Architecture tests permit this composition module to consume graph/artifact validation/content contracts, while those features cannot import release code.

- 2026-11-15: User requested a code review, explicit major publication with data, and private GitHub source sync; selected a viewable snapshot. Added this separate release boundary to avoid introducing a hosted database or duplicating feature state.

Deep links (2026-11-15): builder embeds the shared page pattern; Worker serves the shell for recognized node/artifact/chat/library paths only. Node/artifact URLs restore captured data; discussion content is still local-only, so published chat URLs show that limitation. Publication remains explicitly requested; this change was tested with fixtures, not published automatically.

Artifact index/object paths now use lib/storage-paths.mjs so explicit future snapshots include the configured local store (currently the user’s iCloud Atlas folder). No publication was performed for this change.

2026-11-15: Snapshot packaging resolves optional artifact contentKey for the current immutable capture (legacy records use id). Public object lookup remains keyed by artifact ID. X API JSON previews are extracted through sourceContent like embeds. Historical captures remain local; current content is the snapshot's viewable copy.

2026-11-16: Raised the conservative local original-byte guard from 10 to 20 MiB for the four-artifact release (10.83 MiB). Deployment still validates the actual generated package; this is not a claim about the hosting platform limit. Discussion histories remain local; Read/Star metadata and timeline assets are included, while mutation controls remain hidden and every write is rejected.

Removed artifacts (deletedAt) and their source/PDF bytes are excluded from new snapshots. Local Trash remains recoverable and is never published. Existing deployments stay unchanged until an explicit new release.

### 2026-11-16 — capture and removal compatibility
Publish only active artifacts, resolving each current contentKey and optional ready PDF sidecar. Verify both size and SHA-256 before embedding. Trash bytes/history are retained locally but excluded from publication. Release tests assert trashed IDs return 404, sidecars support PDF ranges, and corrupt sidecars reject packaging. This keeps the read-only release independent of enrichment and Chrome capture. See ../../docs/STORAGE.md for the proposed next storage boundary.

### 2026-11-18 — Portable data location
The current storage contract supersedes historical `.local`/browser-only paths above: atlasPaths resolves the selected graph's files under the visible Atlas/Data/Graphs/<UUID> library. Feature schemas and IDs stay unchanged. Presentation preferences/drafts and tile Undo now persist through the library state endpoints. Credentials remain local; legacy sources remain recovery copies. See [library documentation](../../modules/library/README.md) for migration, graph isolation, failure boundaries and portable installation setup.

### 2026-11-18 — Explicit lightweight release and saved tile placements
The collection exceeded the embedded-file guard. The user selected `npm run build:snapshot -- --text-only`: validate saved sources but publish metadata and bounded text extraction only, with `filesAvailable:false`, no original/PDF objects, explicit preview notice and hidden file buttons. Extraction uses the existing artifact-owned adapter; no network/model calls. Unsupported/scanned sources report no readable text instead of inventing content. Full-file builds remain available and retain the 20 MiB guard.

Both modes include the persisted tile cache/signature via read-only `/api/presentation/tiles`, stripping camera and Undo history. Workspace preferences, drafts, discussion histories and Understanding remain local. Build refuses concurrently changed graph/index/layout. Fixture tests cover retained placements, missing binary endpoints, text preview, immutable local data and read-only browser transport.

2026-11-19: snapshot export omits artifacts with inboxState pending. Portable library archives continue preserving staged source bytes and review receipts for private transfer; public viewing does not imply Inbox acceptance.
