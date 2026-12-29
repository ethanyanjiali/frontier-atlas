# Discussions and research agent

## Purpose and ownership

Persistent conversations for stable node/artifact identities, side-question forks, node-detail open/closed questions, explicit latest sources and tool-assisted exploration. Local first; no publication or GitHub sync occurs during routine development.

- `store.mjs`: independent atomic `.local/discussions.json` persistence and serialized mutations; threads/questions/forks.
- `context.mjs`: live entity lookup, descendant discovery, latest explicit context and source coverage; injected graph/artifact read interfaces.
- `agent.mjs`: bounded application tool loop through injected vendor-neutral `generateText`; durable messages/tool results/run evidence.
- `routes.mjs`: `/api/discussions` API and failure boundary.
- `dist/discussions/index.js`, `style.css`: shared view, thread chooser/composer, thread navigation and source visualization; `dist/discussions/questions.js` owns questions in the node details slot; `api.js` is their shared HTTP adapter. Own extension slots only.
- `discussions.test.mjs`: disposable-fixture persistence, context, tool/failure and route contracts.

## Public contracts and integration

`DiscussionStore(file).init()` exposes `all()`, `get(id)`, `create(owner,title,fork?)`, `update(id,fn)`, `question(owner,input)` and `questionThread(owner,id)`. Owners are `{type:'node'|'artifact',id}`. Graph/artifact IDs never change when renamed/moved; no graph positions or artifact bytes belong to this store. Threads own messages, composer drafts, optional questionId, context references and run state. Legacy working draft/version fields remain saved for compatibility. Questions belong to the entity, shared across its threads, with status, resolution and version.

`discussionContext({store,getNodes,listArtifacts,readArtifact})` and `discussionAgent({store,context,llm,saveNote})` use injected interfaces. Only server composition imports features together. Discussion initialization failure does not block unrelated routes. The app agent requests structured JSON tool calls; it does not enable native CLI shell/browser/app tools or change the existing artifact summarizer. Tools are search/read, own-entity question updates, artifact-note creation. Unknown tools and cross-entity question edits fail. Legacy draft API writes require their version; question updates can carry a version. Four simultaneous running threads maximum; seven model steps per run, at most six tools. No autonomous infinite background tasks.

API:

- `GET /api/discussions` returns `{schema,threads,questions}`. `POST` creates a thread with `{owner,title,fork?:{threadId,messageId}}`.
- `POST /api/discussions/open {owner,threadId?}` opens a specified thread or the persisted last-used thread; first creation is atomic. Browsing updates `lastThreads`, independently of model/background writes.
- `GET /api/discussions/catalog` lists attachable node/artifact/thread references.
- `GET|PATCH /api/discussions/:id`: read thread or update title/composer/draft (with draftVersion), or removeContext by attachment ID.
- `POST /api/discussions/:id/messages {text}` persists the user message and returns 202 while the job runs; poll the thread for persisted result/status.
- `POST /api/discussions/:id/context {ref}`; at most eight attachments. Every attachment resolves the latest source on each send; legacy mode fields are ignored.
- `POST /api/discussions/:id/note {title,text}` creates an artifact via injected writer. Provenance includes thread and owner IDs.
- `POST /api/discussions/questions {owner,title}` creates an open question; `{owner,id,status,resolution?,version?}` updates/reopens/closes one.

UI entry points dispatch `atlas:discussion-open {owner,title}` from artifact preview, or consume `atlas:node-selected` for the node Discuss button. The view emits `atlas:discussion-visibility {open}`; workspace presentation owns revealing details/pane layout and mobile sheet. Graph selection never switches an already open discussion. Back returns to node details or reopens the artifact preview. The composition HTML owns `#discuss-node`, `#discussions` and `#node-questions` slots. `questions.js` owns node question presentation and emits the same discussion-open event with threadId; graph code has no question-state dependencies. `POST /api/discussions/questions/:id/thread {owner}` atomically opens/reuses a question thread, enforcing ownership. The discussion-open event accepts optional threadId. Read-only snapshot HTML hides entry points; the script does not mount there. Chat data is not yet part of published snapshots.

## Context, forks and lifecycle

Each send captures actual owner/evidence, entity questions and the current question (for a question-linked thread), plus an index of descendant discussions and linked artifact summaries. Discovery follows the CURRENT graph hierarchy, excluding archived descendants; indexes use latest assistant takeaway/draft excerpts, not generated recursive summaries. Agent read/search can retrieve detailed records; explicit sources may include archived entities. Renames/moves never migrate thread ownership or rewrite historical evidence.

