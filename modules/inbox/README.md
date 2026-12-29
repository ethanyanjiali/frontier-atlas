# iCloud link Inbox

Owns intake envelopes, graph-owned review receipts, polling, and the Workspace Inbox UI. Does not implement source fetching, LLM prompts, artifact storage or graph editing. `server.mjs` injects artifact URL capture/Trash and graph read-only policy.

## Contract
`inboxService` takes a store, installation config file, default intake folder, `ingest({intakeId,url,sharedAt})`, `removeArtifact(id)`, `keepArtifact(id)`, `migratePending(receipts)`, `isReadOnly()`, and injectable clock/remover. Public methods: init, status, configure, scan, action, busy, close. Routes: GET `/api/inbox`, PUT `/api/inbox/config`, POST `/api/inbox/check`, POST `/api/inbox/:id/accept|discard|retry|read`. Existing authenticated loopback/origin policy applies.

Browser mount event `atlas:inbox-mount {host,onOpenArtifact}` uses document dispatch; null host releases view polling. `atlas:inbox-refresh` refreshes status. Workspace retains its existing right pane and mounts saved artifacts using its own public navigation. UI polls status only while open; server collection is independent.

## Storage and lifecycle
- Transport: `<library>/Inbox/<name-slug>--<first-eight-UUID-characters>/` (legacy UUID-only folders also scanned). Only direct, nonhidden `*.atlas.txt` and `*.atlas.json` files, no symlinks/recursion. Text is one http(s) URL. JSON is `{version:1,id:<UUID>,url,sharedAt?:<ISO>}`. Max16KB, URL max8192 characters; no credential URLs. Files newer than two seconds wait for a later scan.
- Durable graph review: `Graphs/<graph>/Inbox/state.json`, schema1 `{items:{<sha256 filename+digest>:receipt}}`. Receipt states pending/error/review/accepted/discarded. Includes artifactId after successful save, retry/backoff and original transport fingerprint. Terminal receipts remain for crash/delivery dedup; they are not shown in review.
- Installation config: `<configDirectory>/inbox-<libraryId>-<graphId>.json`, automatic in desktop/server composition; generic service consumers opt in. Enablement and absolute paths are not exported; receipts are included in library export/import.
- Scan on Inbox entry/refresh/backend startup and every five minutes, up to three independent captures concurrently, draining the discovered batch. Exponential failure backoff capped at one hour; manual retry/check bypasses backoff. Disabled and read-only graphs never ingest. There is no wake daemon: Atlas must be running and this graph opened once in that session. Only enable collection on one computer for a given intake folder.
- Source bytes + artifact metadata are committed before the receipt, and receipt before removal of the exact unchanged transport file. Failed captures retain their link. Artifact source intake IDs close the crash gap between artifact commit and Inbox receipt. A replay of a trashed artifact stays discarded. Cleanup failure is retryable without recapture. Oversized files require manual removal; changed files are never deleted under an older receipt.
- Keep publishes staged content, then clears review. Discard clears review and trashes only still-pending content; a published deduplicated artifact is never removed. UI explicitly confirms this. UI errors do not stop collection. Store/config corruption disables this module without blocking graph startup.

## iPhone setup
See [one-time Shortcut setup](../../docs/PHONE-INBOX-PLAN.md). This release supplies an in-app guide, not an installed/signed Shortcut. No native app or recurring folder picker is needed on iPhone. Phone end-to-end testing remains user-assisted.

## Tests and key revision
2026-11-19: implement fixed-folder links rather than email/native iOS. Reuse existing X/API/capture/enrichment; keep credentials on desktop. Tests cover durable review and cleanup, failure retention/backoff, restart/Trash capture idempotency, read-only, disabled intake, partial writes, symlinks, replaced files, batch bounds and coalescing. All tests use temporary data and injected capture; no real network or personal library mutations.

2026-11-19: complete iPhone Shortcut instructions are also available in Settings → Library → Share from iPhone, with per-graph paths. The Markdown guide is maintenance/reference material, not a required user step. Settings does not own or mutate intake state.

### 2026-11-19 — Readable intake folders
New default is `Inbox/<name-slug>--<first-eight-UUID-characters>`, e.g. `AI--11111111`, shared by backend and Settings through folder-name.mjs. Existing UUID-only default configurations migrate to the readable default on backend startup. The collector continues checking the old UUID folder, so already-installed Shortcuts need not change immediately. Receipts record which destination supplied the file, so cleanup targets the correct folder; no symlink/cloud alias is required. Custom configured folders stay pinned. Tests cover migration/restart and new plus legacy deliveries. Existing folders are not deleted or renamed behind the phone's back.

