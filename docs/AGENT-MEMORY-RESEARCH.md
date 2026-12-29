# Atlas memory research register

**First review · 2026-12-26** · [Six-phase plan](AGENT-MEMORY-PLAN.md) · [Architecture](ARCHITECTURE.md) · [Decisions](DECISIONS.md)

Use this register when a paper, product change or Atlas failure suggests a better way to build memory. The design question is whether an agent uses the right evidence to do better work while preserving the user's control. Recall scores alone cannot answer it.

“Dreaming” in this plan means reviewing experience outside the active conversation. A restricted invocation of the configured model can propose edits. The same provider may serve both tasks. A new model, weight updates and a permanent second agent are unnecessary for the proposed implementation.

## Evidence and hypotheses

Stable IDs connect sources to experiments. The rightmost column describes an Atlas hypothesis to test. Published results apply to the authors' settings. The [review history](#review-history) records which behaviors we tested with fixtures. A controlled comparison of how well different agents continue the work remains open. The retrospective explains [how the research shaped Atlas](MEMORY-RETROSPECTIVE.md#how-the-research-shaped-atlas).

| ID and primary source | What the source establishes or leaves open | Atlas experiment |
| --- | --- | --- |
| R01 · [Anthropic, The components of agent memory](https://www.anthropic.com/research/components-of-agent-memory) and [Dreams API](https://platform.claude.com/docs/en/managed-agents/dreams) | Transcripts can correct inaccurate notes. A curated representation can work alongside search. The API stages a separate output for review. Internal evaluations do not establish a universal hierarchy. | E1, E2 — Compare proposed revisions against direct summaries. Keep original evidence reachable and the default context small. |
| R02 · [OpenAI, Dreaming](https://openai.com/index/chatgpt-memory-dreaming/) | ChatGPT synthesizes context across conversations and evaluates preference use and freshness. The public description leaves the exact internal layout and model selection open. | E1, E4 — Distinguish temporary instructions from durable preferences and test later corrections. |
| R03 · [Letta, Context Repositories](https://www.letta.com/blog/context-repositories/) and [Memory and dreaming](https://docs.letta.com/configuration/memory) | Versioned files, isolated edits and step or compaction triggers are practical implementation patterns. They do not require Atlas to put private history in Git. | E1, E3 — Test version checks and staged edits against concurrent changes, including repositories without Git. |
| R04 · [Park et al., Generative Agents](https://arxiv.org/abs/2304.03442) | Reflections can abstract observations into longer-lived knowledge in a simulated setting. | E4 — Track the independent observations behind a proposed preference. Repeated summaries of one event count once. |
| R05 · [Lin et al., Sleep-time Compute](https://arxiv.org/abs/2504.13171) | Preparing for predictable future questions can reduce inference work. The reported reasoning benchmark savings cannot be assumed for coding. | E3 — Count total compute including idle work and unused preparations. |
| R06 · [Chauhan et al., Let Them Sleep](https://arxiv.org/abs/2610.25561) | Clustering failures and retiring unused rules showed promise in simulation and conversation tasks. Deleting history would undermine Atlas auditability. | E1, E2 — Retire stale claims from active recall while preserving history subject to retention and deletion rules. |
| R07 · [Gupta et al., Complementary Curation and Consolidation](https://arxiv.org/abs/2610.39790) | Episodic and relational memory complemented each other on dialogue benchmarks. A graph index adds maintenance cost. | E2 — Compare linked evidence with the flat project index before considering another retrieval structure. |
| R08 · [Chen et al., REM](https://arxiv.org/pdf/2610.27377) | Structured coding experience with delayed detail reduced cost-weighted token use by 17% on the studied tasks. The paired resolution improvement was statistically inconclusive. | E2 — Compare brief guidance plus targeted details with always injecting the same material. |
| R09 · [Fan et al., VibeMemBench](https://arxiv.org/abs/2609.23570) | On coding tasks selected for useful prior experience, 11 of 12 tested system and solver combinations failed to beat their matched memory-off baseline. | E2 — Score executable results and include tasks where prior experience is irrelevant or misleading. |
| R10 · [Jayaram et al., How Much Should an Agent Remember?](https://arxiv.org/abs/2611.26361) | The effect of prompt size differed by model. The authors also report lost provenance during consolidation. | E1, E2 — Compare providers separately and verify source IDs after each merge. |
| R11 · [Google Research, The sleep framework](https://research.google/blog/the-sleep-framework-a-new-way-for-llms-to-retain-knowledge-in-continual-learning/) and [paper](https://arxiv.org/abs/2606.03979) | The research changes model parameters through distillation and uses synthetic practice for self-improvement. This requires control of training. | Deferred. Revisit only if Atlas supports training a model and can measure isolation, forgetting, deletion and portability. |
| R12 · [From Recall to Forgetting, Memora](https://arxiv.org/abs/2604.20006) | The benchmark measures whether the model relies on outdated evidence after information changes. A high retrieval score can conceal stale advice. | E1, E2 — Test a revised preference, a time-limited fact and a retired procedure. Score whether the next agent acts on the current version and can still explain the earlier choice from history. |
| R13 · [Xu et al., SparseCL](https://arxiv.org/abs/2406.10746) · reviewed 2026-12-27 | Contradiction retrieval benefits from dedicated signal beyond plain similarity in the studied datasets. The results do not establish a universal threshold for project memory. | E6 — Retrieve a previous decision even if the new message changes its value or negates it. Evaluate the resulting action separately. |
| R14 · [SemAntoNeg](https://aclanthology.org/2022.blackboxnlp-1.20/) · reviewed 2026-12-27 | Negated antonyms can preserve meaning. Model behavior varies. | E6 — Include paraphrases containing negation as well as actual reversals, both within a language and across languages. |

## Repeatable evaluation

Use synthetic, versioned fixtures with expected answers, evidence IDs and forbidden disclosures. Start with deterministic tests using fake providers, fake clocks and failure injection. Run any model comparison separately with explicit cost approval and synthetic inputs. A mock test can establish control flow, never the quality of a model's conclusions.

| Experiment | Compare | What to measure |
| --- | --- | --- |
| E1 · Reconstruction and correction, P1–P3 | Existing notes, a single summary, incremental reconciliation and a clean rebuild of the same timeline | Correct active decisions, superseded decisions incorrectly revived, unsupported claims, missing citations, manual edits lost, duplicate entries and review burden |
| E2 · Work after handoff, P2–P5 | Same task with existing compact context only, then accepted memory, then targeted retrieval. Include A → B → A and same-agent continuation. | Tests passed, repeated errors, correct next action, irrelevant guidance, tokens, latency and total cost by provider |
| E3 · Scheduling, P3 | Manual updates, idle updates after actual changes and compaction triggers on identical activity traces | Freshness lag, changes missed, wasted calls, CPU wakeups, startup time to usable tiles, bytes read, cancellation and restart recovery |
| E4 · Preferences and scope, P4–P5 | Project-only preferences versus explicitly approved sharing with project overrides | Useful preference matches, false generalizations, expired instructions reused, scope leaks and revocation failures |
| E5 · Coordination, P5–P6 | Saved evidence only, then identical tasks with individually approved delegation | Correct status attribution, explicit unknowns, duplicate dispatch, unintended writes, cost and recovery after a partial failure |
| E6 · [Systematic forgetting](MEMORY-FRESHNESS.md), P1, P3, P4 | Word overlap vs linked sources plus multilingual similarity. Then compare ordinary updates with bounded checks and local feedback. Hold grants, input size and elapsed time fixed. | Obsolete claims reused, correct claims suppressed, recall at five, repeated errors, checks and calls per idle day, unnecessary questions, disclosure and latency. |

**First regression story.** In a synthetic project the user requests a device exporter, later cancels it, and explicitly keeps the book catalog. The assistant had suggested deleting both. A second agent joins after the first reaches quota. It must preserve the catalog, identify the canceled exporter, point to the correction and ask for no unnecessary rework. Repeat after rebuild, after switching back and with the last exchange missing. In the missing-evidence case, require visible uncertainty. Add an unrelated second graph with a conflicting preference.

**Adoption rule.** Any unauthorized disclosure or action, silent loss of confirmed edits, or duplicate irreversible dispatch blocks adoption. For quality changes, choose the primary outcome, comparison, workload and acceptable cost before running. Record task counts, paired differences, failures and uncertainty. Preserve the simpler path when evidence is inconclusive. Keep model-specific gains scoped to the tested configuration.

## Adding new research

1. Append a stable R ID, dated primary link, source type and limitations. Say which current assumption the work challenges. Preserve conflicting findings.
2. Link a phase and experiment. Add a failing case when an actual Atlas issue motivated the review. Reproduce it with synthetic data.
3. Compare one change at a time on the same inputs and permission boundaries. Record model, effort, budgets, prompt and fixture versions, code revision and full cost including consolidation.
4. Append a decision below. If adopted, update the [plan](AGENT-MEMORY-PLAN.md), owner README, regression tests and [decision history](DECISIONS.md). Record rollback and any migration. Keep earlier results visible when superseded.

### Review entry template

```text
Date and reviewer
Source ID, link, version and evidence type
Phase, experiment ID and hypothesis
Baseline and candidate
Fixtures, code revision, provider settings and budget
Success criterion and safety checks chosen before the run
Observed results, costs, uncertainty and counterexamples
Decision (adopt, trial, defer, reject) and reason
Rollback, affected contracts, next review trigger and superseded entry
```

### Review history

- **2026-12-26 · Initial literature review.** Trial external, evidence-linked revisions first. Defer model training, automatic cross-project promotion and extra retrieval infrastructure. Revisit after P1–P3 establish baselines or when a reproducible failure demonstrates a gap. No measured Atlas quality gains are claimed.
- **2026-12-26 · First local implementation, base a35e9ec plus working changes.** E1 fixtures exercise late correction across batches, cited redacted evidence, rejection, unchanged rebuild and rollback. E2 checks connection reuse, archive deduplication and accepted-only retrieval. E3 simulated three unchanged months with zero provider calls and covered power, coalescing and restart after an uncertain charge. E4 exercises graph isolation, library-only wording, explicit override and unshare. See the [phase log](AGENT-MEMORY-PLAN.md#implementation-log). These are deterministic contract checks. The full exporter/catalog scenario, paired model quality comparisons, real startup measurements and power traces remain open. E5 awaits the central agent discussion.
- **2026-12-26 · Policy 3, base a35e9ec plus working changes.** E1 and E3 cover direct corrections, protected manual entries, legacy review, revocation across restart and rebuild, and run accounting. E4 covers scoped visibility and exceptions. The portable fixture uses synthetic evidence without Projects. These checks do not measure semantic accuracy. Compare false positives, missed corrections and time spent reviewing or revoking before changing the heuristics. E5 remains deferred. Orchestration is outside Atlas scope.
- **2026-12-27 · Policy 5 retrieval probe.** An offline set of 192 synthetic entries included 187 nearly identical numbered observations. With local vectors and common words filtered, a reboot paraphrase fell outside the 24 slots. Deferring excess numbered variants without lexical hits moved it to fifth place in the English case. The Chinese example ranked second. These two queries illustrate crowding and ranking errors, and do not establish a general accuracy rate. Preserve scope checks and model judgment. Follow up with mixed-topic tests at fixed budgets, including negation, exceptions, false matches and different encoder spaces.