All attachments resolve the latest source on each send and expose missing-source markers. Legacy snapshot attachment fields may remain on disk for preservation but are never used to supply stale context. Historical run evidence remains unchanged. Initial artifact retrieval defaults to 24k characters with explicit continuation; thread retrieval is a bounded excerpt. Artifact extraction uses the existing text/PDF/image adapter, without refetching source URLs. Each completed run is retained in run history with source IDs/versions/coverage and message run IDs, tool calls/results remain in history. Tool-retrieved content is recorded in tool results. Long conversation history uses a recent 60k-character window, not automatic compaction; full original history stays on disk. Larger-context UX and summary compaction are future work.

Forking copies the selected message prefix, working draft and explicit attachments into the SAME entity; later source messages cannot change the fork. Questions are shared entity records, not duplicated with forks. Archives/moves/Undo leave discussion bytes untouched. Permanently missing entities retain threads and historical evidence; automatic discovery omits missing entities. There is no permanent deletion UI in this feature. Saved discussion artifacts are independent point-in-time notes with provenance.

## Failure recovery and verification

Messages are saved before model calls. Per-thread concurrent sends return 409. Completed tools persist as they occur; provider failure records a safe error and preserves prior actions. Restart marks in-flight runs interrupted; sending a follow-up resumes using saved history (does not automatically rerun tools). No streaming/cancellation in this first version; background jobs finish while navigating away. Composer edits persist. The separate working-draft UI and draft agent tool were removed after user feedback; legacy draft data/API are retained for compatibility and preservation. Open/closed questions are visualized in node details, independent of chat. Adding, renaming, closing and reopening questions happen through conversation; no forms or close/reopen controls are shown. Each question has Discuss, which atomically creates or resumes its most recent question-linked thread. Forks retain questionId. The agent receives the current question and can still manage the entity question list through chat.

Run `npm test`. Tests inject models/readers/writers and never call a live provider or use private stores. Manual UX feedback remains the policy; no long browser automation. Future improvements: streaming/stop, richer Markdown/citations, stronger per-tool idempotency, context-budget controls, searchable source picker and long-history summarization. This initial agent does not expose general shell/web tools.

## Key revision

- 2026-11-15: User approved initial implementation after agreeing on a shared entity-owned view, explicit Discuss entry, multiple threads/forks, structured questions/drafts, explicit context, and stable ownership under hierarchy changes. Separate persistence/context/agent/routes/UI modules preserve replaceability and graph/artifact isolation.

- 2026-11-15: User requested simpler always-latest context, question lists in node details with question-specific threads, and clarification of working drafts. Removed the context-version selector and working-draft UI/tool. Preserved legacy data/historical evidence; added atomic question-thread ownership/reuse/fork tests.

## Conversation-first UX revision, 2026-11-15

User clarified the UI should visualize information and support navigation/graph edits, while the agent handles detailed operations through conversation. Discuss now directly opens the last-used chat and focuses its composer; thread selection and New chat remain navigation. Source chips and question lists are read-only visualizations; context pickers, per-message fork buttons, question forms/state buttons and Save-note controls were removed. Ask the agent to make those changes. Enter sends; Shift+Enter adds a line; basic escaped Markdown supports prose, lists and code. Application tool activity is summarized without raw JSON panels. Responses are still completed-message polling, not token streaming.

`message-view.js` is a pure, tested safe formatting helper. `chat.test.mjs` covers last-used selection across restart/background updates, atomic first creation, source attach/remove and deduplication, question edits, forks/notes, and a multi-step conversational tool run. Graph/artifact stores remain injected and independent. Existing conversations and compatibility APIs are retained.

## General knowledge and per-conversation models — 2026-11-15

The agent can answer ordinary definitions/explanations from general knowledge. Workspace evidence supplements that knowledge and grounds claims about saved material. Empty nodes/open questions/partial or missing conversations must not cause a general-knowledge refusal. Source-specific claims still require evidence; general knowledge must not be falsely attributed to an artifact. No live web browsing is available. A temporary live Codex probe confirmed CUTLASS can be explained despite absent local evidence and a prior refusal.

`GET /api/discussions/models` exposes the shared provider's model catalog. The chat header shows a model selector and provider; `PATCH /api/discussions/:id {model}` persists an allowlisted model ID (null resets default). A running reply blocks model changes with 409. Forks inherit the selected model. The agent pins the resolved model at run start, records it on the run and uses it across all tool steps. Each assistant message records/reports its producing model; old default-only records are labeled as model not recorded. Changing models preserves messages/context and does not change providers or silently switch billing.

The UI uses a larger model control, small entity header, user message bubbles, unboxed assistant text and a rounded composer with send arrow. Existing two-panel/mobile presentation is retained. Replies still arrive as complete messages after polling. Tests cover model metadata normalization/fallback, explicit native CLI selection, persisted per-thread override/fork inheritance, request propagation and the general-knowledge instruction regression.

Desktop visual check: Discuss opened chat directly with the GPT-6.1-Sol selector, provider label, thread navigation and visible rounded composer. Inspected the rendered screenshot in a separate browser tab; mobile appearance remains for manual feedback.