### 2026-11-19 — Automatic collection and quiet review UI
Supersedes the enable-first UI: composition opts into `automatic:true`, which starts collection on graph backend startup even with old disabled configuration. Other service consumers retain opt-in behavior unless they supply that flag. Read-only checks still apply. Workspace Inbox displays review cards/errors only, with no enable button, setup instructions, duplicated refresh button or empty-queue boilerplate. Opening the queue and its existing header refresh trigger a check; status polling remains read-only. Setup instructions live in Settings. The canonical folder remains Atlas/Data/Inbox/<readable graph name>; the user moved the initial shared file there, so no alternate parent-folder migration was introduced.

### 2026-11-19 — Check on entry and background notifications
Each new Inbox mount triggers POST /api/inbox/check, including returning after another queue or leaving Workspace. Repeated feed renders of the same host do not trigger capture; explicitly clicking the already-selected Inbox tab checks again. Server scan coalescing prevents overlapping scan loops. While the Inbox pane is closed, a 30-second GET status poll emits `atlas:inbox-status {count}` for review/error items (not pending or terminal receipts). It never invokes capture or increases the five-minute background ingestion frequency. Open-pane five-second polling and review actions emit the same event. `atlas:inbox-status-request` replays the latest count for late-mounting consumers. Transient status failures preserve the previous notification.

### 2026-11-19 — Unread is independent from processing
Receipts now optionally store `readAt`. Opening a saved Inbox artifact calls POST `/api/inbox/:id/read` before navigation; repeated reads preserve the first timestamp. Read receipts remain in review until accepted or discarded and survive restarts/exports. Legacy receipts without readAt are unread. Notification counts include only unread review/error receipts; merely entering Inbox does not mark everything read. This is Inbox attention state, independent of the artifact store's read flag. Manual Discard remains available on read/unread review and failed items; the trash icon and confirmation explicitly describe moving a saved artifact to recoverable Trash. Tests cover read persistence, repeat reads, and subsequent discard.

### 2026-11-19 — Keep publishes staged artifacts
Supersedes earlier immediate publication. Capture requests staging through the injected artifact URL API; Keep invokes `keepArtifact(id)` before marking the receipt accepted. The injected discard operation acts only on still-pending artifacts, so an existing published duplicate is safe. `migratePending(receipts)` reconciles eligible legacy captures on startup when the graph is writable. Reading does not publish, and previews use saved bytes. Artifact storage owns staging state; Inbox owns review/unread state. A publish failure leaves the review item available, and repeat publication is idempotent.


### 2026-11-20 — Date preservation and Inbox throughput
Supersedes the five-item serial batch: each scan drains discovered links with three capture workers. Same-URL imports are serialized to retain deduplication, while independent sources proceed concurrently. Scan coalescing, durable receipts, failure backoff, exact-file cleanup and read-only guards remain. Read/Keep/Discard for completed items no longer wait for unrelated captures; an in-flight receipt remains protected. Scan completion waits for all workers even on persistence failures. Regression fixtures cover 36 links, concurrency bounds and review during ingestion.

2026-11-20: Workspace supplies `selectedArtifact` in `atlas:inbox-mount`; Inbox highlights its matching card with a green fill/left border and `aria-current` on the open button. Selection updates even when the host is unchanged and survives status polling. The active workspace entity is authoritative, so switching to another topic clears the Inbox highlight.

2026-11-20: Status joins live artifact processing through injected `getProcessing(id)`; receipts do not persist job state. Cards show a small spinner and active summary/date/topic labels alongside the selected state. Polling clears it after completion/failure; missing artifact status cannot break Inbox review.

2026-11-21: Failed/pending capture titles remain clickable even before an artifact exists. `atlas:inbox-mount` accepts `onOpenIssue(receipt)` and `selectedReceipt`; Workspace hosts `atlas:inbox-detail-mount {host,item}`, whose contents remain Inbox-owned. The status panel explains capture failure, offers a validated HTTP(S) source link and explicit retry, and distinguishes an unsaved source from a saved artifact. Stale retry completion cannot navigate away from a different selected receipt. Regression covers a WSJ-style HTTP 401 receipt with no artifact ID.

