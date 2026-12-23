# Projects

Graph-scoped context curation and progress for work performed in external agent clients. Atlas owns the context selection, status, session pointers and checkpoints. It does **not** own project drafts, intermediate files, repositories or deliverable files. Final deliverables may be linked from existing Artifact Store records. Existing artifact summaries are reused. The configured LLM prepares and summarizes manual or automatic progress checks; source summaries are reused.

## Owned files and dependencies

- `store.mjs`: atomic JSON persistence, optimistic project versions and validation.
- `context.mjs`: live scope resolution, metadata paging, revisions and portable Markdown.
- `service.mjs`: public operations, injected knowledge projection and read-only policy.
- `progress.mjs`: asynchronous, bounded progress checks through injected generation and agent-session interfaces.
- `closure.mjs`: validates saved output references and creates final timeline entries.
- `dist/projects/closure.js`: closing dialog with existing-artifact search/selection; no uploads.
- `state.mjs`: derived Planned/Active state and explicit terminal-state preservation.
- `automatic.mjs`: elapsed-time/activity triggers, cooldowns and backend-lifetime polling.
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
4. In **Agent**, choose Codex, Claude Code, Grok Build, Antigravity or an enabled agent plugin and press **Start**. The first launch asks for the external working folder, creates one native session and opens Terminal. Atlas remembers its exact ID and folder; the same button shows **Show Codex** (or **Show Claude Code**) while its exact process is running, and **Open** after it exits. It focuses the existing Terminal tab while that exact agent process is running, or resumes the remembered session after it exits. For an attached Claude Code session, use **Change session ID** beside Session, paste a saved local UUID and choose **Switch session**. This pins the exact conversation for Open, Show and progress checks. The previous Terminal stays open. Use **Export CONTEXT.md** and ask the new session to read that file if it needs live Atlas access. Previously connected IDs/links remain supported by the API and are resolved to that exact native session; they never fall back to the client's latest session.
5. The first start supplies a private CONTEXT.md and asks the client to fetch its live version before working. Later resumes are silent: they reopen the exact session without submitting the setup prompt again. Focusing an already-running agent preserves its live capability and handoff state; after an Atlas restart, its original connection file is renewed automatically when the owning graph opens, without sending input to the agent. Show/Open can retry renewal after failure or expiry. The optional **Export CONTEXT.md** icon still downloads a portable handoff. The file describes the objective, working agreement, first 30 source summaries and authenticated live browsing/read/file/progress endpoints.
6. **Check progress** runs in the background: the configured Atlas LLM formulates a status question, the exact connected Codex/Claude Code session answers from its history, and the configured LLM summarizes progress, blockers and next action. The current summary and bounded evidence are persisted. Only significant new deltas append a timeline entry; unchanged reports update the summary/check time without duplicating history. The UI shows a spinner/error, refreshes when finished, and explicitly reports whether the completed check added a timeline update; no manual progress form or copy/paste request is required. Grok Build supplies a bounded recent saved-session transcript through its export command, which Atlas’s configured LLM summarizes; no headless prompt is sent to Grok. Antigravity similarly supplies saved user/assistant messages through exact-session ACP replay without a new native model turn. Other unsupported clients retain portable handoff only.
7. Status is Planned until a session has opened (or a legacy connection/checkpoint exists), then Active. A newly prepared session whose Terminal launch failed stays Planned; retry reuses its ID. Complete/Abandon icons open a closing dialog with an optional note and up to 50 existing Artifact Store items. Confirming atomically saves the terminal status and final timeline entry with clickable artifact pills; cancelling writes nothing. No files are uploaded or copied, and output links do not expand agent context. Missing, unsaved Inbox or trashed artifacts cannot be selected. Historical title snapshots are preserved if artifacts are later renamed. Closed projects reject progress appends/checks; in-flight reports cannot append after the final entry. Reopen preserves previous closure history. Reopen derives Planned/Active again. Terminal states survive late progress responses. Legacy Paused records display their derived state and retain their original bytes until the next normal write. There is no stage or status-toggle row.
8. The current-state summary sits above Timeline / Context / Agent tabs. Agent contains the single connection row, session information, source/update counts, last-check/export times, icon actions and a read-only live CONTEXT.md using the same generator as export. Planned projects show this document before connecting an agent. Credentials are omitted and previewing never creates or rotates access. Last export records a handoff, not proof that the external agent has read it. Subtopics uses a keyboard-accessible styled switch. Export/disconnect/check actions use accessible icons. The clock toggle controls automatic checking per project.