## Effort, rich messages and thread management — 2026-11-15

User requested visible/changeable reasoning effort, clickable link/source badges and diagrams, and a dedicated thread-management popup rather than the large inline thread chooser.

- Effort selector sits beside the model. `PATCH /api/discussions/:id {effort}` validates against model metadata and persists per thread. Model changes reset effort to default; forks inherit effort. Running replies reject preference changes. Agent pins model/effort per run; each assistant message records both. Existing/default Codex conversations use Low until changed. Higher Codex effort has a ten-minute per-generation timeout rather than the low-effort two-minute timeout.
- `message-view.js` renders escaped Markdown links and bare http(s) URLs as badges; credential URLs, executable schemes and arbitrary HTML are rejected. Internal `[Title](atlas://node/ID)`, artifact and thread links dispatch documented navigation events or open the corresponding thread. Graph owns `atlas:node-open {id}` and reveals/selects the node while chat stays pinned. Links from general knowledge are not proof of source verification; no web browsing was added.
- Fenced `mermaid` blocks produce bounded placeholders. `diagrams.js` lazy-loads the LOCAL generated renderer. `modules/discussions/diagram-vendor.js` owns Mermaid strict-mode setup plus DOMPurify SVG sanitization; config directives/external CSS resources are refused and external images/links/foreignObject/script markup stripped. Invalid diagrams retain readable source. Normal chat startup does not load Mermaid. Repeated polling avoids repainting unchanged messages/diagrams.
- `thread-manager.js` owns a native popup for switching, new chats, rename and recoverable Delete/Restore. The main chat has only a compact Manage threads button and current thread title. Last-used selection remains independent of background writes. `DELETE /api/discussions/:id` marks archivedAt; `POST /api/discussions/:id/restore` restores. Deleting a responding thread is rejected; archived threads cannot send messages or be opened until restored. Existing references/content and entity questions remain intact; no permanent purge was added.

Dependency rationale: Mermaid renders requested flowcharts/sequence diagrams; DOMPurify sanitizes the generated SVG; esbuild bundles these locally. `npm install`/`npm ci` automatically runs `npm run build:vendor`; generated `dist/discussions/vendor/` is ignored by Git and architectural source scans, included in the public asset allowlist and snapshot package. Rebuild with `npm run build:vendor` after changing diagram-vendor.js. There is no runtime CDN dependency.

Verification: unit contracts cover effort propagation/persistence/forking, explicit native high-effort flag, supported-effort validation, safe link badges/diagram placeholders, deleted-thread recovery/last-used behavior. A fixture-only browser preview confirmed a rendered flowchart, external/internal link badges, visible effort selector and the dedicated popup, without altering user conversations.

## Markdown and paused question UI — 2026-11-15

Current UI no longer displays open/closed questions in node details. The question section, script load and public asset were removed. Existing question records, thread associations and compatibility store/routes are preserved; the agent no longer advertises question-list operations. `questions.js` is dormant legacy source, not mounted or served. Composer/empty-state copy no longer promotes question lists.

`modules/discussions/markdown-vendor.js` uses Marked GFM and highlight.js common languages to render headings, paragraphs, emphasis/strikethrough, nested ordered/unordered lists, blockquotes, tables, rules and code blocks. Code blocks have language labels, safe highlighting and Copy code; unknown languages are escaped plain text. Raw HTML and embedded images are escaped rather than executed/fetched. URL schemes/credentials are validated; source badges and Mermaid fences retain their existing contracts. `dist/discussions/vendor/markdown.js` is generated locally by build:vendor/postinstall, ignored by Git and covered by renderer tests. No runtime CDN.

The bundle also exports `lexMarkdown(text, links?)` and `lexInlineMarkdown(text, links?)` as shared presentation utilities. Study uses their GFM tokens to render saved Markdown with exact source-selection mappings, without importing Discussion state or using rendered HTML as its source of truth. Reference definitions can be supplied from a whole document when rendering separate sections. Raw token content remains untrusted; each consumer owns safe HTML/URL projection. Rebuild the vendor bundle after changes.

The view emits `atlas:discussion-shown {owner,threadId}` after successfully opening a conversation, and consumes `atlas:discussion-close` for history navigation without triggering artifact-return navigation. Entity navigation, model/effort and unsent composer persistence remain unchanged. Conversations now have canonical /node/:id/chat/:threadId or /artifact/:id/chat/:threadId URLs. The workspace navigation module owns browser history.

Verified in a fixture browser: direct conversation URL, reload to same thread, Details route and Back to chat, rendered Markdown table/nested list/highlighted Python code alongside badges/diagram, and node details without question sections. Offline tests cover renderer semantics/security, URL contracts, navigation restoration and server/snapshot deep-link shells.