### 2026-11-21 — Bounded review presentation
Status returns the newest 100 waiting receipts, doing processing lookups only for that subset. `total` and `unreadCount` cover all waiting receipts so the badge remains accurate. No records are deleted by the limit; older receipts enter the window as newer ones are processed. The UI renders 20 cards initially and another 20 on scroll (Load more fallback), preserving the expanded count during polling.

Inbox cards share Workspace queue card classes, icon/heading/date typography and selection styling. Clicking any non-action part opens the receipt; Keep, Retry and Discard remain independent buttons. The title remains keyboard-accessible. Full capture errors live in the selected receipt detail instead of expanding every queue card.

2026-11-22: Review cards use two compact icon-only controls aligned with the status row at lower right: a tray/down arrow for Keep, and a trash icon for Discard. Neutral resting colors and subtle circular hover/focus surfaces avoid a heavy footer. Tooltips/accessibility labels and discard confirmation remain; status reserves space to avoid overlap.

2026-11-22: Inbox card headers use a mail symbol in the shared recent-kind-icon badge, matching discussion/recent-work visual treatment while identifying incoming content.

2026-11-22 — Artifact publication records first acceptance time through `keepArtifact`; Recent work uses it to surface the item at the top when Keep succeeds. The existing artifact-changed notification refreshes the queue. Receipt review time and source dates retain their separate meanings; repeat Keep does not manufacture new activity.

### 2026-11-26 — Discard while enrichment is running
Successful discard emits `atlas:inbox-discarded {receiptId,artifactId}` after the server commits. Workspace clears only the matching current Inbox selection and releases the artifact detail host; failed discard leaves it available for retry. Poll responses started before a review action cannot restore removed cards. Inbox owns the event, Workspace owns selection, and Artifacts owns enrichment; no module reaches into another's DOM or storage.

### 2026-11-28 — Stale review references
Status projects a missing/trashed artifact (injected getProcessing returns HTTP 404) as an unavailable receipt with no artifact navigation or Keep/Retry controls. Transient lookup failures preserve review state. Reading rechecks availability before navigation; dismiss tolerates an already-missing artifact. Status does not rewrite receipts or restore deleted artifacts.

### 2026-11-28 — Physically separate drafts (supersedes staged Artifact records)
Unaccepted captures live in `Inbox/Drafts/index.json` and `Inbox/Drafts/objects/`, not `Artifacts/`. `drafts.mjs` composes the reusable capture store with the saved store: ingest/get/discard act on drafts; Keep copies verified bytes and metadata into the saved store, then removes the draft. IDs remain stable. A normal same-URL artifact capture uses an independent record and cannot promote a draft. Discard does not enter artifact Trash. Legacy pending records migrate copy-first; a completed Keep whose receipt was not committed is reconciled on restart. The artifact HTTP renderer can resolve a draft by ID for preview without including it in saved/Trash listings. Workspace refresh in Inbox never falls back to Recent work. Library transfer includes the separate draft index and bytes.

2026-11-28: New intake matching a saved URL produces an error receipt with `duplicateArtifactId`, offering Open saved artifact and Discard. It does not create a draft, republish, or edit the saved record. Existing drafts remain independent if the URL is subsequently saved through another capture.

### Article capture regressions (2026-11-29)

`article-capture.test.mjs` exercises synthetic EO Magazine and Tiltas page structures through the actual URL capture adapter, compressed HTTP response decoding, Inbox draft manager, artifact storage, reading-PDF generation and draft-resolving refetch route. It verifies all fixture images embed, editorial text/deal sheets and technical code/tables survive, refetch replaces content/PDF within the draft store, a failed refetch preserves prior bytes, and only Keep publishes the item. Tests use temporary stores and injected public-network responses, never the user's library or live websites. The PDF renderer has a separate column-position regression test for the Tiltas screenshot's flattened-table failure.

2026-12-07: failed-refetch fixtures now inject a structured connection-reset code and assert the shared safe `CAPTURE_NETWORK` diagnostic, unchanged record/original bytes and an empty saved store. Raw private connection details must not reach the user-facing error.

2026-12-09: the article-capture fixture also reproduces an Inco-shaped article with inline SVG geometry and external stylesheet colors/grid lines. It follows actual compressed URL retrieval, reading-PDF generation and the draft-resolving refetch route, checking styled-image capture, paragraph whitespace, retained previous PDF and an empty saved/Trash store until Keep. CSS and article content are synthetic; no personal library or live requests are used.

