# How Atlas should keep project memory current

**2026-12-27 update.** The [Dream Flow checkpoint](AGENT-MEMORY-PLAN.md#dream-flow) supersedes the trigger and scheduling experiment below for newly configured projects. Related dated and flagged memories can be checked together within an authorized batch. Standalone sweeps, independent workspace investigation and learned feedback thresholds remain future work.

**Implementation and design · 27 December 2026 · P1, P3 and P4**

[Memory plan](AGENT-MEMORY-PLAN.md) · [Research and experiments](AGENT-MEMORY-RESEARCH.md) · [Current behavior in local source](../modules/memory/README.md)

The user should be able to leave a project for months, return with another agent and get current guidance. Atlas should still be able to explain why an earlier choice made sense. Most corrections should take no user action. The first step is implemented in local source. Later steps below remain proposals.

## Implemented in policy 5

During each authorized build, Memory first ranks eligible prior entries and staged claims by rare shared terms and cosine similarity. It compares vectors only within compatible spaces. Search can return an outdated rule and its opposite together. The existing extraction model decides whether the new evidence is a repeat, an exception, a correction or unrelated. Only an explicit replacement with a valid citation can supersede an inference, subject to the existing protections for user guidance. No second generation call is needed.

Atlas selects the encoder. Memory accepts any implementation of the [batch interface](../modules/memory/README.md#embedding-contract). The installed macOS models have separate English and Chinese vector spaces. A host may instead supply a shared multilingual model. Selecting the remote option in Atlas permits separate billable embedding requests. A job discards its vector cache on completion.

The user sees low, medium or high labels on each entry. Two independent judgments come from the extraction model. Source support and review timing are computed locally.

| Signal | Effect |
| --- | --- |
| Importance | The consequence of relying on a wrong entry. Prioritize higher-impact guidance within its recall group and break ties among related search results. |
| Volatility | Expected rate of change. For facts and procedures, flag a check after 7 days for high, 30 for medium, or 90 for low. A missing source date stays unknown. |
| Evidence | Reflects who supplied or confirmed the guidance. Weak support prompts corroboration. The label describes provenance and cannot prove truth. |
| Check | Prioritize due or weakly supported facts and procedures among equally relevant candidates. Compare preferences and decisions when new evidence conflicts. Treat episodes as historical. |

For example, a temporary deployment workaround can be both high importance and high volatility. After seven days it becomes a priority to recheck when relevant evidence appears. The deadline alone neither retires it nor triggers a paid call. The connected agent’s paged text search remains local and literal. The remaining sections describe the wider design.

## A concrete example

A project originally used `npm run build`. The maintainer later moved it to `pnpm build`. The two sentences have nearly the same meaning to a similarity model. The correct action depends on the evidence.

| New evidence | Proposed result |
| --- | --- |
| An assistant suggests trying pnpm | Leave the original rule active. Keep the suggestion out of current instructions. |
| A changed package manifest declares pnpm and the build script still exists | Confirm the declared package manager and script. A successful build still needs independent evidence. |
| The user explicitly changes the project convention | Supersede the old inference for that project. Preserve the date and reason. |
| The user specifies pnpm for the demo only | Keep the general rule and apply the narrower exception in the demo. |
| A project folder is offline | Record that the check could not run. Retry later with backoff. |
| The user says the project never used npm | Reject the original claim. Rebuilding the same conversation must not reintroduce it as true. |

For a writing project the equivalent evidence could be a revised style guide, a change to the intended audience or an explicit correction from the author. A published article in a different style is weak evidence for a permanent change in the author's preferences.

## Starting point and changes

| Today | Proposed |
| --- | --- |
| Needs review is advisory. Policy 6 asks the model to skip speculation and routine history before saving. | Measure which retained entries survive later evidence and how well pivotal events are preserved. |
| Revoke suppresses matching text and can be reversed. Forget erases retained versions. | Two direct actions, **Wrong** and **Outdated**, carry different feedback. Keep an explicit **Delete permanently** action behind the menu. |
| Hybrid search shortlists up to 24 claims under a 10,000-character target per batch. | Reserve slots for explicit references, changed evidence and narrower per-topic comparisons. |
| Opt-in dreaming waits for new chat bytes. A rebuild checks selected evidence. | Use the same scheduler for incoming changes and a small, separate queue of due checks. No full-library polling or new agent. |
| Citations can include the original source time alongside a key, role and hash. Legacy dates can be unknown. | Keep evidence time, observation order, validity interval and last independent check separate. Preserve unknown dates. |

## What the user sees

Show active guidance by default. An optional history view explains withheld, rejected and retired entries. Activity shows changes, evidence, failed checks, next retries and cost. No standing approval queue. Users can correct any entry directly. **Approve** can stay available under more actions for exceptional confirmations.

| User intent | Stored effect | What Atlas learns |
| --- | --- | --- |
| **Wrong** · revoke | Terminal rejection of this claim for this scope. Suppress the same assertion across replays, rewordings and restores. No routine reinstatement. | The assertion was unreliable. Remember the correction if provided and distinguish which evidence led to the mistake. Never infer an opposite from rejection alone. |
| **Outdated** · forget for current work | End its validity at the known change or, if unknown, record when the user retired it. Historical queries can still find it with that label. | The guidance once applied. A later, independent explicit change can create a new interval. This is not an extraction error. |
| **Delete permanently** | Remove retained content, prior versions, derived vectors and identifying feedback according to the erasure contract. Explain separate originals, backups, prior deliveries and shared copies. | Never use deleted wording to train or prompt a model. Exact suppression may survive as a non-text signature under the existing contract. |

Use distinct versioned operations for these effects. Keep legacy erase requests and irreversible confirmations intact. Keep old revocations suppressed without treating them as negative training examples. The original intent may simply have been to pause a memory. Never infer that a deleted record was obsolete. A separate shared copy retains its original scope and consent. Surface a linked correction where authorized, without silently editing another scope.

### How feedback improves future runs

1. Store feedback with the claim's subject, relation, scope, qualifiers, evidence fingerprints, extraction policy and time. Save optional user corrections as higher-authority evidence. No explanation is required.
2. Suppress exact repeats locally before generation and again at commit. For a possible paraphrase, compare the assertion, scope, period and polarity. A new proposal with the same meaning and same rejected evidence stays out. A genuinely changed situation needs new evidence. Similarity alone cannot block a topic.
3. Look for recurring mistakes within this project. For example, if assistant estimates repeatedly become false staffing facts, require independent evidence before using another estimate from that source pattern. Start with a rule for that pattern and record counts of later confirmations and corrections. Do not penalize unrelated memories, projects or an entire provider. Silence never counts as approval.
4. Evaluate recurrence on later unseen turns. Keep changes inspectable and reversible at the policy level. No model fine-tuning, cross-project learning or remote feedback export by default.

## What to record during ingestion

Use a few independent attributes. Derive them from evidence in the existing extraction pass where possible. They are internal hints, never mandatory forms.

| Attribute | Example | Use |
| --- | --- | --- |
| Importance | A binding architecture decision or an editorial principle | Boost relevant recall and prioritize conflicts with a high cost of error. |
| Volatility | Pricing, version compatibility or a temporary workaround | Bring the next check forward. A critical dependency may be both important and volatile. |
| Authority and support | User instruction, project record, observed result or assistant proposal | Decide whether a claim can guide work and what can replace it. |
| Time and scope | Effective interval, project, environment, branch or audience | Distinguish replacement from a scoped exception. |
| Evidence | Stable source ID, revision, observation time, check type and last verified time | Invalidate only affected claims when a source changes. Repetition of the same evidence adds no confidence. |

Do not use import time, a recent retrieval, an agent repeating its own notes or a fresh paraphrase as verification. Use the native source timestamp when trustworthy. Otherwise preserve order and unknown time. Older ledgers load without a paid rebuild. Start with conservative type defaults, fill in missing metadata when authorized evidence is next seen and defer unknown-age checks to relevant use.

## How dreaming and retrieval work together

**When new evidence arrives**, form small queries per proposed assertion or topic. Filter by owner, grant and access before searching. An explicit reference, changed file or prior claim ID should always get a comparison slot. Merge exact, lexical and vector ranks. Compare a small number of candidates per topic within the total prompt budget. A keyword fallback keeps Atlas useful without an embedding model.

A multilingual embedding model can recognize Chinese and English paraphrases. For a few hundred entries an exact cosine scan over a local cache is a reasonable first experiment. Cache by scope, text revision and encoder version. Re-embed changed entries only. Treat vectors as sensitive derived data, remove inaccessible entries from search immediately and clean up on erasure. A provider that can generate summaries does not necessarily support embeddings. No remote calls or new charges without an explicit choice.

Use cosine similarity to find related statements. Then compare who said what, about which subject, in which scope and when. The possible relations are duplicate, corroboration, correction, exception, contradiction and unrelated. An embedding score alone never authorizes a change. See [SparseCL](https://arxiv.org/abs/2406.10746) on contradiction retrieval and [SemAntoNeg](https://aclanthology.org/2022.blackboxnlp-1.20/) on variation across models with negation.

**When an agent asks for context**, search eligible current entries in the permitted scope. Task relevance comes first, followed by importance and support. A recent event cannot displace the governing decision just because it is recent. Select fresh verified guidance ahead of overdue estimates. Withhold unsupported high-impact advice until checked. Historical questions can include superseded entries with their effective dates. Apply the same eligibility rule to the private bridge, granted Atlas roles, managed working notes, handoff guidance and future consolidation. Existing native chat and user-authored files can still contain older text.

**When new evidence contradicts a saved instruction**, supersede an inferred rule only with an unambiguous, authoritative correction for the same scope. Keep a narrower exception separate. Protect manually authored and approved guidance from model overwrites. An explicit current instruction governs the task immediately. Ask once if two important standing instructions remain incompatible and no source resolves which applies. A direct user correction in the entry itself resolves it immediately.

## A bounded check of older knowledge

Memory owns eligibility, relationships, due times, ranking, feedback and the revision log. Projects supplies narrowly authorized changes and evidence through its existing source adapter. A separate workspace adapter can provide read-only observations. Memory needs no knowledge of Git, project paths, providers or external agent processes.

| Type | Useful trigger | What can establish a change |
| --- | --- | --- |
| Fact | A referenced source changes, a validity date passes or a volatile fact is needed | A dated authoritative source or a scoped observation. A changed hash alone only triggers a check. |
| Procedure | A referenced command, dependency, template or workflow changes | Inspect the exact declared steps or a recent authorized result. A script's presence does not prove it succeeds. |
| Decision | Explicit reversal, new constraint or consequential conflict | A later decision by the user or authoritative project record. A differing implementation can be drift. |
| Preference | Correction or independent repeated exceptions | User statements with matching context. A single request for a different audience is usually an exception. |
| Episode | A historical correction or explicit question about the past | Keep as history. No periodic revalidation. Memorable episodes can rank highly for retrospective questions. |

### Scheduling experiment

Initial thresholds are test settings. They do not enable background work.

1. Maintain an index from source references to affected entry IDs and an ordered queue of due checks. Consume changed references during the existing project lifecycle and idle clock. Avoid rescanning every file or replaying every conversation. Completed projects remain dormant until reopening or explicit use.
2. Apply direct user feedback and explicit end dates locally. Consider remaining on-demand unknowns first, changed dependencies second, then due facts and procedures. Rank by consequence and elapsed time relative to the expected lifetime within each group. Reserve occasional capacity for older eligible candidates so busy projects cannot starve them.
3. Try a seven-day check interval for volatile facts and procedures, 90 days for stable ones. A deadline or dependency event takes precedence. Never revoke an entry just because its check is overdue. If the source is unavailable, lower confidence where relevant and back off until new evidence or a later retry.
4. Try at most five distinct candidates per available idle pass. Check cheap evidence locally first. If a model comparison is useful, reuse an already authorized dream within the same input and daily usage budgets. Zero paid calls on idle days with no authorized work. A separately billed audit would need a new explicit opt-in. Reserve the call before dispatch. Recheck scope, evidence, access and revision before saving.
5. Accept only the smallest permitted evidence from a workspace. Existing chat permission does not grant repository access. Use approved document sections, manifests, artifact revisions or checkpoints. Exclude Atlas-generated copies of the claim itself. No whole-workspace uploads, command execution, new terminal turns or contacting other agents. If needed, a future connected agent may return a cited observation during normal work. Check it against the source. A bare agent assertion remains tentative.

The scheduled path currently requires an active, opted-in Codex session with new bytes, idle time, AC power and budget. A future due check without chat traffic must be local and separately enabled for relevant workspace sources. Keep project permissions independent of the underlying coding client.

## Implementation order and evaluation

1. **Feedback and time.** Add distinct operations, source times, a history view and a common eligibility rule. Shadow old and new results before changing the live interface. Test old clients, interrupted writes, restore, erasure and genuinely new evidence after retirement.
2. **Find related guidance.** Compare the current word-overlap baseline with exact references and optional multilingual vectors on the same disclosures and token budget. Measure candidate recall at five, false merges, superseded advice used after switching agents and latency. Test English, Mandarin, negation, new numeric values and scope changes separately.
3. **Check only what changed or is due.** Run a read-only trial with synthetic changes, then opt-in projects. Track candidate count, source reads, calls, repeated failures and user interruptions. No writes during the trial. Activate automatic transitions by evidence type only after review.
4. **Learn from corrections.** Compare rejected claims resurfacing, false suppression of legitimate changes and future repeated mistakes, with and without project-local feedback. Keep historical accuracy and current advice as separate scores. See [Memora](https://arxiv.org/abs/2604.20006) and [E6](AGENT-MEMORY-RESEARCH.md).

Run `node --test scripts/memory-freshness-experiment.mjs` for a synthetic, offline sketch of precedence, retrieval versus contradiction and queue order. It receives preselected events and simulated evidence judgments. It does not measure real embedding quality, detect contradictions, run the scheduler or modify a project. Block rollout on unauthorized evidence, unexpected charges, automatic loss of confirmed guidance or a revoked claim returning from the same evidence.