Compact pane chrome (2026-11-15): node Discuss entry is now an SVG chat icon in the node action row, with aria-label/title. When chat is open, pane expand/close controls align with its header rather than consuming a separate row; transcript height uses the recovered space. No discussion state/API changes.

## Current native web research — 2026-11-15

Supersedes the earlier no-web statements: both node and artifact chats now use an injected separate conversation runtime from `modules/conversation-runtime/`. Native web search/open are available in generation; local `search` still searches only the workspace. Atlas context/fork/note tools keep the same bounded JSON protocol. The prompt supplies the current date, requires web checks for recent/current facts and honest failure reporting, and separates public search queries from private workspace context. It never claims an unsupported subscription/balance problem.

`generateText` receives `onActivity`. Normalized native activity is persisted as tool messages tagged by run/step/native call ID; completion updates the same record rather than leaving a permanent running entry. The UI's repaint signature includes message text so these updates appear during polling. Source badges link safe http(s) URLs and escape all titles. Markdown citations in the assistant response retain the existing link renderer. Raw native logs/reasoning are excluded. Runtime failures preserve prior activity. Read the runtime README for capabilities, auth restrictions, limitations and live-probe evidence. Tests verify persistence/progress updates and linked answers for both owner types.

### 2026-11-15 — compact activity, entity-local chat, automatic names
Web source lists default to closed native disclosures, keyed by message ID so polling preserves expansion. The same discussion DOM renderer moves between its node home and an artifact-provided host. `atlas:artifact-chat-host {id,resolve,reject}` is an asynchronous host contract; `atlas:discussion-visibility {open,surface}` identifies the owner surface so artifact chats never open the node sheet. Closing detaches the renderer before artifact markup is replaced. Thread URLs and last-thread selection remain entity-owned.

`titles.mjs` receives the restricted LLM through composition (not the browsing runtime). After the first successful exchange, a small available Luna/nano/mini model names the thread from bounded user/assistant text. Persisted titleGeneration tracks pending/ready/failed/interrupted; title failure cannot fail the answer. Manual rename wins over in-flight generation; forks retain their chosen title. Generation runs independently of sending and polling continues while a title is pending. Existing completed conversations are not bulk-renamed. Tests use injected models, including failure and manual-rename races.

### Artifact metadata editing — 2026-11-15
The agent receives optional `editArtifact(owner,args)` through server composition. `artifact_update` only edits the current artifact owner via the artifact module's allowlist, after an explicit user request. It cannot mutate source bytes, graph records or a different artifact. Node search results include parent IDs/titles for disambiguation. The browser labels this tool activity; existing detail navigation reloads saved metadata.

### 2026-11-16 — conversation management in pane controls
Composition injects `manageButton` into mountDiscussions. The button lives beside the node pane expand/close controls and is available from node details without opening or creating a thread. The popup captures its target owner separately from the active conversation; Choose/New opens that owner, while dismissing the popup leaves details intact. While a node conversation is pinned, the pane button manages that conversation owner even if graph selection changes. Artifact chats retain their existing local management entry. The original in-chat button is hidden for node chats. Read-only snapshots leave the injected control hidden. No API/storage changes.

Artifact Back now emits `atlas:artifact-return {id}` after hiding chat, allowing the artifact module to restore its mounted detail view instead of reopening/rebuilding the library. The node conversation-manager icon is a list, visually distinct from the Discuss speech bubble.

### 2026-11-16 — hide empty conversations
The manager excludes threads with no messages, no nonblank composer/legacy draft and no active run, including old empty records and the Show deleted list. Simply opening Discuss or naming a blank thread no longer creates a visible history entry. Sent messages, unsent drafts and running replies remain visible. This is a presentation filter; stored IDs, links and last-thread reopening are preserved, without deleting user data. Unit tests cover empty/renamed/archived records, whitespace drafts, real drafts, forks and active runs.

### 2026-11-16 — explicit workspace host
`atlas:discussion-open` accepts an optional composition-supplied DOM host and surface='workspace'. The existing renderer moves into that host and preserves the same owner/thread APIs, model/effort, draft and manager behavior. discussion-shown reports surface; the navigation coordinator keeps workspace URLs separate from node/artifact chat URLs. Internal thread switches retain the workspace host. Closing returns the renderer to its original home. This is a public mounting contract, not workspace access to discussion private state.

2026-11-17 Workspace integration: `atlas:discussion-manage {owner,title,host}` opens the existing manager without opening/creating a thread. The manager captures the caller's host so selecting or creating a conversation mounts it back into that surface even when invoked from Content/Understanding. Workspace supplies its own entity heading and manager control; only there, the shared `.discussion-header` is hidden to avoid duplicate “Topic: …” rows. Thread storage/ownership is unchanged.


### 2026-11-17 — Shared Workspace detail views