Branch selection keeps search and the selected-branch pills visible while hiding ordinary graph controls, app launchers and the library rail. Closing/cancelling restores the prior presentation.

The renderer has independent sidebar/detail scrolling, paginated context results and nested Esc handling: dismiss a dialog first, then return to the prior Atlas surface/title. Source and checkpoint changes refresh while the page is visible without replacing an open form.

## Live context rules

Selected topic IDs include their currently linked saved artifacts. Optional descendants follow the live hierarchy: newly added child topics and their artifacts appear automatically; moved-out sources leave unless explicitly selected. Explicit artifact selections remain after a graph move. Exclusions always win, including an artifact linked to an excluded branch even if also linked to an included branch. Archived topic branches, Trash and unsaved Inbox drafts are unavailable.

Each request resolves current scope before reading. Stable node UUIDs and artifact IDs are used. Summaries remain discovery hints; the agent must read actual content to verify claims. Source text is bounded to 48,000 characters and reports partial coverage. Full originals, reading PDFs and attachments are available individually through the file inventory. Missing summaries remain marked unavailable; raw audio/video is not presented as a transcript. The context revision includes metadata, summary, full-content revision, knowledge revision and file hashes. Source entries carry individual revisions. The library projection hashes full node description/content and approved Understanding, and full artifact summaries plus saved source/blob/attachment metadata; edits beyond shortened index summaries still invalidate the revision. Canvas positions do not change content revisions. Added/updated/removed counts compare with the last successful handoff.

`knowledge` contract:

