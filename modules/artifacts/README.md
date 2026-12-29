# Artifact store module

## Purpose

A flat key-value store for personally collected sources: notes, articles, papers, files, market data snapshots, transcripts, code, images, audio/video, earnings reports or slides. One saved artifact can have many tags and many graph-node links without duplicating its content. Manual ingestion only.

## Ownership and replaceability

- `store.mjs`: artifact index, immutable content, hashing, metadata mutations.
- `records.mjs`: shared metadata contract and pure saved-index validation; no storage/model access.
- `capture.mjs`: bounded public HTTP/HTTPS capture, redirects, pinned DNS, decompression.
- `article-svg.mjs`: bounded static page-CSS projection into article SVGs and same-origin stylesheet retrieval for reading-PDF generation; no scripts or transitive resources execute.
- `content.mjs`: safe local text/source-title extraction, including preserved X oEmbed JSON.
- `context.mjs`: inexpensive initial source-title fallback.
- `enrichment.mjs`: background title/summary synthesis with optional image-reading requests, source-coverage metadata, and bounded concurrency.
- `titles.mjs`: backward-compatible factory export for earlier callers.
- `extract.mjs`, `pdf-worker.mjs`: source extraction, including bounded PDF parsing in an isolated worker.
- `summary-image.mjs`, `summary-image-evidence.mjs`: transient image normalization and bounded provider-based transcription/visual evidence before summary synthesis.
- `youtube.mjs`: lightweight video metadata/transcript capture; no media download.
- `routes.mjs`: artifact endpoints, reference validation, local previews/downloads and media ranges.
- `dist/artifacts/api.js`: entire browser/server dependency; can be replaced for another backend.
- `dist/artifacts/index.js`: isolated modal, list/search, creation, preview, metadata editing.
- `dist/artifacts/style.css`: scoped styles and floating button.
- `dist/artifacts/node-panel.js`: primary paste/drop intake and linked-artifact list, mounted into the composition-owned node-panel slot.
- `dist/artifacts/intake.js`: pure URL/native-transfer parsing shared by paste and drop.
- `modules/artifacts/*.test.mjs`: independent tests using temporary directories and fixture responses.

Backend: `artifactRoutes({ready, getNodes})` returns an async `(req,res,path) => handled` router. `ready` resolves to an ArtifactStore; `getNodes()` returns graph node records and is used only to validate metadata links. No graph-file access. Frontend: `mountArtifactStore({button, api})`; `api` is injectable (created with `createArtifactApi({fetcher})`) and exposes `list`, `nodes`, `create`, `upload`, `update`, `preview`, `content`, `download`. An optional `atlas:node-selected` event preselects a creation link. No direct graph variable or DOM access.

`mountNodeArtifacts({root,dropTarget,api})` mounts into `#node-artifacts`, a stable slot supplied in `dist/index.html`; `dropTarget` is explicitly injected by that entry point. It listens to `atlas:node-selected {id,title}` and owns only its slot/handlers. `atlas:artifact-open {id}` opens the global store preview; `atlas:artifact-changed {id}` refreshes linked lists. The API adapter also exposes `titleStatus()` for `/api/artifacts/title-status`.

### Primary capture flow

Select or create a graph node. Paste/type/drop a URL, then confirm, or drop/choose one or more files in the details panel. URLs now wait for explicit ✓/Enter confirmation; files start immediately with `nodeIds:[selectedId],autoTitle:true`; no title/type/tag form precedes it. Pasting into unrelated editable fields is never hijacked. Each queued capture retains the node selected at submission, even if the user navigates elsewhere while it saves. The store modal remains available for browsing and metadata edits.

Intake occupies a compact single row: small Artifacts label/count, URL field, and upload icon. There is no permanent large drop zone, empty-state paragraph, or AI-configuration footer. The entire details panel still accepts file/link drops and highlights the compact field while dragging. Linked artifacts use a compact scrollable list; status text takes space only when nonempty. On mobile the same row retains touch-sized controls. This keeps space available for the node's relevant information, whose content design is deferred.

For quick URL capture, a previously saved exact URL (ignoring fragments), or the same X status ID, reuses the existing artifact and merges node links/tags instead of refetching. After a key/provider becomes available, explicitly re-pasting a cached URL can retry a fallback title without refetching content; manual titles are preserved. Files are not content-deduplicated in this revision. Explicit store-form captures retain their original behavior and may create another snapshot.

If the graph API is unavailable while the artifact service is running, the dialog still lists and previews artifacts and supports unlinked additions. Metadata edits preserve existing node links rather than silently clearing them. New node references require graph validation.

## Storage location

`lib/storage-paths.mjs` reads an absolute artifact directory from the ignored `.local/storage.json` configuration. The running local app uses `the configured iCloud library’s Artifacts directory`. `index.json` contains metadata and `objects/<uuid>` contains originals; filenames remain in metadata and downloads. Loose files already in the folder are left untouched and are not automatically imported. The old project `.local/artifacts/` remains as a backup, not a second active store. Graph and discussions stay in their existing files. iCloud synchronization is OS-managed; run one writer, not multiple app servers against synchronized replicas. Future remote storage is deferred.

`relocate.mjs` copies a stopped store, verifies all original sizes/hashes and index bytes, refuses an existing destination index or conflicting object bytes, and leaves source files/unrelated destination files intact. Activate the new location only after successful verification. Snapshot packaging resolves the same configured directory, without starting a model or uploading anything.

## Durable schema (version 1)

`index.json`: `{schema:1, revision:number, artifacts:{[id]:artifact}}`.

Artifact value: `{id, title, kind, tags:string[], nodeIds:string[], filename, mimeType, size, sha256, source, createdAt, updatedAt}`. `source.type` is `upload`, `text`, or `url`; URL sources retain `originalUrl` and `finalUrl`. UUID key is unrelated to filenames and folders. Bytes live at `objects/<id>`, with file mode 0600. Metadata changes preserve bytes, hash, provenance and creation date. Recoverable deletion uses deletedAt; DELETE /api/artifacts/:id moves to Trash and POST /api/artifacts/:id/restore restores it. Bytes and references remain intact. Active listings and releases exclude Trash.

Optional backward-compatible `titleGeneration` holds `{status:'pending'|'ready'|'fallback',method:'source'|'llm'|'manual',provider?,model?,reason?}`. `autoTitle:true` without an explicit title first derives a source/filename title and commits the artifact, then generates a title in the background. Original bytes and node links never depend on model success. A manual rename wins over late model output. Pending jobs resume after server restart; missing keys or model errors produce a durable source-title fallback. The UI polls pending title/summary jobs for up to three minutes; reopening reads the latest persisted metadata. Existing artifacts need no migration and are not automatically retitled.

## Summaries and content coverage

New captures receive a background summary when the configured enrichment service is present, including captures with manually entered titles. Quick node capture generates title and summary together in one schema-constrained request. Source bytes are committed first; provider failure cannot lose the artifact. A late result may fill the summary while preserving a manual rename. Optional `summary` and `summaryGeneration` fields are backward-compatible additions to schema 1.

`summaryGeneration` records `status` (`pending`, `ready`, `error`, `unavailable`, or `deferred`), safe `reason`, `basis` (`text`, `document`, `transcript`, `metadata-only`, `image`, or `none`), `partial`, input character count, provider/model/generation time, and PDF coverage when applicable. The UI labels partial sources and metadata-only video summaries explicitly. A description is never presented as a transcript or as full video understanding. Summary text appears in the artifact preview; the compact node list indicates readiness without expanding the upload controls.

Text extraction reads up to 2 MB of text/HTML/JSON and passes at most 48,000 extracted characters. PDF extraction uses `unpdf` in a worker: input up to 256 MiB (checked against actual file size), 200 pages / roughly 250,000 extracted characters, 60-second worker budget, 192 MiB V8 heap limit. PDF bytes are held separately in worker memory without an extra Uint8Array copy; this is not a total process-memory cap. Scanned/no-text, encrypted/unreadable, oversized and unsupported sources are labeled unavailable, never summarized from invented content. Supported images up to 4 MB use low-detail image input. Raw audio/video uploads are currently rejected with 415; existing saved originals remain downloadable but processing is deferred. No transcription, OCR, video download or new media-storage backend is added.

The title/summary provider is injected and vendor-independent; at most two enrichment jobs run concurrently. Pending jobs resume after restart. Existing ready artifacts are not bulk reprocessed automatically. “Generate summary” / “Retry summary” calls `POST /api/artifacts/:id/analyze`, using saved content without refetching the original source. Provider quota, missing login/key, transient errors and unavailable source content have distinct visible statuses. Manual names remain protected.

## HTTP contract

| Operation | Request | Response |
| --- | --- | --- |
| List | `GET /api/artifacts` | `{artifacts:[artifact]}` |
| Capture | `POST /api/artifacts`, JSON `{mode:'url',url,title?,kind?,tags?,nodeIds?}` | 201 `{artifact}` |
| Text | Same endpoint, `{mode:'text',text,...metadata}` | 201 `{artifact}` |
| Upload | `POST /api/artifacts/upload`, raw body; `X-Artifact-Metadata` URI-encoded JSON `{filename,mimeType,title?,kind?,tags?,nodeIds?}` | 201 `{artifact}` |
| Read metadata | `GET /api/artifacts/:id` | `{artifact}` |
| Edit metadata | `PATCH /api/artifacts/:id`, `{title?,kind?,tags?,nodeIds?}` | `{artifact}` |
| Local preview | `GET /api/artifacts/:id/preview` | `{text,format,limited}`; text/HTML-derived text up to 2 MB |
| Generate/retry | `POST /api/artifacts/:id/analyze` | 202 `{artifact}`; background title/summary from saved bytes |
| Title readiness | `GET /api/artifacts/title-status` | `{configured,provider,model}`; no credentials |
| Content/download | `GET /api/artifacts/:id/content` or `/download` | Saved bytes; byte ranges supported. Only allowlisted media/PDF inline; active content downloads as attachment. |

Errors use `{error:string}`, HTTP 400/404/413/415/502/503 as appropriate. Missing references fail validation; archiving or renaming a graph node does not remove a link. Multiple selection chooses node links; tag entry is comma-separated. Search is client-side over titles, types, tags, source URLs, filenames and linked node names.

## Offline preservation semantics and limits

Capturing a URL immediately fetches and stores its returned body and source provenance. Previews and downloads use only the saved content endpoint; they do not refetch the internet. Source failure produces no saved record. Raw content is hashed with SHA-256. HTTP gzip/br/deflate bodies are decompressed before storage: “original bytes” means captured response-body content, not wire compression or headers.

HTML captures preserve the returned HTML, with a safe text-only offline preview. They do not capture linked images, CSS, JavaScript, embedded audio/video, dynamic rendered state, paywalled/login content, or transitive assets. A paper's direct PDF URL saves its PDF; a landing-page URL saves the landing page. Upload original media/documents for complete file preservation. There is no crawler, browser renderer, social/streaming media downloader, OCR, transcription, automatic ingestion, live quote feed, or content parser for binary office documents in this revision. Other binary formats remain downloadable byte-for-byte.

