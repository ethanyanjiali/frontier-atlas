# Projects

Graph-scoped context curation and progress for work performed in external agent clients. Atlas owns the context selection, status, session pointers, user notes and outcomes. It does **not** own project drafts, intermediate files, repositories or deliverable files. Final deliverables may be linked from existing Artifact Store records. Existing artifact summaries are reused. The configured LLM prepares and summarizes manual or automatic progress checks; source summaries are reused.

## Owned files and dependencies

- `dist/projects/memory-guide.js` and `memory-guide.css` provide the **How project memory works** dialog for both setup and active memory views. The question-mark button opens a native dialog with five local diagrams. Working notes distinguishes the four files with managed sections from the generated brief and handoff. Returning agents use the latest matching linked chat in the same folder and should reread the shared notes. Each diagram supplies the same labeled routes to the screen reader and compact layout. It makes no provider calls, reads no project data and stores no settings. Vendor memory is conditional and separate from Atlas recall. Check `scripts/desktop-projects-smoke.mjs` for opening, changing views, narrow layout and keyboard focus recovery.

- `store.mjs`: atomic JSON persistence, optimistic project versions and validation.
- `context.mjs`: live scope resolution, metadata paging, revisions and portable Markdown.
- `service.mjs`: public operations, injected knowledge projection and read-only policy.
- `closure.mjs`: validates saved output references and saves completion records.
- `dist/projects/closure.js`: closing dialog with existing-artifact search/selection; no uploads.
- `state.mjs`: derived Planned/Active state, explicit pauses and terminal outcomes.
- `automatic.mjs` drives the opted-in memory scheduler. `dream-source.mjs` supplies project-scoped evidence and saves optional status after a successful dream.
- `dist/projects/view.js`: shared safe Markdown rendering and presentation helpers.
- `dist/projects/api.js`: request transport, pure shared CONTEXT.md template, preview compatibility and selection fallback. The server re-exports the same template from `context.mjs`.
- `bridge.mjs`: project/session-scoped localhost capability server.
- `routes.mjs`: authenticated desktop `/api/projects` API.
- `adapters.mjs`: client labels and capability declarations (Codex, Claude Code, Grok Build, Antigravity, Other).
- `dist/projects/`: same-window host, renderer and feature-owned styles.
- `projects.test.mjs`: deterministic fixture contracts.

Imports are limited to Projects and shared HTTP infrastructure. `server.mjs` supplies the restricted vendor-neutral generation client, the independent `modules/agent-sessions` adapter, and the graph-local library projection from `modules/library/project-context.mjs` using graph/artifact/Understanding public read interfaces. Projects never edits source stores. A Projects startup error produces a feature-local 503 and leaves graph startup usable.

## User flow

1. Open **Projects** to restore the last opened project in this graph, or its first project if none was selected. Create a named project with an objective when the list is empty. Selection uses the portable `atlas.workspace.project` preference, surviving backend port changes/restarts. Invalid or missing selections fall back to the first project; read-only graphs do not persist selection changes.
2. Use **Choose branches** to return to the graph, select one or more branches and confirm **Add branches**. A selected node also has **Add branch to project** in its toolbar. Descendants are included by default; future topics and artifacts follow that selection. **Add artifact** and **Exclude** handle individual additions and omissions.
3. Inspect the available-source index: existing summary, topic path, date, coverage and filenames. Directly chosen sources are marked Recommended. This is a selection hint, not a model relevance score.
4. In **Overview**, choose Codex, Claude Code, Grok Build, Antigravity or an enabled agent plugin and press **Start**. New memory projects on macOS also offer **Desktop app (GUI)** for Codex and Antigravity. Codex creates a thread in the chosen folder and opens its exact ID. For Antigravity, create a conversation in the app and confirm it in the desktop picker. The default Terminal launch asks for the external working folder, creates one native session and opens Terminal. Atlas remembers its exact ID and folder; the same button shows **Show Codex** (or **Show Claude Code**) while its exact process is running, and **Open** after it exits. It focuses the existing Terminal tab while that exact agent process is running, or resumes the remembered session after it exits. For an attached Claude Code session, use **Change session ID** beside Session, paste a saved local UUID and choose **Switch session**. This pins the exact conversation for Open, Show and history reads. The previous Terminal stays open. Use **Export CONTEXT.md** and ask the new session to read that file if it needs live Atlas access. Previously connected IDs/links remain supported by the API and are resolved to that exact native session; they never fall back to the client's latest session.
5. The first Terminal start supplies a private CONTEXT.md and asks the client to check its live revision before working. Later resumes are silent: they reopen the exact session without submitting the setup prompt again. Focusing an already-running agent preserves its live capability and handoff state; after an Atlas restart, its original connection file is renewed automatically when the owning graph opens, without sending input to the agent. Show/Open can retry renewal after failure or expiry. The optional **Export CONTEXT.md** icon still downloads a portable handoff. The file describes the objective, working agreement, compact source index and authenticated read-only endpoints for browsing context, memory and files.
6. A successful Dream Flow run can update the dated status, blockers and next step from the same chat batch. It never asks the connected agent for a report.
7. Status is Planned until a session has opened (or a prior start is recorded), then Active. Pause and Resume use the versioned project PATCH with status `paused` or `active`. Pause requires an active project with no agent launch, handoff or memory job underway. Ordinary edits preserve a pause. Resuming or closing clears it. No closure entry or final analysis is created by pausing. A newly prepared session whose Terminal launch failed stays Planned; retry reuses its ID. Complete/Abandon icons open a closing dialog with an optional note and up to 50 existing Artifact Store items. Confirming atomically saves the terminal status and final timeline entry with clickable artifact pills; cancelling writes nothing. No files are uploaded or copied, and output links do not expand agent context. Missing, unsaved Inbox or trashed artifacts cannot be selected. Historical title snapshots are preserved if artifacts are later renamed. Closed projects reject new user notes. Reopen preserves previous closure history. Reopen derives Planned/Active again. Legacy Paused records display their derived state and retain their original bytes until the next normal write. There is no stage or status-toggle row.
8. Overview combines current status, agent controls, session details and an expandable CONTEXT.md preview. After closure it shows the closing note, deliverables and final analysis. Earlier outcomes remain accessible when reopened. Context, Memory and Dream Flow have their own tabs.

Branch selection keeps search and the selected-branch pills visible while hiding ordinary graph controls, app launchers and the library rail. Closing/cancelling restores the prior presentation.

The renderer has independent sidebar/detail scrolling, paginated context results and nested Esc handling: dismiss a dialog first, then return to the prior Atlas surface/title. Source and status changes refresh while the page is visible without replacing an open form.

## Live context rules

Selected topic IDs include their currently linked saved artifacts. Optional descendants follow the live hierarchy: newly added child topics and their artifacts appear automatically; moved-out sources leave unless explicitly selected. Explicit artifact selections remain after a graph move. Exclusions always win, including an artifact linked to an excluded branch even if also linked to an included branch. Archived topic branches, Trash and unsaved Inbox drafts are unavailable.

Each request resolves current scope before reading. Stable node UUIDs and artifact IDs are used. Summaries remain discovery hints; the agent must read actual content to verify claims. Source text is bounded to 48,000 characters and reports partial coverage. Full originals, reading PDFs and attachments are available individually through the file inventory. Missing summaries remain marked unavailable; raw audio/video is not presented as a transcript. The context revision includes metadata, summary, full-content revision, knowledge revision and file hashes. Source entries carry individual revisions. The library projection hashes full node description/content and approved Understanding, and full artifact summaries plus saved source/blob/attachment metadata; edits beyond shortened index summaries still invalidate the revision. Canvas positions do not change content revisions. Added/updated/removed counts compare with the last successful handoff.

`knowledge` contract:

- `catalog()` → `{nodes:[{id,parentId,title,summary,...}], artifacts:[{id,nodeIds,title,summary,files,...}], inactiveNodes?:[{id,parentId}], agentSummaries?:Map}` from this graph only. Inactive identities are used only to resolve exclusions; they are never selectable/readable sources or included in the exported index.
- `read({type,id})` → `{title,text,partial,coverage?,reason?,files?}`.
- `file({type:'artifact',id,key})` → `{stream,size}`; keys must belong to the selected record.

## Persistence

`atlasPaths(...).projects/projects.json`, schema 1:

```text
{schema:1, projects:[{
 id, name, objective, status, version, createdAt, updatedAt, startedAt?, autoProgress?,
 scope:[{type:'node'|'artifact',id,descendants?}], excluded:[...],
 sessions:[{id,client,label,url,reference,createdAt,directory?,launchState?,openedAt?,contextFile?,pinned?}], currentSessionId?,
 progress:[{id,at,text,actor,sessionId,contextRevision,report?,model?,provider?,evidence?,kind?:'closure',outcome?:'completed'|'abandoned',artifacts?:[{id,title}]}],
 currentState?:{summary,blockers,nextStep,checkedAt,sessionId,asOf?,origin?,model?,provider?,evidence?},
 activityBaseline?:{sessionId,identity,bytes,modifiedAt},
 progressCheck?:{id,status,sessionId,automatic?,startedAt,finishedAt?,changed?,error?},
 sharedContext:{'type:id':fingerprint}|null, lastSharedAt?
}]}
```