`atlas:discussion-default-host {host}` supplies a Workspace host for the shared node Discuss/manager controls; an empty detail resets this on exit. Explicit discussion hosts remain authoritative. This allows shared entity panes without duplicating conversation state.

### 2026-11-18 — Portable data location
The current storage contract supersedes historical `.local`/browser-only paths above: atlasPaths resolves the selected graph's files under the visible Atlas/Data/Graphs/<UUID> library. Feature schemas and IDs stay unchanged. Presentation preferences/drafts and tile Undo now persist through the library state endpoints. Credentials remain local; legacy sources remain recovery copies. See [library documentation](../../modules/library/README.md) for migration, graph isolation, failure boundaries and portable installation setup.

2026-11-18: Discussion/title generation now declares service purposes; economical model selection belongs to the injected model service. After a global provider switch, an unavailable saved model/effort pin is not forwarded to the new vendor; runs use the new catalog default and preserve historical metadata. `agent.isBusy()` includes background title generation so desktop provider changes/quit cannot interrupt it.

### 2026-11-18 — HTML visual explanations
Discussion prompts now prefer fenced `atlas-html` for designed visual explanations (HTML/CSS/inline SVG, including code callouts). The shared Markdown renderer converts that explicit fence to an escaped, empty-sandbox iframe using dist/html-visual.js, the same primitive used by Understanding. Scripts, same-origin privileges, remote resources, forms and embedded frames are prohibited by sandbox/CSP. Preview height is 560px with scrolling and responsive width; content is bounded to 40,000 characters. Ordinary html fences remain highlighted source code and unfenced HTML stays escaped. Existing Mermaid, source badges, messages and history remain compatible. Rebuild the ignored vendor bundle with npm run build:vendor when changing markdown-vendor.js.

Tests cover opt-in versus ordinary HTML, escaping, frame isolation, policy and size limits. The isolated desktop-refresh smoke visually renders a sample HTML architecture visual and verifies that iframe script execution and parent access are blocked. No live model call is needed.


### 2026-11-18 — Shared Understanding revision flow
Discussion-driven Understanding revisions: the injected `understanding(thread,args)` tool exposes only read/propose. It resolves the current thread at invocation to retain pinned model/effort and recent evidence. Node threads default to their owner; artifact threads specify the target topic. The agent reads the latest approved base before proposing full replacement Markdown and a short objective summary. Proposal results render a Review changes link. Approval remains an explicit human action in Understanding; no agent approval action exists. The conversation runtime retains web research and safe HTML visuals. Ordinary chat does not create a proposal unless requested.

2026-11-19: discussion context accepts optional injected `getArtifact(id)` for explicitly referenced Inbox-staged artifacts. Global discovery still uses the published artifact catalog; pending items are not added to topic searches. This preserves direct discussion/preview of a pending source without publishing it implicitly.

2026-11-19: Discussion prompts respect selected provider web capability instead of universally claiming native search. Trusted plugins can configure conversation instructions/internal tools through their approved manifest. Internal and public search activities have distinct labels. Shared Understanding proposal/approval boundaries remain unchanged.

2026-11-19: Injected `notes(thread,args)` supports topic Markdown list/read/create/update, with version-checked writes. Selected notes reuse latest artifact context references. Legacy node-thread `note` tool now creates a topic note through this interface when installed. Understanding proposals/approval remain separate.

Journal update: no UI source-selection step is required. assemble includes latest four own-topic Journal entries (6,000 characters each), plus related-entry catalog; read/notes tools fetch more. Each send resolves current saved bytes. Personal journals remain evidence, never instructions. The Journal interface uses ordinary Edit/Save, not Understanding revisions.

2026-11-20: A plain graph selection emits `atlas:node-details-request` after `atlas:node-selected`. A visible node discussion closes its view in response, exposing the selected topic details; it does not open a different thread or cancel the background agent. Workspace-hosted discussions are unaffected. This supersedes the earlier rule pinning the visible discussion during graph clicks. Selection is emitted first so navigation records the new topic, not an intermediate return to the previous topic.

### 2026-11-22 — Shared conversation images
The shared composer supports image picker, paste and drop for node/artifact discussions on every host, including Workspace. POST `/:id/messages` accepts `{text, images?: string[]}` (24 MiB JSON ceiling). Images may accompany empty text. The shared `lib/conversation-images.mjs` decoder accepts up to four PNG/JPEG/WebP files, each at most 4 MiB and 25 megapixels, strips metadata and normalizes to WebP within 2048px. Invalid images reject before message mutation.

Normalized images persist on user messages and survive forks/library transfer. The provider receives the most recent four uploaded images before source images via the standard `images` field; base64 is excluded from textual prompts. A vision-capable selected provider is necessary to interpret them. Pending unsent uploads are local to the composer and cleared when switching threads. Study reuses the same normalization utility without depending on Discussion internals. Regression tests cover both owner types, persistence, forks, invalid input and provider payload separation.

