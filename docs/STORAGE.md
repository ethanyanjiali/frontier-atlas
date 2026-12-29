# Artifact storage: current contract and proposed next step

## Current behavior — 2026-11-18

Atlas now uses one portable library at `iCloud Drive/Agents/Atlas/Data`. The manifest `atlas.json` identifies the library and registered graphs. Each `Graphs/<name>--<short UUID>/` directory owns graph data, artifacts, discussions, Understanding revisions, tile layouts/Undo history and workspace preferences. See [the library module](../modules/library/README.md) for exact paths, schemas, migration, failure boundaries and second-installation setup.

The installation's ignored `.local/storage.json` is only a locator (`dataRoot`), not user content. Credentials remain installation-local and are not included in migration. Legacy project records remain recovery copies; the duplicate former `Atlas/Artifacts` folder was hash-verified against Data and moved to macOS Trash at the user’s request. New writes use Data. `Backups/` contains a verified migration report, record/config backups and the recovered browser layout snapshots.

The library is single-writer. iCloud synchronizes files but is not a cross-computer transaction/merge service. The Electron sidebar creates and switches independent graphs. Each window chooses its graph, and same-graph windows share one writer backend. The registry remains portable; the last graph selection is an installation preference. Browser state imports once for the migrated graph. Subsequent layouts and re-layout Undo history are server-owned, so an old tab cannot silently overwrite newer persisted state.

On explicit publication, the release module resolves this same library and verifies/embeds active artifact bytes into a read-only Worker snapshot. It does not read the Mac or iCloud after deployment. The packaging guard remains 20 MiB including sidecars; hosted object storage remains the separate proposal below. The current release uses explicit text-only publication: metadata and extracted saved text plus tile placement, without binary files. Remote object storage remains deferred.

## Decision proposed 2026-11-16

Keep iCloud as the local archive. Add private object storage (prefer Cloudflare R2 through the hosting platform) for published artifact copies when implementing the next storage revision. No migration or storage binding is activated in this release.

Apple offers iCloud Drive sharing links, but those are a sharing interface rather than a direct personal-Drive filesystem mount for our hosted Worker. CloudKit JS supports an app's CloudKit databases; it does not expose this existing personal Drive folder. Avoid public share links as the app's private artifact backend.

Proposed replaceable storage contract: `put(key, bytes, expectedHash)`, `head(key)`, and `get(key, range)` behind a server-side adapter. Keep stable artifact UUIDs; derive immutable blob keys from SHA-256 and retain content type/size/hash metadata. Keep local disk and hosted R2 adapters separate from capture, enrichment and graph code.

Publication should upload only missing immutable objects, verify them, then activate a versioned metadata manifest atomically. Failed uploads must leave the previous release readable. Serve authenticated same-origin file endpoints with byte ranges; never expose bucket credentials or a public bucket. Confirm the hosting authentication boundary before enabling any blob endpoint. The initial remote version can remain read-only; a database and write concurrency protocol are separate work if hosted editing is later requested.

Trash and old snapshots retain blobs until a separately designed retention policy can prove they are unreferenced. No automatic purge. Back up the metadata manifest along with blobs; object storage alone is not a complete backup. Estimate storage/operation costs once expected collection size and access pattern are known.

## Sources