- `catalog()` → `{nodes:[{id,parentId,title,summary,...}], artifacts:[{id,nodeIds,title,summary,files,...}], inactiveNodes?:[{id,parentId}]}` from this graph only. Inactive identities are used only to resolve exclusions; they are never selectable/readable sources or included in the exported index.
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
 currentState?:{summary,blockers,nextStep,checkedAt,sessionId,model,provider,evidence},
 activityBaseline?:{sessionId,identity,bytes,modifiedAt},
 progressCheck?:{id,status,sessionId,automatic?,startedAt,finishedAt?,changed?,error?},
 sharedContext:{'type:id':fingerprint}|null, lastSharedAt?
}]}
```

Writes are serialized and atomically renamed. Editing configuration/session selection requires `version` and rejects stale changes with 409. Appended checkpoints preserve concurrent entries. Invalid saved JSON/records are not reset. Library transfer preserves exact project JSON bytes; temporary files and connection files are excluded. The optional `contextFile` is a non-secret local path used to restore the same private handoff after a restart; it does not embed or copy the document. The native adapter validates the path and private directory ownership before use. Credentials are never persisted in this store. Separate graphs have separate stores and connectors.

## Desktop HTTP contract

- `GET/POST /api/projects`: list/create.
- `GET /api/projects/discover?q=&type=`: graph-local metadata search, at most 50 results.
- `GET/PATCH /api/projects/:id`: current detail/configuration.
- `GET /api/projects/:id/context-preview`: `{filename,revision,markdown,credentialsIncluded:false}`; read-only, no model, store write, bridge startup or credential rotation.
- `GET /api/projects/:id/sources?q=&offset=&limit=`: paginated live context, at most 50 results.
- `POST /api/projects/:id/branches {version,ids}`: atomically add/upgrade whole branches; reject unavailable/excluded/stale selections.
- **Timeline → Add output artifacts** uses `POST /api/projects/:id/outputs {version,artifactIds}` to append saved artifacts to the latest completion entry. The project stays completed and keeps its original date, note and context. Existing links remain intact. The picker excludes current outputs and the service rejects duplicate or stale additions. Each completion supports up to 50 outputs.
- `POST /api/projects/:id/close {version,status:'completed'|'abandoned',note?,artifactIds?}`: validates existing saved artifacts and atomically appends a final entry with status. Stale/duplicate closure rejects 409; unavailable artifacts leave project unchanged. Legacy PATCH terminal-status requests use the same path, without outputs by default.
- `POST /api/projects/:id/check-progress {}`: accept a background check; poll project detail for state.
- `GET /api/projects/:id/agent-status`: `{sessionId,running:boolean|null,reference?}` for the current session only. Read-only, unsupported and failed lookups return unknown, without a model call, focus or store write.
- `POST /api/projects/:id/launch {version,client}`: start/resume the current session in Terminal; returns `{opened:true,sessionId}` or `{cancelled:true}`. An attached session's client takes precedence over the requested client.
- `POST /api/projects/:id/change-session {version,reference}` switches an attached Claude Code connection to an exact, locally saved UUID. The service checks for a single nonempty log via the injected activity adapter before committing. A missing, ambiguous or inaccessible log leaves the existing link intact. Stale versions and operations in progress return 409.
- `POST /api/projects/:id/sessions`, `/current-session`, `/progress`, `/handoff`, `/revoke`, `/disconnect {version}`. Disconnect clears the current pointer and revokes project access; historical session/checkpoint records and the context selection are retained.

Read-only policy is checked in the service as well as the desktop request guard. An external connection has no access to these configuration APIs.

## External connection contract and limits

Export or Terminal launch lazily starts a separate `127.0.0.1` listener on an assigned port. A random 256-bit Bearer credential grants only the named project's current sources and checkpoint append, attributed to one linked session. It is not the desktop's all-API token. Host is validated; browser Origin requests are rejected; no CORS grants. Credentials expire after seven days, disappear on backend restart, and can be revoked with **Revoke context access** or by replacing the connected session. Successful re-export/resume replaces that session's earlier credential; failed stale exports or launches preserve it. No credentials are stored in the library or exported library archive.

- `GET /context.md`: current CONTEXT.md generated through the same template as export; preserves the existing credential and expiry.
- `GET /context`: current objective/status/revision/checkpoint.
- `GET /sources?q=&offset=&limit=`: discovery metadata.
- `GET /source?type=&id=`: scoped extracted text.
- `GET /file?type=artifact&id=&key=`: selected immutable file bytes.
- `POST /progress {text,contextRevision?}`: bounded append, no status/source edits.

`CONTEXT.md` itself contains the connection credential and selected knowledge metadata: keep it out of source control and shared repositories. This file is a downloaded handoff, not an Atlas-managed draft. The downloaded file is a snapshot; the Agent tab and `/context.md` endpoint are live. The tab refreshes after context edits and checks revisions about every 15 seconds while visible. It includes selection rules and the same first-30 source index as export; `/sources` pages the complete index. The template directs clients to fetch `/context.md` before starting/resuming work, compare revisions, re-list and re-read changed sources, and stop relying on removed sources. Atlas cannot force an external client to discard already-read text or automatically overwrite a previously downloaded file. For a Terminal-linked session, graph startup automatically renews its original local connection file after a restart; Show/Open can retry after failure or expiry. The agent must reread that original path. Exported-only clients may need a fresh export. Context selection/content changes alone require neither renewal nor re-export. Existing exported text/previously downloaded files cannot be retracted by narrowing scope.

Clients need file-reading and local HTTP capability. Context handoff is client-neutral. Terminal launch and progress-check capabilities are separately advertised for locally installed Codex, Claude Code, Grok Build, Antigravity CLI and compatible installed plugins; native login and a locally accessible session remain necessary. A browser-only remote client cannot reach the Mac's localhost connection; remote relay/MCP, discovery of unrelated existing sessions and integrated agent UI are deferred. Atlas cannot independently verify the truth of an agent's progress report. Mobile/hosted Projects are not included in this version.

Terminal launch uses the optional injected `sessions.terminal` interface documented in [agent-sessions](../agent-sessions/README.md); Projects imports no native process/AppleScript implementation. Launches are deduplicated per project, honor read-only state and check the project version again after folder selection. The native ID and working directory are persisted as `launchState: prepared` before Terminal opens, so a failed dispatch retries the same session. Only successful dispatch records `opened`, the handoff time and source fingerprints. Failed resumes preserve the previous active credential/handoff. Session replacement is blocked during launch or progress checks; launches reject an already-running progress check, and prepared sessions cannot be queried for progress. A working directory is a pointer to external files, not a destination managed by Atlas. Closing Atlas cleans temporary connection documents; Open can renew that original file after restart while focusing the surviving process. The running agent must reread it to use the refreshed connection.

## Graph selection and progress interfaces

The Projects host uses `atlas:graph-pick-mode {active,ids}` and receives `atlas:graph-picked {id,uuid,title}`. Graph owns highlighting and pointer behavior; Projects owns the staging bar, destination picker and commit. Picking does not navigate, change the current node, reparent or mutate graph data. Cancel/Esc discards staged additions and returns to the same project. Panel layout temporarily fills the graph and restores its previous mode. Source selection is committed only by Add branches.

Injected `sessions` implements `supports(client)`, optional `key(session) -> string|Promise<string>`, optional `activity(session) -> {identity,bytes,modifiedAt}|null`, and `ask(session,question,checkpoint?) -> {client,sessionId,text,sourceSessionId?}`. Activity contains only connected-conversation file metadata, not transcript contents or selected-source changes; native continuation verification is owned by Agent Sessions. Projects imports no client SDK/process code. The configured LLM receives canonical `projects.progress-question` and `projects.progress-summary` generation contracts, including schemas; custom providers work through the same interface. Each project/session has one in-flight check, at most two per graph. Session replacement is blocked while checking. Native calls have a three-minute deadline; generation uses the selected provider's own bounds. Errors append no checkpoint. Restart marks interrupted checks retryable. Reports preserve uncertainty; explicit Completed/Abandoned status is never changed by a check. The summary schema is `{summary,delta,hasChanges,blockers,nextStep}`. The model compares the actual reply with the last recorded timeline entry and up to eight recent entries (bounded to 4,000 characters each). The latest check summary is supplied separately as `lastCheck`; a no-change summary must not advance the recorded timeline baseline. Meaningful research findings, drafts, strategy refinements and decisions count without requiring completion or sent outreach; their actual status must remain explicit. Exact repeated deltas are also suppressed. They are agent claims, not independent repository verification.

## Automatic progress policy

While this graph's backend is running, a serialized timer checks eligible projects once per minute (and on startup). Automatic checking is enabled by default; the clock icon can disable it. Only Active projects with a supported current session are eligible. It does not run while Atlas is closed; reopening handles overdue checks. No source changes trigger a check.

- Time: three days since the last successful check, or the current session's latest checkpoint/connection when not yet checked.
- Activity: at least 32 KiB of growth in the exact connected session's local log, after one hour since the last check/connection and five quiet minutes. This is a coarse activity signal, not a turn count or verified amount of work; the LLM judges significance.
- The first observation establishes a baseline without a model call. Replaced/truncated files rebaseline. Missing metadata leaves time/manual checks available.
- Successful checks save the activity measured **before** asking, so new work during the check remains detectable. Failed checks retain their baseline and back off for 24 hours. Manual retry remains available.
- Disabled, terminal, read-only and unsupported projects make no automatic model call. Existing per-project/session and two-per-graph concurrency limits apply. No-change reports refresh the current summary/check time, not the timeline.

## Verification and revisions

`node --test modules/projects/*.test.mjs modules/agent-sessions/*.test.mjs modules/library/project-context.test.mjs modules/library/transfer.test.mjs modules/desktop/window-title.test.mjs`

Covers scope/subtree updates and exclusions, stable metadata, reuse of summaries, attachment inventory, stale edits, persistence/reopen, corrupted stores, narrowed access, read-only writes, capability isolation/expiry/revocation, binary streaming, checkpoint attribution, failed-export token rollback, routes and library transfer. The isolated `scripts/desktop-projects-smoke.mjs` additionally exercises the real renderer and localhost connection, nested Esc/title restoration and live source membership. No live models or personal data are used. Screenshots are optional diagnostics via `ATLAS_SMOKE_SCREENSHOTS=1`.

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

The disconnect icon replaces the ambiguous Revoke label in the UI. It checks the project version and rejects a switch during launch/progress work, clears the current session and pending check/activity baseline, and revokes all live project capabilities. It does not close the external terminal, delete native histories/work files, or remove project progress/context. The next Start creates a distinct native session for the newly selected client. Historical sessions remain only for checkpoint attribution; the UI still presents one current session. The legacy `/revoke` API retains its access-only behavior.

`sessions.list()` optionally provides public installed-client IDs, labels and capabilities; fixtures/older adapters use the built-in list. `plugin:<id>` references are portable identifiers. An unavailable plugin cannot fall back to a built-in client. Composition loads only approved enabled launcher definitions; Projects never reads plugin files or executable definitions. Declarative launchers inherit one native protocol. Custom adapters own their session protocol. See the [agent launcher kit](../../examples/private-provider/agent-launcher/README.md).

Progress summary states (2026-12-05): before any successful summary, show no-summary, checking, or failed according to the latest check. Once a summary exists, retain it through subsequent checks and failures. The renderer fixture verifies failure → retry → successful summary, replacing the ambiguous “Awaiting first update” placeholder.

Saved progress errors survive restart until another check runs; restarting alone is not a retry. The error includes the failed-attempt timestamp and an accessible inline Retry action wired to the same progress route as the toolbar. Both actions disable while dispatching; the failed banner disappears when the retry starts. Offline persistence and isolated renderer checks cover restart → visible failure → retry → saved summary.

### 2026-12-07 — Ongoing-session context discovery
The shared handoff explicitly distinguishes live scope updates from expired connections. Agents are instructed to refresh `/context.md` and search/paginate `/sources` when the user mentions newly added/changed context, and before declaring evidence unavailable. They must not request another handoff simply because an old source preview omitted an item. Recovery distinguishes 401/restart (reread the original local file, then Show/Open for renewal if needed) from 403 (outside current scope). The bridge uses the same recovery guidance. An integration regression keeps one credential while adding a selected branch, linking new artifacts, editing content and moving sources out of scope. Instructions guide external agents; tests verify availability and access boundaries, not guaranteed model compliance.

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

Orderly shutdown closes the bridge and replaces its linked connection file with a credential-free offline notice at the same path. While Atlas is closed, an agent can use already-read context but cannot fetch live sources or submit checkpoints; it must retain pending progress and retry after the owning graph reopens. The file is connection metadata, never a project draft. `contextRevoked` is an additive persistent boolean; explicit revoke/disconnect must not be undone by startup renewal. Explicit Show/Open or export can grant access again. An abrupt crash may leave an obsolete token on disk, but it has no active server and gets replaced on reopen. Portable exports are separate snapshots and do not have this automatic file update.

`connection-lifecycle.test.mjs` uses disposable files and a real loopback bridge to verify offline notices, same-path reconnection, changed port/token use, rejected old tokens, successful attributed checkpoints, unchanged history/export time, deleted legacy paths, revocation/disconnection and read-only restart. The four-client terminal restart tests separately preserve focus/silent resume behavior. No user's agent session is queried by these tests.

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