Writes are serialized and atomically renamed. Editing configuration/session selection requires `version` and rejects stale changes with 409. User notes append without replacing concurrent entries. Invalid saved JSON/records are not reset. Library transfer preserves exact project JSON bytes; temporary files and connection files are excluded. The optional `contextFile` is a non-secret local path used to restore the same private handoff after a restart; it does not embed or copy the document. The native adapter validates the path and private directory ownership before use. Credentials are never persisted in this store. Separate graphs have separate stores and connectors.

### Retiring agent reports

On opening a schema-1 store, validate all records first. For supported projects, remove only non-closure records whose actor is agent. Preserve evidence of a project start if activity previously depended on a report. Read-only opens and transfer previews filter in memory. The owning backend persists cleanup with one atomic replacement on writable open, preserving edit versions, update times, user notes, closure history, saved status, and conversation links. The separate memory ledger and Dream recovery files stay intact.

The agent bridge is read-only. Old POST /progress calls receive 404. Renewing a linked CONTEXT.md replaces the instructions in place. Existing desktop conversations can keep using their local notes and refreshed handoff. Dream extracts claims from unread messages. Original working notes feed Current state when enabled, and publication can refresh Overview and the managed sections of working notes.

### Schedule visibility and existing chats

The sidebar moon marks recurring Dreams. Its accessible name and tooltip include the saved trigger type. Read modes separately from the project list to avoid waiting for scheduling or message discovery. Refresh them on view activation, focus and successful schedule changes. Manual tracking and unsaved edits do not enable the indicator.

Overview highlights an instruction update for earlier running sessions in amber. Copy instruction writes plain text directly during the click, with the async clipboard API as a fallback. A green check confirms success for two seconds. A failed write offers a retry. The reminder requires a contextFile on that session and no readOnlyContext marker. A first connection today gets this marker even when the conversation already existed. Renewing an older file leaves its marker unchanged. Working notes and a previous share elsewhere in the project cannot trigger the reminder. A newly linked desktop chat uses the ordinary HANDOFF.md instructions. Desktop clients cannot reliably report whether the linked conversation is open, so the reminder is conditional. Done saves an acknowledgement for that project and session in graph workspace preferences. No agent receives an unsolicited message.

## Desktop HTTP contract

- GET /api/projects/schedules returns a project ID to recurring mode map for this graph on this installation.

- `GET/POST /api/projects`: list/create.
- `GET /api/projects/discover?q=&type=`: graph-local metadata search, at most 50 results.
- `GET/PATCH /api/projects/:id`: current detail/configuration.
- `GET /api/projects/:id/context-preview`: `{filename,revision,markdown,credentialsIncluded:false}`; read-only, no model, store write, bridge startup or credential rotation.
- `GET /api/projects/:id/sources?q=&offset=&limit=`: paginated live context, at most 50 results.
- `POST /api/projects/:id/branches {version,ids}`: atomically add/upgrade whole branches; reject unavailable/excluded/stale selections.
- **Timeline → Add output artifacts** uses `POST /api/projects/:id/outputs {version,artifactIds}` to append saved artifacts to the latest completion entry. The project stays completed and keeps its original date, note and context. Existing links remain intact. The picker excludes current outputs and the service rejects duplicate or stale additions. Each completion supports up to 50 outputs.
- `POST /api/projects/:id/close {version,status:'completed'|'abandoned',note?,artifactIds?}`: validates existing saved artifacts and atomically appends a final entry with status. Stale/duplicate closure rejects 409; unavailable artifacts leave project unchanged. Legacy PATCH terminal-status requests use the same path, without outputs by default.
- `GET /api/projects/:id/agent-status`: `{sessionId,running:boolean|null,reference?}` for the current session only. Read-only, unsupported and failed lookups return unknown, without a model call, focus or store write.
- `POST /api/projects/:id/launch {version,client}`: start/resume the current session in Terminal; returns `{opened:true,sessionId}` or `{cancelled:true}`. An attached session's client takes precedence over the requested client.
- `POST /api/projects/:id/change-session {version,reference}` switches an attached Claude Code connection to an exact, locally saved UUID. The service checks for a single nonempty log via the injected activity adapter before committing. A missing, ambiguous or inaccessible log leaves the existing link intact. Stale versions and operations in progress return 409.
- `POST /api/projects/:id/sessions`, `/current-session`, `/progress`, `/handoff`, `/revoke`, `/disconnect {version}`. Disconnect clears the current pointer and revokes project access; historical sessions and the context selection are retained. The desktop progress route accepts user notes only.

Read-only policy is checked in the service as well as the desktop request guard. An external connection has no access to these configuration APIs.

## External connection contract and limits

Export or Terminal launch lazily starts a separate `127.0.0.1` listener on an assigned port. A random 256-bit Bearer credential grants only the named project's read-only context and authorized memory for one linked session. It is not the desktop's all-API token. Host is validated; browser Origin requests are rejected; no CORS grants. Credentials expire after seven days, disappear on backend restart, and can be revoked with **Revoke context access** or by replacing the connected session. Successful re-export/resume replaces that session's earlier credential; failed stale exports or launches preserve it. No credentials are stored in the library or exported library archive.

- `GET /context.md`: current CONTEXT.md generated through the same template as export; preserves the existing credential and expiry.
- `GET /context`: current objective, status, source count, changes and revision.
- `GET /sources?q=&offset=&limit=` searches scoped metadata. `GET /sources?type=artifact&id=ID` retrieves a single inventory.
- `GET /source?type=&id=`: scoped extracted text.
- `GET /file?type=artifact&id=&key=`: selected immutable file bytes.

`CONTEXT.md` itself contains the connection credential and selected knowledge metadata: keep it out of source control and shared repositories. This file is a downloaded handoff, not an Atlas-managed draft. The downloaded file is a snapshot; the Overview preview and `/context.md` endpoint are live. The tab refreshes after context edits and checks revisions about every 15 seconds while visible. The tab includes selection rules and a detailed source index. The agent checks `/context` before starting or resuming work, reloads `/context.md` when the revision changes, re-reads relevant changed sources and stops relying on removed ones. Atlas cannot force an external client to discard already-read text or automatically overwrite a previously downloaded file. For a Terminal-linked session, graph startup automatically renews its original local connection file after a restart; Show/Open can retry after failure or expiry. The agent must reread that original path. Exported-only clients may need a fresh export. Context selection/content changes alone require neither renewal nor re-export. Existing exported text/previously downloaded files cannot be retracted by narrowing scope.

Clients need file-reading and local HTTP capability. Context handoff is client-neutral. Terminal launch is available for locally installed Codex, Claude Code, Grok Build, Antigravity CLI and compatible installed plugins; native login and a locally accessible session remain necessary. A browser-only remote client cannot reach the Mac's localhost connection; remote relay/MCP, discovery of unrelated existing sessions and integrated agent UI are deferred. Mobile/hosted Projects are not included in this version.

Terminal launch uses the optional injected `sessions.terminal` interface documented in [agent-sessions](../agent-sessions/README.md); Projects imports no native process/AppleScript implementation. Launches are deduplicated per project, honor read-only state and check the project version again after folder selection. The native ID and working directory are persisted as `launchState: prepared` before Terminal opens, so a failed dispatch retries the same session. Only successful dispatch records `opened`, the handoff time and source fingerprints. Failed resumes preserve the previous active credential/handoff. Session replacement is blocked during launch. A working directory is a pointer to external files, not a destination managed by Atlas. Closing Atlas cleans temporary connection documents; Open can renew that original file after restart while focusing the surviving process. The running agent must reread it to use the refreshed connection.

## Graph selection and dream interfaces

The Projects host uses `atlas:graph-pick-mode {active,ids}` and receives `atlas:graph-picked {id,uuid,title}`. Graph owns highlighting and pointer behavior; Projects owns the staging bar, destination picker and commit. Picking does not navigate, change the current node, reparent or mutate graph data. Cancel/Esc discards staged additions and returns to the same project. Panel layout temporarily fills the graph and restores its previous mode. Source selection is committed only by Add branches.

The host exposes activity metadata, pinned boundaries and text-only ranges through the Agent Sessions adapter. Memory owns scheduling and validation. An opted-in dream can return a status snapshot after the memory commit. Projects applies it against the original project version before syncing managed notes. Automatic scheduling uses a single coalescing clock and requires the graph writer lease.

## Verification and revisions

2026-12-27 · Overview supersedes the Timeline and Agent tabs and all earlier progress-check policies described below. The old check endpoint, scheduler and role are retired. Saved status, closures and session links survive. Old autoProgress, progressCheck and activityBaseline fields confer no scheduling authority. The renderer distinguishes snapshots from earlier sessions and keeps the context preview collapsed until requested.

`node --test modules/projects/*.test.mjs modules/agent-sessions/*.test.mjs modules/library/project-context.test.mjs modules/library/transfer.test.mjs modules/desktop/window-title.test.mjs`

Covers scope/subtree updates and exclusions, stable metadata, reuse of summaries, attachment inventory, stale edits, persistence/reopen, corrupted stores, narrowed access, read-only writes, capability isolation/expiry/revocation, binary streaming, rejection of agent writes, failed-export token rollback, routes and library transfer. The isolated `scripts/desktop-projects-smoke.mjs` additionally exercises the real renderer and localhost connection, nested Esc/title restoration and live source membership. No live models or personal data are used. Screenshots are optional diagnostics via `ATLAS_SMOKE_SCREENSHOTS=1`.

- 2026-12-04: First version separates knowledge context from external project files, uses existing artifact summaries and a client-neutral handoff, and makes new branch content visible without re-curating the project.