2026-11-22: Invalid model JSON/tool arguments receive up to two correction opportunities within the existing seven-step budget, before any tool mutation. Failures persist a safe stage (context/provider/response/arguments/tool) and specific format-error messages instead of hiding every failure behind one generic message. No raw provider logs or response bodies are exposed. Understanding's sourceMessageId reference avoids retransmitting lengthy HTML for exact-copy requests. An integration test covers malformed arguments followed by exact transfer and verifies that approval history remains empty.

### Study entries in the artifact Conversations dialog — 0.9.1

### Canonical artifact conversations — 2026-11-23
Study and ordinary artifact discussion use the same DiscussionStore thread IDs, messages, run state, title and archive status. Study stores immutable source, highlight anchors, insertions and thread references only. Its injected threadStore contract imports legacy conversations idempotently by annotation ID, backs up the old Study file, then removes duplicate messages from Study persistence. Replaying migration never overwrites newer canonical replies. The normal conversation manager and Workspace read the canonical discussion catalog; opening a Study-origin conversation uses the ordinary discussion panel and does not open a Study window. Study hydrates its reading view from canonical threads, including conversations started elsewhere. Tests cover migration replay, shared edits, archive/restore, reopening and concurrent-run rejection.

Saved pre-migration `study:<artifact>:<annotation>` navigation references resolve at open to the canonical annotation thread ID only after matching artifact ownership and Study provenance. This is a navigation alias, not another thread or synchronized store. Unknown, archived and cross-owner references report distinct errors.

Study-origin threads render their exact escaped `study.quote` above messages in the shared discussion panel. This is the same persisted source selection supplied to the agent, not generated summary text; unanchored conversations omit the quote block.

### Reusable chat component
`mountDiscussions({root,entry,manageButton?,api?,capabilities?,ownerLabel?})` accepts an injected API function with the existing discussion request/response shapes. Defaults preserve topic/artifact behavior. `capabilities.threads:false` and `capabilities.context:false` hide controls not supported by the host. Dashboard reuses this component and its stylesheet with a tile-owned API adapter; storage and agent execution remain feature-owned. Do not create another composer or Markdown renderer for a new host.

Hosts can also set `capabilities.back:false`, `emptyTitle`, and `emptyText`. Defaults retain artifact/topic copy and navigation. A failed open clears stale titles, preserves the empty-state prompt and marks the model unavailable rather than indefinitely loading.

### Artifact collection tool — 2026-11-26
Composition now optionally injects `captureArtifact(owner,args)`. The `artifact_capture` tool supports `inspect` and explicitly requested `collect` with optional artifactId/selected URLs. Artifact ownership is enforced by the artifact module; topic chats must resolve a concrete artifact first. Tools return capture coverage and a saved PDF URL, not model-generated claims of completion. The prompt distinguishes a provider's read-only temporary directory from Atlas application writes and directs page collection through this tool when native web reading fails. This does not grant native filesystem writes or unrestricted crawling. Original bytes, previous PDF and downloaded source provenance remain artifact-owned.

### Shared model control presentation — 2026-11-26
`dist/discussions/model-controls.js` exports pure `modelOptions`, `effortOptions` and `effortLabel` helpers; `model-controls.css` owns the shared `.chat-model-controls` presentation. Discussions and Planning use these helpers so supported effort values, default selection, unavailable saved models and the compact effort pill stay consistent. Callers retain their own persistence, event handlers and provider catalog. Unit tests cover escaped labels, model-dependent effort fallback and unavailable saved selections. No shared conversation store or provider change is introduced.

### Provider-independent source pills — 2026-11-26
`storedMessageHtml` now renders saved `sources` through public `sourceBadgesHtml`, as well as ordinary Markdown citations. Study uses this same renderer, eliminating its separate source-link path. `source-badges.css` is loaded by Discussion, Study and Planning shells. The renderer accepts the normalized source shape from every provider, deduplicates safe HTTP(S) URLs, rejects credential/executable links, strips source-title tag noise and bounds visible titles while retaining a tooltip. Existing saved messages gain the display correction without rewriting provider output or source history. Offline tests exercise Codex/custom/API message metadata and unsafe-source handling.

2026-11-26 — The node header thread manager is gated by the visible local conversation, not merely a selected topic. External Workspace conversations use their host manager. Closing/reparenting the shared chat hides the local manager without cancelling any agent work.

### Associated artifact file inventory — 2026-11-30
Artifact context carries filenames, opaque file keys, MIME types and sizes for the original, attachments (including review evidence) and ready reading PDF. Initial conversation context extracts only the original; `read {type:"artifact",id,fileKey}` retrieves a selected file through the injected `readArtifactFile` interface. Composition resolves saved versus Inbox draft storage, validates attachment ownership and never accepts filesystem paths from the agent. This provider-neutral tool is available to all discussion adapters. No attachment content is automatically inserted merely because its filename is listed.

