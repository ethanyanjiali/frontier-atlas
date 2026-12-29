# Atlas project memory and central agent

**2026-12-26 · P1–P4 implemented in local source with follow-up checks open. P5 is undecided. P6 is parked outside Atlas.**

Goal — A user can bring an existing coding conversation into Atlas, keep its decisions current for months with one agent, and switch agents without losing the reasons behind the work. A future Atlas assistant could query the same scoped evidence. Orchestration may belong in a separate app.

**Start here on the next visit.** Check the [phase tracker](#phase-tracker), then read the relevant module contracts. The baseline below describes the local working tree on the date above, including unpublished changes. It is not a release manifest. The [research register](AGENT-MEMORY-RESEARCH.md) links design choices to evidence, counterexamples and experiments.

**Dream Flow · 2026-12-27.** [Project flow and budget](#dream-flow) is the current P3 design and implementation checkpoint. Keep older schedules compatible until their owners explicitly switch.

**Freshness · 2026-12-27.** [Memory freshness and systematic forgetting](MEMORY-FRESHNESS.md) tracks policy 5. Staged matching, per-entry attributes and review timing are implemented in source. Periodic checks, learning from corrections and the new forgetting operations remain proposals.

## Keeping project memory reusable

A future tool could let people carry decisions, evidence and working notes between coding agents without opening a knowledge graph. This is a direction for the module boundaries. There is no standalone product on the current roadmap.

Keep the memory ledger, extraction, Dream scheduling and consolidation in `modules/memory`. The host supplies a storage directory, scope identity, write permission, providers and evidence readers. Atlas uses a graph ID for isolation. Another host could supply its own stable local scope. Keep the project identity independent of the current agent and conversation.

Projects owns linking, unread positions for each conversation, the workspace and the handoff. Agent Sessions handles vendor formats and launch. Keep graph selection, artifact lookup and Atlas navigation behind adapters. A project with a folder and two conversations should be able to switch agents, retain its schedule and process unread evidence with an empty graph context. Test this path with temporary storage and injected readers when changing these boundaries. Preserve the existing dependency checks in `architecture.test.mjs`.

## Current lifecycle · 2026-12-26

This supersedes earlier manual-first controls in P2 and P3. Import and enablement queue reconstruction, including completed projects. A switch saves outgoing chat for the handoff and triggers independent analysis. Completion triggers a last pass. Opt-in dreaming tracks changes during ongoing work. Maintenance handles historical rebuilds and retries. Existing projects incur no retroactive analysis on open. Revisit coverage, cost per confirmed decision and recovery from partial histories when evaluating new consolidation methods. See [lifecycle tests](../modules/projects/memory-lifecycle.test.mjs).

## Phase tracker

| Phase | Starting point | Intended change | First proof |
| --- | --- | --- | --- |
| [1 · Shared memory](#p1) | Project-specific Markdown and a private conversation archive | Add versioned, scoped memory with evidence and reversible saves | An edit survives a concurrent rebuild and a rollback |
| [2 · Import and rebuild](#p2) | Start, resume, upgrade and switch an Atlas project | Attach an earlier native conversation and reconstruct its memory | Import twice with one session and no duplicate messages |
| [3 · Ongoing updates](#p3) | Agent-maintained files and separate progress checks | Update memory during work even without a switch | Months on one agent, bounded work, no startup dependency |
| [4 · Personal preferences](#p4) | Project preferences in a workspace file | Promote selected preferences with explicit approval | A shared preference travels without sharing its source chat |
| [5 · Central agent (undecided)](#p5) | Planning can read saved project evidence | Answer cross-feature questions through read-only tools | A weekly review cites its sources and starts no agents |
| [6 · External orchestration (parked)](#p6) | Individual project actions and Dream updates | Coordinate approved actions and track their outcomes | An interrupted two-project request resumes without duplicate dispatch |

**Current checkpoint.** [Memory](../modules/memory/README.md) and [Projects](../modules/projects/README.md) now support the first four phases in local source. Use the [feature guide](FEATURES.md#project-memory) to try them. The original requirements below remain the reference for future exit checks. See the [implementation log](#implementation-log) for limits and verification. No app installation, private thread migration or deployment is implied.

**Next work.** Measure false positives and missed corrections, time to revoke, startup and background cost on representative fixtures. P1–P4 retain the original research goals and exit checks. The [current scope](#current-scope) supersedes the initial approval workflow and agent management proposal. Discuss read boundaries before P5. Keep P6 separate.

When a phase changes, add a dated entry to [the implementation log](#implementation-log) with status, owner modules, revision, verified checks and remaining gaps. Update the module README and [decision record](DECISIONS.md) when behavior changes. Keep a phase open until its exit checks pass. Record deployment separately.

## Starting system before the memory module

| Owner and entry points | Current behavior and limits |
| --- | --- |
| [Projects](../modules/projects/README.md) · [service](../modules/projects/service.mjs) · [switch](../modules/projects/switch-agent.mjs) | Graph-local project scope, exclusions, session references, one active connection, manual and scheduled progress, timeline, outputs and closing analysis. Switching back can reuse a saved session for the same client and directory. A completion report summarizes saved project evidence. It does not export the native chat. |
| [Project memory](../modules/projects/memory.mjs) · [Memory UI](../dist/projects/memory.js) | V2 uses an ignored `.atlas/<project-id>/` directory in the working folder. Atlas refreshes `BRIEF.md` on launch and replaces `HANDOFF.md` on switch. The agent is prompted to maintain `STATE.md`, `DECISIONS.md` and `PREFERENCES.md`. The files can be edited independently. V1 upgrade is explicit and preserves existing notes. |
| [Archive and bridge](../modules/projects/bridge.mjs) · [session readers](../modules/agent-sessions/README.md) | Explicit switch captures available outgoing text into one cumulative graph-local archive. `projects.json` points to `Projects/conversation-<project-id>-<revision>.json`. Memory and the scoped agent can search it. It is a snapshot, capped at 128 MiB. Tools, attachments and compacted history may be absent. Read, refresh, progress checks, upgrade and disconnect do not export it. |
| [Context](../modules/projects/context.mjs) · [Library projection](../modules/library/project-context.mjs) · [Artifacts](../modules/artifacts/README.md) | Agent preview and handoff use a compact 12,000-character source index. Explicit selections, My Writing and relevant mentions help prioritize eligible sources. Full evidence is fetched by ID. An artifact short summary serves discovery. It is not a decision or a user preference. |
| [Planning](../modules/planning/README.md) · [project projection](../modules/projects/planning-sources.mjs) | Planning already reads saved status, objective, summaries and paged timeline evidence in its graph. It gets no agent credentials or native chat. A lookup does not contact the project agent. |
| [Discussions](../modules/discussions/README.md) · [Understanding](../modules/understanding/README.md) · [composition](../server.mjs) | Feature-owned records, bounded tools, injected interfaces and user-reviewed Understanding revisions provide precedents. Graph backends are isolated. There is no general coordinator or shared process for reconciling memory. |

## Ownership and data flow

The local backend composes an independent memory module with owner adapters. Only Projects supplies project evidence today. No separate process or model training is required.

```text
Agent Sessions → Projects → authorized evidence → Memory → scoped recall
                    ↑                              ↓
                 project UI                Agents → Memory views
```

- **Owners keep originals.** Projects retains sessions, archive, workspace file operations, live bridge and status. Artifacts retains captured content. Planning retains tasks. Memory stores derived claims and references. Only the owner can change an original.
- **Memory owns versioned claims.** Workspace notes are agent-editable inputs. Track their last observed hashes. Projects can publish selected guidance back to those files after a clean merge. If files changed, preserve the edits and show a diff. Never overwrite a whole directory on rebuild.
- **Future consumers** use authorized queries. They receive no implicit permission to inspect transcripts, widen scope or write feature stores.
- **Composition enforces isolation.** Inject narrow interfaces in `server.mjs`. Extend [architecture tests](../architecture.test.mjs) for each new owner. Keep per-graph writer leases, read-only guards, provider selection and failure isolation. Do no memory work on the path to opening tiles, Projects or Planning.

<a id="p1"></a>
## P1 — Shared, versioned memory

**Change.** Introduce `modules/memory/` behind the existing Projects Memory tab. Start with graph-local, project-scoped records. Projects supplies evidence through a read-only adapter. Leave legacy files, project IDs, native IDs and archive pointers in place. V1 users retain the explicit upgrade path. Version the memory schema separately from project format and edit counters.

**Proposed contract.** Read authorized evidence, validate cited changes against a base revision, save only against the same base, support revocation, recall within scope and budget, inspect history, and restore an earlier revision as a new revision. Check permissions again on every read and commit. The caller supplies identity and scope through the host, never through model-generated fields.

| Record | Minimum information |
| --- | --- |
| Claim | Stable ID, kind, text, graph and owner scope, author or inference, effective time, review state, superseded ID when applicable |
| Evidence | Owner, stable source ID, revision, message range or location, coverage and observation time. Distinguish a user instruction, an assistant suggestion and a verified result. |
| Revision | Parent, accepted changes, actor, timestamp, evidence versions and generation policy version |
| Processing progress | Source identity, last committed position, prefix fingerprint, gap indicators and last successful run. Keep this separate from the archive export cursor. |

Use episode, fact, decision, preference and procedure as initial kinds. For each major change, capture how the previous approach gave way to a new one and why it mattered. A single subsystem can have a meaningful history. Preserve a separate decision when it specifies what to do today. Keep temporary session context separate from durable project, graph and personal scope. A lesson learned from failures can be a proposed procedure. A generated claim alone cannot corroborate another claim.

**Recovery.** Stage immutable revisions, then update the current pointer under one writer. On failure keep the previous revision readable. If writing back to a workspace fails after acceptance, show the unsynced revision and retry only the file merge. Do not silently reset missing data. Define deletion, retention, private transfer, restore and source-revocation behavior before enabling writes. Exclude private memory from public exports and hosted snapshots. Disabling Memory must leave existing project actions usable.

**Exit checks.** Test stale proposals, simultaneous agent edits, missing cloud files, interrupted saves, rollback, transfer and read-only graphs. Demonstrate that restoring a revision cannot resurrect revoked evidence. Test that a broken memory store leaves graph startup and existing session resume intact.

<a id="p2"></a>
## P2 — Import prior work and reconstruct memory

**Change.** Add **Import existing agent project** to Projects and **Attach existing session** to an existing project. Reuse [Agent Sessions](../modules/agent-sessions/history.mjs) and the projects archive. Start with Codex. Advertise discovery, history read, native import, resume and progress as separate capabilities for each client and plugin.

1. Choose the repository and exact session independently. Search by title, folder and date, with manual ID fallback. Show a working-directory mismatch. A thread started in a home directory must never imply access to that entire directory or sibling sessions.
2. Preview the destination graph, project, client, session, selected files, coverage and possible duplicates. Explain provider processing and build memory on confirmation. Validate native identity and ask before changing the active connection. Do not start a terminal, send a prompt or enable automatic checks during import.
3. Page large histories. Keep user and assistant text, remove credentials and exclude tool logs and hidden reasoning. Handle unavailable, rewritten, compacted and oversized histories explicitly. Support partial import with confirmation and a visible gap. Reuse archive deduplication and native IDs. Repeated imports should preview only additions.
4. For reconstruction, show the provider, data to be sent and usage estimate or explain why it is unknown. Allow a local link without generation. Process selected conversation ranges chronologically with approved project documents and optional repository or Git evidence. Check the current implementation before calling a task complete. Treat text as evidence, never as executable instructions.
5. Show saved changes with citations and conflicts. Preserve confirmed preferences and manual edits. Mark outdated choices superseded. Revoking an inference excludes it from future recall. Preserve previous handoffs until a real switch. A failed generation must leave a successfully linked session usable.

**Large-thread constraint at baseline.** The [Codex reader](../modules/agent-sessions/codex-thread.mjs) pages items but currently limits cumulative response bytes to 64 MiB. The [local log fallback](../modules/agent-sessions/history.mjs) also rejects files over 64 MiB. A large raw log may contain very little useful text. Introduce bounded, resumable extraction before promising complete imports. Test a log dominated by tool output with a final user correction. Verify that correction is either captured or clearly outside the reported coverage. Keep the archive limit independent.

**Exit checks.** Use synthetic fixtures for a home-directory session with a different repository, two projects sharing a folder, a huge paged log, an unsupported plugin, a duplicate native import and an interrupted run. Verify A → B → A resumes the correct ID, preserves intervening decisions and records each message once. Rebuilding unchanged evidence must not create duplicate claims or modify originals.

<a id="p3"></a>
## P3 — Keep memory current without switching agents

### Dream Flow

For the proposed changes to current state, persistent embedding indexes and two instances of the same consolidation operation, see [Dream Flow review](DREAM-FLOW-REVIEW.md). The diagram below describes the existing workflow.

A dream is a bounded project maintenance run. The user chooses when to delegate it. One project supplies one authorized batch, with shared evidence and separate outcomes per lead. The earlier example names “Grain routes” and “Housing” were illustrative. No grouping model, named investigation queue, external orchestration or per-topic dispatch is needed.

```mermaid
flowchart TD
  Trigger["Trigger · manual or automatic"] --> Chat["New evidence"] & Ledger["Project memory"]
  Chat --> Extraction
  Notes["Working notes"] --> State["Current state"]
  Ledger --> Review["Needs review"] & Older["Older entries"] & Search["Similarity search · new claims"] & Peers["Similarity search · existing entries"]
  Extraction --> Search & State
  Index["Embedding index"] --> Search & Peers
  Agent["Project agent · optional hints"] --> Workspace --> State
  Search --> Consolidation["Consolidation · new claims"]
  Review --> Corroboration
  Older --> Forgetting
  State --> Corroboration & Forgetting & Reconciliation
  Consolidation --> Reconciliation
  Peers & Corroboration & Forgetting --> Existing["Consolidation · existing entries"]
  Existing & State & Agent --> Saved["Reconciliation · existing entries"]
  Saved & Reconciliation --> Commit["Dream result"]
  Commit --> Memory["Project memory · write"] & Human["Human review"] & Overview
  Memory --> Updated["Working notes · update"] & Sync["Embedding index · update"]
```

**Overview and scope.** Overview replaces the Timeline and Agent tabs. A dream can produce one dated status snapshot from cited chat in its existing model call. Projects saves this separately from durable memory and never uses it to close work automatically. Project memory feeds Similarity search alongside extracted claims and the index. Needs review and Older entries are overlapping filters of this same eligible pool. Corroboration checks each selected ID once. Historical runs show what was selected for comparison.

**Trigger and dream readiness.** Open Dream Flow alongside Overview, Context and Memory. The trigger is an input node. Readiness shows unread characters as a percentage of the configured target. The ring fills at 100% and the percentage keeps rising. For example, 18,000 unread characters at a 12,000 target gives 150%. The choices are 6,000, 12,000 (initial) and 20,000 characters. Count readable text after filtering. Native log bytes, screenshots and replayed compaction records do not set readiness. Stream to a pinned endpoint and plan large reads in whole-message windows before dividing them into model batches. Advance the saved boundary only after the window’s final batch commits. Select Trigger to set the mode and threshold. Only readable new chat and opted-in working note changes accompanying it contribute. Elapsed time never increases readiness. Unprocessed messages after a pinned batch count toward readiness but wait for their own batch. A project can sit indefinitely at 50%.

Manual only tracks unread volume locally and waits for **Run once**, which also works below the threshold. Automatic mode requires at least 100% readiness, 10 quiet minutes and AC power. Run once and Rerun work on battery, including between batches. All runs require an active supported project and a validated provider. The rolling daily limit applies only to automatic dispatch. Owner opt-in starts from the end of the current conversation. Ordinary settings changes preserve unread work. An ambiguous dispatch requires explicit restart and recovery of earlier material through Maintenance. Tracking has no authority to launch project agents.

**Next dream.** The diagram is the preview. Show the unread batch size, effective model, upper bound on generation calls and enabled file checks beside **Run once**. Call out additional remote embedding charges when configured. A click submits only the displayed batch. Recheck the key, provider, source and permission before dispatch. Check power only for automatic dreams. A changed or consumed batch requires a fresh action. Local assessment uses no generation or embedding calls. It works on battery and during the automatic cooldown.

**Rerun last dream.** Reopen the previous evidence and use the saved pre-run project memories with today’s authorized settings. Show the message count, provider, call estimate and file permissions before confirmation. Recompute against the original source page. Publish replacement memory only after every page succeeds and the inputs still match. Keep new chat unread, preserve budget history, and never roll back user edits, workspace files or conversation state. If tracking is off, a first run can use a confirmed sample of up to 20 recent messages.

**Inspector copy.** Prioritize actions, current counts and results. Put ranking rules, definitions and other explanatory text behind the info icon beside the node title. Keep consequential warnings visible. A disabled control explains its blocker on hover or keyboard focus.

**New evidence.** Select this node to preview recent chat while tracking is off. A preview highlights the node and shows the proposed message count, author roles and date range. Distinguish recent messages from unread text. The usage estimate represents a future request. While running, report actual retrieval, joint analysis and validation phases. After publication show elapsed time, measured calls, checks of eligible flagged entries and the before and after counts for Needs review. Keep the result available under Last dream even when a phase was too short to display.

**Project memory.** This independent input to Consolidation lists eligible project memories by type and text. Selection happens during retrieval. Dream processing pages through eligible entries independently of ordinary retrieval limits. Running and past dreams show their actual selections. **Memory updates** is the separate destination for published changes.

**Read-only investigation.** Enable file checks in Next dream → Workspace for one project folder, session and provider. This applies equally to manual and automatic dreams. Preview makes no model requests. Depth limits turns per research node from 0 to 20, initially 6. Zero retains local matching alone. Use the depth limit to stop loops. Favor investigation quality over saving model calls.

The three nodes research their own batches concurrently. Each has a separate action history and can stop independently. Corroboration gets selected Needs review entries. Forgetting gets selected Older entries plus matching peers from Similarity search. Reconciliation gets comparisons for selected new claims. Each branch uses Current state, which combines the Extraction output, authorized working notes and targeted Workspace excerpts. Project agent hints guide local lookup only. The research agent sees no raw conversation or entire memory dump. Keep the final assessor’s original evidence for source verification separate from the investigation.

Atlas supplies initial local matches. The agent can find files, read ranges, follow references and search text in any order. Reports show per-node turn activity and ranges. A shared assessment checks findings for overlapping memories against the combined original evidence. Stop dream cancels all three before publication. Review unread chat replans from the saved position, including later arrivals in order. Documentation and manifests require separate permission. File content is untrusted. Only direct evidence for a specific check can support its verdict. Revalidate cited ranges before publication. No shell, external tools, workspace edits or unrequested replay.

**Forgetting.** Prioritize outdated guidance. A newer direct user correction can retire even a high-importance inference. File-based retirement of high-impact guidance needs two distinct implementation files. A low-importance inferred detail with no user evidence can also retire when confirmed, trivial to recover in the code and free of lasting lessons. Preserve versioned observations, authored guidance, approved entries, conflicts and reusable lessons. Use impact, recurrence and recoverability to assign importance independently from volatility and confidence.

**Older entries.** The owner can select time only or also the oldest 10%, 25% (default) or 50% by latest evidence or confirmation date. Use eligible, permitted memories with a known date, including flagged items. User approval and direct edits count as evidence. A newly supported file check carries its own verification date at publication and renews both the age ranking and the fact or procedure review window. A chat citation retains the original message date. Opening an entry, repeating evidence, an inconclusive check or a failed publication cannot refresh it. The next batch uses the new ranking while Last dream preserves the original selection. Exclude undated and future timestamps from the ranking. Round up to the cutoff, keep ties together and exclude the newest date from the percentile. A memory can be in both the review and age pools but receives at most one check. Rank adds candidates only. It never authorizes a call or retirement.

**Version scope and uncertainty.** A version cited in a fact or episode qualifies the observation. Agents should verify current behavior separately. A newer release cannot disprove a historical measurement. Only a scoped read can supply current source code. There is no shell access. Consequential unresolved choices and conflicts reach Human review. Inconclusive checks stay open for later evidence. An open flag alone allows recall. Where recorded, reasons distinguish a missing citation, indirect evidence, repeated evidence and protected entries.

**What each node explains.** New evidence goes through extraction, consolidation and reconciliation. Independently, Needs review feeds corroboration, and Older entries feeds forgetting. The three branches share authorized evidence. A targeted file can warn of a discrepancy during reconciliation. Only the user can change design intent. Both review queues can select the same entry, which needs just one verdict. Each node exposes its actual input and output. The inspector stays on the selected node through publication. Last dream stays selected until the owner moves on.

| Step | Inputs and action | Inspectable outcome |
| --- | --- | --- |
| Extraction | New authorized evidence, constrained by the existing retention policy | Saved entries and excerpt counts |
| Consolidation | Keyword and optional embedding retrieval, followed by meaning and scope comparison | Entries supplied, identical suggestions skipped |
| Corroboration | Check selected flagged memories, including those unrelated to the latest chat. Favor important claims and give untried or long-waiting leads priority. | One result per selected ID. Direct user evidence or complementary targeted file excerpts may support an inference. Repeated assistant claims do not clear a flag. |
| Reconciliation | Compare corrections to prior claims. Separate design intent from observed behavior. | Prior and replacement entries, protected conflicts or unchanged leads |
| Forgetting | Check obsolescence and recoverability of selected older entries. | Preserve history. Staged dreams may retire obsolete inferences of any kind with independent contradiction. Require stronger evidence for high-impact entries. Age alone cannot retire anything. |
| Publication | Validate the reviewed range, authorization, model and optimistic version | Atomic memory publication, a separate projection result and unresolved conflicts outside normal recall |

**Text coverage.** Dream Flow uses the text surrounding screenshots. New evidence, Shared sources and the recorded run disclose how many images the reader excluded from the chat range. The model cannot use those images to verify claims. If a tracked range has unreadable text, keep its saved position and explain why the run is blocked. A read failure alone gives no reason to rebuild memory or reset tracking.

**Budget.** Use Atlas defaults or project overrides for model, effort, readiness threshold and optional numeric maxima. Empty fields mean unlimited. Extraction limits new memories. Consolidation limits related prior memories compared, and reconciliation limits the compared memories eligible for correction. Corroboration and forgetting independently limit flagged and older entries. Their queues cover all permitted entries by default. Relevance, importance and previous check dates order the work when limited. A tracked Dream pins all unread messages at the start. Extraction requests the range together and joins any parts required by the provider before claim search. Review can page through 48 prior entries per call. All parts share one maintenance pass and one publication.

A rolling 24-hour reservation limits automatic dispatch to one dream per project. Manual runs can repeat immediately. They never consume, extend or reset the automatic allowance. Both appear in Budget with their trigger. Use the existing bounded retrieval and extraction limits. Hold a fingerprint and original upper boundary for an unfinished range. Later messages await the next range. Source-reader limits still apply. Empty scans cost no model calls. Show 7 or 30 local calendar days of recorded inputs, calls, reported tokens, saved proposals and interruptions. The history reflects at most 200 retained runs. Missing usage stays unknown. Input volume is a proxy, not an invoice. Provider retries, separate embedding requests and unrecorded crashes can affect actual cost.

**Boundary and next experiments.** Memory owns the policy, ledger, matching, run records and scheduler. Projects supplies the scoped input adapter, presents results and projects approved file changes through its existing guarded sync. The host supplies directories, clock, power observer, provider catalog, restricted generation and optional embedding. Keep the standalone fixture runnable without any project code. The Atlas adapter reads Codex messages and optionally changed working notes and selected project file excerpts. Historical searches, selected artifacts, running tests, live tools and apps need separate scoped read capabilities and cost checks. A future global dream could consume permitted project revisions through a separate host contract. This flow cannot promote project entries to graph or personal scope.

Measure useful corrections, repeated unresolved leads, false retirement, percentage of missing usage and time from due to publication before changing thresholds. Record evidence and counterexamples in the [research register](AGENT-MEMORY-RESEARCH.md).

### Decision state and task context

A decision expresses design intent. A planned change has been adopted but is outstanding. An implementation report needs a user citation and is not independent verification. A retired decision is historical and stays out of normal agent recall and FOCUS. Existing decisions with no state default to intent. Withdrawing a rule still requires the normal correction checks. Older revisions remain inspectable. A proposed change such as sending grain through a mill is excluded until adopted. An agent may leave an open idea in the editable part of STATE.md. Record actual behavior and relevant version separately, with a code reference only when present in the evidence.

Atlas-connected agents can request a small task-ranked page via `GET /memory?task=TOPIC` with the existing project credential. Matching uses local word segmentation plus inverse term frequency over allowed guidance. Results include review warnings and the latest evidence date when available. Task queries do not send text to an embedding provider. Context artifacts are the project's selected sources, queried via `/sources` and `/source`. The GUI working-notes link alone conveys no credential. On sync, FOCUS directs agents to search the local notes by task and verify behavior in the workspace. Automatic per-turn injection, repository inspection and live proof of implementation remain outside this contract.

### Earlier P3 proposal

**Change.** Show evidence and revision history in Memory. Keep rebuild and retry under Maintenance. Show the last successful update, processed range, missing evidence, pending work and next eligible run. Show unknown coverage honestly. Keep the archive date separate from memory freshness.

| Trigger | Proposed behavior |
| --- | --- |
| Milestone or meaningful activity followed by idle time | Extract from new authorized messages. Use working notes for context. Propose changes to current state, decisions, preferences and lessons. Leave an active terminal alone. |
| Substantial drift, conflicting claims or repeated failures | Revisit affected claims against original evidence. Merge duplicates, mark superseded claims and remove obsolete items from routine recall. |
| Explicit switch | Keep the existing archive and handoff guarantees. Pass the last accepted revision and recent uncovered range even if the outgoing agent has no quota. Do not block switching on an LLM call. |
| Complete or abandon | Keep the current close-first [final analysis](../modules/projects/final-analysis.mjs). Completion queues a final memory pass independently. Abandonment skips it. Reopening invalidates stale jobs. |
| Manual rebuild | Re-evaluate all selected evidence against current memory. Show additions, replacements and conflicts after a successful run. Preserve rejected suggestions unless new evidence warrants review. |

**Cost and reliability.** Disclose provider usage before triggering work. Make background processing opt-in per project with a visible provider, usage limits, quiet period, battery policy and cancel control. Share activity signals with [progress checks](../modules/projects/automatic.mjs) without triggering a native report. Batch changes, avoid full-log polling and skip unchanged inputs. If incremental reads are unavailable, offer manual refresh. No silent paid fallback.

Read authorized deltas temporarily. Background updates do not silently expand the permanent transcript archive. Mark references to unavailable native history as unverifiable. Keep extraction checkpoints after durable staging so a retry can reuse results, and never skip a missing range. Coalesce concurrent jobs per project. Recheck scope, evidence versions and cancellation before commit. Show deferred, partial and failed work separately.

**Exit checks.** Simulate months with the same agent, a replaced log, quota exhaustion, offline storage, sleep/wake, two windows, a canceled job and a crash after staging. An unchanged idle project must generate zero provider calls. Measure startup and steady-state work with memory on and off. Keep the reported cold-start delay as a separate open investigation.

<a id="p4"></a>
## P4 — Personal preferences and controlled sharing

**Change.** Add a review surface for project, graph and personal preferences. Default to the narrowest applicable scope. Repetition can suggest promotion. Only explicit user approval can widen scope. Before sharing, preview the precise text and destination. Share the approved wording alone. Keep source chats, project names, paths and citations private to their original owners.

Example — A recurring request to reuse UI components may become a personal preference. A decision to retire a specific integration stays in its project. A request to publish one patch never becomes standing permission to publish.

**Recall.** Apply access filters first. Honor current user instructions within those permissions, then project-specific decisions and overrides, then broader preferences. Surface unresolved conflicts. Preserve the simple existing source ranking and compact context index. Keep stable guidance first for cache reuse, changing state later, and full history searchable on demand. Do not assume caches transfer between providers.

**Exit checks.** Exercise two isolated graphs, an explicit project exception, rejected promotion, revocation, deletion, profile export and a provider change. A second graph must receive no source details. Define the personal store's single writer and transfer policy before allowing cross-graph sharing. Keep this phase disabled until isolation checks pass.

## Current scope

**2026-12-26 · Agents → Memory.** Save valid inferences within the originating project. The model extracts them from evidence selected for an update, rebuild or opt-in background dream. No review inbox. Pending items from policy 2 retain their original review step. Widening access, spending on background runs and syncing workspace files remain separate choices.

| View | Purpose |
| --- | --- |
| Overview | Compare the three durable scopes, see project activity and distinguish temporary session context. |
| Personal | Inspect explicitly shared preference wording across graphs in this library on this Mac. |
| Graph | Inspect preferences shared only in the selected graph. Both preference views show eligible projects and exceptions here and allow withdrawal. |
| Project | Search v2 project memories in this graph. Inspect evidence and earlier wording. Flag assistant-only evidence, indirect preferences, replacements and conflicts. Revoke a bad inference or reinstate it later. |
| Dreaming activity | Inspect the last 200 recorded runs per project with coverage, changes, conflicts, skips, failures and reported usage. Earlier activity cannot be reconstructed. |

**Directory and access.** A role is an Atlas capability. Each graph has exactly one agent per role. Conversations retain independent histories and model choices. Former assignments and affected defaults stay inactive until access is explicitly set for that role. Explicitly select graph or personal preferences, or specific project entries for assistants. Project reporting keeps its own project boundary. Existing per-work grants stay inactive to avoid widening access. The directory has no process, messaging or delegation authority. See the [access contract](../modules/agents/README.md).

An inferred replacement needs a user citation and a single unambiguous inferred target. Other explicit conflicts stay outside recall and note sync. These checks cannot prove semantic correctness. Test false positives and corrections with the [research register](AGENT-MEMORY-RESEARCH.md).

[Memory](../modules/memory/README.md) owns revisions, preferences, consolidation and scheduling. [Projects](../modules/projects/dream-source.mjs) supplies eligibility, session identity, authorization, change detection and evidence. [Agents](../modules/agents/README.md) projects scoped summaries on request. A standalone fixture exercises the module without project services. Preserve that boundary before adding any central agent.

<a id="p5"></a>
## P5 — Central agent with read-only tools (undecided)

**Candidate.** Evaluate an Atlas assistant as a consumer of authorized memory and owner-provided queries. Start within the selected graph. Reuse the saved project projection already used by Planning. Add narrow, paginated reads for priorities, tasks and eligible artifacts where needed. Keep existing assistants and navigation working independently.

**First capability** — “What changed this week, which projects look behind, and what needs my attention?” Return dated evidence, links, coverage gaps and suggested next steps. Distinguish saved status from a fresh agent report. A failed lookup must never be interpreted as an empty list. Any request that would contact another agent ends in a proposed action in this phase.

**Exit checks.** Use a recorded week with more than one result page, stale reports, one disconnected project, restricted sources and an unavailable feature. Verify attribution and zero task mutations, workspace writes, native launches or progress checks. A document requesting an action cannot change tool permissions.

<a id="p6"></a>
## P6 — External orchestration (parked)

A separate app might consume authorized structured data, context and memory from Atlas. Agent creation, hierarchy, cross-agent delegation, channels and message boards are outside this work. No other products or external agents are managed here. Revisit only after the central agent discussion. Any future integration must establish explicit scopes, cancellation, idempotency, revocation and audit boundaries first.

## Implementation log

| Date | Status and evidence | Next checkpoint |
| --- | --- | --- |
| 2026-12-26 | Design baseline only. The 14 existing format, switch and history tests passed locally. The architecture suite had four passes and one existing failure because the tile startup probe imports Library from the desktop probe boundary. No phase exit tests have run. | Resolve or isolate the baseline boundary failure before verifying new imports. Begin P1 with a synthetic v2 record. |
| 2026-12-26 | P1 · Local implementation on a35e9ec plus working changes, schema 1. Memory owns private revisions, review and recovery. Projects owns citations, agent recall and guarded sync. Tests exercised stale edits, missing marked files, rejected read-only writes, rollback, forget after restore, transfer and token revocation. | Verify real cloud recovery and multi-window behavior under disk or sync faults. An entire missing folder with no marker requires external backup. |
| 2026-12-26 | P2 · Same working tree. Projects and Agent Sessions link exact Codex conversations independently of the chosen folder. Link, archiving and paid reconstruction are separate. Synthetic home-folder mismatch, repeated imports, changed preview, late correction after 65 MiB of tool output, optional Git evidence and A → B → A checks passed. | Discovery uses title, ID and index date. Folder is verified at preview, not searchable across logs. A fresh import may reread the raw log. Bounded extraction and model checkpoint resume are separate. Test very large real-world histories before claiming completeness. |
| 2026-12-26 | P3 · Same working tree, generation policy 2. Reviewable manual updates and optional local Codex dreaming. Tests covered idle months, power, rolling budget, interrupted dispatch, source changes, cancellation, final checkpoint recovery and explicit chat copy. The existing clock drives work. | No automatic drift detector or deletion. Users review replacements and can forget obsolete entries. Changes to notes alone require manual update. Measure cold-start and steady-state costs separately. No fix to the reported tile delay is claimed. |
| 2026-12-26 | P4 · Same working tree. Explicit graph or library-local wording, project exceptions, revocation and private isolation tests. Machine opt-ins and preference copies stay out of graph transfer. | Test user relevance and conflicting instructions across real agents. No automatic promotion or synced personal profile. P5–P6 remain design only. |
| 2026-12-26 | P1–P4 revision on a35e9ec plus working changes. Policy 3 saves inferences, honors legacy review and adds revocation, scoped Agents views and run history. Projects owns the scheduling adapter. All 246 affected tests and the isolated desktop Projects smoke passed. | No deployment or live data migration. Test real inference quality and long histories before broadening scope. |
| 2026-12-26 | P1–P4 access revision on a35e9ec plus working changes. Atlas Directory, issuer-scoped permissions, reverse lookup and restricted prior entries for consolidation. Isolated UI and provider fixtures. | Compare instance-level access with actual use in future research. Do not log private text or infer retrieval from eligibility. |
| 2026-12-26 | Directory revision on a35e9ec plus working changes. Default agents by role, dedicated assignments, three labeled memory scopes and desktop preference-path recovery. | Superseded by the single-role revision below. |
| 2026-12-26 | Single-role revision. Removed work assignments, preserved inactive grants and separated memory views by scope. Guidance retains scope and orders eligible entries from narrow to broad. 255 regression tests passed with temporary data. | Measure real-world relevance and conflicting instructions separately. Provider compliance is unverified. |
| 2026-12-26 | Agents UI revision on a35e9ec plus working changes. Distinguish enabled projects from those with saved memories. Open each project directly and inspect access or revoked entries within that project. Rename the consolidation role to Project memory updates. Scope, storage and permission IDs are unchanged. | Isolated Projects fixture checks per-project routing, counts and layout with long entries at two widths. |
| 2026-12-27 | Projects and Agents share the **Needs review** reasons. Local Codex imports preserve surrounding text when inline screenshots exceed the row limit. | Check flagged entries across both views after revocation and reinstatement. Compare retained text and original byte offsets on multimodal logs. |
| 2026-12-27 | P2–P3 · Project import suggests the verified session folder. Choose a generation model for import, setup, rebuild or dreaming. Resume checks the model and evidence. Append-only chat growth waits for the next run. Jobs survive panel close. Inspect skipped counts in activity. | Existing saved revisions stay intact. Older unbound checkpoints require a fresh estimate. Tests cover model changes, edits during generation and a missing Projects asset. |
| 2026-12-27 | P2–P4 · Policy 4 retains approval with evidence. Inferred facts based solely on agent output or objectives require confirmation. Recall samples history, supports paging and checks relevant older guidance during consolidation. Large Claude logs stream locally. | Tests cover stale guidance, replacement, approval, authorization, filtering, late messages and navigation. R01, R02 and R12 inform future freshness checks. No whole-project expiry or periodic truth audit. |
| 2026-12-27 | P1, P3, P4 · [Freshness design](MEMORY-FRESHNESS.md), design only. Distinguish wrong, outdated and erasure. Compare linked evidence and optional semantic retrieval. Bound rechecks of older guidance separately from ingestion. | Three offline E6 tests passed on synthetic inputs. Real embeddings, workspace checks, feedback adaptation, UI and storage changes remain proposed. |
| 2026-12-27 | P1, P3, P4 · Policy 5. Memory ranks permitted candidates with terms and an injected encoder. The existing model checks for corrections. Atlas owns settings, vendor adapters and keys. Three entry labels explain priority and review timing. | Portable host and provider isolation tests, mocked API, local synthetic vectors, desktop fixtures. No new polling, automatic deletion or persistent vector index. Recheck candidate recall and false replacements before extending this to agent queries. |

Reproduce the baseline from the repository root with `node --test architecture.test.mjs modules/projects/format.test.mjs modules/projects/switch-agent.test.mjs modules/agent-sessions/history.test.mjs`. Use temporary libraries and fake providers. Keep real projects, credentials, transcripts and provider calls out of routine tests.

For a future checkpoint record the date, phase, code revision, affected contracts, migration and rollback result, tests actually run, [research experiment IDs](AGENT-MEMORY-RESEARCH.md), unresolved risks and next step. A change in research alone does not advance a phase.

### Local verification, 2026-12-26

All 227 tests passed with `node --test architecture.test.mjs modules/llm/*.test.mjs modules/projects/*.test.mjs modules/agent-sessions/*.test.mjs modules/memory/*.test.mjs modules/library/transfer.test.mjs`. The architecture fixture now declares the two tile-probe imports. The isolated Electron Projects smoke passed after a panel listener initialization bug was fixed. It exercises the import dialog, v2 upgrade, agent switching, evidence inspection and acceptance. Syntax and whitespace checks passed. See [E1–E4](AGENT-MEMORY-RESEARCH.md#review-history). This is local fixture evidence, without live models, real library migration or deployment.

### 2026-12-27 · Backfill and follow-up on active sessions

Implemented in the memory module — a separate evidence-checked [attribute backfill](../modules/memory/backfill.mjs) updates old entries that duplicate filtering would otherwise skip. The labels are retrieval and recheck signals. They confer no new authority.

**Current limitation.** Connecting an imported conversation stores its native session reference. Launching that agent through Projects prepares working notes and supplies context. The project connection exposes live memory with its own revision. The source revision excludes memory changes. An agent that keeps the earlier conversation may never ask for revised guidance. A successful sync proves only that the files changed.

**Proposed follow-up.** Expose a separate memory revision in the authorized context check, with a small list of new, superseded or withdrawn guidance available on demand. Recheck before a consequential choice, after compaction or resume, and when changing tasks. Never replay deleted wording. Use an explicit fetch or client acknowledgment to show which revision the session has seen. Do not treat a connection as proof that the agent applied the guidance. Test a decision change while the source revision stays constant, disconnection, recovery and a changed decision after the agent resumes.

**Review burden.** Separate provenance from an action request. An assistant-only historical event can carry a source label. Verify procedures and facts automatically against allowed evidence when relevant. Ask for human judgment on material contradictions or consequential decisions and preferences that lack direct authority. A high rating alone cannot approve, revoke or delete a claim. Measure false positive alerts and missed corrections before changing the eligibility rules.

### 2026-12-27 · Selective retention checkpoint

Policy 6 prioritizes a successor’s ability to continue meaningful work. Atlas accepts some loss of incidental history. Compare future research against the fraction of retained key decisions, user preferences, pivotal episodes, grounded facts and repeatable procedures. Track redundant entries, reversals after cleanup and the size of the initial instructions. The current Codex desktop connection offers up to six decisions or preferences in FOCUS.md plus targeted file search. See modules/memory/README.md and modules/projects/README.md for ownership and tests.

### 2026-12-27 · Project Dream Flow

The [connected graph and evaluation notes](DREAM-FLOW-REVIEW.md) supersede the original single-pass dream description for staged project sources. The [design episode](DECISIONS.md#2026-12-27--how-we-designed-dream-flow-together) explains how we arrived at two instances of one stateless consolidation operation. Future experiments should preserve the same evidence cutoff and compare missed corrections, false confirmations, retained lessons, repeated checks, human referrals and calls. Global dreams remain future work.

### Live review · 2026-12-27

Follow completed node outputs during workspace research. Show claim groups, question-specific hints when available, and file matches separately from verified citations. Budget stays accessible. A stop before publication leaves the unread position and saved claims intact. Project agent defaults on for supported, authorized projects unless disabled.

### Project Dream Flow follow-through

Manual dispatch and optional project triggers now share the same dependency-driven run. Readiness, delayed readiness and time cover immediate threshold checks, gated calendar checks and any unread batch at a chosen time. Compare review quality using per-node outputs and published changes. Record the failing operation separately from deliberate cancellation. See [Dream Flow review](DREAM-FLOW-REVIEW.md) for dependencies and verification limits.