- 2026-12-04 revision: graph-first curation replaces flat topic browsing; one current session replaces session-list management; LLM-driven progress checks replace manual notes; status uses direct buttons. CLI transport is isolated in agent-sessions and preserves provider interchangeability. Tests inject native runners/providers; CLI help was inspected, but no live personal session was queried.

- 2026-12-05: Replaced cards/status toggles with a flat summary/session/timeline layout, automatic Planned/Active state and explicit closure icons. Graph curation became a selection-only presentation. Added three-day and connected-session activity checks, cooldowns, no-change suppression and persisted current summaries. Tests use fixture sessions, temporary metadata logs and injected clocks; no personal session is queried.

- 2026-12-05 context revision: replaced native Subtopics checkboxes with styled switches and added Agent context, a non-mutating live document view. The authenticated connection now serves live `/context.md`. Full-content fingerprints fix missed changes outside summary excerpts. Regression coverage verifies preview/export generator parity, source edits, removed scope, preserved tokens and UI keyboard controls.

- 2026-12-05 Agent revision: renamed the tab to Agent and moved connection information/actions into it, with compact source/update counts and check/export times. A 404 from the newer preview endpoint falls back to the established project-detail/source APIs and the same shared Markdown generator; permission/server errors remain errors. Revision mismatches retry before rendering. This fixes a newer development renderer against an older running backend without requiring a session or creating credentials. Added graph-scoped last-project restoration and first-project/empty fallbacks. Offline tests cover selection, preview parity and error boundaries; the isolated renderer also checks the legacy endpoint, unconnected Planned project, live sources and persisted reload selection.

- 2026-12-05 Terminal revision: replaced manual UUID/link entry with Start/Resume for one selected native client. Context is passed automatically and resume preserves session identity. `launch.test.mjs` covers cancellation, stale/read-only requests, duplicate clicks, failed launch/retry and credential rollback. The isolated Projects smoke checks the real controls and visible failures with an injected native launcher; it does not open personal sessions or call models.

- 2026-12-05 context regression audit: `modules/library/project-sync.test.mjs` mutates real temporary graph/artifact stores and checks the live authenticated bridge, source/file access and preview revisions. It covers additions/unlinking, Trash/restore/purge, subtree moves/rename/Undo, future subtopics, descendants toggles, overlapping selections, exclusions, supplements, pagination and reopen. The audit found that archiving an excluded branch erased its exclusion from resolution; optional inactive hierarchy identities now preserve that boundary without exposing archived content. Exclusions continue to follow current descendant membership when a child moves in/out.

2026-12-05 refresh fix: the first successful start alone submits the context prompt. Focus occurs before preparation; an already-running process also repairs a prepared-only launch record after interrupted result persistence. Silent resumes retain the same handoff path, including across repeated backend restarts. `terminal-restart.test.mjs` composes the real launcher and Projects persistence for both native clients, uses generated argv rather than handwritten prompt fixtures, and checks credential restoration on failed resume.

Running-state label (2026-12-05): the Agent tab probes status separately from project/context loading, on entry, window focus and visible refresh polling. Show/Open changes only the action label; clicking always uses the existing fresh native check. Responses from an older project/selection cannot relabel the current button. Detection failures retain Open and do not block context loading. Offline contracts cover exact identity and absence of writes/focus; the isolated renderer fixture checks Show Codex and Show/Open Claude Code without real agents.

### Agent switching and launch plugins — 2026-12-05

The disconnect icon replaces the ambiguous Revoke label in the UI. It checks the project version and rejects a switch during launch/progress work, clears the current session and pending check/activity baseline, and revokes all live project capabilities. It does not close the external terminal, delete native histories/work files, or remove project progress/context. The next Start creates a distinct native session for the newly selected client. Historical sessions remain available for conversation history. The legacy `/revoke` API retains its access-only behavior.

`sessions.list()` optionally provides public installed-client IDs, labels and capabilities; fixtures/older adapters use the built-in list. `plugin:<id>` references are portable identifiers. An unavailable plugin cannot fall back to a built-in client. Composition loads only approved enabled launcher definitions; Projects never reads plugin files or executable definitions. Declarative launchers inherit one native protocol. Custom adapters own their session protocol. See the [agent launcher kit](../../examples/private-provider/agent-launcher/README.md).

Progress summary states (2026-12-05): before any successful summary, show no-summary, checking, or failed according to the latest check. Once a summary exists, retain it through subsequent checks and failures. The renderer fixture verifies failure → retry → successful summary, replacing the ambiguous “Awaiting first update” placeholder.

Saved progress errors survive restart until another check runs; restarting alone is not a retry. The error includes the failed-attempt timestamp and an accessible inline Retry action wired to the same progress route as the toolbar. Both actions disable while dispatching; the failed banner disappears when the retry starts. Offline persistence and isolated renderer checks cover restart → visible failure → retry → saved summary.

### 2026-12-07 — Ongoing-session context discovery
The shared handoff explicitly distinguishes live scope updates from expired connections. Agents are instructed to check the live revision, refresh `/context.md` if changed and search `/sources` when the user mentions newly added/changed context, and before declaring evidence unavailable. They must not request another handoff simply because an old source preview omitted an item. Recovery distinguishes 401/restart (reread the original local file, then Show/Open for renewal if needed) from 403 (outside current scope). The bridge uses the same recovery guidance. An integration regression keeps one credential while adding a selected branch, linking new artifacts, editing content and moving sources out of scope. Instructions guide external agents; tests verify availability and access boundaries, not guaranteed model compliance.

2026-12-07: Lowered the session-growth trigger from 64 KiB to 32 KiB so project progress can be reviewed sooner. The one-hour cooldown, five-minute quiet period, three-day fallback and error backoff remain in effect. Boundary tests verify that exactly 32 KiB qualifies and one byte below does not.

### 2026-12-07 — Final outputs and review interval

Projects closes with references to existing saved artifacts, never a new upload entity or owned file. Embedded timeline pills use `atlas-projects-navigate {artifactId}` (same-origin/frame validated), then the public `atlas:artifact-open {id}` event. Standalone pills use `/artifact/:id`. The activity trigger is 32 KiB with a one-hour minimum gap and five quiet minutes; three-day fallback and failed-check backoff remain. Closure fixtures cover persistence, read-only/invalid/stale requests, concurrent closure, reopen, late agent reports and store corruption. The isolated desktop probe covers selection/cancel, final pills and host navigation.

## Agent selection and Antigravity — 2026-12-08

Per-project agent choices persist under `atlas.workspace.project-agent.<project UUID>`. The Library preference validator accepts bounded nonempty dotted segments, so selecting Claude Code, Grok Build, Antigravity or a compatible launcher survives refresh and restart. Preferences remain graph/revision scoped; selection alone starts no agent.

Antigravity uses the installed `agy` CLI and existing native sign-in. Its adapter creates and checks a durable exact conversation via ACP before opening Terminal with one initial context prompt. Open resumes that UUID silently, and Show focuses the matching Terminal tab. Context access, disconnect and project status use the existing shared contracts. Antigravity advertises `terminalLaunch:true`, `progressCheck:true`; manual and three-day automatic checks use read-only saved-history replay through its session adapter. Activity-based checks remain limited to clients with a supported activity probe. Exported context still describes the common progress-report endpoint. Compatible launcher plugins may select the `antigravity` protocol with literal prefix arguments.

The desktop smoke test now uses Library's real preference routes/store instead of accepting arbitrary mock values. It exercises each agent choice across renderer and store reloads, and Antigravity Start/Open/Show with an injected native connector. Native launch/session tests use harmless temporary CLI fixtures. Initial launch acceptance was fixture-only because the CLI was not installed then. December 9 live acceptance verified exact-session history replay against the requested connected conversation; see Agent Sessions for its limits.

### Planning read interface — 2026-12-08
`Projects.planning` exposes `search(query,{sort?})` and `read({graphId,id,offset?,limit?})`, implemented by `planning-sources.mjs`. Composition injects this read-only interface into Planning; Planning imports no Projects store or native-session implementation. Search returns up to 30 current-graph metadata matches across all project statuses. Read returns an evidence snapshot with a JSON text body: objective, derived status, current summary/blockers/next step/check time and current-session attribution, last-check state, client label, and newest-first timeline entries with closure output IDs/titles. Default five entries, maximum 20; a 24,000-character timeline budget stops before the next whole entry, preserving a single long entry. `nextOffset` exposes omitted history and `partial` marks paged coverage. Snapshot dates/version preserve historical provenance.

Reads use the existing owning store, never create a second writer, start a progress check, launch an agent, or open the context bridge. Scope lists, capability tokens, native session references, machine paths, raw report evidence and internal error details are excluded. Artifact output references are discovery metadata; their content requires a separate Artifact read. Graph mismatch fails 403; missing IDs fail 404. Regression tests cover freshness, no-write behavior, graph separation, pagination/long entries, closure outputs, failed checks and prior-session summaries.

2026-12-08 picker correction: project search normalizes accents and allows a lower-ranked title subsequence for single abbreviations of 4–32 ASCII letters/digits, beginning at a word boundary (for example Codeviz → Software codebase visualizer). Literal title/objective/summary matches rank ahead of approximate candidates; ambiguity still requires verification. No stored project rename or alias is implied. The renderer fixture now uses the real Projects projection rather than a canned Codeviz result; the desktop refresh fixture exercises both queries through the real composition root. A normal page reload retains the running asset/backend revision; Refresh Atlas restarts that graph backend to load changes.

