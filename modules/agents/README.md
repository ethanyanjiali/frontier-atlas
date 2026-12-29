# Agents

A desktop view of Atlas memory for the selected graph. Agents owns a local access list and the directory. It has no agent processes, scheduling or message channels. See [Memory](../memory/README.md) and [Projects](../projects/README.md).

- `dist/agents/host.js` mounts the full-window desktop dialog. Its only cross-page navigation uses the public Projects open event. The HTML, CSS and renderer live in the same directory.
- `agentsRoutes` serves GET and POST at `/api/agents/memory`. Composition injects owner scopes, summary, approved preferences, writer guard and action functions. Read only on explicit open or refresh. Missing stores show an availability warning. A partial view must not imply an empty graph.
- No conversation or raw evidence in the overview. Specific citations require an explicit request against the current version. Eligible recipients are projected for this graph only. Knowledge of a preference does not prove retrieval. The UI can revoke, reinstate, change an exception or withdraw shared wording. Promotion remains explicit in Projects.
- Verify with index.test.mjs and the isolated desktop Projects smoke. 2026-12-26 — Inspect automatically consolidated entries, sharing scope and run statistics without introducing agent orchestration.

## 2026-12-26 · One agent per role

`access.mjs` defines the allowed purposes. Directory uses a single permission profile per role in the current graph, including distinct Planning, Study, Node, Artifact and Dashboard roles. Conversations, forks and model changes retain their own histories without creating agents. Workspace owns recents. Assignment creation and work lookup were removed because agent orchestration is outside Atlas.

GET `/api/agents/access` returns roles, grants, paused role IDs, a legacy count and version. POST accepts confirmed grants for the single ID `default`. Schema 2 at `agent-access/<library>/<graph>.json` retains scoped entry references. When old assignments exist, reading pauses all grants for each affected role, including its former default, to prevent silently authorizing additional work. On the next save those assignments and grants are retained under `retired`. The user can grant fresh access by role. Schema 1 work-specific grants stay inactive in `legacy`. Reads perform no migration writes. Serialized saves recheck version and writer before rename. Unknown versions or malformed records disable optional guidance.

The wrapper strips the internal descriptor. Explicit grants resolve at dispatch to up to 6,000 characters of wording plus kind, scope and optional origin. Current user instructions take precedence. Relevant entries are ordered from project to graph to personal. This is provider guidance and cannot guarantee semantic conflict resolution. Assistant grants cover all conversations for that role in this graph. Progress and final analysis limit private entries to the current project and honor preference exceptions. Consolidation keeps per-project prior-entry controls in Memory. Revocation, conflict or withdrawal excludes the entry. Reinstatement may restore access. Original task inputs, chat history, earlier deliveries and the external project bridge remain independent.

Overview lists the three durable scopes separately from session context. Personal and Graph show approved preferences and project exceptions. Project lists memory-enabled projects, including completed and empty ones. Selecting a row opens the owner’s Memory tab. The three-dot menu scopes evidence, access checks and revocations to that project. Overview counts distinct projects with at least one non-revoked entry separately from the number enabled. Unavailable projects are excluded from totals with a warning. Dreaming activity shows project runs. Reverse lookup shows eligible roles in this graph. Verify with `node --test modules/agents/*.test.mjs` and the isolated desktop Projects smoke. Check scoped navigation, role isolation, ordering and inactive legacy grants.

The Memory agent role retains the internal consolidation ID and its existing per-project grants. Evidence and access checks use the shared presentation rows and overflow actions. Access indicates eligibility for future requests. Dreaming activity distinguishes import, enablement, switch and completion runs from scheduled dreams and rebuilds. The Directory remains one access policy per role. This view initiates no consolidation.

### 2026-12-27 · Memory diagnostics

Dreaming activity shows skipped suggestion counts and categories from the memory report alongside usage. A model ID can be a provider alias. A local finish after an interruption can show zero new calls and reused batches. Earlier calls remain on their original run. Rejected text stays out of diagnostics. See the Memory activity and Projects desktop fixtures.

### 2026-12-27 · Review state

Project entries keep their original types. Needs review flags are advisory and do not modify the grants a role can receive. Revocation and unresolved conflicts still prevent dispatch. Approve and Forget remain in the owning project’s Memory tab. Verify with access.test.mjs and the Projects desktop fixture.

2026-12-27 · Project entry and activity views render the memory service’s derived attributes. Sources and usage distinguishes embedding batches and keyword fallback from generation calls. Visibility still follows owner access. No vectors, settings or credential access. The isolated Projects smoke covers the embedded Agents views.

### 2026-12-27 · Retired progress reporter

Project status now comes from the project dream. The directory no longer offers the progress role. Old assignments and grants stay inactive and cannot extend permissions to memory updates or final analysis.

The live task list in `tasks.mjs` belongs to one running graph. GET /api/agents/tasks returns transient task IDs, roles, labels, subjects, active steps, start times and cancellation state. POST accepts only the displayed IDs to stop. Stale IDs cannot affect a replacement job. Directory shows the total active count and a spinner beside each busy role. Selecting a role shows only its current tasks, above its access controls. Polling updates badges, elapsed times and task actions separately from memory, preserving unfinished access edits. Server composition links task signals to the existing shutdown and request signals. Artifact generation and memory updates use one parent task across calls. Memory agent groups intake, rebuild and Dream work under consolidation. Its optional progress includes the provider and model IDs and completed and total batch counts. Returning to Directory refreshes tasks immediately. Other work is scoped to an individual model request. No raw prompts, credentials, transcripts, process IDs or task history are exposed. Individual Estimate Date tasks can be stopped from the directory. Check index.test.mjs and the desktop Projects smoke.

Dreaming activity shows synthesized results alongside new entries. Count each resulting group once as updated. Original IDs remain available in the project inspector. See the multi-target test in Memory and the Projects presentation tests.

### Opening Agents during startup

Opening Agents requests project memories, shared preferences, Dream history, schedules and access roles for the current graph. The overview can read the project index while Projects restores external connections. It loads shared preferences in parallel and keeps at most four project summary reads active, preserving project order. No model or conversation is needed to display the overview. Memory changes still wait for Projects to finish initialization. The loading indicator names what is being read.