### UI refresh — 2026-12-09

Inbox review/list chrome follows the shared presentation palette. Unsaved drafts, Keep/discard, preview ownership and collection behavior are unchanged. See [shared presentation](../presentation/README.md) for tokens and appearance ownership.

### Local app intake (2026-12-10)

`local-intake.mjs` is a desktop-owned loopback gateway, separate from renderer authentication and per-graph servers. Desktop writes private `~/Library/Application Support/Atlas/intake.json` discovery and a persistent 32-byte hex `intake-token`. Both files use mode 0600; the ephemeral port is republished on launch. Settings → Integrations enables/disables intake (default enabled), rotates the token, and shows sender-reported app names and last receipt times. No tokens are exposed to renderer settings. Browser Origin headers and nonmatching Host headers are rejected. Possession of the user-local token authorizes intake; `source.app` is provenance, not verified identity.

API v1: authenticated `GET /v1/health` lists graphs, `default_graph`, and `max_bytes:26214400`. `POST /v1/items` accepts optional graph/title plus filename, MIME, export kind, source.app=codeviz, SHA-256 idempotencyKey, and either text (Markdown/plain/SVG) or contentBase64 (PNG). Accepted kinds: codeviz-conversation, codeviz-comparison, codeviz-walkthrough, codeviz-diagram. Binary decoded size is capped at 25 MB; the JSON envelope is capped at approximately 33.4 MB. A maximum of three concurrent submissions bounds intake work. Unknown graphs, locked graphs, disabled intake and invalid content return explicit errors. Desktop resolves/starts only the requested graph backend and forwards to its fixed authenticated `/api/inbox/app-items` route. Startup failure disables intake without preventing Atlas startup.

`app-item.mjs` validates payloads; `inboxService.receive` serializes identical keys and persists receipts; injected `inboxDrafts.ingestApp` creates unpublished artifacts. Response: 201 `{id,graph,status:"review"}`; a retry returns 200 with `duplicate:true` and the original ID/status. A discarded receipt returns `status:"discarded"` and does not resurrect the artifact. Reusing a key for changed bytes returns 409. Provenance timestamps may change on retry without creating another item. Receipt recovery checks existing drafts/saved artifacts before creating content, covering interruption between object persistence and receipt persistence. App errors require resending from Codeviz, not scanning a nonexistent transport file.

Drafts receive the normal asynchronous summary/topic processing; supplied titles remain intact and missing titles request generation. Keep promotes the same ID and verified original bytes; Discard removes draft files. Neither operation modifies graph structure. Original source metadata is retained under `source.provenance`, with known Codeviz fields also exposed directly; sender-controlled fields cannot become Atlas attachment paths or capture instructions.

Verification: `local-intake.test.mjs`, `app-drafts.test.mjs`, library catalog tests, artifact SVG preview/route tests, and `scripts/desktop-intake-smoke.mjs` cover auth/rotation, routing/read-only, duplicate races/restarts, Keep/Discard, byte preservation, and the actual isolated desktop main→backend→Inbox path. Tests do not use private libraries or live models.

### Reader and intake fixes — 2026-12-10

Codeviz intake accepts eventDate and bounded documentMetadata.createdAt/modifiedAt plus exportedAt. A valid source event date is saved atomically before background enrichment with method source and estimated false; invalid dates are ignored. Export time never supplies the event date, and manual edits still win. Markdown retry identity ignores the Codeviz export-time header while preserving the first saved original bytes. Tests cover retries, Keep, invalid dates and enrichment/manual precedence.

The view uses presentation/activity.js pollView to pause refreshes while hidden and reduce polling on battery or in an unfocused window. This only affects display refreshes. Verify with modules/presentation/activity.test.mjs.

### 2026-12-26 — Transcribing an Inbox recording

The composition root injects a beforeMove check into Keep and Discard. While the same recording is being transcribed, leave its draft in place so the final attachment goes to the right store. Other items stay available. A transfer in progress also prevents a transcription from starting.

### 2026-12-21 — Keeping an open draft
After successful promotion the view emits atlas:inbox-kept with detail.id set to the artifact ID from the receipt before it disappeared. The general artifact change event still refreshes lists. Failed requests never announce a promotion. Covered in view.test.mjs.