## Connection lifetime — 2026-12-08

Projects restores current linked handoffs during initialization, without launching/focusing the agent, changing session identity, recording a checkpoint, changing the last-export time or running a model. Only writable graphs with a saved `contextFile` and non-revoked connection restore access. Startup failures are isolated per project and Show/Open can retry. New connections use a private local Application Support directory; existing temporary paths are renewed in place, including after their child directory was deleted, so existing sessions need no replacement prompt. The bridge still rotates its memory-only token and dynamic loopback port at restart.

Orderly shutdown closes the bridge and replaces its linked connection file with a credential-free offline notice at the same path. While Atlas is closed, an agent can continue with local files and previously read context. The file is connection metadata, never a project draft. `contextRevoked` is an additive persistent boolean; explicit revoke/disconnect must not be undone by startup renewal. Explicit Show/Open or export can grant access again. An abrupt crash may leave an obsolete token on disk, but it has no active server and gets replaced on reopen. Portable exports are separate snapshots and do not have this automatic file update.

`connection-lifecycle.test.mjs` uses disposable files and a real loopback bridge to verify offline notices, same-path reconnection, changed port/token use, rejected old tokens, rejected report submissions, unchanged history/export time, deleted legacy paths, revocation/disconnection and read-only restart. The four-client terminal restart tests separately preserve focus/silent resume behavior. No user's agent session is queried by these tests.

### UI refresh — 2026-12-09

Shared theme assets style the flat project view, tabs, timeline, agent information and pickers. Context selection, agent handoff/progress, status and output references are unchanged. No project data migration. See [shared presentation](../presentation/README.md) for tokens and appearance ownership.

### 2026-12-09 — Continued sessions, checkpoint accuracy and live refresh

Projects passes the prior Atlas summary, timestamp and latest eight bounded deltas to both the native report adapter and the configured summarizer. This prevents a native agent that never successfully posted a checkpoint from treating every report as the first baseline. Evidence preserves the actual native session UUID, optional original anchor and pre-check activity metadata. An unchanged observed history cannot add a reworded baseline or overwrite the existing summary; the successful check time still advances. Reports remain agent claims, not an independent audit of repository files.

A proven Claude continuation contributes growth to the existing 32 KiB / one-hour / five-quiet-minute policy. No user Refresh is needed to trigger that scheduler. There is no fallback to an unrelated recent session. The native adapter exposes an optional resolved reference for the Agent tab without altering historical project-session attribution.

The renderer polls immediately when Projects reopens, the window gains focus, or the document becomes visible; completed background checks no longer wait for the next idle poll. Visible running checks still poll every second and idle views every 15 seconds. Open dialogs and active context searches remain protected from replacement, and responses for a previously selected project are discarded. Tests cover real temporary stores, repeat-report suppression and previous-checkpoint delivery; the isolated Electron fixture completes an automatic check while Projects is closed and verifies the result on reopening without clicking Refresh.

A newly verified continuation with at least 32 KiB of unreported growth and five quiet minutes gets one recovery check even when the last stale-session check was less than an hour ago. After a report from that native ID succeeds, the usual one-hour cooldown applies again. This repairs stale checkpoints on backend startup without requiring a manual check.

2026-12-09 release polish: branch picking retains graph search while hiding navigation and view-switch controls. Search stages the selected branch through the same graph event as a click. Escape from focused search closes it first; the next Escape cancels picking without a write. Agent dates/session/folder use the shared 14px body style; numeric counts retain visual emphasis. The isolated Projects smoke covers search staging and this Escape order.

- 2026-12-12: Separated recorded timeline checkpoints from current-state summaries so a no-change check cannot silently absorb unrecorded progress into the next baseline. Clarified draft/research/decision coverage without claiming actions were taken. Completed checks now show an explicit timeline result. Regression tests cover baseline retention, repeated-delta suppression and visible no-change feedback using isolated fixtures.

### 2026-12-14 — Change Claude Code session ID

The Agent tab can redirect a project to a different saved conversation without starting a new CLI session. An atomic switch creates a new Atlas connection record with `pinned:true` and the original working folder. It preserves earlier session IDs, checkpoint attribution, current project summary and context selection. It resets per-connection check, activity and export state and revokes old access. The session update count starts at zero. Switching sends no prompt, launches no process and copies no previous handoff path. Check progress can run immediately. Export a new handoff to share sources with an existing conversation.

`launch.test.mjs` covers version races, read-only/busy rejection, history, handoff revocation, persistence and silent resume. The isolated Projects smoke exercises cancel, invalid ID recovery and an exact switch using fixture activity.

The view uses presentation/activity.js pollView to pause refreshes while hidden and reduce polling on battery or in an unfocused window. This only affects display refreshes. Verify with modules/presentation/activity.test.mjs.

### Final analysis on closure

Complete and Abandon save the status and closure first. A background job in `final-analysis.mjs` then uses the configured Atlas generation model to assess the outcome, decisions and follow-up. The input includes the objective, closing note, last progress summary, up to 30 recent timeline updates and linked output titles and summary excerpts. It omits raw agent replies, session credentials, unrelated context and original files. It does not launch or resume the project agent.

The report belongs to that closure and leaves the author's note, timestamp and scope unchanged. Adding outputs requests a new report. Identical in-flight requests share a job. Reopening the project or replacing the closure prevents late results from attaching to a new completion. Past reports remain accessible on earlier timeline entries. Planning reads the report as separate AI analysis. Previously closed projects can use Generate analysis without reopening. Atlas does not automatically send historical projects on startup.

`POST /api/projects/:id/analysis` takes the current project version. Project detail exposes `analysisStatus` for polling. Generation errors preserve any previous report and allow retry. If Atlas is interrupted, use Generate or Refresh analysis. Tests in `closure.test.mjs` use synthetic reports and temporary stores.

While the full-window Projects dialog is open, the shell suppresses painting of the underlying map scene without resizing its SVG or changing the camera. The dialog backdrop and frame use the opaque canvas color. The list, detail pane and narrow layout contain scroll momentum. Closing Projects or entering branch selection restores the same map. The desktop presentation fixture checks scrolling and camera restoration.

Projects accepts opaque session IDs for registered custom-protocol plugins and preserves the native UUID contract elsewhere. Agent choices wrap, and launch-only plugins have no automatic or manual progress checks. Disconnect explicitly to change clients.

The Agent preview, connected CONTEXT.md and bridge refreshes share a 12,000-character source index. The preview substitutes placeholders for the URL, bearer token and expiry. Titles and stable IDs get space first, with recommended sources first. The index prefers whole, independently written short summaries of up to 100 characters. Sources without one use local excerpts of up to 240 characters for recommended sources and 100 for others. An entry without an excerpt can still be read by ID. Agents retrieve dates, URLs, topic paths, status, coverage, file inventories and individual revisions through /sources as needed. Scope, access checks and revision fingerprints remain independent of the compact index. The interactive source browser remains paginated.

## Switch agent and Memory

Projects now keeps a single active connection and multiple resumable session references. Use Overview → Switch agent after pausing the previous client. Disconnect still revokes without exporting. A versioned switch, an explicitly archived import or Save chat copy can extend the archive. The target is the most recently opened matching client in the same folder. Native import is offered only for a new destination with a compatible plugin. A return to a running terminal focuses it and asks the user to request the handoff, without keystroke injection. Atlas cannot stop or revoke an external process's filesystem access.

- POST `/api/projects/:id/launch` with `switchAgent: true`, `background: true`, project version, client and optional `surface` (terminal or desktop) returns a handoff key and phase. GET `/api/projects/handoffs` and the project list expose current progress per project. Status is local to the running backend. Dismiss a finished job by posting its key as `dismissHandoff`. Keep the app running during a switch.
- Same-thread Codex switches use Open. For a conversation change, persist new outgoing messages before consolidation so citations survive even a failed launch. A preparation snapshot adds no switch boundary. Wait for the ledger update and managed note sync, then prepare the incoming handoff. On failure the old connection remains active. Retry with the confirmation version or explicitly set `allowStale` to use the last saved memory. This incremental update leaves Dream tracking separate.
- switch-agent.mjs stages the archive, prepares the destination, updates context and activates the new session under the launch lease. An incomplete read needs explicit allowPartial before proceeding. Failed opening retains the old pointer and access. Native CLI creation or opening can leave an external session behind if dispatch or the subsequent disk commit fails.
- memory.mjs owns graph-local Projects/conversation-<project UUID>-<revision UUID>.json. The current projects.json memory.key identifies one cumulative transcript with per-session prefix hashes, message numbers, switch boundaries and coverage. It contains sensitive text, is included in private library transfers and is available to the connected project agent. It is separate from the working repository. Export is bounded (128 MiB archive). Text history can omit attachments, tool results, compacted or unavailable messages. Grok exports are Markdown blocks. Rewritten logs can overlap. A missing committed archive stops switching.
- GET /api/projects/:id/memory reads recorded history and local notes. The scoped agent endpoint GET /conversation accepts after, q and recent=1. Normal pages have up to 20 entries. Recent returns a bounded tail, and older history is searchable. Neither fetch contacts the original model. Archive freshness and accepted memory freshness are independent.
- .atlas/<project UUID>/ isolates projects sharing a working folder. Atlas seeds a gitignore, regenerates BRIEF.md on launch and replaces HANDOFF.md on each switch. The active agent is instructed to maintain STATE.md, DECISIONS.md and PREFERENCES.md. These are editable local files, not enforced model output. No external workspace is copied into the library.
- Selection/exclusions remain authoritative. My writing, explicit selections and objective or recent user mentions by full title/ID promote in-scope artifacts. Stable instructions and summaries precede changing state and credentials for prefix reuse. Provider caches are not transferred.

