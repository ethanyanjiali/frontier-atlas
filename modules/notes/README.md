# Topic Journal

Journal is multiple editable Markdown entries per topic, available in node details and Workspace. List → read entry → Edit → Save returns to reading. There is no revision/history interface and no Journal-to-discussion button or selection workflow. Each entry shows its automatically recorded last-edited time. Each save persists Markdown immediately and returns to reading. Restricted economical title generation runs asynchronously. A content-version compare-and-set prevents old title jobs from overwriting newer saves; failed jobs keep the saved title. Title-only updates do not change the last-edited time or create content history.

## Ownership and contracts

- `service.mjs`: injected ArtifactStore, getNodes, generateTitle; validates topic existence/archived ancestry. `isBusy` protects active title jobs from backend refresh; `settled()` awaits them in tests. Reads return `titlePending`; the visible reader polls metadata until completion without replacing open drafts. Compatibility routes retain `/api/notes?nodeId=…[&deleted=true]`, POST create; GET/PUT/DELETE `/api/notes/:id`; POST `/:id/restore` for trash recovery.
- `titles.mjs`: injected vendor-neutral LLM, `journal.title`, economy class, restricted JSON response; no browsing.
- `dist/notes/`: Journal UI, graph-scoped writing drafts, safe shared Markdown/diagram renderer. Compatibility events use `atlas:node-view{view:'notes'}` and `atlas:notes-changed{nodeId}`. Reopening an entry restores its autosaved draft after view switches or restart. Save commits the Markdown, Discard clears the working copy. A newer underlying version requires review.
- `tool(thread,args)` supplies discussion `notes` list/read/create/update. Default node is the thread topic. Writes require user intent; version checks are enforced. Existing tool/API names are retained for plugin compatibility.

Topic discussion automatically receives the latest four own-topic journals (bounded 6,000 characters each) on every send, with a catalog of related journals. Agent tools can retrieve additional/full entries or other topics. No manual selection is needed. Explicit legacy references still resolve latest.

## Persistence and failure boundaries

Reuse artifact-owned immutable objects marked `source.note:true`, format markdown and linked topic IDs. Entries are excluded from Artifact Store/timelines; recent work treats them as topic activity. Existing IDs/data and library export/import remain intact. Historical immutable blobs are retained internally for data safety/compatibility, not presented as Understanding-style revisions.

PUT checks `baseVersion` and `baseUpdatedAt`; stale edits return 409 and keep the draft. Backend read-only guard blocks writes. Delete is recoverable through Journal trash. Automatic artifact enrichment never rewrites entries. No graph edits occur.

## Verification and revisions

2026-11-19: Topic notes introduced using portable object persistence. Renamed Journal after user feedback; removed history and context-selection UI, replaced Edit/View toggle with Edit/Save/read, added automatic economical titles and automatic discussion context. Tests cover immutable persistence, stale writes, date/title updates, model failure fallback, archived topics, latest discussion evidence and isolated UI Edit/Save flow.

Journal title policy: first nonempty save generates asynchronously. After an accepted title, regenerate only at ≥2× its saved Markdown character length; shrinking or same-length rewrites do not reset the baseline. Persist `source.journalTitleLength` with the title under the content-version check. Older entries adopt their existing length on the next save; no bulk model calls. Smaller edits preserve the live title even if the editor opened before asynchronous generation completed.

### UI refresh — 2026-12-09

Notes and the shared knowledge-tab chrome use the public presentation palette. Journal ownership, editing and navigation are unchanged. See [shared presentation](../presentation/README.md) for tokens and appearance ownership.

### Reading a journal entry

The reader uses the shared `messageHtml` renderer and `.atlas-prose` styles. Paragraphs and list items share the same body type. Only the edit timestamp uses the smaller metadata style. Use Markdown headings such as `## Next steps` for section titles. Reading an entry leaves its Markdown untouched.

The Electron notes smoke test checks text size, color, spacing, tables, code blocks and narrow layouts inside the details panel in both themes.