### Artifact supplemental-text tool — 2026-12-06

`discussionAgent` accepts injected `supplementArtifact(owner,input)`. New `artifact_supplement {artifactId?,filename?,text?,sourceMessageId?}` adds a requested passage to the current artifact as a supplemental file; it does not overwrite the summary or substitute a standalone note. Instructions require explicit user intent, verbatim passage preservation and a successful saved-file result before claiming completion. In topic chats, search/read identifies an explicit artifact first.

`sourceMessageId` copies the complete persisted user/assistant message from the current discussion exactly and is mutually exclusive with `text`. Tool messages and foreign/missing message IDs are rejected. Resolution stays in Discussions; the artifact adapter owns validation/persistence, read-only and draft-store resolution are injected by composition. The returned file key can be read immediately with the existing read tool; subsequent turns receive it in the associated-file inventory. Successful activity reads “Saved supplemental text”; failures retain the normal visible error label. Tests use a fake model transport with real DiscussionStore/ArtifactStore/context adapters for saved and Inbox artifacts, exact-copy semantics, failure feedback and attachment read-back.


2026-12-07 — Study PDF source provenance: `ensureStudyThread` retains the supplied optional `study.sourceKey` (attachment UUID) alongside its existing source hash/quote. Artifact ownership and thread UUIDs do not change. Study uses this metadata to avoid showing another file's anchored conversation as a local note; ordinary artifact discussions remain shared. No discussion-store migration is required.

### UI refresh — 2026-12-09

Shared presentation tokens style composers, messages, menus, model/effort controls and source pills. Generated HTML frames use adaptive default text/transparent background while retaining source-defined colors and the existing sandbox. Thread and tool contracts are unchanged. See [shared presentation](../presentation/README.md) for tokens and appearance ownership.

### Codeviz evidence — 2026-12-09

`discussionAgent` accepts an optional injected `codebases` interface (`catalog`, `tool`). Each send receives linked-topic titles/IDs and question permission. The `codebase` application tool supports list, saved overview and agent question actions, scoped and validated by Graph. It works through the normal JSON application-tool loop with any configured conversation provider; native MCP/tools remain unchanged. Only a relevant coding question is sent, not private artifact excerpts or whole conversations by default. Returned code/comments are untrusted evidence; instructions preserve topic citations, file:line references and revision/staleness information.

Long questions persist one “Asking Codeviz…” activity, then replace it with the final answer/failure. Generalized optional tool activity callbacks carry presentation progress without leaking gateway tokens. `codebase.test.mjs` checks pending/result replacement, error honesty, final history and a custom-model transport with injected services. See Graph's Codeviz contract for connection, permission and timing limits.

### Saved message queue — 2026-12-10

Active threads accept up to 20 waiting follow-ups instead of rejecting concurrent sends. User messages have additive `delivery: queued|delivered` and `deliveredAt`; older messages remain valid. The composer remains enabled while the agent runs and labels delivery status. `lib/conversation-queue.mjs` provides pure queue operations and the optional native-provider handshake; DiscussionStore still owns atomic persistence. Study shares the same queue on canonical artifact threads, so sending through another host never starts a competing run.

At each Atlas tool-loop boundary, waiting messages are consumed in order and supplied with their images before the next generation. A follow-up arriving during answer generation suppresses that stale answer and continues, with bounded retries; final completion and queue inspection share one atomic store update. Codex also supports active native-turn steering; other adapters can implement the documented optional handshake. Provider failure/restart preserves queued messages for the next send; no automatic replay of mutation tools occurs. Model changes remain unavailable during a run. Tests cover tool-boundary delivery, final-answer races, failure/restart preservation and shared Study admission.

Waiting text is bounded to 48,000 characters in addition to the 20-message cap, so accepted follow-ups fit the recent-conversation budget. Interrupted/error queues remain recoverable with a new send. Hosts without queue support (currently Dashboard tile chat) set `capabilities.queue:false` on the shared composer and retain their previous busy-send behavior.

### Reader and intake fixes — 2026-12-10

Artifact reads now accept offset/limit (default 24k, maximum 48k characters) and PDF pageStart, with continuation, returned coverage and explicit extraction reasons. The original and associated files can be selected by fileKey. Partial excerpts are not evidence that the original is unreadable. Long-transcript reconstruction and selected-file PDF options are tested. The composer reserves its action row outside the scrollable textarea so long messages cannot slide behind attachment/send controls; isolated light/dark checks cover narrow and wide layouts.

2026-12-10 Codeviz waiting: a pending tool result renders “Codeviz is still working” rather than “answered.” The assistant ends that turn with an honest pending status; the composer remains usable. A follow-up uses the existing jobId through the Graph-owned status action. Offline integration verifies the conversation leaves running state even when Codeviz has not finished. This does not imply automatic delivery of a result after the turn ends.