Verify with switch-agent.test.mjs, agent-sessions/history.test.mjs and the desktop Projects smoke fixture. dist/projects/memory.js owns the switch dialog and read-only history browser.

### Per-project formats
The store envelope schema, optimistic edit counter (version) and project formatVersion are independent. New projects start at formatVersion 2. Unnumbered records are v1 unless the earlier memory implementation saved a memory.key or a session memoryFolder marker. Classification uses saved metadata only. Loading the list does not rewrite the store or inspect workspaces.

Legacy projects can still open their original agent. Memory → Enable project memory submits POST `/api/projects/:id/upgrade-memory` with the current edit version. It preserves sessions, timeline, sources and existing notes. Active checkouts receive missing working files. Closed projects defer setup until a later launch, so a missing checkout does not block enablement. The committed project queues a memory pass even when completed. Test with format.test.mjs and memory-lifecycle.test.mjs.

scopedArtifactIds() returns the union of resolved project artifact IDs across all statuses in this graph. Maintenance uses this set to avoid duplicate calls. Project scope and exclusions apply before the union. The Context tab retains full discovery details.

Pass candidate IDs and topic links to scopedArtifactIds(items) for a lightweight membership check after index initialization. Startup restoration shares one catalog across saved connections and pins each saved session during context refresh to avoid unnecessary history scans. Explicit opens still resolve live context. See launch.test.mjs.

### Opening a synced project list
The Projects frame announces a pending read before JavaScript starts. Loading the list overlaps preference loading. A failed list fetch offers Retry. The projectRoutes readIndex callback makes saved list, project details and source pages available after index validation while connections restore. Writes and agent operations still use full readiness. This keeps slow session files from obscuring saved projects. Check projects.test.mjs and scripts/desktop-projects-smoke.mjs.


### Agent preview parity
An earlier preview rendered full source records, which overstated what agents received. All handoff paths now call the same index formatter, including planned projects without sessions. Older servers missing the preview endpoint use revision-checked source pages until the index is full, with local excerpts when generated summaries are unavailable. Verify parity in presentation.test.mjs, projects.test.mjs, modules/library/project-sync.test.mjs and scripts/desktop-projects-smoke.mjs.

## 2026-12-26 — Adopt an existing session and maintain decisions

To keep long-running projects usable through provider changes, Projects now hosts [Memory](../memory/README.md) in v2. V1 upgrade stays explicit. Projects owns the evidence adapter, archive, session authority, workspace and browser UI. Only Memory owns derived records. A ledger failure leaves launch and resume independent.