Public X/Twitter status links use the [official X oEmbed endpoint](https://docs.x.com/x-for-websites/oembed-api). The returned JSON is saved locally, with `source.captureMethod:'x-oembed'`, the original post URL, and the actual capture response URL. Local previews extract post text without loading remote widget scripts. Embedded media is not captured. If X cannot provide the post, capture fails explicitly rather than saving a login shell; a screenshot/saved file can be dropped instead. This public-post path was checked against X's documented example post during development.

Limits: uploads 256 MB, URL captures 100 MB, pasted text 1 MB, text preview 2 MB, six capture attempts including redirects, 45-second request timeout per hop. Capture uses no browser cookies; only public HTTP(S), no embedded credentials/private network destinations. DNS answers are checked and pinned for each hop. No third-party scraping service receives content.

The local server and saved files work without internet after capture. This is local-first server storage, not a service-worker app cache: the server must be running. An eventual hosted implementation can replace `ArtifactStore` with database/object storage behind the same contract; that migration and deployment are not included here.

## Verification and failure boundary

Run `npm test`; tests use temporary artifact directories and fixture streams. Verify saved hashes/bytes after reopening, metadata-only edits, concurrent captures, partial failures/limits, redirects/private destinations, node validation, downloads/ranges, safe text previews, and no graph-data mutation. A failed artifact index returns 503 for artifact routes while graph routes continue. Independently loaded artifact UI errors cannot stop the graph script.

## Key revisions and motivation

- 2026-11-15: Initial artifact store. User requested durable local copies because internet sources disappear, flat organization with tags/node links, and replaceable feature boundaries with maintained Markdown documentation.
- Choice: filesystem objects plus atomic JSON metadata reuse the dependency-free local runtime. Separate immutable content from editable metadata to preserve evidence and make a future storage replacement feasible without changing artifact IDs.
- Choice: safe offline previews render text/media from saved bytes; original HTML is downloaded rather than executed. Complete web-page or streaming preservation is explicitly outside this first capture implementation.
- 2026-11-15: User made node details the primary intake path: paste/drop should save immediately with no metadata questionnaire. Added automatic node association, background titles, same-URL reuse across nodes, and public X post capture. The shared LLM service is injected so changing vendors does not rewrite artifact code. Save-first behavior preserves offline capture during provider outages or missing-key setup.
- 2026-11-15: User clarified that node information is still the panel's primary purpose. Replaced the large upload zone and explanatory footer with a compact inline attachment toolbar, preserving panel-wide drag/drop and immediate capture.

## YouTube references

Supported watch, short-link, Shorts, live and embed URLs are normalized to a video ID. The saved `atlas.youtube.v1` JSON snapshot contains the title/author/description and timestamped caption segments when available, with availability/language/provenance. Fetching uses public metadata and `youtube-transcript-plus` with bounded, public-address-validated/pinned HTTPS requests to allowlisted YouTube endpoints. No cookies, account login, raw audio or video files are downloaded. The transcript library depends on YouTube's unofficial public endpoints and availability can vary; blocked/private/captionless videos are handled honestly.

A transcript-based summary uses the saved captions. If only a description is available, any summary is labeled description-only. If neither transcript nor description is available, the snapshot remains useful but the summary is marked unavailable. Reopening never contacts YouTube. A live public video test captured 216 transcript segments; library/fixture tests cover caption failure. The dependencies and versions are recorded in package-lock.json. Plain PDF text extraction and YouTube capture are the concrete reasons this project now has runtime dependencies.

Key revision, 2026-11-15: user requested summaries alongside titles, deferred raw audio/video storage/processing, and expected lightweight YouTube references to include summaries. Added evidence-grounded extraction/enrichment with explicit coverage and retries; keep the node intake compact.

Key revision, 2026-11-15: Added independent client API contracts, enrichment error/concurrency tests, and bidirectional store-isolation tests. Graph move/re-layout/undo are verified not to rewrite artifact metadata, references, or bytes. UI workflow testing follows the user’s manual-feedback policy.

## Pre-release review, 2026-11-15

`records.mjs` validates stored record IDs, metadata arrays, dates, sizes/hashes and source URL schemes before initialization; corrupt indexes fail within the artifact boundary without overwriting original data. Tests cover preservation of graph/index/object bytes. The read-only release consumes this validator and saved content contracts without initializing stores or LLM jobs. Frontend mutation controls declare `data-edit-control`; node intake is disabled when the release HTML declares `data-read-only="true"`. Local intake is unchanged.

Discussion integration (2026-11-15): preview Discuss dispatches `atlas:discussion-open {owner:{type:"artifact",id},title}` and closes its dialog. The discussion view can return through existing `atlas:artifact-open`. No discussion imports or state ownership. Also corrected the Add-artifact button selector found during integration.

URL integration (2026-11-15): emits `atlas:artifact-shown {id,title}`, `atlas:artifact-store-shown`, and `atlas:artifact-closed {navigation}`; consumes `atlas:artifact-close` and `atlas:artifact-store-open` in addition to artifact-open. Route-triggered close/Discuss transitions suppress spurious history updates. The artifact module owns its dialog and supplies events; workspace navigation owns browser history.

## Confirmed URL capture and topic suggestions — 2026-11-15

Following user feedback, pasting a URL into the node input no longer submits automatically. The existing compact submit button is now ✓ with an explicit confirmation label. URL drops and panel-level pastes stage the URL; Enter/✓ captures it. Failed captures retain the draft URL. Files still upload directly, and submissions retain the node chosen at submission time.

The reported FT URL reproduced HTTP 403 with `cf-mitigated: challenge` in a direct request. This is a publisher browser-verification response, not a successful article fetch. Capture now distinguishes challenge/auth/access rejection and explains uploading a saved PDF/file or pasting text in the store. It neither bypasses verification nor stores the error body or a URL-only placeholder.

`suggestions.mjs` owns leaf candidate selection and an injected `artifactSuggestions({llm,getNodes,extract?})` service. `POST /api/artifacts/:id/suggestions` reads already-saved evidence, never refetches the source or mutates either store. It uses up to 6,000 source characters, low-detail supported images, a candidate budget of 18,000 characters/500 nodes, and 450 output tokens. It chooses an available luna/nano/mini model from the shared provider catalog, falling back to the configured model/effort without changing billing provider. Current local catalog offers gpt-6-luna through Codex. At most two suggestion calls run concurrently. Invalid, archived, parent and duplicate model IDs are excluded; only active leaves with full ancestry are candidates. Empty/weak matches need not produce links. A limited candidate list is disclosed.

`dist/artifacts/suggestions.js` owns the suggestion toggle UI. Store upload/capture saves first, opens the artifact and automatically requests suggestions. Buttons initially select suggested topics; Apply selected links merges choices with the latest saved links through the existing metadata API. Users can also retry through Suggest topics on an existing artifact. Model errors leave saved content and node links intact. Existing explicit links are preserved; metadata editing remains the way to remove them. Suggestions are ephemeral until applied and use no new persistent schema.

Tests cover model substitution, small-model selection, evidence limits, candidate ancestry/archive filtering, output validation, read-only suggestion routing and publisher challenge errors. Normal tests use injected providers and local fixture bytes.

## Simple upload and Word support — 2026-11-15

Replaced the store intake metadata form with `dist/artifacts/upload.js`: one URL field with explicit Add, file drop/choose, and optional collapsed text entry. The host owns saving/navigation; captureUpload always passes autoTitle/autoSummary and no manual title or automatic graph links. The uploaded filename/URL no longer disables title generation. Saved artifacts display generated title, summary, and suggested topics; full metadata editing is collapsed. Suggestions still require Apply. Enrichment selects an available small model (locally GPT-6-Luna via Codex), preserving the provider and manual title protections.

`word.mjs` extracts .doc/.docx/.rtf using bounded native macOS textutil (20 MB input, 15 seconds, 2 MB output, 250k text characters). Explicit format handles UUID object filenames; no shell or source URL is used. Conversion failure is a coverage error, never fabricated content. Word previews use saved originals. This converter is local-platform-specific; a remote host will need a replacement. PDF and supported image/text behavior is retained.

Verified the configured iCloud directory and original empty store index, with unchanged graph/discussion hashes. Native DOCX extraction was checked using a generated fixture. Unit tests cover relocation integrity/conflicts, storage resolution, upload auto-generation contract, Word bounds/errors, and the existing artifact/release boundaries. Upload layout was visually inspected in an isolated preview.

### 2026-11-15 — artifact-owned conversation surface
Discuss is an accessible icon opening the shared chat renderer in `.artifact-chat-host` inside the existing store detail panel. The store provides the `atlas:artifact-chat-host {id,resolve,reject}` contract and suppresses intermediate detail navigation during chat restoration. Returning to details or selecting another artifact releases the chat root through discussion-close before replacing markup. On mobile, selection gives details the remaining full-height store body; All artifacts returns to the list. PDF records offer an inline saved-content link with target=_blank alongside download and embedded preview; this never refetches the publisher.

### 2026-11-15 — compact store and timeline-ready dates
Removed the store tagline. Search/count belong to the list column; detail/chat use the full height below the header. Saved-original download and PDF-open are separate 44px icon links with accessible labels and native hover titles.

`event-date.mjs` validates additive nullable `eventDate` metadata: `{value,precision,basis,estimated,method,evidence}`. Value is ISO year/month/day or timezone-qualified timestamp; precision prevents inventing a time. Enrichment uses the existing restricted small-model request to infer the principal event date, falling back to an explicitly identified publication date, otherwise null. Capture time remains separate. The source evidence is shown on hover; metadata editing accepts precise or coarse ISO values. Manual edits/clears persist via eventDateManual and take precedence over pending enrichment. Dates can be estimated with the first summary of a source revision or through Estimate Date. Existing dates, manual clears and previously summarized sources skip date work during summary generation. No publisher refetch or graph/discussion changes.

Tests cover calendar validation, precision, timezone requirement, persistence, and manual-clear races. Old records without date fields remain valid; read-only release validation accepts the additive metadata.

### 2026-11-15 — topic shortcuts, shared action row and web date evidence
Linked-node buttons lead artifact details and navigate via atlas:node-open after closing the store/chat safely. Discuss, download and PDF-open share one action row. No feature-private graph state is read.

`date-research.mjs` receives a separate injected conversation runtime, while title/summary generation remains on the restricted LLM client. For missing/year/month dates, research sends only the source title and original public URL, never source text, private notes, local paths or transcripts. It requires a completed search and a supporting URL observed in web activity, matches the exact source, and preserves date precision. Failure keeps the locally inferred date. Web dates store method=web/sourceUrl and expose a clickable Date source link. The recorded research version is informational. Opening a library never schedules date work for older records. Tests simulate native activity, reject unobserved citations, and verify the outbound payload excludes source text.

### 2026-11-15 — official X API capture
`x-api.mjs` owns server-only `X_BEARER_TOKEN` configuration (environment overrides ignored `.env.local`, read per capture) and bounded authenticated lookup at fixed api.x.com. `captureArtifactUrl` receives readXToken through composition. With a token, request note_tweet plus author/date/media metadata, disable redirects, validate post identity and save the complete JSON response in atlas.x.v1 format. sourceContent prefers note_tweet.text over the short text field. Media URLs/metadata are retained; this version does not download attached media bytes.

Without credentials, use public oEmbed; mark all such captures as embed-preview/partial, including the summary UI for existing preview records. Configured API errors never silently downgrade to embeds. Credentials never enter stored content, frontend, errors or URL parameters. 401/403, credits and rate-limit errors are explicit. Existing capture deduplication is unchanged: already-saved previews are not silently replaced or refetched. Full-content upgrading of existing records is a separate future operation; new captures use the configured provider.

Tests inject HTTP responses and credentials: complete note text, correct post identity, response/auth isolation, absent-token fallback and configured failures. No live paid request was made because no X token is configured locally.

### 2026-11-15 — explicit X refetch with immutable capture versions
POST /api/artifacts/:id/refetch explicitly upgrades a saved X post through the configured API and schedules summary regeneration. It preserves artifact ID, node links, title, discussion references and original capture time. A bounded new blob is written under a fresh contentKey; the atomic index commit points to it and retains the prior key/hash/size/source in contentHistory. Failed requests or commits keep the current record/content unchanged. Concurrent source changes are rejected. The graph and discussion stores are never touched. objectPath resolves the current content key; older records default to their ID. Release builds read current blobs; relocation verifies/copies current and historical blobs. No automatic URL dedup refetch is introduced. Tests cover identity/links, preservation of original bytes, reopening and API failure safety.

### 2026-11-15 — topic choices, chat edits and node timeline
Artifact actions include Suggest topics. Its inline section sits immediately below that row, shows progress/errors, preserves toggles, and requests additional leaf matches on Suggest more. Optional POST suggestions `excludeNodeIds` filters already shown choices before model selection. No metadata writes happen until Apply. Atomic `addNodeIds`/`removeNodeIds` deltas preserve unrelated concurrent links. Buttons include parent names; linked-topic navigation remains separate.

The Edit details form is removed. `chat-edit.mjs` exposes an injected owner-scoped metadata editor: artifact chats can update their own title, summary, kind, tags, event date and topic deltas. Unknown fields and inactive additions are rejected; original bytes and graph records are untouched. Manual summary/title/date changes retain enrichment race protections.

`dist/artifacts/timeline.js` is a pure presentation module used by node-panel. It orders linked artifacts newest first by eventDate, retains date precision/estimate/publication labels, and separates unknown dates rather than substituting upload time. Cards open the saved artifact through the existing event contract. Timeline CSS owns its vertical rail/cards and uses normal detail-panel scrolling. Tests cover ordering, no input mutation, escaping and suggestion exclusion.

### 2026-11-16 — reading state, stars and readable dates
Artifact metadata adds independent `read` and `starred` booleans (legacy missing values mean false). PATCH updates persist through the existing atomic store; capture/enrichment preserves these flags. `presentation.js` owns reusable icon controls and UTC calendar-date formatting. Artifact details expose book/check and star toggle buttons with tooltips, accessible names and pressed state; list entries reflect the saved flags. Flags do not automatically change when opening an artifact. Timestamp display uses `Nov 16, 2026`, day/month/year precision remains honest, original timestamp stays in the timeline time attribute/tooltip. Estimated remains visible; publication provenance remains in details. Unit tests cover date formatting, independent persistence, validation and immutable content hashes.

Release refinement: node timeline cards are navigation-only; Read/Star controls remain in artifact details, as requested.

2026-11-16: Artifact Discuss now uses the same outlined speech-bubble SVG and text strokes as node Discuss. No chat behavior changes.

### 2026-11-16 — compact store timeline and stable chat return
The left browser uses timeline.js to sort by event date, newest first, with unknown dates separated. Compact cards show date/title and a star indicator; file sizes, types, tags and link metadata remain in details. Pure filters combine text search, All/Unread/Read and All/Starred without changing stored records; missing legacy flags count as unread/unstarred. Filters retain their values within the mounted store. Tests cover combinations, legacy flags, escaping and metadata omission.

Discussion Back emits `atlas:artifact-return {id}` instead of reopening the store. Artifacts keeps the original detail DOM and preview mounted, restores the pre-chat scroll position, and reads metadata to detect changes. Only changed metadata rebuilds the view, so chat edits remain visible. Navigation already returns the URL through discussion-visibility. The Artifact store trigger now sits at the visualizer bottom (above controls on narrow screens).

### 2026-11-16 — browser-supplied PDFs
The upload route accepts optional `capture:{method:"chrome-print",url,title}` through browser-source.mjs. It requires PDF MIME and bounded HTTP(S) URL/title without credentials, and stores upload provenance (`captureMethod`, `originalUrl`, `pageTitle`, coverage). The source URL is metadata, never a server fetch. Ordinary uploads are unchanged. The separate browser-capture extension sends no topic links and uses existing automatic title/summary enrichment. Host/Origin protection is unchanged.

Browser capture v1 now advertises capabilities at GET /api/artifacts/browser-capture and requires capture.protocolVersion=1 on PDF imports; unknown versions return 426 before saving. Browser PDF uploads are capped at 32 MiB. The extension is versioned/released independently; protocol tests protect capability negotiation and persisted source metadata.

### 2026-11-16 — recoverable removal and colored status indicators
Artifact details has a Move to Trash icon with confirmation. DELETE /api/artifacts/:id sets deletedAt; GET /api/artifacts/trash lists removed records and POST /api/artifacts/:id/restore restores them. Normal lists, source reads and edits exclude/reject removed records. Trash selection in the store provides Restore. Original bytes, PDF sidecars, hashes, node links and discussion history remain intact; there is no permanent purge. Graph/discussion data are never rewritten. Deleted records are excluded from future release snapshots (an already published snapshot is unchanged). Background enrichment cannot clear deletedAt; restoration resumes pending jobs. Tests cover durable deletion/restore, original-byte preservation, read/edit refusal and route contracts.

Store cards and node timelines show accessible green read checkmarks and yellow starred markers, without adding timeline action buttons. Detail flag buttons use matching active colors. The existing read/star filters still apply within Trash.

### 2026-11-16 — PDF worker lifecycle correction
The current unpdf proxy releases resources through loadingTask.destroy(), not destroy(). The old cleanup threw after posting extracted text; the worker error could race the message and intermittently report readable PDFs as unavailable. Use the supported loading-task cleanup. The regression waits for natural clean worker exit as well as checking actual extracted text. No stored-content migration.

### 2026-11-16 — X Articles versus long posts
Capture now requests both article and note_tweet. X Articles are a separate payload: article.plain_text contains the body, while data.text can be only a promotional teaser even on a successful authenticated lookup. sourceContent prefers the article title/body, retains paragraph breaks, and reports basis=article. A title-only article or explicit X article link with no body is basis=article-preview and partial=true; summary UI labels that coverage instead of implying a complete source. Ordinary short posts and note_tweet behavior remain unchanged. All returned article entities/media metadata are preserved in the immutable JSON; attached image bytes are not downloaded by this path.

Motivation: the saved “Harness, Loop, and Graph Layers for AI Agents” post contained only 874 bytes of teaser metadata. An explicit refetch after the fix returned a 13,177-character article body and regenerated its summary, preserving identity, links and previous bytes. Offline tests cover the requested field, body preference, metadata-only/link-only partial coverage and ordinary-post compatibility. API reference: https://docs.x.com/x-api/fundamentals/data-dictionary . This is a local fix; the prior hosted snapshot is unchanged.

### 2026-11-17 — Explicit personal authorship
Optional boolean `authoredByUser` identifies the user’s own notes/writing/articles, independently of source format, tags, topic links and read/star status. Missing means unspecified, not external authorship. The artifact action row has a reversible pen-icon toggle (“Mark as my writing”), and marked sources show a My writing badge and match that phrase in search. Never infer authorship from uploading, note format, or an AI-generated title. PATCH persists this metadata without changing content, hashes or capture provenance. Understanding receives the flag in its source catalog and evidence snapshots so it can distinguish personal hypotheses from external support; this does not confer factual authority or approve a revision. Tests cover durable updates, validation, search, unchanged provenance and propagation to the revision agent.

2026-11-17 earlier prototype (superseded and removed by shared detail hosting below): `dist/artifacts/content-view.js` exports `mountArtifactContent({root,api,renderMarkdown})` with `open(id)` and `close()`. Workspace can present an artifact independently of its linked topics. Uses injected artifact API and safe markdown renderer; PDF/image/text previews read saved content only. Generation tokens prevent a late preview replacing another entity. This read-only surface does not own artifact mutations or discussion state.


2026-11-17 ingestion follow-up: `ArtifactStore` accepts injected `suggestLinks`. Each new saved artifact gets `topicSuggestions:{status:'pending'}` and immediately schedules the independent serial worker in `suggestion-jobs.mjs`. Ready suggestions or a retryable error persist in metadata; only pending jobs resume on startup, so existing artifacts are not mass-enriched. No source refetch and no automatic node-link mutation. The worker checks saved-content identity and deletion before applying results. `settled()` includes these jobs. The initial suggestions POST (`initial:true`) awaits/reuses the background result; explicit Suggest more/retry invokes the model anew. This avoids paying twice when extension capture opens artifact details. Unlinked new artifacts automatically reveal suggestions in details.

Browser capability negotiation now advertises an optional fixed URL-import endpoint. The server's `dedicatedCapture` classifier recognizes X status, arXiv paper and YouTube video URLs. The endpoint invokes the existing `store.url` path, including deduplication and source capture policy, only for those resources. Unsupported URLs return `supported:false`; no arbitrary fetch occurs during classification. Dedicated-import failure is not an instruction to silently print a partial page. Tests cover old/new extension compatibility, no-debugger API imports, explicit PDF fallback, source matching, cached initial suggestions, persisted jobs and failure isolation.


### 2026-11-17 — Shared Workspace detail views

Workspace now uses `atlas:artifact-detail-mount {id,host,onTopic,onDiscuss}` and `atlas:artifact-detail-release` to host the complete live detail pane, including flags, links, suggestions, saved preview and errors. The artifact module retains ownership and restores the pane when released. Mount generation guards ignore stale loads. This supersedes the simplified Workspace saved-content renderer.


### 2026-11-18 — Original PDF capture
Direct .pdf URL imports use the bounded public-source fetcher, validate a potentially split %PDF- signature and preserve exact bytes (including sniffed chunks). Browser-capture capabilities additionally advertise originalPdfUpload; chrome-pdf upload provenance distinguishes an original browser-session download from printed pages. This supports PDFs behind session-based access where server fetch receives 403, without importing cookies into Atlas. Graph/links are unchanged and normal enrichment/suggestions apply.

### 2026-11-18 — Portable data location
The current storage contract supersedes historical `.local`/browser-only paths above: atlasPaths resolves the selected graph's files under the visible Atlas/Data/Graphs/<UUID> library. Feature schemas and IDs stay unchanged. Presentation preferences/drafts and tile Undo now persist through the library state endpoints. Credentials remain local; legacy sources remain recovery copies. See [library documentation](../../modules/library/README.md) for migration, graph isolation, failure boundaries and portable installation setup.

Desktop lifecycle (2026-11-18): `ArtifactStore.isBusy()` exposes background processing state without the shell reading private job collections. App Quit/settings changes wait for active enrichment/PDF/suggestion work; the artifact persistence and capture APIs are unchanged.

2026-11-18: Enrichment, topic suggestions and date research use declared feature purposes and vendor-neutral economy requests. Date research checks runtime web capability and still requires observed supporting URLs; summaries/suggestions remain tool-free. No artifact/source storage schema changed.

### 2026-11-18 — Relevance before topic budget
Explicit suggestion requests read the live graph. Candidate input remains bounded to 18,000 characters / 500 topics, but now ranks topic names and ancestry against the artifact title, author, summary and saved text before packing. This fixes newer nodes being silently excluded by creation-order truncation (observed with CXMT/DDR). Letter/number token splitting lets DDR match DDR4/DDR5; lexical ranking only selects model input, never auto-links an artifact. Oversized candidates are skipped without dropping the rest. Initial ingestion suggestions remain cached; the explicit Suggest more button requests fresh candidates. Tests add matching nodes after a first request to an over-budget fixture and verify fresh discovery, exclusions and bounded input.

### 2026-11-18 — Path-only model candidates
Suggestion prompts send an array of full topic path strings, without UUIDs, parent IDs or leaf flags. The model returns exact paths; a request-local map resolves those back to stable IDs before the existing API/UI receives suggestions. Renaming after generation cannot redirect a suggestion to another node because resolution uses the supplied snapshot. Unknown paths and duplicate full paths are rejected rather than guessed; duplicate names on different paths remain valid. The candidate budget now counts serialized paths, preserving relevance ordering while including substantially more topics. Stored links, background suggestion metadata and UI contracts remain ID-based and require no migration. Tests cover exact resolution, duplicate-path safety, excluded/archived nodes and new-node discovery.

2026-11-18 — Embedded PDF previews request `#navpanes=0` to collapse Chromium's thumbnail sidebar by default, including the shared Workspace detail view. Toolbar and manual sidebar toggle remain available. Original/download URLs and saved bytes are unchanged. Whole-graph read-only mode suppresses intake controls and drops; the shared backend guard also rejects uploads and metadata mutations.

### 2026-11-19 — Inbox capture idempotency
Internal `url(input,{intakeId})` stores `source.intakeIds` and `source.intakeUrls` in the same artifact commit. Replays return the durable record (including Trash), rejecting reuse for a different URL. Existing URL dedup attaches the receipt atomically. The HTTP capture API does not expose this internal option. Inbox injects this public method rather than duplicating capture/enrichment logic.

### 2026-11-19 — Inbox staging before Keep
Internal capture `url(input,{intakeId,stageInbox:true})` saves bytes/enrichment immediately with `inboxState: pending`. Default `all()` excludes pending entries, keeping artifact-store lists, topic timelines, recent work and agent search catalogs free of unaccepted items. `get(id)` remains available for explicit Inbox preview/discussion. Workspace's embedded artifact pane can fetch that single pending record without inserting it into the visible artifact-store list. Explicit discussion reads use an injected metadata fallback, while discovery catalogs remain filtered.

`keepInbox(id)` atomically promotes the same bytes/ID to kept; `discardInbox(id)` trashes only pending records and never deletes a previously published duplicate. Explicit normal artifact-store capture of an already-staged URL also promotes it. Inbox calls Keep before clearing the receipt, making failure/retry safe. Existing unprocessed captures with matching intake receipts, creation at/after intake and no topic links are staged on startup; older published sources, explicitly kept and already-linked records are preserved. Legacy migration performs one serialized metadata commit and never rewrites bytes. Library archives retain pending data; public snapshots exclude it. Discarded originals remain recoverable through Trash.

2026-11-19: Enrichment supplies a narrow sourceDateContext for Facebook/Workplace current-year publication labels. The saved capture year anchors a visible month/day label, never substitutes the capture date for an event date. The prompt requires evidence/inferred-year disclosure and day precision when timezone is absent. Reanalysis uses the saved year, not today's year. Other hosts and invalid capture dates receive no inference rule. This remains model extraction and does not bulk rewrite existing dates.

### Work-source link import — 2026-11-19
`work-sources.mjs` owns exact-host GitHub/Slack parsing and bounded fixed-origin API capture, injected into captureArtifactUrl. GitHub repo imports README pinned to a commit; PR imports description plus bounded comments/files; commit imports metadata and returned patches. Markdown originals explicitly state limits. Slack imports the linked message/thread (up to four 15-message pages), requires an authorized API token, and rejects a snapshot missing the linked reply. Attachments are links only. API errors do not become saved login pages. Credentials are sent only to api.github.com/slack.com with redirects disabled, no response bodies in errors, 30-second timeouts and 4 MiB response limits.
Desktop Settings → LLM provider → Source credentials stores capture:githubToken and capture:slackToken encrypted alongside the existing X token. Server CLI also accepts GITHUB_TOKEN/SLACK_TOKEN environment variables. Public GitHub works without a token; private GitHub requires read permissions and Slack requires conversation-specific history scopes/membership. GitHub Enterprise/custom Slack deployments are not implemented. Browser extension capture remains available using the signed-in page without API tokens. Google Chat URL ingestion still requires browser capture; there is no server OAuth integration yet.
Automatic date research skips authenticated workspace source hosts; bounded API documents are marked partial for enrichment. Tests use fake API responses and never read personal tokens. Official references: https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens and https://docs.slack.dev/messaging/retrieving-messages/ .

2026-11-19: `note-content.mjs` owns immutable Markdown note objects/history; topic Notes UI/service is separate. Source marker `source.note:true` excludes these records from Artifact Store and timeline projections. Public createNote/readNote/writeNote methods preserve IDs and enforce content-key + updatedAt concurrency. Selected-provider capture is injected before built-in URL readers; no provider dependencies are imported here.

Discussion date corrections: artifact_update accepts an explicit artifactId from topic discussions after source lookup. Artifact-owned discussions remain restricted to their own artifact. Corrected eventDate is precision-validated and marked manual to prevent enrichment from overwriting it. Notes use their own editing tool.

Custom browser captures: `custom-capture.mjs` validates bounded text/attachments and writes one parent record, using the pasted Markdown as primary content or the first file when no text is supplied. Additional files use immutable object keys under `source.attachments` with filename, MIME, size and SHA-256. Attachment routes resolve only keys referenced by that artifact, preserve original bytes, force unsafe formats to download, and support range reads. Capture failures clean up uncommitted attachments. Extraction includes the first four attachments within existing context limits and labels coverage partial. Library transfer verifies/retains every attachment. Summary UI provides attachment links; a supplied custom title remains manual.

Journal title enrichment uses titleNote(id,{baseVersion,title}), a metadata-only compare-and-set that preserves content versions and last-edited timestamps. Scrolling screenshots are labeled as a bounded rendered vertical area; hidden slides/sheets/columns are not claimed.

2026-11-19: Plugin captures preserve documentMetadata and coverage separately from eventDate. Body and labeled comments are saved together for extraction. Created/modified timestamps are not event dates; restricted enrichment receives these distinctions.


### 2026-11-19 — Source metadata and capture feedback
Source document metadata is now visible in details, including contributors and created/modified dates. Timeline/display fallback uses source publishedAt, then createdAt, then modifiedAt, labeled Published/Created/Modified; eventDate remains unchanged and explicit manual dates/clears win. Atlas capture timestamps are never substituted. Existing captures with metadata benefit without migration; missing metadata requires explicit refetch through an updated plugin.

### 2026-11-19 — URL refetch for existing artifacts
The icon-only Refetch action in shared artifact details calls POST /api/artifacts/:id/refetch for any HTTP(S) source, including browser captures with an original URL. It uses the injected normal importer (enabled Google Drive plugin first), never the browser session. No source URL means no action. Private browser-only pages may require the extension again; failures preserve the current capture.

A successful bounded capture atomically switches the same artifact ID to a new immutable blob and retains the prior blob/provenance/format/reading-PDF reference in contentHistory. Topic links, tags, read/star flags, titles, discussion references and original capture time remain unchanged. Source metadata is replaced, stale summaries/reading PDFs are cleared, and summary/event-date enrichment reruns on new evidence. Manual event dates/clears win. Source creation dates remain separately labeled by the presentation fallback. Fetches count as active work; competing content changes, deletion or active analysis/PDF generation reject replacement. Existing refetchX callers retain X-specific upgrade validation. No automatic refetch or graph mutation is introduced.

Verification: refetch.test.mjs covers metadata/date refresh, preserved user organization and original bytes, manual date precedence, reopening, failure safety, deletion races and unavailable source URLs; existing X refetch tests remain active.

### 2026-11-20 — Explicit date estimation
Undated artifacts expose an icon-only Estimate date action through POST /api/artifacts/:id/estimate-date. The restricted economy model receives saved title/summary, tags, filename, source URL, normalized document metadata, bounded extracted body/comments and supported images. Existing public-source date research can improve missing/coarse dates; private Workplace/Google content is not sent to public search. No source refetch is performed. Source comment dates are not automatically post publication dates. Missing evidence yields unknown, not capture-time substitution.

Only date/generation metadata changes; titles, summaries, source bytes and topic links stay intact. An explicit request can estimate a previously cleared date, but concurrent edits/deletion reject the result and known dates are not overwritten. Work is counted for shutdown and analysis conflicts. Supporting evidence is retained for the date tooltip. Tests cover supplied evidence, yearless Workplace labels, field preservation, unknown results and concurrent manual correction.

Date estimation also forwards supported screenshot images to the model. Relative publication labels (for example “3 hr ago”) use the saved capture timestamp, or latest refetchedAt after source refresh, as their anchor. Evidence must explain the approximate subtraction; results remain estimated. Comment timestamps, prose references and unknown screenshot age are not treated as post dates. Capture time alone never supplies an event date.


### 2026-11-20 — Date preservation and Inbox throughput
Summary completion now fills only missing event dates and never clears/replaces an existing date, including prior estimates or source-derived dates. Explicit refetch still clears nonmanual stale dates for new content. Date estimation has an independent per-artifact job guard and a separate one-slot model lane alongside two summary slots, so a bulk summary queue cannot block a requested date estimate; manual edits/content changes still win. Topic suggestion processing permits two concurrent jobs. Date-bearing source lines are extracted from the bounded full source text and placed before the body excerpt, including footer creation metadata. Explicit publishedAt, or createdAt with resourceType=post, can supply a publication date; document lifecycle/comment dates remain distinct. Model inputs are bounded and source instructions remain untrusted.

### Nonblocking local readiness — 2026-11-20
Index initialization returns after local validation/persistence, without waiting for provider status. Previously requested summaries can resume. Missing or coarse dates never start separate jobs. Re-pasting a cached URL schedules failed enrichment for retry without a synchronous availability check. Saving source bytes and metadata returns before generation completes. Provider failures are recorded by the background job. Regression tests deliberately block model status and generation and assert local initialization, capture, listing and duplicate save still finish.

2026-11-20: Manual and automatic topic suggestions share a two-slot FIFO rather than rejecting manual requests while background work occupies both slots. Successful manual suggestions replace cached failures (merging prior successful choices) only while source hash still matches. Failure UI keeps selections and offers an explicit Retry suggestions button; retry results survive reopening. No node links are applied automatically.

2026-11-20: Artifact reads expose optional transient `processing` labels (`summary`, `date`, `topics`) from active/queued jobs. Manual topic requests are included. This field is not saved in the index. Inbox consumes it through an injected status lookup, and artifact detail polling renders activity with a small spinner. Reduced-motion preferences disable animation without hiding the activity label.

### Supplemental files — 2026-11-20
`POST /api/artifacts/:id/supplements` accepts a streamed file plus encoded `X-Artifact-Metadata {filename,mimeType}`. `supplements.mjs` writes immutable object bytes, then atomically appends a source attachment marked `supplemental:true`. Limits: 256 MB/file, 24 total attachments; failed uploads clean up uncommitted bytes. Existing portable attachment storage/export/download APIs remain compatible. Refetch retains manual supplements. The shared detail view renders PDFs/images below the primary preview, in attachment order; other formats download. A multi-file picker/drop zone operates in both Workspace and Artifact Store and respects read-only controls.

Each addition schedules a combined summary without changing title, known date or topic links. Generation commits compare original content and attachment keys; an old in-flight result is discarded and a fresh pass processes the latest evidence. Extraction includes all attachments, with a fair share of the bounded text budget per file and explicit unreadable-file markers. Images remain bounded to four model inputs. Tests cover exact bytes, reopen, upload failure cleanup, route/download behavior, combined evidence, refetch retention and summary races.

### 2026-11-22 — Static SVG diagrams in URL reading PDFs
`article.mjs` retains inline SVG in article order. `svg.mjs` permits static vector geometry, local references and a bounded presentation-CSS subset; it strips scripts, foreign HTML, external resource references and CSS imports. `reading-pdf.mjs` rasterizes sanitized inline or fetched SVG using Sharp under the existing image count/byte/pixel limits, then embeds it alongside ordinary images. Failed or unsupported graphics remain explicitly marked; canvas execution is not supported. Source HTML stays unchanged. Tests assert actual raster RGB values, no network access for inline SVG, and embedded PDF image output. Existing artifacts need explicit refetch/PDF regeneration to gain the corrected preview.

2026-12-09 — Page-styled SVG and prose formatting: Inco's chart supplied geometry in HTML but defined colors, grid lines and label sizing in page stylesheets. Reading-PDF generation now fetches up to eight explicitly linked same-origin stylesheets (512 KiB each, 1 MiB total) through the existing pinned public-URL capture adapter. `article-svg.mjs` resolves ordinary static selectors, inline declarations, inherited custom properties and bounded variable fallbacks into SVG presentation before the existing sanitizer/rasterizer. Stylesheets retain document order; conditional/interactive rules, imports, remote fonts and other CSS resources are not executed or fetched. This is a bounded static reading copy, not a browser/CSS engine. Self-contained SVGs retain their existing sanitizer path. Retrieval failures preserve prose and report `pdf.missingStylesheets` in the preview and PDF coverage note. No saved original HTML is rewritten.

Prose now collapses HTML source whitespace, while explicit line breaks, code indentation and table/definition structure remain. `article-layout.test.mjs` verifies pixel colors and actual PDF image data, style precedence, failure/size boundaries and source immutability. The Inbox integration fixture covers capture/refetch/Keep and prior PDF history. Existing reading copies need an explicit refetch after Refresh Atlas; viewing a saved copy never fetches its source or stylesheets.

### 2026-11-22 — Versioned documentation date fallback
Undated versioned documentation may use the exact documented product/version's official release date as an estimated publication proxy. Enrichment uses supplied release evidence only; the separate browsing date researcher can identify versions on the public source and consult official release notes/repositories/registries. Evidence must name the product/version and explain the proxy, retaining the observed supporting URL. Direct article/event dates take priority (including coarse dates); incidental dependencies, latest releases unrelated to the saved version, copyright years and unverified dates are excluded. Rolling documentation must be checked against capture time. Research still receives no saved body/private notes, and authenticated workspace hosts stay excluded. Release-date lines near the end of long sources join the bounded date-evidence input. Existing dates/manual clears remain protected; this does not trigger a bulk migration. Offline tests cover fallback gating, source provenance and footer evidence.

### 2026-11-22 — Saved declarative chart capture
`charts.mjs` extracts JSON-encoded Vega-Lite specs and their placeholder IDs from saved Next.js transport without executing publisher scripts. `chart-worker.mjs` compiles and renders those specs locally into SVG for the reading PDF. Work is bounded by a 500 KB spec, 128 MB worker heap, 10-second timeout and 4 MB SVG; external data/image URLs are rejected and the renderer loader denies network. Blue theme tokens use a fixed print palette. The saved specification supplies all values and geometry; no LLM reconstructs data. Unrecognized dynamic formats still require browser capture. Tiny SVG navigation icons and trailing Keep reading recommendations are excluded. Tests cover transport extraction, source ordering, local rendering, resource rejection and input bounds. A real saved OpenAI article was rendered and visually checked with its chart intact.

### 2026-11-22 — X post photos are local artifact content
The dedicated X API capture (used by the Chrome extension, URL intake, Inbox and Refetch) now downloads photos selected by `data.attachments.media_keys`. It fetches only HTTPS pbs.twimg.com URLs through the existing pinned public-address capture, without forwarding the API bearer token. Up to four photos, 8 MB and 25 megapixels each, are validated as JPEG/PNG/WebP. Missing metadata or a failed photo fails capture explicitly instead of silently saving text-only content. Video/audio downloads remain deferred.

`captureXPost` returns optional binary `attachments`; `captured-attachments.mjs` validates and writes immutable files before the artifact commit, with rollback cleanup. Existing attachment routes, preview UI, model extraction and library export reuse those local files. Refetch replaces captured photos, keeps manual supplements, and retains prior references in content history. Existing saved posts require explicit Refetch; saving a duplicate URL still deduplicates. Tests cover exact media selection, credential separation, image bytes, persistence, model input, refetch preservation and failure safety.

2026-11-22 — Refetching an HTML URL now schedules a fresh reading PDF, just as first ingestion does. Previously refetch removed the previous preview and left only text, hiding captured charts. The previous PDF remains in contentHistory; fixture tests verify replacement, source-version alignment and preservation of the old copy.

2026-11-22 — The first pending→kept transition records optional `keptAt`, including explicit URL addition that publishes a staged duplicate. This is user acceptance activity for Recent work, not a source/capture date. Repeated Keep is idempotent and does not bump activity; the timestamp survives reopen. Historical records without it retain their previous capture-time ordering.

2026-11-22 — X capture requests article.cover_media and article.media_entities expansions in addition to post attachments, preserving the API media-key order instead of includes-array order. Articles support up to 40 images, 8 MiB each/64 MiB aggregate; ordinary posts retain the four-image limit. Missing media or a failed download fails capture without overwriting the old copy. Saved attachment metadata records mediaKey and cover/unpositioned/post placement. The official lookup currently provides plain_text and media references but no paragraph anchors: cover placement is known, inline article placement is not inferred. Native X media no longer divides/truncates the article text budget or injects filename boilerplate into source text. Only the model image context is limited to four images; all captured images remain locally viewable.

2026-11-22 — Large saved PDFs no longer hit the old 20 MiB extraction cutoff. The 256 MiB upload-size ceiling, page/text caps, worker isolation and timeout bound extraction without rendering embedded images. Existing unavailable summaries require Regenerate summary after backend refresh; saved bytes remain unchanged. Regression coverage includes a real oversized PDF fixture and actual-size enforcement.

2026-11-23 — Unavailable extraction now exposes Retry summary instead of hiding recovery controls. Explicit analyze also reschedules empty/failed topic suggestions against the saved source; successful nonempty candidates and selected node links are preserved. This lets a saved PDF recover after extraction capabilities change without re-upload or refetch. Regression tests cover the unavailable UI and combined summary/topic recovery.

Saved pre-upgrade `pdf-too-large` failures at or below 256 MiB now receive one background recovery on store initialization (optional `pdfExtractionRecoveryVersion:1` marker): summary and empty topic candidates are queued, without waiting for the provider or changing original bytes/links. Deleted records are excluded; successful/manual summaries are untouched. The UI distinguishes this stale failure from a genuinely oversized PDF rather than relabeling the historical error with today's limit. A reopen regression verifies automatic recovery and no repeated generation.

The page endpoint `GET /api/artifacts/:id/page/:page?source=<sha256>` renders PDF pages as PNG with unpdf and @napi-rs/canvas. A stale hash returns 409, an invalid format or page returns 404 and a rendering failure returns 422. Two workers share a 32 MiB page cache. Each has a 30 second timeout, 192 MiB JS heap, 256 MiB file limit, 32 million output pixel limit and 12 MiB PNG limit. Native canvas memory is outside the heap cap. Rendering is local and leaves the original file untouched.

On macOS, a signed Atlas process running refreshed source must load canvas from its signed app bundle. A checkout's native binary may have a different signing identity. Plain Node and development Electron use the local package. To test the signed runtime against the checkout, run `ELECTRON_RUN_AS_NODE=1 ./desktop-release/mac-arm64/Atlas.app/Contents/MacOS/Atlas --test modules/artifacts/pdf-pages.test.mjs` with a signed build installed there. The fixtures check colors, text anchors and source version guards.

### PDF text-layer contract — 2026-11-23
The source-hash-checked `/api/artifacts/:id/page/:page?source=:sha256` endpoint additionally accepts `layer=text`. It returns `{width,height,text,items:[{text,start,end,x,y,width,height,angle}]}` in page viewport coordinates, with page-local offsets into the same space-joined PDF.js extraction used by pageRanges. Image rendering remains the default. Both modes share two-worker concurrency, timeout and bounded LRU; mode is part of the cache key. Study validates exact snapshot text before enabling annotation selection. This is selectable PDF text, not OCR or an artifact mutation.

PDF page resolution (2026-11-23): image requests optionally supply `width`. The renderer rounds to 200-pixel buckets and clamps to 1,400–5,600 pixels; image dimensions are additionally limited to 32 million pixels. Width participates in cache/pending keys, so zoom requests cannot reuse a lower-resolution cached image. Defaults remain 1,400 pixels and text-layer geometry is unchanged. Existing two-worker, timeout, 12 MiB output and 32 MiB LRU limits remain in effect. This supersedes the earlier fixed-width/4-million-pixel rendering limit.

PDF text geometry also includes safe font family/weight/style hints (2026-11-23), resolved from PDF.js font metadata. Known installed families such as Georgia, Times, Helvetica and Arial are used to align individual character positions; arbitrary font names are never inserted into CSS. Other fonts retain generic fallbacks. No embedded-font execution or PDF modification is introduced.

PDF worker lifecycle correction (0.9.0): unpdf exposes document teardown on `loadingTask.destroy()`, not `pdf.destroy()`. Finish teardown before posting success/error to the parent so cleanup errors cannot race termination. This fixes the intermittent 0.8.0 Linux CI failure (run 45216032602), also observed intermittently in local concurrent tests.

### Reviewed media imports — 2026-11-24
The independent Import & Review dialog is opened from Add artifact via `atlas:import-review-open`. `saveReviewedImport(store,input)` is a public composition adapter: commits approved text with an idempotent import ID, combined photo PDF, original images/audio and extraction audit JSON. Only committed artifacts enter normal summary/topic workflows. Raw attachments carry `reviewEvidence:true` and are excluded from text extraction; later supplemental content is still included. Audio originals have inline playback. See `modules/import-review/README.md` for limits and tests.

Add artifact intake has two accessible icon tabs: Link / file and Photos / audio. The latter embeds Import & Review through its documented mount/visibility/release events; upload owns the host and tab navigation only. Switching tabs preserves inputs and draft edits.

Reviewed image imports archive a compressed multi-page PDF and extraction audit. Full-resolution camera files are used during extraction/review, then removed from temporary import storage after successful artifact commit; original files outside Atlas are untouched.

### Parent topic timeline scope
The node timeline has an icon-only two-segment scope toggle (direct topic / include descendants), hidden on leaves. Descendants are included by default; the local browser preference `atlas:artifact-descendants` remembers the user's choice. `topicArtifactScope` derives membership from the public graph API, excludes archived branches, deduplicates by artifact ID, and supplies escaped topic paths on cards. No saved node links or graph data change. Timeline date sorting stays unchanged. Graph-change events refresh hierarchy; graph lookup failure retains the last known hierarchy without blocking artifacts. Deterministic timeline tests cover nested children, direct mode, deduplication, renamed/reparented hierarchy behavior, cycles, escaping and unchanged source records.

The timeline heading omits an artifact count so changing scope does not resize the toolbar or shift the icon toggle.

Completed summaries expose Regenerate summary using the existing saved-content analyze endpoint, including reviewed image/audio imports. Pending summaries keep the existing text visible and omit the action to avoid duplicate requests. Rendering regression tests cover completed, pending and absent summaries.

### Explicit linked-page capture — 2026-11-26
`page-structure.mjs` identifies an explicit HTML contents list and flags multi-page/interactive sources as partial during extraction. Single-page Inbox capture remains bounded and never silently crawls a website. `linked-capture.mjs` exposes `inspectLinkedPages(store,id)`, `linkedCapture({capture,makePdf})` and `artifactCaptureTool({ready})`. Discuss can inspect then collect up to 40 selected, same-origin URLs actually found in the saved contents list. It uses the public DNS-pinned transport, three workers, 2 MiB/page, 32 MiB aggregate HTML, a three-minute fetch budget checked between requests, and the existing bounded image/PDF renderer (64 MiB aggregate image input for collections; single-page capture remains 32 MiB). No publisher JavaScript executes; external citations are not recursively fetched.

Collection preserves original source bytes and identity. It stores exact downloaded HTML in a JSON attachment excluded from model evidence, a static HTML supplement for source extraction, and a new reading PDF with linked contents. All main page sections precede the bounded evidence appendix so an oversized appendix cannot hide later figures. JPEG figures remain JPEG-compressed in the PDF; collection figures retain up to 3,000 pixels on the long edge for zooming (25-megapixel input and 40 MiB PDF limits still apply); missing-image reports retain a bounded failure reason. The previous PDF remains an attachment excluded from model evidence. All new objects are written before one metadata commit; download/render/conflict failures clean up new objects and leave the previous capture usable. The job participates in artifact busy/PDF tracking. Metadata edits are retained; source/PDF replacement or deletion during generation rejects the commit. Normal attachment limits apply.

Recognized declarative image-series JSON (`order`, `parts`, `docs`) supplies panel labels, quotes and source URLs without script execution. Unknown interactive payloads remain partial. Collection reports per-page provenance/hashes, selected page count, missing figures and evidence truncation. Evidence is bounded to 1 million characters/1,500 blocks; rendering remains subject to existing image and PDF limits. Static copies do not imply that all cited documents were downloaded or all interactions reproduced. Summaries remain bounded source excerpts. No automatic migration of old summary flags or alteration of existing user captures occurs.

Verification: `linked-capture.test.mjs` covers discovery, coverage, declarative evidence, preservation, failure rollback, target restrictions and concurrent source changes; `reading-pdf.test.mjs` exercises real PDF rendering/extraction. Tests use disposable stores and injected transports, never the user's library.

2026-11-26: Desktop artifact detail exposes “Plan with this artifact”, emitting `atlas:planning-open {source:{type:'artifact',id,title}}`. The Planning host stages a removable current-graph source pill and opens the composer; the shortcut does not create a task or mutate artifact metadata.

2026-11-26 — Plan and Suggest topics use accessible SVG icon buttons with the same 44px sizing as adjacent artifact actions. Plan keeps its staged-source event contract; suggestions still require explicit Apply and do not create Planning items.

2026-11-26 — Topic suggestion requests retain the icon button in all states: a spinner and `aria-busy` during work, then the original SVG on success/failure. Accessible labels/tooltips carry Suggest more / Retry wording. Existing chosen topics survive additional requests and failure. The native fixture verifies both completion and failure restore the icon rather than visible text.

### 2026-11-26 — Summary completion after discard
Title/summary jobs no longer apply results to a deleted artifact. A discarded Inbox tombstone remains unchanged when an in-flight generation finishes, and the job settles normally. Restore can schedule pending enrichment through the existing path. A deferred fake-provider test verifies discard during generation without real provider calls.

### Hugging Face Spaces — 2026-11-28
`space-capture.mjs` resolves a single observed HTTPS `*.hf.space` iframe from a bounded 2 MiB Hugging Face `/spaces/<owner>/<name>` wrapper. It does not guess a domain, crawl other links, or execute scripts. Every retrieval still uses the public-address/redirect-checked capture adapter. Missing/ambiguous embeds and retrieval failures fail explicitly, never save the wrapper as the article. Original URL remains the Space URL; final URL and document metadata retain the article location for relative assets and provenance. Dedicated capture routing makes the same backend behavior available to Inbox and the Chrome extension. Repository/file subpages remain ordinary URLs.

### 2026-11-28 — Draft isolation and publisher originals
Inbox uses a separate instance under `Inbox/Drafts`; saved-store URL deduplication cannot promote it. `has`, `inspect`, `copyFrom` and `purge` provide the explicit transfer boundary. record-transfer.mjs verifies hashes before destination publication, retains IDs, and removes only source objects no longer referenced, including historical PDFs/attachments. `init({resume:false})` supports controlled offline repairs without launching enrichment on unrelated records. Artifact routes accept an optional ID-store resolver for draft preview; collection and Trash requests remain saved-store-only.
Hugging Face article capture records a uniquely linked same-origin publisher PDF. Reading PDF uses those original bytes instead of reconstructing the page; saved source HTML remains separate. Generic reading copies preserve preformatted code whitespace. Publisher PDFs are static snapshots, not executable interactive pages.

2026-11-28: Interactive URL intake checks saved-source identity before ingestion and returns HTTP 409 `{duplicate:true,artifactId,error}` without modifying the saved artifact. Desktop intake offers to open it; Chrome’s native adapter asks before navigation. Inbox collection reports the duplicate with an explicit open action instead of creating a draft. Fragment-only URL differences match; Trash and unpublished drafts do not trigger this warning. Internal capture-tool URL reuse retains its existing API semantics.

2026-11-29: Ordinary X posts and Articles share the 40-image capture budget. A verified seven-photo post invalidated the former four-photo assumption. Referenced media are saved in attachment order; per-image 8 MiB, total 64 MiB and decoded-pixel limits remain enforced. Over-limit errors report the count and supported maximum.

### Podcast transcript supplements — 2026-11-29
`podcast-supplements.mjs` owns a graph-runtime service injected with the configured browsing conversation client, same-provider restricted verifier, public-address-checked capture adapter and saved-source extractor. The artifact toolbar's headphone/transcript icon opens search; candidate cards require explicit **Add transcript**. Research is limited to exact podcast episode transcripts, matching show/guest/title/date/topic evidence and rejecting ambiguous matches, show notes and unrelated episodes. It never invents a transcript or silently switches providers. The corrected All-In Libsyn / PodScripts example was inspected through the real public capture adapter.

POST `/api/artifacts/:id/podcast-supplements` with `{}` discovers candidates; `{token}` attaches a verified candidate to the existing artifact using the supplemental-file contract. Search alone does not persist or create artifacts. Current-graph read-only guards apply. Drafts must be saved first. Candidate data is bounded to three 2 MiB pages per search, 30 cached candidates and a 15-minute TTL; searches for the same store/ID share a job. Identity/store binding, source-change checks, deletion checks and atomic URL deduplication prevent wrong-record, stale and duplicate attachment. Runtime busy/drain includes searches. Restart clears unsaved candidates.

`podcast-transcript.mjs` preserves PodScripts' timestamped dialogue spans, which the general paragraph reader misses, and otherwise reuses article extraction. No scripts execute. Full extracted text is saved as a plain-text supplement with source URL/retrieval date, leaving original bytes intact and scheduling summary regeneration. `source.attachments[].sourceUrl` is an optional validated HTTP(S) provenance link; the supplement UI exposes it. Sources requiring login/client-only rendering or unavailable to the configured provider fail visibly; no audio transcription, podcast crawling, related-episode attachment or provider fallback is introduced.

Verification: fake-provider tests cover discover-before-save, exact-episode/transcript rejection, failed and oversized retrieval, stale/deleted/expired/wrong-ID candidates, duplicate attachment, preserved original and provenance, and PodScripts span extraction. Route tests cover discovery vs attach. Live example extraction yielded 124 timestamped paragraphs, without saving to the user's library. Model search accuracy remains dependent on configured provider capabilities and retrieved evidence.

2026-11-29 correction: Initial podcast tests injected clients above the role validation boundary and missed unregistered purposes. A failing-then-passing integration now uses createConversationClient/createLlmClient with only the transport faked, covering research, verification and attachment through registered purposes.
Live verification after the contract correction used the configured Codex conversation/generation clients and the user's saved Databricks episode PDF in a read-only adapter. Search and verification returned the matching HappyScribe transcript (71,341 extracted characters). No supplement was attached and no artifact was changed. Full suite: 678 passing tests, including PDF and real-client-boundary regressions.

### Added sorting and Excerpts (2026-11-29)

Artifact Store's sort icon (**Newest saved first**) toggle switches from the publication/event timeline to descending immutable `createdAt` capture time. A saved text revision uses its own edit time in both modes. Metadata changes and enrichment do not move an artifact. The toggle changes only presentation and retains filtering and selection.

**Excerpts**, beside Add artifact in the header, opens a searchable quote list across active artifacts in this graph, newest highlights first; the list renders 40 entries at a time with Show more. `dist/artifacts/excerpts.js` consumes the public Study excerpt endpoint and a supplied active-artifact ID list, never Study storage. Quotes are escaped and links reopen Study at the original annotation. Notes and AI questions are excluded unless the passage was explicitly highlighted separately. Trash/inbox drafts are not included. `added-recency.test.mjs` verifies sorting independently of publication and update timestamps.

### Background podcast research (2026-11-29)

Transcript lookup starts without a modal. Its toolbar spinner follows an in-memory job keyed by API client and artifact/source identity; navigating between artifacts reuses the running job and completed candidates. Ready results appear as a compact View results action, without interrupting reading. Clicking the spinner can show progress, and closing that dialog does not cancel or lose results. Failures stay visible beside the toolbar with the request error and Retry. Attachment still requires Add transcript. Session cache expires before the server's candidate-token lifetime; it is not a durable job queue across app restarts.

The isolated podcast UI fixture covers nonblocking start/completion, navigation during search without duplicate requests, explicit attachment, and visible provider failure/Retry. A live read-only diagnostic against the saved Databricks PDF and configured provider verified matching Happy Scribe and AI Video Transcript sources; no transcript was attached by the diagnostic.

### Editorial layouts without paragraph tags (2026-11-29)

Saved article extraction includes leaf text divs and definition-list terms/values, preserving source order without duplicating semantic paragraphs or container text. Lightbox buttons retain their images while controls are discarded. This fixes EO Magazine's funding-round article, whose body used divs and deal sheets rather than paragraph tags. Regression fixtures cover nested wrappers, inline emphasis, deal details, image ordering and removal of navigation/scripts. Live capture of the reported EO page produced 13,313 text characters and a reading PDF with all 10 images embedded, none missing; video playback is not captured.

### Structured reading-PDF tables (2026-11-29)

Article extraction retains table rows, header cells, line breaks and bounded row/column spans in `type:'table'` blocks, alongside the plain-text projection used for search and model context. `reading-table.mjs` renders bordered, wrapped cells with shaded headers; tables wider than four columns use landscape A4 pages, returning to portrait for article text. This fixes the flattened pipe-separated benchmark tables in the Tiltas recurrent-depth article. Regression checks inspect PDF text coordinates to ensure headers are in distinct columns on a wide page, not merely present somewhere in extracted text. Generated live table pages were rendered and visually checked.

### Deal-sheet layout and explicit time-sort states (2026-11-29)

Definition lists now become paired label/value table rows, rather than separate prose paragraphs. The label column takes 25% of the reading width and values take 75%, with wrapped long values. This supersedes the initial EO extraction fix, which recovered content but did not preserve its compact presentation. A PDF-coordinate regression asserts each label/value pair shares a row; the real Ritzey Therapeutics deal sheet was rendered and visually inspected.

The store sort icon switches between calendar (artifact time) and clock (added time), both newest first. Its tooltip and accessible name identify the current mode and the next click's action. Sort and adjacent selects share a 34px border-box height. `scripts/desktop-artifact-sort-smoke.mjs` verifies both ordering directions and measured equal heights with fixture records.

### Transcript access and reader (2026-11-29)

Candidate verification now requires `sameEpisode`, `transcript`, `complete` and `publicAccess` all explicitly true. Login redirects and visible preview/unlock notices are rejected before verification. The verifier receives the complete extracted dialogue (up to 180,000 characters) plus the visible page ending; longer extracts are rejected rather than silently truncated. Completeness requires positive episode beginning/ending evidence and duration/timestamp agreement when available. This is conservative model-assisted evidence checking, not proof against the original audio; unknown access or completeness produces no attachment token. Tests cover gated long previews, missing verdict fields, incomplete dialogue and endings beyond the former 70,000-character cutoff.

Saved text/plain and text/markdown supplemental files have a lazy inline reader, source and download links. The reader uses the existing attachment endpoint, renders text without executing markup, retains paragraph spacing, and shows fetch failures with retry by reopening. Existing saved files are readable without refetching their external sources. The podcast UI fixture checks loading, failure/retry and inert markup.

### Portable artifact detail styles (2026-11-29)

Artifact-owned button/link styles, form controls, selected flags, hidden/disabled and focus states are rooted in `.artifact-detail` as well as the Store dialog. Workspace hosts the same pane and does not redefine those controls. Store-only layout/upload styles remain dialog-scoped. The isolated `scripts/desktop-artifact-host-smoke.mjs` fixture moves the real pane via mount/release events and compares computed styles across hosts; CI runs it alongside module tests.

### YouTube default-audio captions and transcript lookup — 2026-11-30
Caption selection follows the player default audio track's caption index/language before fallback track order. Dubbed videos can expose many autogenerated languages; the first caption track is not necessarily the original. Direct YouTube transcript lookup uses the same bounded public capture adapter, verifies the video ID, rejects unavailable/partial captions and offers a timestamped attachment for explicit Add. It also works on an Inbox draft without publishing it. No model or audio download is needed for direct captions. Regression fixtures include Bengali-first/English-default dubbed tracks and non-English original audio.

### RedNote browser media — 2026-12-04
Custom capture's explicit `rednote-media` mode accepts a browser-discovered HTTPS CDN URL for a RedNote/Xiaohongshu post. The server downloads with the public URL adapter, validates media signatures/type and a 256 MiB media budget, then commits post text and an original MP4/M4A/MP3 attachment together. The original is playable/downloadable through the existing attachment route; summaries use post text, not invented spoken content. Ordinary custom uploads retain their previous raw-media restriction. Temporary files are removed on save failure. Tests verify exact media bytes, source scope and failure without a partial artifact.

2026-12-04: RedNote CDN metadata may contain HTTP URLs even though playback uses HTTPS. Known CDN hosts are upgraded to HTTPS before fetching; credential-bearing and deceptive hostnames remain rejected. Media stays binary rather than being base64-encoded in memory. Automatic media capture accepts up to 256 MiB; ordinary custom capture retains its 32 MiB limit. Tests cover a 34 MiB attachment and streamed over-limit rejection without any artifact write.

### RedNote date estimation — 2026-12-04
Browser media captures now preserve publication evidence in the primary text: the visible footer label and selected note's validated `note.time` ISO timestamp. Date enrichment already prioritizes explicit post publication metadata. RedNote/Xiaohongshu now also receive the existing capture-year context for yearless publication labels; that inference remains estimated and day precision, never a guessed timezone. The source timestamp takes precedence when present. The share URL's `apptime` is not publication evidence. A temporary-store regression exercises media capture → saved text → date-enrichment input, with the provider faked. Old captures with no recoverable saved date evidence require recapture or a manual date; merely installing this change does not mutate the user's library.

Explicit Estimate Date can also use up to three active saved captures of the identical RedNote/Xiaohongshu 24-character post ID in this store. Share tokens do not change post identity. The enrichment adapter reads their original source evidence (bounded to 12,000 characters each), not prior inferred dates, and supplies each capture's year context and artifact ID. Other posts, Trash and other graph stores are excluded. Concurrent deletion/source changes reject the result. This recovers an existing media capture's missing footer from its earlier printed PDF without modifying either original. Tests cover identity, missing metadata, rejected stale evidence and unchanged originals; the reported earlier PDF was read-only inspected and contains “Nov 6”.


### Caption text encoding — 2026-12-05

YouTube caption capture decodes HTML/XML character references (including a bounded second pass for double-encoded apostrophes) into text before saving, preserving segment offset/duration/language and coverage. New `atlas.youtube.v1` transcripts carry `textEncoding: plain`; readers respect that marker to avoid decoding stored plain text again. Legacy JSON remains byte-for-byte intact and is decoded during offline extraction. `sourceContent` returns optional `textFormat: youtube-captions-v2` for this normalization; composition forwards it to Study for guarded recovery of failed unannotated snapshots. Metadata-only captures retain their existing coverage label. Shared `lib/text-entities.mjs` only decodes text; rendering still escapes HTML. The integrated synthetic-caption regressions live in `modules/studies/captions.test.mjs` and make no network/model calls.

### YouTube creator chapters — 2026-12-05

`youtube-chapters.mjs` owns creator-description timestamp parsing and caption-offset mapping. Capture saves optional `chapters: [{title,startSeconds}]` with `chapterSource: creator-description` alongside the original description. Offline `sourceContent` also derives chapters from older saved descriptions, returning exact text ranges `{title,startSeconds,start,end}` for Study. No source refetch or original-blob rewrite is needed. Titles are decoded as text, never trusted HTML.

Accepted timestamp lists start at 00:00, contain at least three ascending chapters separated by at least ten seconds, and remain bounded to 300 chapters/160 characters per title. Missing/nonmonotonic caption timing, chapters beyond saved captions or zero-width mappings omit section metadata while retaining transcript text. YouTube-generated chapters are not represented as creator-authored. The [YouTube creator guidance](https://support.google.com/youtube/answer/9884579?hl=en) describes the timestamp-list convention. Regression coverage crosses capture → extraction → Study in `modules/studies/creator-chapters.test.mjs`, including legacy saved files and deterministic no-model organization.

2026-12-05 regression audit: `text-encoding.test.mjs` verifies entity layers, invalid references, multilingual/combining/emoji text, literal entity notation in already-plain sources, and a fetched HTML fixture split across every UTF-8 byte boundary. It checks code indentation, table text, script removal and byte-identical saved originals. `extractArtifact` clears chapter metadata when text supplements prefix/combine/truncate the original, since those offsets no longer describe the returned text; image-only supplements keep the exact source mapping. `modules/studies/source-chapters.test.mjs` guards both cases. All captures/providers are injected fixtures, with no external fetch or model call.

### Delete supplemental files — 2026-12-06

Each `supplemental:true` attachment has a trash icon in the shared Store/Workspace detail view. Deletion asks for confirmation, disables competing upload/delete controls while pending, and displays save failures inline for retry. Read-only/locked views cannot delete; original captured files have no removal action.

`ArtifactStore.removeSupplement(id,key)` and `DELETE /api/artifacts/:id/supplements/:key` return the updated artifact. The injected browser API exposes `removeSupplement(id,key)`. Only an attachment owned by that active artifact and marked supplemental can be removed. Commit the attachment-list change before reclaiming bytes; failed persistence preserves metadata and files. Unreferenced objects are deleted, while shared or historical-capture objects remain valid. Missing blobs do not prevent metadata cleanup.

Removal clears the stale summary and schedules regeneration from remaining evidence; an older in-flight generation cannot restore removed evidence. Original content, manual title/date, links, other attachments, historical captures and existing Study annotations are preserved. New extraction and live project context reflect removal immediately, and active attachment/project-file endpoints no longer expose the removed file. Deleting the last text supplement restores the original creator chapter mapping for future Study reads. No new schema or migration is needed.

Regression coverage: `supplements.test.mjs` covers persistence/reopen, remaining evidence, stale generation races, rejected originals/foreign keys/Trash, failed saves, shared/history retention and chapter restoration; `routes.test.mjs` crosses the UI API through real routes and verifies download revocation. The library project-sync fixture verifies live context/file access. The isolated podcast-supplements renderer checks confirmation, errors/retry, read-only/locked guards and duplicate-click prevention.

2026-12-06 deletion follow-up: the reported generic “Not found” came from an older running backend, not a missing attachment. The application previously read UI assets directly from disk and could load the new trash button without restarting the backend. Runtime asset snapshots now pair UI and API revisions; explicit desktop Refresh activates both. Route coverage additionally runs the UI adapter through authenticated `createApplication` dispatch against an Inbox Drafts store, proving deletion never promotes drafts into the saved store. A copied-checkout Electron refresh fixture exercises real API deletion after a backend refresh.

### Supplemental text from chat — 2026-12-06

`artifactChatSupplement({getStore,canWrite})` owns the provider-neutral discussion write adapter. It accepts `{artifactId?,filename?,text}`, validates nonempty UTF-8 up to 1 MiB and a bounded `.txt`/`.md` filename without path separators, and delegates to `ArtifactStore.addSupplement`. Artifact discussions can write only their owner; topic discussions require an explicit artifact ID. Topic notes use their separate note writer. Composition selects saved versus Inbox Drafts storage and enforces Inbox promotion locks and graph read-only policy. Adding text never saves/promotes a draft or creates a separate artifact.

`addSupplement` accepts optional `deduplicate:true` for retries: matching supplemental bytes/hash, filename, MIME type and source URL reuse the existing file under the serialized store commit; the temporary duplicate is reclaimed without triggering another summary. Ordinary uploads retain their existing behavior. Saved text is not trimmed, entity-decoded or rewritten. The tool returns artifact identity and the committed attachment key/name/type/size; existing summary regeneration and live context inventories apply. The inline viewer labels general text “Read text” and transcript filenames “Read transcript.”

Tests cover exact UTF-8/Unicode/literal entities/line breaks, concurrent deduplication, persistence/reopen, original preservation, target/input/read-only restrictions, Inbox locks and failed-persistence cleanup. Discussion integration tests cross the model tool loop into actual temporary artifact stores and on-demand attachment reading.

### Safe source diagnostics — 2026-12-07

URL import and refetch use shared `captureFailure` infrastructure to retain known structured retrieval reasons as concise `CAPTURE_*` codes. Existing Atlas validation errors remain specific; raw integration messages, private URLs and CLI output are never forwarded. Failed source retrieval creates no record and refetch preserves existing bytes/metadata. `capture-failures.test.mjs` verifies the real plugin/store/routes/native/extension chain with authenticated fixture requests and no fallback or partial writes. See [Google Docs troubleshooting](../../docs/GOOGLE-DOCS-TROUBLESHOOTING.md); private access must still be diagnosed on the authorized machine.


### PDF supplements as Study sources — 2026-12-07

`study-source.mjs` exposes `artifactStudySources({ready}) -> {listSources,readSource}` for injection into Study. Artifact owns attachment membership, file extraction and page URL construction; Study never imports Artifact storage. The catalog lists current non-review-evidence PDFs. A selected file is extracted alone with the normal bounded PDF worker (up to 200 pages / approximately 250k extracted characters, labelled partial when capped), bypassing the 48k combined-document budget. The default reader retains aggregate extraction for compatibility.

`GET /api/artifacts/:id/attachment/:key/page/:page?source=<sha256>` serves the same bounded raster/text-layer renderer as primary PDFs, with current attachment membership, PDF MIME and exact hash guards. `layer=text` and bounded `width` behave identically. Deleted/foreign attachments return 404, stale hashes 409; there is no fallback to the primary PDF. Combined extraction clears both chapter and page offsets because its added prefixes/supplement text invalidate the primary's offsets. Original bytes remain immutable.

`study-source.test.mjs` verifies two-file selection, long PDF coverage, page/text identity, stale/deleted/foreign targets and zero source changes. `pdf-pages.test.mjs` continues to cover primary rendering and geometry.

The Study adapter preserves extracted `textFormat` and supplies `markdown` for Markdown MIME types or `.md`/`.markdown`/`.mdown` filenames. This is additive presentation metadata; original text and blobs are unchanged. Study owns rendering and legacy text-format detection. Source adapter tests cover explicit file format and ordinary-text fallback.

### 2026-12-08 — Selectable Type 3 PDFs

Some browser/macOS-generated PDFs have valid text and glyphs but expose nonfinite font ascent/descent. Page rendering now uses a finite ascent, then a finite descent-derived ascent, then an approximate 0.8-em fallback. Previously NaN coordinates serialized as null and Study discarded every span. This changes only the selection overlay geometry; saved PDF bytes, extracted text, page offsets and annotation anchors are unchanged. `pdf-fonts.test.mjs` covers missing/nonfinite metrics; `pdf-pages.test.mjs` renders a synthetic Type 3 PDF through the real worker and checks finite geometry and exact Study anchors.

### Artifact-specific excerpts and Study images — 2026-12-07

The shared Store/Workspace artifact toolbar now exposes an Excerpts icon with the current highlight count. It opens the existing excerpts dialog scoped to that artifact, including its PDF supplements, with an All excerpts shortcut. The header entry retains the full active-artifact collection; Trash and pending Inbox items remain excluded. Both views use the public Study API and source-aware links to the exact highlight. Counts refresh when returning from Study. No AI-question or ordinary note is classified as an excerpt.

`study-source.mjs` additionally supplies stable image key/hash metadata and `readImage(id,key,sha256)` for contextual Study placement. It verifies current ownership and file hash, bounds source bytes/pixels, and returns normalized WebP without modifying saved originals. No network fetch is performed. The placement policy/state belongs to Study. The isolated artifact-host smoke verifies scoped/all switching and identical button geometry in Store and Workspace.

### 2026-12-07 — Suggest document purpose before incidental subjects

Topic suggestion output includes `primaryTopic`, an exact supplied graph path for the document’s main purpose (or empty). This reserves the first of four suggestions before secondary subjects/authors; it still undergoes active-node, exclusion, ambiguity and ancestor validation. For example, a résumé should first map to an available Resume topic rather than only the technologies mentioned in work history. An article about resuming training is not a résumé. The shared generation request/schema is provider-neutral; no model names, private artifact names or forced node IDs enter the implementation. Suggestions remain user-applied, and existing saved choices remain intact. Tests cover primary-topic priority with a custom provider, excluded/invented paths and the empty-primary case.

Manual verification: with explicit user approval, the updated request was run on the affected saved résumé using the configured Codex subscription/economy model. With existing-link exclusions cleared only in memory to reproduce its original unlinked state, Resume was the first result. No artifact or graph records were modified by this check; ordinary tests still use fixtures only.

2026-12-08: HTTP 401/403 from a private ChatGPT Site now explains that URL ingestion has no Chrome sign-in and directs the user to Save to Atlas in the signed-in Chrome tab. No login/error HTML is saved. The extension's loaded-page capture handles these sites without their potentially empty print-only document. The server does not copy browser cookies or bypass site access controls. `capture.test.mjs` covers both refusal statuses.

### UI refresh — 2026-12-09

Portable detail and action styles use public presentation tokens in every host. Store/Workspace actions retain equal geometry and light/dark focus/disabled styling; artifact records, capture and routes are unchanged. See [shared presentation](../presentation/README.md) for tokens and appearance ownership.

2026-12-09 — The portable artifact detail root is transparent so it blends into either Store or Workspace instead of creating a large white rectangle in light mode. Summary/control surfaces retain semantic tokens; source images/PDFs keep their original appearance. The shared-host fixture guards background inheritance and identical toolbar styling in both themes.

### Visual summary evidence — 2026-12-09

`summary-image.mjs` creates transient WebP copies (2,048px longest edge, 64-megapixel decode bound, 32 MiB actual-file ceiling) from saved PNG/JPEG/WebP sources. Originals remain unchanged and no URL is fetched. `extractArtifact` supplies up to four primary/captured/supplemental images in saved order through the shared provider's `images` field, with `imageEvidence` filename/status metadata. Omitted, missing or corrupt images make coverage partial without discarding readable text. Review-import evidence already represented by reviewed text remains excluded.

Image supplements no longer create `[No text extracted]` placeholders, consume document-text budgets, clear creator chapters or mark complete evidence partial merely because OCR text is absent. Text supplements still invalidate original chapter/page offsets. Enrichment explicitly interprets screenshots/charts/diagrams and uses saved source evidence rather than its previous generated summary; date-only estimation retains the saved-summary clue. `summaryGeneration.imageCount` records the number supplied. Actual vision capability still depends on the configured provider; there is no billing/provider fallback or automatic rewrite of existing summaries. Regenerate summary applies the fix to existing artifacts.

`summary-images.test.mjs` covers a post plus two captured and two supplemental screenshots, >4 MiB normalization, unchanged original bytes, stale size metadata, corrupt/missing/excess image coverage and provider payloads. Chapter/date tests now use decodable fixture images. A read-only extraction check of the user-named artifact found four images, no false OCR placeholder and complete coverage; no live model regeneration was performed during that check.

### Codeviz exports (2026-12-10)
`source.type: "app"` is additive artifact provenance. Inbox owns intake/deduplication and injects the existing draft store's `put`/`copyFrom` interfaces. Markdown previews use the existing escaped-HTML Markdown vendor renderer (shared rendering contract only, no discussion state). SVG extraction uses saved title/description/text as partial document evidence; geometry-only SVGs do not claim visual understanding. PNG uses normal image enrichment. `svg-preview.mjs` allows static geometry/labels and rejects scripting, external resources, animation, HTML and CSS; `/content` serves this sanitized copy under sandbox CSP. `/download` retains exact original SVG bytes. This conservative preview may omit CSS styling; original files remain available. `POST /api/artifacts/:id/codeviz` reads the stored source link and invokes composition-injected validated Codeviz launching; the UI offers Open in Codeviz. Tests cover safe previews, original downloads, and the injected launch boundary.

### PDF object filename compatibility — 2026-12-10
`object-file.mjs` resolves an exact extensionless object key first, then `<key>.pdf` only for PDF records when the canonical path is absent. The fallback must be a regular file, not a symlink. It never searches display filenames or falls back from a current contentKey to an older revision. No files or index records are renamed. Original PDF reads/enrichment, content/download ranges, rendered PDF pages, reading copies and attachments use this resolution. Inbox copy/purge resolves the same objects; verified copies retain the canonical destination naming convention.

Missing/unreadable inline PDF files return a sandboxed, readable HTML error with iCloud/offline and permissions recovery guidance instead of a generic JSON document in the preview frame. Download failures return an actionable HTTP error; artifact metadata and notes are unchanged. Regression tests cover extension-only originals, byte ranges, canonical preference, symlink refusal, current-revision selection, verified promotion/purge and missing-file previews. Artifact/Inbox regression suite: 259 tests passed on this change, using temporary fixtures only.

Agent follow-through: discussion original/reading-PDF/associated-file readers and combined supplement extraction also resolve extension-suffixed PDF objects. A real generated PDF fixture verifies source text reaches extraction rather than `pdf-unreadable`, both as an original and a supplement. Existing failed conversation messages are retained; a new read uses the current file.

### Reader and intake fixes — 2026-12-10

PDF extraction accepts a positive pageStart and returns nextPage at its 200-page/250k-character work boundary. Later reads continue from saved bytes. Text extraction retains its 2 MB safety bound and explicitly reports text-extraction-byte-limit; source-partial and response pagination are distinct. Tests extract a 201-page synthetic PDF in two reads.

### Standalone PDF exit — 2026-12-10

Open PDF now requests `?viewer=1` on the original/reading-PDF endpoint. The response is a feature-owned viewer shell (`pdf-view.mjs`, `dist/artifacts/pdf-view.{js,css}`) with persistent Close preview and Back to artifact controls outside the document iframe. Loading errors cannot replace those controls. Close attempts to close a script-opened window and falls back to the artifact URL for normal tabs; Escape exits HTML fullscreen first or closes the preview. Same-origin error frames forward Escape; native PDF plugin focus may consume keyboard events, so the visible exit remains essential. Original bytes, embedded previews and downloads retain their endpoints. Tests cover unavailable PDF content, safe title escaping and close/Escape/fallback behavior.

### Read saved images before summary synthesis — 2026-12-12

Summary generation now asks the configured generation provider to read saved primary/captured/supplemental PNG/JPEG/WebP images before composing a summary. `extractArtifact(item,path,{maxImages,includeImages})` retains the four-image default for existing readers. Summary generation uses text extraction with `includeImages:false` and independently enumerates every saved primary/captured/supplemental image, including review-evidence images. There is no total image-count cutoff. Files are decoded only as each two-image batch is processed, so a long post does not require every decoded image in memory. Unavailable or corrupt files remain explicitly partial. No files are fetched, modified or copied into permanent OCR storage.

`summary-image-evidence.mjs` sends two images per `artifact.read-images` request with at most two requests in flight per summary. The existing summary lane admits at most two summaries. Responses must identify every batch image exactly once and include faithful visible text, a separate visual description, read/partial/unreadable status and limitations. Results are restored to saved order. Each page receives an equal share of a 48,000-character image-evidence budget; truncation is labeled partial. The final `artifact.enrich` request receives text plus indexed `imageReadings`, not another bulk image payload. It must summarize the actual evidence rather than merely acknowledge attachments. This adds bounded model calls for image sources; text-only summaries remain one call. Date-only estimation retains its original direct-image flow.

Malformed results, failed vision calls and wholly unreadable image sets produce a retryable error rather than a successful caption-only summary. A partly readable source can still produce a summary with explicit coverage gaps. `summaryGeneration` retains `imageCount` (saved images considered by the reading stage), adds `imagesRead`, and records bounded `imageReadingCoverage` without storing full transcriptions. The same provider/economy-model selection applies to built-in and custom providers; no billing or provider fallback is introduced. Existing summaries change only through the normal capture/regeneration flow.

Verification: fixtures cover all six pages reaching synthesis, bounded concurrency, reordered provider results, malformed/missing page IDs, unreadable images, immutable originals, and unchanged four-image defaults for other readers. Live verification, when explicitly authorized, runs without writing to the artifact store.

Authorized read-only validation of the reported six-page image post completed in 37.8 seconds using the configured Codex economy model, read all six pages, and returned a substantive summary of all six techniques with `partial:false`. The saved artifact was not rewritten.

2026-12-12 follow-up: summary image enumeration has no total count limit; a 35-image fixture verifies pages beyond the prior ceiling and exact missing-file coverage. Timeline scope buttons now use one rounded group border and borderless inset buttons, verified in light/dark fixtures.

### 2026-12-14 — Inline preview of long original PDFs

Artifact Store and its embedded detail pane use `dist/artifacts/book.html`, `book.js` and `book.css` for an original PDF with at least 100 known pages, or at least 5 MiB when the page count is unknown. This threshold chooses a viewer and never rejects an import. Shorter PDFs, generated reading copies, supplements and the separate Open PDF window keep the native viewer. A text-only snapshot still uses its text preview.

The frame accepts only a saved artifact ID and derives the same-origin content endpoint. Locally bundled PDF.js uses a worker, 512 KiB byte ranges when supported, lazy page initialization and a bounded canvas cache. The frame requests the original independently of the summary and Study extraction budgets. It supports continuous scrolling, page entry, zoom, fit width, selection and on-demand document search. Searching may read the rest of the PDF. External links and scripting are disabled. Original switches to the built-in viewer on the current page for printing, special fonts, forms or other PDF features. Initialization errors fall back to that viewer. The endpoint ignores a canceled inline PDF header probe while retaining other stream errors.

The build-only `atlas-pdf-viewer` alias pins PDF.js separately from the server's unpdf implementation and optional peer resolution. `npm run build:vendor` (also postinstall) stages its API, matching worker, viewer, styles and license under ignored `dist/artifacts/vendor/`. No CDN or external document conversion is used. Run the isolated `scripts/desktop-book-preview-smoke.mjs` to check an actual synthetic 262-page PDF including jumps beyond page 200, selectable text, bounded canvases, search, zoom and handoff.

The existing 256 MiB upload cap, 200-page or approximately 250,000-character PDF extraction pass, and 48,000-character summary excerpt remain independent. The default Study snapshot uses the first extraction pass for a standalone PDF. A summary's pagesRead records extraction coverage, not how many pages the summary model saw. The full saved file is preserved. Event-date estimation is general-purpose and does not identify book editions automatically.

## Calibre library and EPUB sources — 2026-12-14

From a saved PDF, EPUB or book, click the books icon beside Study. Atlas fixes the destination to the current artifact and ranks likely titles using its title and filename. Confirm the book before linking. Click the highlighted button on a linked artifact to manage that book directly.

For library-wide browsing, open **Artifact Store → Calibre → Choose library** and choose the folder that contains metadata.db. Search by title or author and select a book. With **Match by file or create artifact**, you can optionally link an existing topic. Selecting a specific artifact clears that choice. Click **Link book** to confirm. Manage topics for linked books on the artifact page. Reopen a linked book with **Open Study** or select **Check for new formats** to snapshot a newer edition. Existing topic links remain intact. KFX and other formats are visible in the list. Atlas reads EPUB and PDF only.

- `calibre.mjs` owns the installation-local locator, picker and serialized catalogue/link operations. `dist/artifacts/calibre.js` owns the dialog. `calibreLibrary({configDirectory,ready,getNodes,chooseFolder?})` exposes the request handler, busy and settled hooks. The native folder picker is the sole source of new filesystem paths. The renderer supplies UUIDs and an optional existing graph topic ID.
- GET `/api/calibre/list` returns library identity, book IDs, titles, authors, format names and linked artifact IDs. POST `/api/calibre/connect` opens the macOS chooser. Atlas queries a private temporary copy of the SQLite catalogue using read-only Node SQLite. Atlas requests cloud-only metadata.db automatically on macOS. If the catalogue has an active journal or changes during copying, close Calibre and retry. Limits are 256 MiB of metadata and 100,000 format rows.
- POST `/api/calibre/link` accepts `{libraryId,bookId,artifactId?,nodeId?}` and returns `{artifactId,warnings}`. Atlas snapshots only the selected work's usable EPUB and PDF, reusing a matching SHA-256 in this graph. Multiple matching artifacts require explicit selection. A known library/book UUID pair takes precedence over paths and titles. Changed editions receive new attachment keys. Trashed links must be restored. Newly created books skip automatic enrichment. Alternate Calibre formats stay separate from combined document extraction.
- `epub.mjs` uses yauzl and Cheerio to project the spine to UTF-8 text, chapter offsets, local raster references and internal links. Navigation labels prefer EPUB 3 TOC, then EPUB 2 NCX, then headings or document titles. One text-bearing spine item forms one section. Atlas normalizes whitespace and anchors selections in the saved projection. It never serves publisher HTML as a reader document or fetches remote images. Unsupported references are reported. Limits include 64 MiB per EPUB, 5,000 ZIP entries, 150 MiB expanded, 1,000 spine items, 1,000 figures and two million UTF-16 units. PDF fallback uses existing extraction limits.
- `artifactStudySources` exposes format choice, source snapshots and hash-bound raster figures. Unsupported or protected books need a usable alternate format. Missing cloud files can be retried by linking again. Verification uses `node --test modules/studies/calibre.test.mjs` and the isolated Electron check in `scripts/desktop-calibre-smoke.mjs`.


### Calibre shortcuts and search — 2026-12-14

The header and toolbar use the Calibre app icon, copied unchanged from the 128 px image in Calibre’s macOS icon set. The same dialog serves the Artifact Store header and the artifact toolbar in both Store and Workspace. The library-wide picker searches title and author, artifact title and filename, or topic labels. Results page in groups of 50. The first page never limits search. Use arrow keys and Enter or click a result. The artifact-specific picker omits the artifact selector and disables books already linked to another artifact.

**Show in Calibre** posts the saved artifact ID to `/api/calibre/open`. The server verifies the active library UUID and resolves the book UUID to its current numeric ID, then invokes macOS open with the [Calibre show-book URL](https://manual.calibre-ebook.com/url_scheme.html). Calibre identifies the library by its folder name. The caller cannot supply a launch URL. Turning off the integration preserves saved files and links. The shared settings guard rejects catalogue access, connection, linking and launches while disabled. `calibre.test.mjs` and the isolated Calibre smoke test use synthetic catalogue data and a fake launcher.

### Article cards and linked diagrams

The HTML reading PDF keeps adjacent project cards in rows with clickable links. The plain-text projection keeps each label, heading and description in source order. `reading-cards.mjs` measures rows before drawing and falls back to flowing text for oversized cards. A linked figure can use a full-resolution image when the same-origin optimizer identifies that exact image path. The normal public-address checks and size budgets still apply. Verify with `node --test modules/artifacts/article-layout.test.mjs`.

### 2026-12-14 — Local HTML print provenance

`browser-source.mjs` accepts a URL-free local print from Save to Atlas only with PDF MIME type, capture protocol 1, method `chrome-print`, `local: true` and a short path-free title. The artifact keeps the PDF, page title and coverage. It has no original URL to fetch or deduplicate. Standard enrichment applies. Browser URL captures still require HTTP(S). See `browser-source.test.mjs` and the native capture smoke test.

### 2026-12-15 — Write or paste into an artifact

Use **Paste text instead** in Add an artifact, the writing button in a topic timeline, or **Add text** beside supplemental files. All three use `dist/artifacts/writing.js` and the lazy local ProseMirror bundle built from `text-editor.js` by `npm run build:vendor`. ProseMirror supplies structured paste, selection, history, list editing and Markdown serialization. Save stores portable Markdown up to 1 MiB. The editor keeps text formatting and HTTP(S) links and reduces images to alt text. Attach images separately. A blank title uses the first line. Clear **My writing** when pasting someone else's work.

- Create via POST `/api/artifacts` with mode text and format markdown. Topic creation passes one node ID. PUT `/api/artifacts/:id/text` takes title, text, baseTitle and baseVersion (the active object key). Only composed text can be edited. `text-content.mjs` rejects stale saves and preserves prior primary bytes, links and manual summaries. Existing journals and uploads retain their own contracts.
- POST `/api/artifacts/:id/supplements` accepts UTF-8 text/markdown with editableText set to true and optional replaceKey. Replacements require the current composed attachment key. This adds evidence under the parent, without an additional artifact or project selection. Keep the dialog open on save errors.

### 2026-12-15 — Numbered X threads

URL intake saves the selected post by default. Turn on **Settings → Integrations → Automatically fetch numbered X threads** to collect a complete thread before initial enrichment. The server injects the installation preference into both saved and Inbox stores. The standard X URL path, including Chrome dedicated captures, reuses the authenticated root response. It skips reply searches for ordinary posts, replies, and roots known to be older than seven days. An unavailable search, invalid chain or missing reply photo during automatic capture leaves the root available with a retry indicator. Without a token, existing embed capture still applies.

The **X** toolbar button for Fetch, Retry or Refresh calls POST `/api/artifacts/:id/x-thread` on saved X API or embed captures. This explicit step can use X API credits. `captureArtifactUrl` receives the thread option from composition. `x-api.mjs` fetches the root using the existing server credential. `x-thread.mjs` checks for a numbered root and queries [X Recent Search](https://docs.x.com/x-api/posts/search/introduction) for its author's replies in the past seven days. One response of up to 50 candidates must yield a unique ordered chain of 2–25 posts, each numbered i/N and replying to its predecessor. For manual requests, a missing credential, incomplete search, ambiguous sequence or failed photo capture leaves the record intact. Use Add text to attach missing parts manually. Ordinary refetch of a saved thread also requires the complete sequence.

Verify with `node --test modules/artifacts/{routes,x-api}.test.mjs modules/library/project-sync.test.mjs` and `./node_modules/.bin/electron scripts/desktop-writing-smoke.mjs`. The fixtures cover rich paste, editing and conflicts, live project reads, timeline links, six-part X capture with photos and preservation after a failed refresh. No live provider is required.

Chrome print uploads can supply a validated publisher publication timestamp. Atlas records it as a source date during the upload, independent of model enrichment.

### Media transcription

With background enabled, the confirmation closes on HTTP 202. A compact in-app notice shows the current part, completed work and save outcome. The solid progress bar counts only completed parts. You can minimize the notice and continue working. Keep the graph open and Atlas running. The server handles the job even if the artifact closes. Quitting or forcing a backend restart may interrupt a paid request. No automatic retry or restart recovery.

GET /api/artifacts/media-transcripts reports job metadata for this graph. Active work and up to 32 outcomes from the last 30 minutes live in backend memory. No transcript content is returned there. The client keeps pending IDs in session storage for reload, checks once on mount and polls only for pending work. Success appends the reader without replacing other open files. Existing callers without background still wait for the artifact response.

Summary generation gives text linked by transcriptOf priority over other long attachments after retaining source context. Raw recordings consume only a short descriptive label. Excerpts of long transcripts sample through the ending with explicit omission markers. The Summary panel reports included and extracted transcript character counts separately from the combined 48,000-character text budget. Study and the saved files retain their own reading paths. Existing summaries can be regenerated from the attachment without transcribing again.
Use Link / file to upload audio directly, or add an audio or video supplement. On the saved recording, choose Transcribe, select Mandarin or English and review the estimated USD charge. The desktop needs FFmpeg and ffprobe in a standard Homebrew or system bin directory and a separate OpenAI audio transcription key under Settings → LLM provider → Source credentials. Restart after adding the key.

GET /api/artifacts/:id/media-transcript/:attachmentKey probes the first audio track locally. The primary recording uses its content key or artifact ID. POST requires confirmed=true, language en or zh, and matching model label, rate and seconds. media-transcript.mjs extracts up to ten minutes per temporary mono WAV, sends audio through the injected GPT-Transcribe adapter and saves a UTF-8 text supplement only after all requests succeed. Supplements carry transcriptOf and transcriptLanguage. Deleting the supplement permits another paid run. Keep Atlas open during processing. A failed run may incur API charges for processed chunks. Normal summary enrichment applies. Run node --test modules/artifacts/media-transcript.test.mjs.

2026-12-19 revision supersedes earlier raw audio upload deferral. Local audio can be the primary artifact. Raw video still uses supplemental files or capture. dist/artifacts/media-transcript.js owns the confirmation dialog. media-audio.mjs isolates local conversion. media-transcript.mjs checks source ownership, price, language and duplicate submissions. See [decisions](../../docs/DECISIONS.md) for billing and provider rationale.

### 2026-12-19 — Topic suggestion failures

suggestion-jobs.mjs maps provider error codes to fixed messages for background and manual suggestions. Retry suggestions requests a fresh result. Existing failures keep their cached message until retried. Topic matching uses up to four inline images, while summary reading batches all supported image sources. Test with node --test modules/artifacts/store.test.mjs modules/artifacts/suggestions.test.mjs.

### 2026-12-19 — Calibre files stored in iCloud

Link book and Check for new formats request local copies of the selected book’s cloud-only EPUB and PDF on macOS. Atlas validates the path and size before requesting a download and again while waiting up to 60 seconds. Atlas requests both formats concurrently and prefers EPUB regardless of completion order. Browsing downloads metadata.db when needed, never the book files. Missing, empty, symlinked, oversized and pending files have separate warnings. If one format succeeds, use Check for new formats later to attach the other without duplicating the book. Verify with node --test modules/artifacts/calibre.test.mjs modules/studies/calibre.test.mjs.

### 2026-12-19 — Book descriptions

On link or format recheck, read the selected Calibre record's optional comments as plain text into source.calibre.description (up to 8,000 characters). The artifact view prefers a saved summary when present. Adding or removing supplements to linked books leaves that description and summary intact and skips automatic generation. Study source choices mark linked PDFs with book=true so even a PDF Study created before linking can open without AI organization.

### 2026-12-19 — Text revision time

A successful text edit commits textEditedAt alongside updatedAt and the new content key. Capture and event dates stay intact. The Store detail shows Last edited and the Store and topic timelines label the edit in local time. The list API and Workspace also use this timestamp. Older revisions without it retain their original ordering until the next save because general metadata timestamps cannot establish when the text changed.

### 2026-12-20 — Reopen the saved Calibre library

Only a successful catalogue response without a library ID shows setup instructions. A failed initial read offers Retry against the saved locator. Change library remains a separate explicit action. The isolated desktop Calibre smoke test checks recovery without a folder picker after a simulated iCloud delay.

### 2026-12-20 — Active Calibre topic choices

The picker and link handler use the same activeTopics projection in dist/artifacts/active-topics.js. Only topics reachable from an active root are selectable. The handler checks current graph membership after format downloads and returns 409 for stale choices. Existing links survive archival and are available on restoration. The Calibre tests cover archived ancestors, deleted topics and restoration. The desktop smoke test checks the visible choices.

### 2026-12-21 — Inbox promotion, X replies and Reflection figures

The mounted artifact view reloads its record on a matching atlas:inbox-kept event to restore saved actions. Toolbar focus outlines are inset to fit scroll containers.

The manual X action checks for a numbered thread first. Ordinary posts and already complete, reverified threads can include the earliest 50 available direct replies to the root across all pages of X recent search. The seven-day search window may exclude older replies. Preserve the earlier copy if pagination fails. Replies are text only, verified by parent ID, deduplicated and attributed separately in atlas.x.v1 comments and source.commentCount. Automatic thread discovery never initiates comment collection. Empty searches and failed verification retain the saved copy. See x-api.test.mjs.

Reflection blog interactive figures are captured for reading PDFs on Macs with Google Chrome. reflection-figures.mjs permits only same-origin, exact chart paths with no redirects, bounded responses and up to 16 charts. Chrome uses a disposable profile, offline targets and sandboxed script-only frames with a restrictive content policy. No publisher script runs in Atlas or the PDF. The saved PDF shows static figures. Missing Chrome, failed loads or empty renders produce missing-image notices. Verify with reflection-figures.test.mjs and inspect a public reading PDF to check chart dimensions.

X Article extraction keeps the original plain text and returns optional `xArticle` layout metadata. Ordered table entities map to single-space lines only when slot and entity counts agree. Bold ranges require explicit source tags. Combined documents shift these positions by the original filename prefix and omit ranges outside the retained text.

### Capture coverage revision

Automatic browser probes can request readerOnly to avoid public fallback. Refresh keeps plugin sources reader-only and commits only after retrieval. Chrome prints stay snapshots even when all saved pages are processed. Summary metadata adds inputLimit and inputTruncated to distinguish the character budget from PDF page counts. Older records use existing provenance without a migration. See capture-failures.test.mjs and summary.test.mjs.

### Split articles and figure coverage
`article-scope.mjs` chooses the shared reading scope for HTML text and PDF generation. Sibling articles can form one story when figures separate them or a contents list links multiple sections. Explicit feeds, independent post metadata and linked headlines keep the single-post boundary. Video posters are stills. Empty scripted charts and CSS-only figures retain captions and static values with a source link and partial coverage. The shared parser never executes page scripts. Test with `node --test modules/artifacts/article-scope.test.mjs modules/inbox/article-capture.test.mjs`.

### Automatic capture recovery
On URL ingestion and refetch, ordinary HTML up to 5 MiB goes through `capture-recovery.mjs`. The parser looks for omitted siblings in the saved markup. If plausible sections, figures or tables were missed, one bounded economy request can select numbered additions. No generated text or model-provided URLs are imported. Atlas checks that the prior blocks remain in order and that characters, tables or image counts increase without regressing. `source.readingPlan` holds IDs, input length, status and metrics. IDs apply only to matching-length parser inputs. Truncated reads use the baseline scope and no extra IDs. The AI setting only controls automatic recovery, independently of summaries and topic suggestions.

`POST /api/artifacts/:id/repair-capture` rebuilds from the local HTML, including Inbox drafts. Manual repair can use AI after confirmation. Only the reading plan and PDF change, preserving the prior PDF in content history. Existing summaries and Study snapshots remain as saved. Missing upstream content, JavaScript-only visuals, private provider captures, browser print PDFs and oversized HTML need a different capture path. Test with `node --test modules/artifacts/capture-recovery.test.mjs`.

### Writing recovery
The rich editor uses the library writing draft API. New text has one draft per node or general Store entry point. Existing articles and text supplements have separate keys. Close or Escape keeps the draft, reopening the same editor restores Markdown, title and authorship, and Save or explicit Discard clears the working copy. Draft saves do not generate summaries or create artifacts.

### Project discovery summaries

The existing artifact.enrich request asks for a standalone shortSummary (one sentence up to 100 characters) alongside the full summary. Both are written in the same guarded commit. Date-only requests are unchanged. Missing, clipped or overlong short output leaves valid full output intact. Editing the full summary invalidates stale short text. When no shortSummary exists, agent-summaries.mjs maintains local discovery excerpts at 100 and 240 characters. Opening a graph never runs model backfill.

summary-maintenance.mjs handles explicit, graph-local backfill through artifact.short-summaries. It sends indexed titles and existing summaries in sequential batches of up to eight, skips unsupported records and checks for concurrent changes before saving. It never rewrites source bytes, full summaries or user timestamps. Interrupted work resumes by scanning for gaps. Fixtures in enrichment.test.mjs and summary-maintenance.test.mjs cover provider compatibility, cancellation, invalid replies and edits.

Maintenance previews use committed metadata directly to avoid queueing a full inventory read. Only candidate IDs and topic links cross the scope boundary. Both the preview revision and current input are checked before applying results. See summary-maintenance.test.mjs.

### 2026-12-26 · Agent roles and memory access

Directory no longer requests artifact assignments. Shared preferences follow the summarization agent. Date-only estimation, side research, OCR and batch backfill have no added memory. See [Agents](../agents/README.md) for the contract and tests.

### 2026-12-27 · Publication dates on arXiv papers

The generic date excerpt can surface timestamps in a method description and miss an explicit arXiv version stamp. `arxiv.mjs` owns URL normalization, re-exported by `article.mjs`, and first-page version stamp parsing. `extractArtifact` adds optional `paperPublication` from the original PDF before combining supplements. It requires a matching arXiv URL, paper ID, requested version if present, subject and valid calendar day. Conflicting dates are ignored. Bare IDs, upload dates and bibliography dates supply no fallback.

Enrichment uses the saved PDF's version date when the model omits a date or returns a publication estimate. Existing explicit publication metadata and a distinct principal event retain precedence. A complete date avoids an extra research call. Store guards still protect manual edits, manual clears and existing dates. No background migration. Check with `node --test modules/artifacts/{source-date,enrichment,estimate-date,event-date,reading-pdf}.test.mjs`.

Artifact enrichment accepts an optional runTask wrapper covering queueing, image reading, summary generation and date research. Estimate Date appears in Agents as an individual task. A stopped pending summary can be retried. The desktop Edit menu supports Cmd/Ctrl+Shift+V for plain text in the writing editor, including text supplements. Ordinary paste keeps supported formatting.

### 2026-12-28 · Date research on demand

Removed startup discovery because artifacts with existing dates could repeatedly qualify without a stored research version. A summary refresh omits date instructions and the date field from the provider schema. The first summary of a newly captured or refetched source may still estimate a missing date. Verify with event-date.test.mjs, enrichment.test.mjs, refetch.test.mjs and estimate-date.test.mjs.

## 2026-12-28 · Cross-graph copies

`record-transfer.mjs` exposes recordObjects to enumerate the current original, earlier revisions, supplements and ready PDF representations. Library verifies each copy before publishing indexes. Graph links outside the selected branches are dropped from copies. Read and authorship flags are preserved. See modules/library/graph-move.test.mjs. The desktop Edit menu handles plain-text selection copying for styled editors.