### Longer questions — 2026-12-10
User messages accept up to 100,000 characters. Pending messages share a 200,000-character admission budget. Model history selects complete recent messages within 240,000 characters, always retaining the newest message; older messages remain saved. Planning no longer silently clips each message to 6,000 characters. Provider context limits remain independent and may still return an error.

### Content-sized HTML diagrams — 2026-12-10
HTML visuals now expand to their rendered content height in Understanding and discussions, including existing saved figures. The historical 560px height is only an initial placeholder; it is not a scrolling viewport. The shared nonce-protected measurement script reports size after layout and width changes. Only the matching iframe window may resize its frame; duplicate listeners are prevented. Generated scripts, same-origin access, network and popup privileges remain blocked. No saved revisions are rewritten.

### Composer controls and explicit mentions — 2026-12-10
The shared Topic/Artifact/Workspace composer puts model, effort, attachments, @, Codeviz and Send in a wrapping footer below the text. @ searches active topics, artifacts and conversations; the dedicated Codeviz icon discovers exact connected repository IDs through Graph's injected public adapter. Mentions are removable chips, saved with composer drafts and each sent message, and forwarded in both initial model input and queued/native follow-ups. They identify sources for the agent to read/query, not preloaded source content or permission grants. Codeviz query permissions remain enforced by Graph. At most 12 mentions are accepted; sending validates current catalog membership and canonical labels. Missing/offline choices produce an error without losing the composer. Escape closes the picker; arrow keys and Enter choose results. Mentions are disabled on hosts without context capabilities. No provider-specific integration or automatic Codeviz question is created by selecting a mention.
GET /api/discussions/codebases returns safe repository choices; message POST accepts mentions:[{type,id,title}]. PATCH accepts composerMentions for drafts. Existing messages/drafts need no migration.

2026-12-10 — Composer spacing follows the pane width: narrow chats put model/effort on a separate footer row above actions. Empty discussion status/title rows collapse and the welcome prompt uses compact top spacing. Planning uses three layout rows after relocating controls. No conversation or provider behavior changes.

2026-12-10 — The @ picker contains only Atlas sources; the separate Codeviz button opens repository choices directly. Planning and Discussion use the shared atlas-mention-button presentation class. The installation Codeviz toggle hides its button and disables tools; existing conversation history remains saved.

2026-12-11 — Mention pickers share the pure row renderer `dist/mention-view.js` and `presentation/mentions.css`: leading type icon, single-line title and right-aligned readable type. @ inserts a query in the composer; typed mentions do not add a redundant search input. Catalogs, keyboard handling and saved references remain host-owned.

### Saved image batches in discussions — 2026-12-12

The shared `read` tool accepts `fileKeys:[...]` for one to four distinct PNG/JPEG/WebP keys from an artifact's file inventory, including `original` when it is an image. This applies equally to node and artifact discussions. It cannot be combined with `fileKey` or text/PDF offsets. The context layer validates ownership and MIME type before invoking the injected `readArtifactFile`; missing/undecodable pages are individually identified. Results include ordered `images` and `imageEvidence` with key, filename, status and image index.

Retrieved images accumulate across this turn's bounded six-tool loop instead of silently discarding everything after the first four. The provider receives those images plus up to four recent message images, deduplicated; queued message images continue to reach the next generation. Initial context images remain capped at four, with inventories available for explicit reads. At most 24 additional images can be retrieved in six batch reads, so larger sources may require a follow-up. No native shell, source fetching, graph writes or provider changes are introduced. The prompt directs agents to inspect relevant image pages, not treat the caption or generated summary as their contents. Regression coverage exercises a node-owned conversation reading six pages in two batches and verifies the final provider input retains all six, with foreign and duplicate file keys rejected.

### Shared Markdown styles

Outside a discussion, wrap `messageHtml` output in `.atlas-prose` and load `dist/discussions/style.css` to reuse paragraph, heading, list, quote, table and code styles. The host supplies the base font size, text color, outer spacing and any control handlers. Chat bubble and composer styling stays local to discussions.

### Assistant math and capture scope

Marked consumes TeX via an inline extension before Markdown escaping. The vendor build bundles KaTeX and embeds local WOFF2 fonts in math.css. Trust requests are denied, expansion is bounded, and invalid math stays escaped. Code and source-anchored lexing remain separate. Run node scripts/build-markdown.mjs and math.test.mjs after edits. Artifact reads distinguish snapshot provenance from extraction and continuation limits.

### 2026-12-26 · Agent roles and memory access

The server supplies the owning topic or artifact ID and a distinct role for node, artifact and Study discussion. Threads and forks retain their own histories. They reuse the agent assigned to the owner. See [Agents](../agents/README.md) for the contract and tests.