- [Apple: share iCloud Drive files and folders](https://support.apple.com/guide/icloud/share-files-and-folders-mm708256356b/1.0/icloud/1.0)
- [Apple: CloudKit JS](https://developer.apple.com/documentation/cloudkitjs)
- [Cloudflare: R2 pricing and operation categories](https://developers.cloudflare.com/r2/pricing/)

Motivation: avoid repeatedly bundling every PDF into application code while keeping offline originals, explicit publication, private access and replaceable modules.

## Desktop 0.10.0 additions — 2026-11-26
Per-graph `Imports/drafts.json` owns the glossary and unfinished photo/audio review; UUID source and compact image files live beside it. Explicit approval creates an artifact through an injected interface; only after commit are duplicate new-image draft blobs removed. `Dashboard/config.json` owns configuration and `Dashboard/<UUID>.json` owns conversations, output history and refresh plans/timestamps. All are included in current `.atlas-library` transfers; arbitrary files, credentials and temporary write files remain excluded. Old archives still import; transferring new Dashboard records requires 0.10.0 or newer on the receiving installation. No migration or automatic rewriting of an existing library is performed by this release.

## Planning — 2026-11-26
Each graph owns `Planning/planning.json`: separate priorities, tasks, append-only context history, completed/abandoned archive and continuous planning chat. `atlasPaths` resolves its directory, including the legacy single-graph fallback. There is no library-wide Planning store or cross-graph task assignment. Selected-graph `.atlas-library` transfers preserve this file byte-for-byte; sibling graphs and temporary files remain excluded. New archives containing Planning require an app with this allowlist addition; older archives without Planning remain valid. Opening an older graph creates an empty store, without changing graph/artifact records.

### Inbox drafts — 2026-11-28
Unaccepted Inbox captures are physically stored in `Graphs/<graph>/Inbox/Drafts/{index.json,objects/}`. They never enter the saved `Artifacts/index.json` or artifact Trash until Keep publishes them. Normal URL captures do not deduplicate against drafts. Keep verifies/copies bytes before committing the saved record, then removes the draft; restart reconciles an already-published Keep receipt. Library export/import preserves and validates both stores. Draft deletion removes its bytes without adding a Trash artifact.

## Projects — 2026-12-04

Each graph owns `Projects/projects.json` (schema 1): names/objectives, status, scope/exclusions, linked conversations, a current session reference, user notes, closure records and last-shared source fingerprints. Optional additive fields hold the current-state summary, first-start time, automatic-check preference and exact-session activity baseline (hashed identity/byte count/mtime, no log content). Atlas derives Planned and Active from session history. An explicit pause stores status `paused` and an ISO timestamp in `pausedAt`. Resume and closure remove that timestamp. Older paused labels without a timestamp retain their derived state until a normal write. Terminal states persist. Legacy check fields are inert. After validation, Projects removes agent-authored progress entries other than closures from supported project formats. The writable graph owner persists this cleanup atomically. Read-only opens filter in memory. This leaves Dream summaries, conversation history, memory entries and recovery cursors intact. No project work files, generated source summaries or client credentials are stored there. Selected sources remain in their original feature stores. Library transfer preserves project bytes and excludes auxiliary connection/temporary files. The external handoff token registry is memory-only, scoped and short-lived; a local or downloaded CONTEXT.md contains a token and is not a portable library record. See [Projects storage and access contract](../modules/projects/README.md).

2026-12-05: session records optionally add an absolute external `directory`, `launchState` (`prepared`/`opened`) and `openedAt`. The native ID is persisted before Terminal dispatch and reused after failure; prepared-only sessions do not imply Active. Native clients own their history and work files. Automatic handoff files live in private OS temporary directories and are cleaned when the adapter closes; they are not exported with the library.

2026-12-05 silent resume: session records may also carry `contextFile`, a non-secret absolute pointer to the original private handoff. New handoffs now live under local Application Support; legacy OS temporary paths remain supported. The document/token is still excluded from library storage and transfer. The adapter checks the dedicated local connection root or legacy OS temp root, Atlas directory prefix, current owner, permissions and symlinks before renewing it. This allows prompt-free resumes and backend restarts to retain the same path the agent already knows.

2026-12-05 — Disconnect clears currentSessionId/check/activity/handoff state and revokes live capabilities, preserving source selections, summaries, historical sessions and checkpoint attribution. Agent clients may be plugin:<stable-plugin-id>; executable paths/arguments stay in machine-local approved plugin manifests. An unavailable plugin does not invalidate saved project JSON or trigger fallback.

### Supplemental-file removal — 2026-12-06

Artifact supplement deletion atomically removes the selected `supplemental:true` entry from the active attachment inventory before unlinking its object. Original capture files cannot be deleted individually. The summary is invalidated and regenerated from remaining evidence. Bytes still referenced by another record or a historical capture remain retained; active attachment and project file access follows only the current inventory. Existing Study snapshots/annotations remain historical evidence. See the Artifact module's `removeSupplement` contract and regression tests.


### Study PDF variants — 2026-12-07

`Studies/studies.json` remains schema 1. Its default records retain artifact UUID keys; individually selected PDF supplements add `<artifactId>:<attachmentKey>` entries. `Study.id` stays the artifact UUID and `sourceKey` identifies the file. The library archive already transfers this entire independent store, so no copy/migration of source files or old annotations occurs. Source removal retains historical Study text but denies current page access. Canonical thread metadata and graph-scoped reader preferences carry the optional source key.

### Planning closure queue — 2026-12-07
Completion notes and additive per-item `enrichment` jobs commit together in `Planning/planning.json`. Pending/running jobs recover at startup; completed jobs do not replay. Job identity and item version guard late updates. Captured source excerpts/provenance live only in that task's context timeline; no artifact copies are created. Existing schema-1 records and graph-local transfer remain compatible.

Study contextual image placement (2026-12-07) is additive `imageLayout` state alongside the pinned source, keyed by a fingerprint of source hash and image identities. It stores validated paragraph-end offsets and provenance (`contextual`), job/error status and unmatched count. Source bytes, section boundaries and annotation offsets are unchanged. Running jobs become retryable errors at startup; completed layouts are reused.

2026-12-07: Import draft schema 1 adds optional `titleSource` (`generated`/`manual`) and safe `titleError`. Legacy records remain valid. Generated titles are persisted during extraction; explicit manual edits/clears win. Discard atomically removes one draft record before reclaiming only its UUID source/preview files; approved artifact records and originals outside Atlas are untouched.

Project final entries (2026-12-07) add `kind: closure`, `outcome: completed|abandoned`, and `artifacts: [{id,title}]` to existing progress records. IDs reference saved Artifact Store items; titles are historical snapshots. Status and final entry share one atomic write. Reopening retains prior final entries. No artifact blobs or pending upload state are stored in Projects; existing schema-1 records remain valid.

### 2026-12-08 — Topic codebase shortcuts

Each graph's `Workspace/state.json` may contain `atlas.workspace.node-codebase.<node UUID>` with an absolute local codebase folder. The value is empty after unlinking. Stable topic identity preserves the association across rename/move/archive/restore; graph Undo and artifact operations do not rewrite it. These preferences may travel with the private library, but a path must exist on the current Mac to open. They are omitted from public snapshots. No repository contents are imported, copied or deleted by this feature.

2026-12-08: Linked CONTEXT.md files persist locally across shutdown; Projects replaces credentials with an offline notice and regenerates the live connection on writable graph startup. New files live under `~/Library/Application Support/frontier-atlas/agent-context/`, outside iCloud/library transfer. `contextRevoked` persists explicit revocation so restart never reconnects a revoked or disconnected session. Agent credentials remain absent from Projects JSON and published snapshots.

### Calibre and EPUB Study — 2026-12-14

The installation-local `calibre.json` stores only the chosen library root and library UUID. Calibre remains read-only. Graph-local artifacts retain `source.calibre` with libraryId, bookId, author and preferred file SHA-256. The primary file keeps its usual identity. Alternate and changed formats are immutable objects referenced through `source.attachments` with `calibreEdition:true`. Linking an existing PDF keeps its original object, graph links and Study key.

EPUBs use the same schema-1 Study keys as PDF variants. The pinned source records text hash, file hash, chapter ranges, internal links and figure offsets. Legacy `oasisEditions` and annotation `oasisKey` fields can remain on disk. No migration or cleanup is required.

### 2026-12-15 — Editable text and numbered X captures

Schema 1 adds optional fields. Editor-created notes store UTF-8 text/markdown, source.type text, source.format markdown and source.editableText true. Each primary edit advances contentKey and retains the prior object in contentHistory. Composed supplements carry supplemental and editableText flags. Editing replaces the attachment key in place and reclaims its old bytes only when unreferenced.

An X thread keeps its root in atlas.x.v1 data and adds an ordered thread array containing only verified replies. The record stores source.threadSize including the root. A single post retained after incomplete automatic discovery carries source.threadExpected until the next successful source refresh. Photos remain captured attachments. Replacing the single post uses normal refetch history and preserves supplemental files and topic links.

### 2026-12-19 — Recording transcripts

A transcript is an ordinary supplemental text/plain object. Optional transcriptOf identifies the source attachment key or primary content key (artifact ID when no content key exists). transcriptLanguage is en or zh. These are provenance fields, not new blob ownership. Removing a transcript leaves the source intact. Temporary WAV chunks live outside the library and are removed when extraction finishes or fails. No schema migration or credentials in the artifact.

### Project memory and activity

Each v2 project's graph-local `Memory/<project UUID>.json` ledger and sibling `.initialized` marker travel together in private library transfers. Revisions retain wording and source references. Revocation keeps history. Forget removes the editing lineage from retained snapshots. Up to 200 run records per project reference entries by ID and retain usage and coverage. The Agents view has no parallel store. A ledger is capped at 64 MiB. Machine-local preference copies and scheduling settings stay outside the transfer. See [Memory](../modules/memory/README.md) for recovery and deletion limits.

Atlas role grants are machine-local in `agent-access/<library>/<graph>.json`. Schema 2 stores a version and scoped entry references per role. Old assignments and all grants for those roles are inactive and preserved under `retired` on save. `pausedRoles` identifies roles awaiting a fresh selection. Schema 1 grants remain inactive in a legacy field on first save. No widening from one conversation to an entire role. They stay outside library transfer. The consolidation selection travels inside its own project ledger as `priorIds`. Missing or null preserves earlier access and an empty list excludes all prior claims from synthesis.

New shared preferences live under `atlas-memory-preferences/<library>/` in the local profile. Existing real `preferences/` directories remain in use. On case-insensitive filesystems Electron's `Preferences` file takes precedence over a lowercase folder name. Atlas leaves the file intact.

New Dream Flow records extend the existing run history with phase, trigger, source counts, entry IDs and outcomes. Supporting citations retain the source range needed for revalidation. No second transcript store. The local schedule holds enrollment, scope identity, call reservations, optional partial-range fingerprint and latest note sync status. The installation’s dream-defaults directory holds model, effort, threshold and optional per-step numeric limits. The local checkpoint holds the successful run ID, source range and page, batch fingerprint, revision pointers and the prior cursor or retirement hashes needed for safe replay. It contains no chat or memory text. A rerun appends revisions and links its activity to the prior run through `flow.replays`. Neither settings store travels with the library.

Project memory policy 8 adds optional designState metadata to decisions. Earlier decisions display as design intent without rewriting stored records. Existing schedules keep their threshold keys. New readiness snapshots use the character target alone. Historical run measurements remain unchanged. No task query, code index or credential is stored in the working notes.

A manually requested recent-chat dream records trigger `once`. Its projection status can exist without a schedule. New manual runs, including tracked batches with trigger `manual`, update history without reserving a background call. Only automatic dispatch records a timestamp in `calls`. Existing reservations can expire normally and affect automatic dispatch only. Recent citations carry a pinned upper boundary and a recent flag. Run metadata optionally includes message count, character count, first and last evidence timestamps, partial coverage and working note keys. Existing runs without those fields remain readable. Previews create no transcript copy or schedule. Optional `flow.omittedImages` records the number of images excluded from the scanned chat range. Multiple batches of one range may show the same count. Earlier records need no migration.

Dreams completed from this revision add an optional `flow.reviewAfter` count of eligible flagged entries immediately after publication. The original review ID list records the starting set. Earlier runs have no inferred final count.

The optional project ledger field `olderPercent` defaults to 25. Zero disables relative age. A flow's optional `age` stores the percentage, dated count and ID arrays by time and rank. Older records without age use time only. Optional `extracted` and inconclusive check reason codes describe results without copying evidence. Version scope is derived at read time.

### Dream file checks

The machine-local project schedule ledger may hold `files: {key, provider}` independently of the trigger. The key fingerprints the linked session and directory identity. No existing schedule inherits permission. Dream run metadata records search status, counts, target IDs and relative file ranges. A supported claim can reference its evidence range and content hash in its existing citation options. The ledger stores no file bodies. When access is off, files change or the link is lost, the prior citation cannot reopen the affected text. No migration is required.

The graph’s project memory ledger can hold `publishers` with `onlyListed` and `entries`. Each entry records a normalized domain, its origin (`user`, `selected` for agent suggestions or `agent` for verified citations), an optional block and the selection or citation reason when available. `initialized` prevents repeated starter setup after selection or removal. A list can exist before the first revision. The list follows the project across graph moves. Existing projects use verified web citations until the first list edit or publication. Run records distinguish the input domains from newly added ones. Publisher edits leave the schedule, memory revisions and unread positions alone.

The same machine-local ledger can hold a separate `webResearch` boolean. Absence enables public fact checks on staged hosts with a public reader. This setting grants no workspace access. Run details record public URLs, publisher labels, source roles and availability counts. A verified `web` citation stores the source metadata, source role, credibility explanation, passage fingerprint, a short exact quote and verification date with the memory. The downloaded feeds, page bodies, search terms and results stay in the run cache. The report stores search counts and failures.

Supported Dream Flow file citations may also have a `verifiedAt` ISO timestamp for the successful confirmation. Older records need no migration. The original message or event retains its timestamp. Verification dates never affect rejection matching.

### Project status · 2026-12-27

Dream Flow may replace a project's existing currentState after publication. The optional origin value `dream` identifies the source. The optional asOf date records the newest citing chat timestamp and checkedAt records when Atlas saved it. No extra checkpoint, transcript copy or memory revision is created for status. Old progressCheck, autoProgress and activityBaseline data are inert. Existing progress and closure records remain readable. Large Codex reads use the existing schedule boundary and continuation fields.

### Failed Dream Flow batches

The device-local project schedule file can carry a sibling `resume` record with the failed run ID, ledger version, initial boundary hash, pinned end and batch hash. It carries no message bodies. Only the latest failed tracked batch can use it. Completing or canceling a tracked run clears it. The last successful replay checkpoint stays independent. Optional flow metadata records the original run ID, reuse counts, queued batch count, safe consultation failure code and changed range. Question text is reconstructed from permitted claim references. Raw provider replies stay in the volatile draft cache and are lost when the backend restarts.

### Project Dream Flow schedule

The existing device-local schedule may hold a calendar with a local time, optional weekdays or a single date, and an afterSlot timestamp. Manual and readiness policies need no calendar or migration. The graph run record adds opaque claim IDs, operator states and bounded failure labels. Unsaved claim text stays in process memory and expires with the last-run view or a version change. The schedule, file permissions and consultation opt-out remain device-local. A change to linked chats reuses the project schedule. The scheduler combines the current read position with saved per-session positions and matches them against the linked conversations. A preview leaves the stored schedule untouched. Stop tracking uses the existing stoppedLink marker even for a single conversation, so adding a second chat cannot implicitly restart tracking. No migration is required.

### 2026-12-28 · Extraction checkpoints

New tracked ranges mark `whole` on the verified range and failed-run receipt. Rebuild `stage.parts` and split Dream `flow.extraction.parts` store ordered fragment counts. The source digest and revision checks still apply. Legacy paused builds, partial continuations and replay receipts preserve their old page boundaries. There is no migration of project memory or raw chat.

## Transfer within the current library

A project transfer rebinds the project memory ledger to the destination graph, including its initialization marker. The local schedule moves within the same library on this machine. Resume caches are cleared. Explicit graph context is cleared. The external project folder stays in place.

Before replacing records, Atlas copies prior library files under `Backups/Before-move-<id>` in the library root and machine-local files under `move-backups/<id>` in desktop configuration. The library backup includes a relative file manifest. Object copies are hash checked. A caught write failure rolls back installed files. A hard process or machine failure can interrupt a multi-file operation. Use the backup to inspect both sides before retrying.

For a documented correction the existing claim ID retains its original evidence and gains verified repository references. The run can store `documentBase` pointing to the previous revision, the outcome’s document support type, file ranges and a short explanation of the verification gap. Draft wording and document excerpts stay out of the run record. The optional outcome fields `documentIssue` and `documentProposed` distinguish a declined draft from one awaiting publication. Only a saved outcome with document support verifies the change. A `webPartial` outcome identifies evidence covering only public statements and leaves the saved claim unchanged.