- `POST /api/projects/import-session` uses search, suggest, preview and attach. `import-session.mjs` binds an expiring ticket to exact local Codex metadata, the chosen real directory, destination project/version, duplicate status, expected coverage and count. Repeating a link reuses the native ID. Replacing a connection requires confirmation. An imported link starts no terminal, disables automatic checks on connection change and issues no live token. A user-initiated first Open can supply context. Thereafter normal resume behavior applies. The UI is `dist/projects/import-session.js`.
- `GET /api/projects/:id/long-term` loads the current ledger view. POST actions include preview, run, cancel, evidence, legacy review, discard, save, approve, revoke, reinstate, forget, history, restore, schedule, share, override, unshare, sync-preview, sync, archive-preview and archive-chat. Version checks, explicit confirmations and separate preview keys protect changed inputs. The UI is `dist/projects/long-term.js`. Explicit archive actions remain for compatibility. The UI reserves transcript copies for agent switches.
- `memory.mjs` supplies the objective, progress, available working notes and saved conversation. Optional inputs include current chat, first/last message numbers, repository README.md and AGENTS.md, and up to 20 local commit IDs, dates and subjects for a regular Git root. Commit subjects and agent reports are claims. Review actual results before recording completion. No arbitrary path or shell command is accepted. Sync previews three working files, preserves external prose, rejects modified managed sections and rechecks each file immediately before replacement. Multiple file replacements are not a single transaction. Preview again for remaining files after interruption.
- Connected v2 agents can query `GET /memory?q=...&offset=...` with the same private bearer capability. Recall targets 6,000 characters and carries active project claims with origin before permitted graph and personal wording. All search terms must match. Use nextOffset with the same query for later pages and restart if revision changes. Credentials, rejected suggestions and private citations are excluded. Guidance confers no permissions. Memory stays on demand to keep the initial context stable.
- `dream-source.mjs` implements eligibility and change detection. Projects owns native history, session identity, competing work and lifecycle checks. Memory consumes these through callbacks. Sync omits unresolved conflicts and labels entries that need review. The Agents view uses v2 scope names and IDs, scoped summaries and guarded actions. The public `atlas:projects-open` event accepts `{projectId,tab:"memory"}`.
- Verify with import-session.test.mjs, switch-agent.test.mjs, ../memory/*.test.mjs and the isolated Projects Electron fixture. No central agent is involved.

### 2026-12-26 · Agent roles and memory access

Progress reports and final analyses use separate roles. Each receives only selected entries for its project and permitted shared preferences. The external bridge and status question stay independent. See [Agents](../agents/README.md) for the contract and tests.

### 2026-12-26 · One entry point for adding projects

Projects → + opens Start fresh by default. Import from agent lazily mounts the local conversation picker inside the same dialog. Changing modes preserves the form while the dialog stays open. Editing a project does not offer either creation mode. Import uses a new or existing v2 destination, confirms replacements and queues consolidation. Rebuild remains under Maintenance with a usage preview.

`Projects.adapters()` exposes `capabilities.projectImport` from the server's registered session importers. Other clients are disabled, including clients that can resume sessions or migrate an archive on agent switch. Search, preview and attach take a client ID. A missing ID defaults to Codex for older callers. Tickets and duplicate detection use the client and canonical session reference. Verify with import-session.test.mjs and the isolated Projects desktop smoke. No project schema changes.

### 2026-12-26 · Memory triggers

`memory-lifecycle.mjs` queues work per project after successful import, enablement or completion and before opening a different conversation through Switch agent. It checks the graph writer, status, connection and revocation before using scoped evidence. A switch uses the committed outgoing archive. Other events can read available connected history without making an archive. An interrupted request is never replayed at startup. `long-term` reports preparation, processing, coverage and failures. Read-only visits have no model cost.

After consolidation, dreaming or a correction, eligible working notes use the existing hash-checked preview and apply path. Closed, revoked or uninitialized workspaces are skipped. A conflict prevents projection and leaves ledger guidance intact. The UI groups saved entries, with evidence and per-entry actions, optional dreaming, revision history and Maintenance for recovery.

### 2026-12-26 · Rebuilding memory for writing and research

A project can have a working folder with no repository. The recent Memory view returns optional `sourceOptions` hints from file metadata in the current authorized folder. The source picker offers local Git history only for a root containing a .git directory and names eligible README.md and AGENTS.md files individually in the document option. It reads no commit history or document contents for those hints. Preview and run recheck selected sources. Missing or unusable optional material appears in coverage and leaves other evidence usable. Changed coverage or text invalidates a previous preview. Folder access and managed note integrity checks still apply. The preview offers Back with the original selections and an explicit final action. Test with memory-lifecycle.test.mjs and the isolated desktop Projects smoke.

### 2026-12-26 · Observable memory processing

Rebuild preview and progress distinguish the connected project agent from the provider processing memory. Native history may be one of several sources. Project memory keeps the same progress bar, Stop button and expanded sections during polls for the same job. Solid fill uses completed batches only. The moving highlight identifies work in flight, with a static equivalent for reduced motion. Preparation and source verification have no estimated percentage. Test in the isolated Projects smoke with a four-batch fixture.

### 2026-12-26 · Browsing large project memories

`dist/projects/memory-entries.js` groups the existing long-term response by kind. Projects with more than five active entries start with collapsed sections and counts. Each section renders at most one page of five rows. Episodes start with the earliest cited evidence and fall back to creation time for undated entries. Other sections show the newest ledger entries first. Each keeps its own page and open state on the current project object. One full-width box groups these categories. Expanded text shares its left inset with pagination. The actions, pager and count use one right edge even on wide panels. History, maintenance, working notes and handoffs stay outside the box. Category help uses static definitions and examples. Escape dismisses the tooltip before closing Projects. Handoff archive counts only saved messages, independent of the message range used to build memory. Closing or expanding all sections preserves the page numbers. On redraw a shorter section clamps to its last valid page. This is local pagination and never changes recall, stored entries or the provider request.

Working notes show the Markdown files from the project folder. Closed projects retain their workspace files during consolidation. The label and explanation distinguish those files from revised Atlas memory. The isolated desktop Projects smoke covers 40 synthetic entries across five categories, independent paging and disclosure controls.

### 2026-12-27 · Reviewing saved memories

Projects shows the same **Needs review** reasons as Agents. The count filters only this project’s active entries. Filtered groups start expanded with independent paging so returning to all entries preserves the reader’s position. Editing, revocation, evidence access and recall follow the existing rules.

### 2026-12-27 · Background builds and panel recovery

Import suggests the verified session directory before opening the chooser. Directory aliases resolving to the selected folder count as the same place. The user still chooses a directory for a new link.

`GET /api/projects/memory-models` returns the restricted generation catalog. Import attach, setup, rebuild preview and run, and dreaming accept `provider` and `model`. Validate before linking or upgrading. `view.js` owns the shared picker. Display the project agent, memory provider and model separately. A choice on a single build leaves the agent and global settings intact.

The backend continues an accepted build while Projects is hidden. Stop polling on close and refresh progress when the panel returns. Keep Atlas open. Recheck the selected conversation through its original message count so new messages do not invalidate the work. An edited or shortened prefix still fails verification.

The parent owns Close and Retry until `atlas-projects-mounted` announces the frame has installed its own controls. `atlas-projects-ready` still gates navigation after loading project data. The isolated desktop fixture removes a required script, closes the failed panel, restores the asset and reopens. It also checks model selection on retry and completion across panel close. The architecture tests check local renderer imports against the public asset map.

### 2026-12-27 · Review saved guidance

Project memory keeps five categories and a Needs review filter. Inferred entries support inline Approve, Revoke and Forget with pointer and keyboard help. A conflicting entry requires an explicit edit to supersede existing guidance. The overflow menu retains Edit and eligible preference sharing. The normal workspace sync guard applies after approval. The source role and previous evidence remain available. See the [Memory contract](../memory/README.md). The desktop fixture checks direct approval, exclusion, tooltips and responsive alignment.

2026-12-27 · New native messages, incremental changes and timeline checkpoints carry optional original evidence times to policy 5. An archive display timestamp assigned during import stays separate from the citation date. No old conversations are rewritten. The project view shows expandable importance, volatility, support and review guidance per entry. Import, enablement, dreaming and rebuild disclose remote embedding use where applicable. Generation remains a separate model choice. Verify with the portable and Projects memory tests and the isolated desktop Projects smoke.

### 2026-12-27 · Project notes for Codex desktop

An active Codex import offers a checked option to use project memory in the selected folder. Attach receives `connectNotes` and links the native session even if workspace setup fails. A caller that omits the flag retains the link-only behavior. Existing imports and prepared Codex workspaces can use **Memory → Working notes → Connect working notes**. The versioned `POST /api/projects/:id/setup-notes` accepts no destination from the client. Projects uses the attached session directory, preserves supplied notes and skips revoked or closed projects. A successful setup records `memoryFolder` and `agentInstructions` on that session. No bridge, session launch, conversation export, model call or restart is involved in connecting existing notes.

The project root AGENTS.md gets a single stable reference to the private .atlas project folder. Setup rejects overrides, unsafe links, other project markers and changes detected before replacement. Existing instructions stay in place. Only the static block is stripped when reading repository evidence. Files in the checkout persist after disconnect. The user can remove the marked instruction block. A running thread may need a one-time request to reread AGENTS.md.

FOCUS.md contains at most six complete decisions and preferences with a combined text budget of 1,200 characters. Confirmed guidance comes first, then importance and durability. Equal ranks mix old and new guidance. The category files support targeted lookup without loading every entry. Notes synchronization keeps the same edit checks, with no automatic visits to unrelated folders. Verify with memory-lifecycle.test.mjs and the isolated Projects smoke.

### 2026-12-27 · Review counts and working notes

When a project has entries needing review, each category header shows its pending count beside its total. Both use all active entries in the category across pages, including when the Needs review filter is active. Zero counts are muted. Once all flags clear, only totals remain. The counts reuse the same review reasons as the entry rows. Verify with the isolated desktop Projects smoke test.

Working notes displays the file names alongside their labels. Atlas writes saved guidance into managed sections. Local additions outside the markers can supply evidence during a later memory update. Writing a note alone leaves the saved records unchanged.

### Dream Flow · 2026-12-27

Dream Flow is a project tab alongside Overview, Context and Memory. dream-flow.js and dream-flow.css render an interactive dependency diagram and Budget. Only opening the tab loads the local assessment. Leaving it stops presentation updates while dispatched work stays with Memory. The existing long-term POST accepts dream-view (local assessment and run history), dream-preview (explicit local preview of unread or recent chat), dream-now (checked preview key), dream-defaults (versioned installation policy) and schedule with flow true. Trigger mode, note access and enrollment stay specific to the linked project. The host provides demand-scoped Codex deltas, optional working notes and post-publication guarded projection. Existing AGENTS.md instructions remain unchanged. The Budget view aggregates recorded dream usage separately from rebuilds and imports. See [design](../../docs/AGENT-MEMORY-PLAN.md#dream-flow). The unread text threshold is independent of age. Verify the portable scheduler tests and isolated desktop-projects-smoke.mjs.

Project memory uses one branching connector with separate arrows to Consolidation, Needs review and Older entries. Selecting any destination highlights its route back to Project memory. The Trigger inspector edits mode and volume directly. Only automatic dreams require AC power. Manual only counts new text. Next dream shows the current unread batch, effective model and call count. Run once submits the displayed key with `unreadOnly: true`. Before tracking, an initial run can request a confirmed recent sample. Last dream offers Rerun last successful dream when the checkpoint is intact. After an interrupted run with unread messages, Review unread chat refreshes the batch from the preserved position instead. The preview and dispatch both use rerun true. Overview publication cannot remount the inspector. Next dream refreshes the current batch on selection. The renderer checks the tracked chat metadata every 15 seconds while Next dream is visible and idle. A matching `watch` token returns `{unchanged:true}` without reading evidence. Pause checks during form edits and recent-chat confirmation. The Last dream result uses measured duration and calls, plus eligible flags before and after publication. Earlier results without a recorded final count omit the comparison. Shared sources shows chat coverage, working notes and project files. Project memory feeds Consolidation through its own source node with paginated eligible or selected entries. Memory updates shows writes. Rules such as the age ranking use hover, keyboard and tap help beside node titles. The recent-chat path uses the current session identity and native boundary on every read. It excludes working notes as inputs. The normal guarded note projection can still run after a successful publication.

Connected agents can query GET /memory?task=TOPIC for locally ranked guidance. Exact q matching still requires all terms. CONTEXT.md documents the existing authorized source endpoints and the task query. A GUI notes link has no connection credential. A normal guarded sync annotates decisions and citations in the managed Markdown and adds lookup instructions to FOCUS. It never rewrites the AGENTS.md link or indexes code. See memory-lifecycle.test.mjs and the private endpoint test in memory.test.mjs.

### 2026-12-27 · Dream node outputs and age controls

The Older entries inspector saves an optimistic, project-specific `older-policy` through long-term POST. It works without enrolling in tracking. Historical runs use their recorded selection. Consolidation shows actual comparisons, duplicates and evidence additions. Corroboration and forgetting use separate queues and independent numeric limits in Budget. Reconciliation and both review steps can consult permitted shared sources. Open corroboration results and conflicts route to Human review. A version label in Memory and the next guarded working-note sync cautions the reader about applying an observation to a different version. Shared sources controls optional read-only file checks. Verify with presentation.test.mjs and desktop-projects-smoke.mjs.

### 2026-12-27 · Read-only evidence for Dream Flow

`dream-source.mjs` injects an optional `dreamWorkspace(session, p.sessions)` from `dream-files.mjs` for a linked imported or initialized folder. `dream-view` reports the scope and local access, and `dream-files` saves an optimistic on/off choice using scheduleVersion, scope key and provider. Enabling never enrolls or advances a schedule. A grant from another linked conversation remains valid for the same project, provider, absolute path, device and inode. Revocation, detachment or a replaced folder invalidates that match. The new chat retains its own citation key and requires separate consent for consultation. A past run shows selected ranges independently of current access. `memoryEvidence` reopens saved citations against the live file only while access and the session still match. A new staged Dream first captures permitted files locally in a private in-memory view under the existing 32 MiB scan budget. All research and publication checks use that view. Skip files changed during capture and never fill gaps from the live tree. Only selected, filtered excerpts go to the model. Validate the same chat range with the notes captured at dispatch. Ordinary file edits are visible to the next run. A replaced folder, a revoked grant or a changed session still blocks publication.

The initial search is local and heuristic. The guide comes first. Technical claims use shared words, identifiers and file clues across related chat and guide lines, including Chinese text. Search at most 16,000 directory entries, 600 files and 32 MiB with an eight-second soft deadline. Each file can be up to 4 MiB. Skip historical snapshots and app bundles. A repeated chat or working note cannot suppress a technical search. Keep a matching procedure from AGENTS.md alongside the best implementation match and share identical ranges across leads. Read scoped agent hints as local filenames or symbols. Hints never serve as citations. Skip hidden paths, common generated/dependency trees, sensitive names, non-source extensions, oversized files, symlinks and hard links. Reject suspicious excerpts and private-key files. This is best-effort filtering. A matching excerpt can contain private code and goes to the chosen provider. A missing match leaves the question open. No code index or command execution. See [design](../../docs/AGENT-MEMORY-PLAN.md#dream-flow), `dream-files.test.mjs` and the isolated Projects smoke fixture.

### 2026-12-27 · Disabled Dream Flow controls

The Dream Flow inspector places a focusable target around disabled run, pagination, selection and effort controls. The popover explains active restrictions such as competing project activity. An automatic cooldown appears separately in the trigger caption and leaves manual actions usable. Recent dreams in Budget identify the trigger where recorded. Preserve native disabled controls and leave eligibility checks in Memory. Verify with presentation.test.mjs and desktop-projects-smoke.mjs.

A tracked dream can use a partial Codex range only when the reader explicitly confirms complete text and counts excluded images. Other partial ranges block the run and preserve the saved position. New evidence and Shared sources show the image count for the chat range. Test with `modules/memory/scheduler.test.mjs` and the isolated desktop Projects smoke test.

### Connected project diagram · 2026-12-27

The project adapter opts into staged dreams. The default diagram has 41 connections across 26 placements. The readiness indicator and caption show the full unread percentage. Only the ring stops at 100%. Completed steps report their outputs during staged runs. Saved results appear only after publication. Inspectors link each output to its destination. Count verified claims separately from referrals, and deduplicate updates across support, replacement and merge targets. Similarity search · New claims groups matches by claim and links only to Consolidation · New claims. Similarity search · Existing entries keeps each saved pair together, shows its origins and links only to Consolidation · Existing entries. Both searches use the same project embedding index. Corroboration and Forgetting supply findings to the same instance. Only possible conflicts need Reconciliation · Existing entries. Show both sides and the verdict together. Budget accepts a separate optional maximum in pairs. A prior run can lack hit origins or discarded candidate text. Never reconstruct those fields from a newer run. Keep the drawing free of fixed columns. Place inputs near the steps that use them, trace the branches into Dream result and fan out to the destinations. Check curved paths at both wide and compact pane sizes. Search and Embedding index expose dream-index with a preview, schedule and ledger versions, encoder choice and matching confirmation. Workspace keeps the previous guide/code scope until dream-files explicitly grants docs. That option adds Markdown, MDX, TXT, RST and selected manifests to the same bounded read and reopen checks. Working notes use their own existing consent. The dream-consult action saves the optional project permission. A dream-now request cannot grant it. A reply supplies local search cues only. Current state combines permitted baseline notes, chat changes and targeted evidence. Overview remains display-only. Verify with presentation.test.mjs, dream-files.test.mjs and the isolated desktop-projects smoke fixture.

### Dream inspectors · 2026-12-27

The Project agent switch persists across manual runs, automatic runs and replays. Show it above the results in every Project agent inspector. Lock it during a run and explain the lock on hover or focus. Project agent receives selected entries from Needs review and Older entries. The inspector labels each question with its sources and counts overlap once. A late consultation shows the relevant Consolidation output and Reconciliation input for that run. Older runs use recorded queue membership where available. A stopped run that never reached consultation says so independently of the switch. The inspector shows destinations from recorded usage only. A preexisting report can have a local scan and no direct researcher counts. Workspace revocation clears it. It defaults on with authorized workspace access and isolated consultation support. An explicit opt-out persists. The linked client and abbreviated session identify the project agent. Its access still depends on the workspace grant and isolated consultation capability. The Embedding index nodes request `dream-index-stats` on demand for the next dream and show recorded snapshots for completed steps. Similarity search reports weighted keyword matching, cosine similarity, reciprocal rank fusion, low-contrast queries and the optional economy model. Completed runs show additional matches and suggested pairs. Workspace reports file coverage separately from accepted citations. Forgetting explains retained proposals. Older runs never borrow current counts. Verify with presentation.test.mjs and the isolated project fixture.

### Multilingual search · 2026-12-27

An installed E5 adapter appears in the project Embedding index and Similarity search selectors. Choosing it changes the local encoder for this project’s dreams. The saved index inspector presents model, dimension and reusable counts. Inherited defaults and ordinary memory rebuilds remain unchanged. Verify with presentation.test.mjs.

### Workspace research tools · 2026-12-27

In Dream Flow → Next dream → Workspace, save a per-project investigation depth from 0 to 20 turns. The default is 6 per active research node when file checks are on. At 0 the initial local match still runs. The agent uses the configured memory provider. Each turn may use any combination of filename discovery, scoped source reads and literal text search. `dream-files.mjs` checks the selected root, allowed paths, documentation grant, file identity and excerpt contents. The same active-tree policy applies to follow-ups. Reads start at the requested line and can return four consecutive 13-line ranges. A search shares its scan across checks, with the same time and byte bounds and no per-lead file quota. Listings reveal relative names. Each selected range is re-opened at assessment and before publication. The run inspector shows agent turns, file reads and ranges. See `dream-files.test.mjs` and `scripts/desktop-projects-smoke.mjs`.

### Live Dream Flow · 2026-12-27

Use the same activity mapping for banner and graph. Workspace shows the initial scan. Current state supplies shared context. Corroboration, Forgetting, both Consolidation instances and both Reconciliation instances each display their own active turns, targeted file matches and findings. Earlier shared runs retain their Workspace turn history. Keep Budget navigation and dream-stop available during research. Send the active run ID with a stop request. Group results by claim and distinguish selections, checks and published changes. Match hints to the exact run and question. The local scan and each active researcher may use the same targeted hint. New-claim consolidation identifies repeats as already saved. Display evidence added only for a supported check. Existing consolidation reports duplicate, complementary, independent and potentially conflicting pairs. Show why a proposed merge was held. Earlier ledgers may contain only counts. See presentation.test.mjs and the isolated projects smoke fixture.

### Dream Flow interaction and projection

Manual and Scheduled are alternative event sources. The Scheduled inspector offers Readiness (percentage), Time (countdown to the next check), or Delayed readiness (both). The switch controls automatic runs independently of editing the rule. Save trigger preserves the configured rule even while the switch is off. Manual displays readiness when tracking without a schedule. Update the countdown locally while the graph is open. Save trigger applies a rule, while Run once starts manual work. The diagram uses the edges and live task states from Memory. Keep its node layout and curved paths in Projects. Paginate outgoing claims with comparisons nested under each one. Failed runs and explicit stops have distinct labels. The host validates the project version again during post-commit embedding and recognizes its own Overview write. Exercise the diagram with the isolated projects smoke fixture and the presentation tests.

Inspectors follow Memory's edges in both directions. An input link opens the producer and an output link opens the consumer. Keep claims together with their matches and label each Reconciliation decision. Existing-entry Consolidation shows the input pair count separately from its output classifications, with conflicts and merge proposals first. Preserve original pair numbers when sorting. Completed checks keep their recorded verdicts after a failed publication. Show skipped destinations, zero writes and zero referrals. Workspace reports changed text only after a successful permitted reread, so missing access cannot trigger a research retry.

### Dream Flow recovery and inspectors · 2026-12-28

Every run inspector has an Output help button with state definitions. Extraction shows the chat cutoff. A new tracked run reads all pending messages through its start boundary. Later messages wait for the next run. Extraction shows progress across provider-requested parts. Resume and replay retain their original cutoff. Expand the project question count to inspect the numbered, redacted excerpts under the shared file lookup question. A failed consultation shows the available reason and continues without hints. Historical failures with no diagnostic show No reply.

Last dream offers Resume when Memory supplies a matching recovery point. Its banner reports when Extraction was restored from a local receipt. File research may still run again. It posts the failed run ID and current unread key to dream-now. Review unread chat still opens a fresh plan. Rerun targets a prior successful publication and stays separate. Verify the 25 output tooltips in `presentation.test.mjs` and the open tooltip, question list and resume action in the isolated Projects desktop smoke test.

### 2026-12-28 · Switch the Dream provider

Dream Flow shows **Switch to Codex…** when an active tracked conversation was configured for another provider and Atlas now uses Codex. The button opens the project settings with the current model catalog. Incompatible Atlas defaults use a project override. Confirmation keeps unread chat and does not start a model call. Workspace access has its own grant. The Projects adapter supplies a verified historical boundary to Memory. See `presentation.test.mjs` and the Memory provider switch tests.

### 2026-12-28 · Research selection and merge outcomes

Budget owns the project checkboxes for file research and working notes in Current state. Extraction reads chat only. Inspectors on earlier runs still display the note input if the run used it. It preselects research for a newly offered workspace and names the destination provider. Save settings submits the scope-bound project choice, including documentation by default. Budget also controls public fact checks separately. New tracked projects with a linked memory folder include original working notes for context by default. The Scheduled editor, Run, Resume and Rerun submit the displayed first-use file choice. Later actions preserve saved choices, including explicit opt-outs. Replays retain their original note range. Background dispatch retains existing file grants. Projects supplies only titles and original URLs from linked context to the public source selector. The Publishers node shows the current project list, who added each site and which publishers a completed Dream added. Use Add, Remove, Block, Unblock or Only use listed publishers to change future research. Corroboration and Forgetting show the publications considered or cited. Memory shows the source role, why the source is credible for that fact, the verified quote and the date. Workspace can disable checks explicitly or enable additional file types. Completed runs distinguish disabled research from a missing citation. The saved Consolidation inspector counts absorbed entries and reports separate pairs by reason. Check presentation.test.mjs and scripts/desktop-projects-smoke.mjs.

### Dream merge results and review evidence

Existing Consolidation shows each new synthesized entry with expandable originals. Project memory distinguishes those new entries from citation updates. Older runs retain their previous counts. Corroboration and Forgetting distinguish file research leads, incomplete evidence and the final verdict. A missing citation in an old verdict does not reveal the reason. See presentation.test.mjs.

Corroboration shows whether support came from a direct chat message, project files, implementation code or a combination. A verified implementation does not set the user's approval. The inspector also works with earlier runs that only recorded a supported verdict.


### 2026-12-28 · Antigravity memory and compression

Add project → Import offers the local desktop catalog and the signed-in Antigravity CLI catalog separately. Choose a listed conversation or paste its UUID. Confirm the folder and optionally connect working notes in AGENTS.md and .atlas. Ask an existing agent to read AGENTS.md to pick up the link. Import builds from available saved text through the selected Atlas memory provider. Memory → Maintenance also works for a linked Antigravity conversation.

An active Antigravity project can track new messages through Manual and Scheduled Dream Flow. Tracking starts at the saved end on first enable. The reader carries a client-specific cursor, checks session identity and binds all citations to the exact range. Workspace investigation remains available under the existing project permissions. Isolated project-agent questions are unavailable for Antigravity. Import and tracking never send questions to the original conversation.

Forgetting can nominate older memories with evidence for specific omissions. Existing-entry Consolidation can research gaps. Expand Original under a compressed result to compare the prior wording, removed passages and citations. A compressed and verified entry counts as one update in Project memory. The lifecycle fixture covers import, notes, tracking and publication together.

Dream sources support custom session adapters that explicitly implement readMemory. A custom reader pins the client and session, and validates the transcript prefix before publication. Only an isolated consultMemory capability supplies search hints. Launch and progress support alone grant neither capability.

### Dream Flow merge outcomes

Both Consolidation nodes route compatible proposals directly to Dream result. Show the matched memory, the merged result and category, or the reason both entries survived. Only disputed pairs appear in the corresponding Reconciliation inspector. Mark the branch skipped when there are none. Preserve the original routing for older reports. A new claim absorbed into an existing memory counts as one update. The existing-entries branch shows groups combining at least two saved memories. When temporary claim text is gone, the inspector labels the saved synthesis explicitly. See the cross-category case in `presentation.test.mjs`.

Dream status shows automatic review retries and a specific validation problem when a malformed reply still prevents publication. Saved runs without this metadata use the generic explanation. Provider content never appears in validation messages.

### 2026-12-28 · Early Projects activation

The parent can signal activation as soon as the Projects frame mounts, while the first library read is pending. Keep the Dream inspector guard available before that read. The desktop presentation smoke exercises navigation during startup and fails on renderer exceptions.

The project write inspector counts one update per synthesized destination even if every input came from saved memory. Dream result excludes absorbed input rows from the change total. The older identifiers remain visible as evidence. See the twenty-input regression in presentation.test.mjs.

### 2026-12-28 · Extraction batch size

Import and rebuild show the selected model’s automatic evidence target, or the fallback for an unknown context size. The import setting persists through Memory. Rebuild overrides apply to one build. Dream Flow Budget changes the project target through schedule settings. With tracking off, `dream-batch` saves just the target using the local version and leaves the cursor unset. Trigger edits omit the field and preserve the choice. The project setting works with inherited model defaults. Verify with memory-lifecycle.test.mjs and the isolated desktop Projects smoke fixture.

### Resuming imports with another provider · 2026-12-28

The Memory tab reopens the saved source selection with the active provider on **Review sources…**. Preview shows how many completed batches will carry over. Require confirmation before sending the remainder to a different provider. The linked conversation and its agent remain unchanged. See the Claude to Antigravity import test in memory-lifecycle.test.mjs.

## 2026-12-28 · Transfer and evidence coverage

`transfer.mjs` supplies project enumeration and staged project moves to Library. Move preserves the project ID, progress, linked agent and archive. Scope, exclusions, shared context and artifact mentions are removed. Historic output titles remain as previousOutputs. Source and destination project stores are validated before staging. Verify with the Library transfer tests and desktop graph smoke fixture.

Context recommendations use authorship and explicit read status. The handoff distinguishes familiarity from endorsement and asks the agent to introduce unmarked material. The New evidence inspector shows the linked session prefix for a prospective Dream. Add memory uses the existing manual save operation for knowledge from other conversations.

### 2026-12-28 · Rebuild sources and session identity

The rebuild form in `dist/projects/long-term.js` selects a readable linked chat by default. Resume preserves the previous source choices and switch handoffs. The batch field follows the model field width. Only the range fields have a narrow numeric width. The project launcher and Antigravity source labels distinguish CLI and desktop. A matching folder or title cannot establish continuity with a desktop chat.

Initial import and explicit rebuild use the project evidence adapter and the shared Extraction policy. Rebuild can also include optional repository documents and Git metadata. Dream uses the unread chat range for Extraction, then runs separate research and maintenance nodes. The compact diagram routes the saved-memory search connection below Working notes. Verify the defaults, input width, preview and resume in `scripts/desktop-projects-smoke.mjs`.

### Relink and unlink

Overview reuses the import picker with a fixed project ID and `relink:true`. This leaves the existing memory ledger alone and skips automatic import consolidation. A previous connection remains in the project's sessions array. Reusing its verified identity avoids a new session record. Built-in Codex and Antigravity session objects can store `surface` (desktop or terminal) and `conversationTitle`. Older Antigravity links still use the CLI. Codex can detect the launch surface for an older link. The desktop folder picker needs no CLI executable. The selected folder and exact source stay bound to the preview ticket. Antigravity desktop and CLI use distinct importers and replay identities.

The optional `copyPrevious` flag on relink or disconnect stages a snapshot with existing transcript cursors before changing the connection. An unavailable read keeps the link in place. Users can explicitly skip copying while keeping the original conversation and any saved history. Publication uses the project version, revokes the previous connection and retires the old archive only after commit. A rebuild includes archived text and the selected native history. Dream combines unread text across linked conversations. Desktop launch does not inject a terminal handoff. Connect working notes or export context explicitly.

Run `node --test modules/projects/desktop-session.test.mjs modules/projects/import-session.test.mjs` and the isolated `scripts/desktop-projects-smoke.mjs` to check history boundaries, target selection, desktop labels, consent, disconnect and relink.

### Project conversations

Overview uses **Link conversation**, **Make primary** and **Unlink**. The project ID owns one memory ledger. The primary session provides launch, live handoff, consultation, workspace and note capabilities. A primary change revokes the prior bridge. Other linked conversations retain their saved positions. On a change of primary, changePrimary captures a verified outgoing dreamEnd outside the writer queue and commits the boundary with the switch. Dream reads pending messages through that boundary, then checks only the primary. Missing boundaries, including older links, wait for reactivation. Explicit unlink excludes the chat. A project keeps its Dream schedule through agent switches and changes to the conversation list. Queued messages from a paused chat count toward readiness even if the primary chat has no new messages.

`POST /api/projects/:id/current-session` selects a session by version and sessionId. The disconnect endpoint accepts the same two fields to stop reading one link. A detached record preserves source identity and history for explicit relinking. Switch agent ignores detached records. Without a sessionId, legacy disconnect still clears the primary connection. An unlink can invalidate in-flight work.

`dream-threads.mjs` combines verified native positions and orders messages by source time with stable ties. A missing history keeps its position. A changed prefix blocks publication. Old archive receipts require contiguous message revisions and a matching native prefix. Archived text by itself cannot mark a conversation read. Run the scheduler, memory and desktop session tests and the isolated Projects smoke for these paths.

### Conversation display and Dream readiness

GET `/api/projects/:id/conversation-stats` returns scoped counters and time metadata. On writable graphs, a changed summary is cached as session.stats under the same serialized atomic writer. The cache does not advance the project version, edit time or memory cursor. A version check discards late results after a switch. Paused links use existing stats or an archive summary. Overview displays the remembered values immediately.

An imported conversation qualifies for manual unread tracking even as the only link. For early imports without a transcript copy, verify the ordered, contiguous message revisions against the original imported session. Never derive a read position from a displayed count. A mismatch leaves the full range eligible. For a slow dream-view, snapshot=true returns saved state without probing conversations or issuing a launch key. The inspector remains usable while the complete view checks unread evidence. Model discovery happens when opening settings. See desktop-session.test.mjs, scheduler.test.mjs and the isolated Projects smoke.

### Dream publisher selection

An available project supplies its name and objective through `publisherContext`. The memory agent can use these and scoped article titles and domains to select starting publishers during an unrestricted Dream. The Publishers panel distinguishes starter choices, cited publishers and manual choices. Budget controls public research. Restricted mode disables keyword search and automatic additions. The project adapter never gives the search engine a conversation or file.

Dream Flow shows an audited document correction as pending until publication. The live panel can preview its text. Failed or canceled runs report unsaved proposals. A completed run uses the saved verdict and can show the original alongside the revision.

First launch accepts `surface: "desktop"` on the project launch route. The Codex bootstrap uses the local app server and the prepared session record. Antigravity opens its own UI, then the picker refreshes the native desktop list and uses the existing link-only flow. Check first starts, cancellation, app failure and retries in `desktop-session.test.mjs` and the isolated Projects smoke.

The Switch agent dialog checks a newly selected Antigravity desktop conversation using the import suggestion route with the current project ID and version. For a chat without a workspace, the dialog displays the existing project folder and requires confirmation. Changing the selection clears that confirmation. The switch checks fresh metadata again before capture. A different known folder cannot be overridden, and the client cannot supply a new path. Partial-history and memory retries retain the confirmed choice. Atlas opens the Antigravity application and identifies the chat to select there.

## Automatic work during startup

Projects starts DreamClock after a valid project index opens, before waiting for external agent connections. Automatic hosts retry EBUSY or EAGAIN once after one second. Corrupt records fail validation. Clock health is an optional callback. A failed check reports unavailable and can retry on the next tick. See automatic.test.mjs.
