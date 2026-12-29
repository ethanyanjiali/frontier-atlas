# Dream Flow review

## Desktop 2.0 implementation checkpoint · December 28

See [the executable dependencies](../modules/memory/dream-graph.mjs), [the user guide](FEATURES.md#dream-flow) and [the retrospective](MEMORY-RETROSPECTIVE.md). The evaluation sections below record earlier designs. The live graph is authoritative for scheduling.

Built-in Codex and Antigravity sessions and capable custom readers supply tracked chat. Research uses a scoped workspace snapshot. An isolated consultation, when supported, supplies hints. Working notes feed Current state. Both Consolidation branches can research a group and send it directly to Dream result. Reconciliation handles disputed pairs only. One synthesis can cover multiple compatible inputs. Results are audited and saved together.

## When a project runs

Manual is always available. Scheduled supports one rule per project. The rule remains editable when the switch is off. **Save while off** preserves the rule for later and leaves existing unread messages available for manual runs. The Scheduled node identifies a stored inactive rule, for example **Delayed · Off**. **Save & enable** activates it in one action. After a save, check the confirmation beside the buttons. An active Scheduled node shows readiness, time to the next check or both. When tracking is manual only, the percentage appears on Manual. Readiness fires at 100%. Delayed readiness tests that threshold at a scheduled time. Time processes any unread chat at the scheduled time. Both time rules support a single local date, a daily time or selected weekdays, including weekends. A missed threshold preserves the unread range. An expired one-time rule requires a new date.

The existing background clock checks roughly every five minutes while Atlas is open. Automatic dreams wait for AC power and ten quiet minutes and reserve at most one run every 24 hours. Scheduled work can catch up later on the same local date. Manual work leaves the automatic reservation alone. One run handles one evidence batch. Empty chat incurs no model calls.

## What can run together

Memory owns the task dependencies and exports their connections. Manual and Scheduled are alternative sources of the same start event. A run records which rule fired. A new operation declares its inputs and handler. Consumers wait for their particular output, including when multiple outputs belong to a single visible node.

Extraction, project index preparation and initial workspace research can overlap. Current state feeds the researchers independently of similarity search. Claim matches release new consolidation while saved-pair screening continues. Corroboration and Forgetting share a verdict only where their inputs overlap. Existing consolidation waits for both queues and saved pairs. The two reconciliations meet at one validation and publication boundary.

## Reading a completed run

The diagram shows the outcome of each operation. Select a node to see its inputs and outputs. Follow an input to inspect its source records or an output to inspect its destination. Exact duplicates stay linked to saved memories. Consolidation classifies incoming claims. Reconciliation investigates suspected conflicts. A verified flag has independent support. Referrals count only items escalated to a person. Review queues can overlap, so the number of distinct checks can be smaller than the sum. The write node counts new entries separately from existing entries updated through support, replacement or merged evidence. An existing entry updated twice counts once.

Similarity search · New claims keeps the union of local and economy-model candidates for each claim. The inspector groups the links under their claim and marks deferred links when comparison is capped. Several claims can point to one memory and one claim can point to several compatible memories. The incoming assessment sees each distinct memory once across its pages. Similarity search · Existing entries runs independently using the same pinned ledger and index. It can finish before Extraction. Only its saved pairs go to existing-entry Consolidation alongside findings from Corroboration and Forgetting. Both searches have separate model inputs, outputs and progress. Unchanged exclusions can be reused across unrelated edits. Fresh nominations still receive review. Only potential conflicts need further investigation. Earlier runs that used the ranker as a filter retain their recorded outputs.

Existing-entry Consolidation counts candidate pairs as input. Similarity search supplies most pairs and review findings can nominate additional pairs. Its output lists suspected conflicts first, followed by merge proposals and independent pairs. Pair numbers remain stable through Reconciliation. A compatible pair needs no correction. A merge proposal still requires publication checks.

A completed assessment and a successful publication are separate events. File edits after capture do not trigger a retry. A changed workspace identity, a revoked grant or a mismatched chat boundary leaves memory, the review queue and the unread position unchanged. Legacy hosts without snapshot support can still retry a changed excerpt once. Keep completed decisions visible on failure. Mark destinations as skipped and report zero writes and referrals.

Resume reopens a failed tracked batch. Validate the source and memory revision again. Recover a completed Extraction from the validated local receipt even after a backend refresh. Use matching pair work from the failed attempt and identical validated replies while available. New messages remain queued. Show the chat cutoff in Extraction, label the later backlog and distinguish a failed consultation from the project agent switch. Output tooltips define intermediate states and which changes actually reached memory.

## Design history and experiments

The following sections preserve proposals, intermediate constraints and experiments from the design discussion. See the implementation checkpoint above for current behavior.

## Why change it

A replay selected 37 flagged and 28 older memories with 19 in common. The model returned no citation for any of the 46 distinct checks. The file search reached its 180-file limit. Four excerpts from historical scripts targeted six flagged entries. All 28 older entries qualified by rank alone, so none could pass the existing automatic retirement gate. The two problems are evidence coverage and the mismatch between selection and available actions. A larger model or a larger batch alone cannot solve either problem.

Before this change the scheduler pinned a chat range. Optional note text excludes generated sections. The host writes a dated Overview after publication. The next run does not receive that Overview as a baseline. Memory ranks the batch against the ledger before model extraction. Its vector cache lasts one job. The current file grant covers the root guide and selected source extensions. The project dream adapter requires a Codex session. These are implementation facts, separate from the proposal below.

## One graph, two instances of Consolidation

A node type defines an operation. Each placement has an instance ID, input connections and a purpose. Both Consolidation instances use the same stateless operation. Each receives the authorized claims, candidates, evidence and policy for its own work. The scheduler owns the run snapshot, evidence deduplication, progress, checkpoints and budgets. The ledger and embedding store survive runs. A diagram node holds none of this state.

Solid arrows carry data. Dotted arrows supply control, context or optional services. The same stores appear at the beginning and end to show reads and writes without a cycle. A source used by two operations keeps one identity and permission check.

```mermaid
flowchart TD
  Manual -.-> New["New evidence"]
  Manual -.-> Prior["Project memory · read"]
  Scheduled -.-> New
  Scheduled -.-> Prior
  New --> Extract["Extraction"]
  Local["Working notes · original"]
  Prior --> Review["Needs review"]
  Prior --> Older["Older entries"]
  Extract --> Search["Similarity search · new claims"]
  Index["Embedding index · read"] --> Search
  Prior --> Search
  Prior --> Peers["Similarity search · existing entries"]
  Index --> Peers
  Local --> State["Current state"]
  Shared["Workspace"] --> State
  Extract --> State
  Review --> Check["Corroboration"]
  Older --> Age["Forgetting"]
  State -.-> Resolve["Reconciliation · new claims"]
  State -.-> Saved
  Agent -.->|Targeted hints| Saved
  Saved --> Result
  State -.-> Check
  State -.-> Age
  Review -->|Selected claims| Agent["Project agent"]
  Older -->|Selected claims| Agent
  Agent -.->|Search hints| Shared
  Agent -.->|Targeted hints| Check
  Agent -.->|Targeted hints| Age
  Agent -.->|Targeted hints| Resolve
  Peers -->|Related pairs| Existing
  Search -->|Claims and matches| Incoming["Consolidation · new"]
  Check -->|Findings| Existing["Consolidation · existing"]
  Age -->|Findings| Existing
  Existing -->|Possible conflicts| Saved["Reconciliation · existing entries"]
  Incoming --> Resolve
  Resolve --> Result["Dream result"]
  Result --> Overview["Overview"]
  Result --> Human["Human review"]
  Result --> Ledger["Project memory · write"]
  Ledger --> Sync["Embedding index · update"]
  Ledger --> Notes["Working notes · managed"]
```

### What crosses each boundary

Project agent takes the union of the selected review and age queues. Each eligible fact, decision, procedure or episode becomes one numbered excerpt asking where to look. Preferences stay outside file investigation. The isolated agent suggests filenames and symbols from conversation history. Atlas checks the evidence independently. When both queues yield no eligible excerpts, the first Reconciliation branch with eligible entries may make the single request. Its run diagram shows the corresponding Consolidation as the source of the questions.

- Trigger pins the project, permissions, session, cutoff, ledger revision, encoder and budget. A run may have work on only one branch. The live scheduler still requires readable chat.
- Extraction reads new chat only. It sends atomic claims to similarity search and a dated status delta to current state. Similarity search queries compatible vectors and permitted ledger text, returning every candidate with its original citations even if there is no match. A vector hit must resolve to an active authorized claim revision.
- Needs review and Older entries select work from that same ledger. Deduplicate evidence lookup by claim ID while preserving both assessments. Corroboration asks what is supported. Forgetting asks what remains useful. Project agent connections represent an optional, isolated question service that can guide local investigation. One isolated consultation can serve all four researchers. Workspace uses its suggested filenames and symbols for the first local file scan. Each researcher also receives the redacted suggestions for its own questions, even when the first scan misses a file. Only independently checked evidence can support a finding.
- Working notes and Workspace are two visible inputs under the shared source permissions. Working notes owns original text in STATE, DECISIONS and PREFERENCES. Workspace supplies scoped lookups in other authorized files. Exclude duplicate copies and Atlas-managed sections from both. Both changed and unchanged notes supply Current state context only. Initial builds and rebuilds also exclude working notes from extraction.
- Current state uses STATE as the agent's baseline with relevant decisions, reported changes and workspace evidence. It preserves dates, disagreements and missing information. Pass relevant state and a scoped evidence lookup to Corroboration, Forgetting and Reconciliation. No second editable status store is needed.
- Reconciliation passes the cited status through to Dream result even with zero proposed memory edits. Overview is a compact, dated projection of accepted state for people, including blockers and next steps. Keep the previous report if nothing newer is supported. Overview carries no independent evidentiary weight. Managed working notes project selected durable memory back into the folder without touching original agent text.
- Dream result validates sources, access, conflicts and revision before publishing. Side effects follow a successful ledger commit. Projection or index failures can retry without repeating the dream. Human review is reserved for consequential questions requiring the owner's judgment.

### Identical operator, different input sets

| Instance | Inputs | Outputs |
| --- | --- | --- |
| Consolidation · new | Extracted candidates, ranked matches and original evidence | Keep one copy of a repeat. A successful check can add fresh evidence separately. Reconciliation compares new claims and proposed corrections against the saved entries. |
| Consolidation · existing | Related saved pairs and findings from Corroboration and Forgetting | Group duplicates and complementary statements for synthesis. Keep independent memories separate. Only potential conflicts require a decision from Reconciliation. Settled findings, including retirements, pass through without another model decision. |

After both reconciliation branches settle, Dream result asks the project memory model to write one concise memory for each eligible group, then to check each draft against all its originals. Keep the originals separate if the wording loses a rule, changes intent, or fails validation. Publish the new identity, source references and lineage together. Show the resulting text above the contributing pairs in Consolidation.

Both consolidation instances emit proposed changes with target IDs, expected revisions, source IDs, retained evidence and a reason. Track counts and costs per instance even if calls are batched. Neither writes to the ledger. If both target the same entry, coalesce identical proposals once. Recheck compatible changes together. Leave incompatible changes unapplied until resolved. Never let completion order decide.

## Reconciling saved entries

Search compares saved entries even when this batch yields no new claims. It unions weighted keywords, compatible vectors and independent economy-model nominations. Vector-only nominations must also be a nearest match in either direction or among each other's five closest neighbors. A shared distinctive phrase can nominate long entries with low overall word overlap. Independent model nominations can surface opposing rules regardless of vector rank. Opposites can describe the same subject with little semantic overlap. Screening removes unrelated neighbors. Either review queue can surface a relationship that search missed. Consolidation waits for both queues, groups each pair once and compares it with any findings. It can handle a pair even if neither entry was due for review. The two Reconciliation instances share Current state and can independently request file research with Project agent hints.

Only after Consolidation identifies a possible conflict does the saved branch investigate scope differences, incompatible guidance or an explicit correction. Compatible and uncertain pairs stay intact. Refer unresolved consequential conflicts for human judgment. Only a newer cited user correction can supersede an eligible inference. Conflicting concurrent changes stay separate. The result inspector shows the two entries, their retrieval origins and the decision. Publication and checkpoint advancement remain atomic.

## Current state and purpose-driven investigation

Each run uses one chat cutoff, the original working notes and one local view of permitted files captured before model work. Search, follow-up reads and citation checks share that view until the run ends. Edits made during research belong to the next Dream. A later citation view still checks the live digest. Never display a newer line as historical evidence. Continue validating authorization, source identity and the memory revision through publication.

Show the effective time and source for each state signal. Distinguish latest reported release, active workspace revision, user direction and last verified behavior. A higher version in a filename does not establish what is running. If the workspace is ahead of the chat, label the difference. Include project milestones or document revisions for non-code projects. A historical claim can remain true while being unsuitable for current guidance.

Start with the expected evidence for a specific assertion. Check the approved guide and active project roots, then relevant implementation, tests, documentation, release notes or version manifests. Search historical folders for historical questions. Rank evidence by scope, time and authority before term overlap. A test definition shows what it asserts. A matching execution record is needed to claim that it passed. Treat generated notes, repeated agent answers and derivative summaries as the same source lineage.

Offer an expanded workspace grant for documentation and selected text formats. Preserve existing grants as issued. Preview the project root, allowed classes, exclusions, destination provider and excerpt limits. Apply path, symlink, hidden file, credential, redaction and size checks on every read and recheck. Never execute files. Keep raw workspace excerpts out of remote embedding requests. Record skipped, exhausted, no match and unsupported separately. A search limit is a reason to defer.

## Search and provider boundaries

Atlas supplies an encoder and an optional isolated consultation capability. Memory owns ranking and action policy. Project settings inherit Atlas defaults and can choose on-device, authorized remote or keywords. Show the provider, separately billed requests and data sent before enabling remote mode. Use keyword fallback if allowed and record it. Do not silently move local work to a remote service.

True claim-level search needs extracted claims first. Budget a batched extraction pass before retrieval and batched comparison. Avoid one model call per entry. Show input, intermediate result, disposition, citation and skip reason per node. Separate planned, running and completed values.

In the previous implementation embeddings expired at the end of each job. In this proposal, a durable index belongs to a project and access scope. Store an explicit compatibility record for provider, model, revision, dimensions, language space, preprocessing, normalization and similarity metric. Check the same record on every query, including the query vector. Equal dimensions alone do not establish compatibility. Unknown or mismatched spaces must never be compared. Changing only the generation model has no effect on the index.

Offer **Re-embed** with a target encoder, eligible and reusable counts, text destination and estimated usage. Use canonical authorized memory text, never another model's vectors. Keep compatible unchanged rows by ID and content revision. Build the target separately with resumable batches. Recheck permissions, removals and concurrent edits, validate coverage, then switch atomically. On failure or cancellation keep the old index intact. While switching, use keywords for missing results and never call the previous provider without permission. On switch-back reuse compatible retained vectors after validation. Revocation and deletion exclude matching entries immediately and purge all copies, including staged rows. The ledger, revision history and chat cursor are independent of index rebuilds.

Agent Sessions should advertise independent capabilities for pinned history and isolated read-only questions. A provider may support either. Implement exact-session ephemeral forks only when isolation is verifiable. Never fall back to sending a question to the working session. A later Antigravity adapter can implement the same contract. End a consultation on timeout, offline, unsupported, disabled or budget exhausted. Do not wait on a live interactive agent. Verify returned evidence separately. The project switch applies to manual and automatic dreams. With an authorized workspace and a supported agent, it defaults on unless explicitly disabled.

## Outcomes and evaluation

Show one **Consolidate** outcome for rewriting one entry, combining several or replacing outdated guidance. Keep lineage and validity explicit in revision history. A shorter version preserves the original meaning. Combining equivalent records preserves all supporting references. A correction changes which position is active and requires evidence that the earlier position was superseded. Reconciliation protects approved or user-authored entries and unresolved conflicts. A review with no conflict needs no separate model call.

**Confirm** renews validity only for the supported scope. **Retire** removes obsolete guidance from active recall and preserves history. Keep explicit user deletion and revocation independent.

Keep **Needs review** as the only visible unresolved flag. An inconclusive result leaves it intact. A research lead can point to relevant code without proving the whole entry. Distinguish missing support, partial evidence, a historical assertion, uncertain intent and conflicting evidence. Require an actual conflict or a consequential question for Human review. A directly supported decision can replace older inferred guidance without reopening the choice. A targeted implementation may establish a fully observable rule on its own. Distinguish code, chat and joint support. Code cannot establish user approval or turn a plan into a completed change.

For repeated checks, keep a last-check record per claim revision and purpose in the run log. Record the missing evidence and a signature of relevant sources, coverage, access and evaluation policy. Reconsider flagged IDs locally on each dream. Skip repeating the same model question when the previous check was complete and the relevant inputs are unchanged. Retry on a relevant message, changed source, expanded permissions, updated policy or explicit rerun. Missing or incomplete coverage must permit a retry. Never renew freshness on an inconclusive result. Keep this scheduling detail out of the list of memory states.

For debugging, optionally compare a fixed checkpoint in isolation. Normal automatic dreams have no replay prerequisite. Preserve source cutoff, record any evidence unavailable at that time and exclude later outcomes. Compare independent evidence coverage, false confirmation, lost durable lessons, duplicates, active text size, repeated unchanged checks, human workload and model cost. Check offline behavior, overlapping IDs, cross-language matches and changed grants. Verify that preview and shadow evaluation never advance a cursor, write project files or contact an agent without an explicit run.

## Follow-up experiment · 2026-12-27

For the two extracted housing claims, local cosine search had admitted all 112 prior memories per claim. Testing against the saved vectors exposed a high, narrow similarity distribution. Weighted lexical fallback still confuses different subjects that share an action such as merging. A separate economy pass therefore considers every permitted memory for a small project, even when local retrieval misses the topic. It can propose a shorter equivalent for an older entry outside the current page. The main model must confirm the relationship. Neither lexical similarity nor the economy model authorizes retirement.

A read-only workspace replay with the saved chat range and 46 prior checks found 34 distinct candidate excerpts covering 40 checks in the active project tree. These numbers measure discovery only. Some matches still concern a different part of the simulation. No live model or agent call was made in this comparison. Evaluate relevance, validated citations, rejected merges and retained lessons on the next provider-backed replay. Inspect Similarity search for the model, recovered matches and suggested pairs. Inspect Workspace for coverage and Forgetting for retention reasons.

## Project research agent · 2026-12-27

The winter campaign example illustrates the distinction between a durable procedure and a historical observation. A successor should test for shortcuts around a required challenge. The month when an old campaign could be won belongs in the supporting history. A local read-only probe using supplied search terms located the current goal, the winter counter and a test in separate files. This establishes discoverability only. Check autonomous investigation quality on future regular dreams.

Corroboration, Forgetting and both Reconciliation instances each receive only their own questions and targeted preliminary matches alongside the shared Current state. Each runs an independent research loop for its batch. It can find filenames, read line ranges, search content, follow references, cite findings or stop. The model chooses its sequence. Each active node shows its own progress, file ranges and finding count. Workspace shows the initial scan and aggregate file use. No general CLI, network or write capability is granted. The assessor validates each cited range independently of the agent's summary.

### 2026-12-28 · Extraction and unread chat

One tracked Dream includes all eligible messages through its start boundary. Extraction plans chronological requests against the project’s token target and joins the accepted claims from all planned and provider-required parts before Similarity search compares them with project memory. Independent maintenance branches can start when their inputs are ready. No extraction split restarts those branches. A fresh run includes newly arrived chat. Resume and replay preserve their original boundary.

### 2026-12-28 · Project research by default

Keep the project research and working-note checkboxes in Budget. Show the provider when saving access and preserve explicit opt-outs. New tracked projects include linked working notes by default. Atlas-managed text is excluded. Working notes contribute no readiness, extraction claims or independent proof. Existing-entry Consolidation reuses targeted findings from both review queues and can research additional pairs. New-claim Consolidation handles exact matches and hands semantic comparisons to its research-capable Reconciliation node. Missing citations distinguish disabled research from an inconclusive search.

A relationship is a comparison of two original entries. Several relationships can result in one saved group. Count actual absorbed entries after publication. Keep incompatible or protected entries separate and display the reason. Independent conversations and a missing ranker nomination no longer disqualify a match.


### Evidence-based compression · 2026-12-28

Forgetting identifies the specific pieces of an older entry that can leave active recall. It hands the proposed passages and direct sources to existing-entry Consolidation. That node can check the workspace for missing constraints, counterexamples and evidence of change. One memory is enough. A compatible group is rewritten once as a merge.

A campaign procedure can retain the requirement to test that players cannot bypass winter when direct evidence establishes that lesson. An incidental story about an early victory can remain in history. Keep a month or version if it defines the actual condition. Unverified details are never assumed obsolete. Publication requires an audit of the omissions and a supported check of the standalone retained rule. Expand Original to inspect the change and the basis for each omission.

New evidence can come from Codex or Antigravity. The host supplies a pinned conversation reader, workspace and optional consultation capability. Antigravity currently supplies chat and workspace access. The selected Atlas memory provider remains independent of that conversation.
