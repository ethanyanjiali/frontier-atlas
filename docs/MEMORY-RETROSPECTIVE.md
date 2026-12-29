# Building project memory in Atlas

Development retrospective · December 25–28, 2026

A coding agent runs out of quota halfway through a project. The owner switches agents, continues working, then comes back to the first one. By then the team may have reversed a decision, shipped a different implementation and learned something worth preserving. **What would the returning agent need to know to make the next decision well?**

That question shaped the memory module. It also explains why building it took so many rounds. We learned a great deal by following real decisions through the system. We lost time when I reported success after checking only one part of that journey. The owner repeatedly became the first person to find out whether a feature worked in combination with the rest of Atlas.

The main report explains the design, the collaboration and what to do differently. The [investigation journal](#investigation-journal) at the end provides the chronology, the explanations I gave at the time and the evidence from individual runs.

- **Design** — [What we were trying to protect](#what-we-were-trying-to-protect), [how the research shaped Atlas](#how-the-research-shaped-atlas) and [how the design changed](#how-the-design-changed)
- **Two design tradeoffs** — [Sharing a preference](#who-gets-to-use-what-atlas-learned) and [finding related memories without overwhelming review](#how-we-balanced-recall-and-review-work)
- **Retrospective** — [What made the iteration productive](#what-made-the-iteration-productive), [where implementation cost us avoidable rounds](#where-implementation-cost-us-avoidable-rounds) and [three incidents worth replaying](#three-incidents-worth-replaying)
- **Future development** — [A reusable review protocol](#a-reusable-review-protocol) and [what to measure next](#what-to-measure-next)
- **Supporting evidence** — [Investigation journal](#investigation-journal), [the research gaps](#workspace-access) and [the labor-shortage merge](#why-the-labor-shortage-preference-survived)

## What we were trying to protect

The original failure could happen before the outgoing agent had a chance to prepare a handoff. Depending on a final summary would leave the project most vulnerable at precisely that moment. Atlas needed to preserve enough of the work as it happened for another agent to continue.

The harder question was how much continuity to promise. We initially tried to bring a successor as close as possible to the previous agent's knowledge. The owner made an important correction. Some loss of conversational nuance was acceptable. Carrying every intermediate suggestion forward would make each new agent work harder to discover which decisions still mattered. Even material excluded from the handoff would continue to generate maintenance and review work inside Atlas.

Consider a player who loses militia in battle. It matters that the city loses workers, that immigration may eventually replace them, and that the interruption to production and supply is part of the intended cost. A successor who remembers only that population can recover might remove the very consequence the designer wanted. A successor who receives every exchange about casualties may have to infer the intended rule all over again.

Our standard for a useful handoff became more specific. **Can the next agent explain what we chose, why we chose it, what the current implementation does and what still needs a decision?** It should also be able to find the evidence when those answers disagree.

## How the research shaped Atlas

On December 26 we started with a question about what the major labs meant by “dreaming.” After comparing the approaches, the owner asked whether most of what we wanted could be built with a hierarchy of stored information, ordinary software and a language model. The practical question was whether a project could keep learning even when we had no control over how its agents were trained.

### How much influence can we trace?

I reviewed the sources and brought a selection of ideas into the conversation. The owner pointed out afterward that they had not read every source. An idea could have reached them through my summary, or they could have arrived at it through their own experience. The [research register](AGENT-MEMORY-RESEARCH.md#evidence-and-hypotheses) records what I consulted. It cannot tell us what either of us would have proposed without that reading.

**Where I made an explicit recommendation, we can trace it.** In my December 26 reply I named four ideas I wanted to combine. They were Anthropic’s layers of memory, OpenAI’s approach to revising preferences, Letta’s version history and REM’s selective retrieval. Even here the order matters. Before the owner asked for papers, I had already proposed keeping earlier revisions so that a rebuild could be undone. Letta gave me a concrete implementation to compare against. It would be inaccurate to credit it with introducing rollback to Atlas.

**Some influence may have been indirect.** I had read about turning repeated failures into reusable rules when I later suggested separating a useful procedure from the story of a particular test. That reading may have shaped which part of the problem I noticed. In the conversation, the immediate reason for my suggestion was the owner's example of an old campaign test that Atlas kept carrying forward. I can trace the proposal to that exchange. I cannot tell how much the earlier reading contributed.

**Sometimes the resemblance is all we know.** The owner asked how memory would stay current through six months with the same agent before asking for the literature review. Background processing already had a purpose in Atlas. The later suggestion to wait until enough work had accumulated resembles triggers in the literature. The owner explained it in terms of avoiding frequent runs. We have no evidence that a particular article prompted that suggestion.

### What should change while the agent is asleep?

[Anthropic’s *The components of agent memory*](https://www.anthropic.com/research/components-of-agent-memory) helped me explain why keeping a transcript and writing a summary serve different purposes. I mapped those layers onto files and session records Atlas already had. An agent can start with a short account of the project, search more detailed material when necessary and check its notes against the conversation that produced them. We adopted that division of labor. If a note says the owner approved a design, Atlas should be able to trace the claim to the exchange where the owner made the choice.

The [Dreams API](https://platform.claude.com/docs/en/managed-agents/dreams) also illustrated how to prepare a revised memory store while leaving the input intact. I highlighted that separation in the first review. Atlas now stages proposed changes before publishing them. The approval policy came from a later discussion. The owner wanted supported project updates to be saved automatically, with evidence and a way to undo mistakes. Requiring the owner to approve every proposed change would have brought back the review queue we had just decided to remove.

[OpenAI’s *Dreaming*](https://openai.com/index/chatgpt-memory-dreaming/) was the example I used to explain how Atlas could learn a preference that nobody had explicitly introduced with “remember this,” and how it would recognize a later change of mind. A repeated request to reuse existing interface components may guide future work. A request to remove one integration is a decision about that project. We adopted the distinction and kept the owner in control of whether a preference travels further. The public description left implementation details open, so we had no basis for requiring a separate model to do the remembering.

[Google Research’s sleep framework](https://research.google/blog/the-sleep-framework-a-new-way-for-llms-to-retain-knowledge-in-continual-learning/) and the accompanying [*Language Models Need Sleep* paper](https://arxiv.org/abs/2606.03979) gave me a comparison for the owner's question about ordinary software and model inference. Their approach transfers knowledge into model parameters and uses further practice to improve the model. Our original problem involved leaving one provider, continuing with another and returning later. Training the first model would leave the second one without the update. We ruled out training as a requirement for Atlas 2.0. Keeping memory outside the model also gives the owner a specific record to inspect, correct or revoke.

### Which ideas survived contact with our workflow?

[Letta’s *Context Repositories*](https://www.letta.com/blog/context-repositories/) offered a concrete example of versioning an agent's memory and isolating concurrent edits. We adopted the ability to compare revisions and prepare changes separately. We did not require a Git repository. A writing project needs the same protections as a software project, and its private conversation history has no reason to enter source control.

Letta’s [memory and dreaming guide](https://docs.letta.com/configuration/memory) describes triggers based on agent steps or context compaction. [Lin and colleagues’ *Sleep-time Compute*](https://arxiv.org/abs/2504.13171) explored how work done before a question arrives can make answering it easier. These are useful comparisons for the owner's scheduling proposal. The step count is easy to observe when a system runs the agent itself. Atlas may see only a conversation log. Atlas can maintain a project between conversations, even if the owner never switches agents. The owner wanted fewer runs and the freedom to wait for a convenient time, such as the weekend. That led to manual runs and schedules based on unread activity, time or both. Whether this saves time overall depends on how often the prepared material is actually used.

[Park and colleagues’ *Generative Agents*](https://arxiv.org/abs/2304.03442) showed how an agent in a simulation could form higher-level reflections from individual observations. I cited that work in the initial review. It offers a useful way to describe what a Dream tries to learn from a series of exchanges. Our own runs exposed a problem with the evidence behind those conclusions. If a chat, a working note and an earlier summary all repeat one user instruction, the agent has one underlying observation. The [housing incident](#working-notes-replay) made that risk concrete. It was the reason we removed working notes from Extraction.

### When should useful knowledge outlive its example?

[*Let Them Sleep*](https://arxiv.org/abs/2610.25561) explored learning rules from clusters of failures, deleting the source episodes and allowing rules to decay. I cited this paper when recommending active forgetting. The owner later supplied a more difficult example. In a campaign test, the player could win before reaching the winter the scenario was meant to test. The lesson worth reusing was to check whether a player could bypass a scenario's central challenge. The old turn count might add little to the next handoff.

When the owner asked why Forgetting had kept the entry, I checked the game’s regression test. It required the player to complete twelve months. At 16:27 on December 27 I proposed keeping the general lesson in active memory and leaving the eighth-month victory in the evidence. Two hours later I reported that the implementation protected every Procedure from automatic retirement. The owner challenged that blanket protection. Reading a paper about active forgetting and recommending it had done little for this particular entry.

The owner later specified that evidence should determine exactly which details to drop and that Consolidation should receive the findings so it could investigate further. That discussion supplied the test for a good compression. A future agent should know to try winning a campaign early and still be able to find the incident that explains why. Atlas therefore keeps the supporting history when retiring guidance. The owner's explicit **Forget** action remains a separate choice.

[*Long-Term Agent Memory through Complementary Curation and Consolidation*](https://arxiv.org/abs/2610.39790) was one of the papers I suggested comparing with Atlas. It represents events alongside relationships between them. Atlas keeps significant episodes and links to evidence. The owner later defined what makes an episode worth saving by pointing to the decision to redesign the military system. That criterion came from reviewing the project's actual entries. We deferred building another graph index for memory. Results on dialogue tasks gave us a reason to test the idea, but we had yet to establish that an additional index would help a successor complete project work.

### Why finding a similar sentence can make the answer worse

On December 27 we returned to the literature with a narrower problem. A search could retrieve a perfectly accurate description of yesterday's rule and lead the next agent to implement the wrong behavior today. The [Memora benchmark](https://arxiv.org/abs/2604.20006) gave us a useful evaluation question. After the owner changes a requirement, does the agent act on the revision even when the old wording is easier to retrieve?

I recorded two papers in the register as a basis for harder tests. [*SparseCL*](https://arxiv.org/abs/2406.10746) studies how to retrieve contradictions that ordinary similarity search can miss. [*SemAntoNeg*](https://aclanthology.org/2022.blackboxnlp-1.20/) shows the reverse difficulty. A negated antonym can express the same meaning. “Leave automatic merging disabled” and “do not enable automatic merging” agree. “Enable automatic merging” uses nearly the same words and reverses the decision.

The owner specifically asked for keywords and an inexpensive model to catch conflicts that embeddings might miss. The studies help explain why that is worth testing. They do not establish which combination works best in Atlas. We did not implement SparseCL or assume that a similarity threshold could decide whether the owner had reversed a rule. Consolidation examines the meaning and scope of the pair. Reconciliation investigates suspected conflicts. The [retrieval experiments](#how-we-balanced-recall-and-review-work) explain why those stages needed separate measures of success.

### What the coding studies warned us against promising

[*REM*](https://arxiv.org/pdf/2610.27377) was my explicit recommendation for selective retrieval. The owner had already asked for short and long summaries of artifacts. REM suggested an experiment we could run with those summaries. Its paired comparison did not establish a statistically significant increase in resolved tasks. [*VibeMemBench*](https://arxiv.org/abs/2609.23570) was a stronger warning. In its repository tasks, eleven of twelve tested combinations of solver and memory system failed to improve on the corresponding run without memory. These results made a comparison with the existing handoff essential. Our short summaries predated this review. The studies challenged how we would judge them.

[*How Much Should an Agent Remember?*](https://arxiv.org/abs/2611.26361) reported that models differed in how much guidance helped them. It also described a loss of source information during consolidation. For Atlas, that suggested checking exactly which evidence survives a rewrite and evaluating the same handoff with different providers. A successor should be able to tell whether three citations refer to three independent observations or three copies of the same instruction.

**The open question is whether the successor does better work.** The studies informed our [evaluation plan](AGENT-MEMORY-RESEARCH.md#repeatable-evaluation). Our own fixtures and run inspections establish specific behaviors and failures. We have yet to complete a controlled comparison of successor performance across providers.

One important lesson came directly from the implementation. The owner asked for a project-wide batch, visible inputs and outputs, multiple instances of the same operation and the ability for each reviewer to pursue its own evidence. I repeatedly treated access to a shared workspace as sufficient. The [investigation journal](#workspace-access) shows how a reviewer could still end up without the evidence it needed. That experience is why the review protocol now calls for following a finding all the way to the saved revision.

## How the design changed

### Returning to an agent and bringing it up to date are different jobs

Keeping the native session lets the owner return to an agent that already knows the project. It does nothing to tell that agent what happened in the meantime. We needed a portable account of changes that survives the loss of any particular conversation or provider.

This led us to distinguish three kinds of material. The conversation preserves what was said, including suggestions that went nowhere. Project memory records selected knowledge with evidence and revision history. Working notes give an agent a compact view of what matters for the work at hand. A decision may appear in all three places, but copying it into a working note gives it no additional authority.

That distinction mattered when an edit to the military section of a working note caused Atlas to extract an old housing decision again. We took working notes out of Extraction. They can still help establish current state. The same separation lets someone use a coding GUI directly and consult project instructions without relying on Atlas to launch the agent.

### The owner should be able to correct memory without becoming its full-time editor

My first approach emphasized approval. I was concerned that an assistant's speculation could become an instruction for the next agent. The owner asked what would happen after hundreds of conversations. A system that asked for a decision about every inference would transfer the work of maintaining context back to the person it was meant to help.

We adopted automatic storage for supported knowledge, with visible sources and reversible changes. Unsupported speculation should be filtered during selection. A claim that deserves another check can remain under **Needs review**. A genuine choice that requires the owner belongs in **Human review**. Deciding which agents may read the entry is a separate permission decision.

That approach depends on getting the categories right. A **Decision** tells the next agent which choice governs this project. A **Preference** helps it weigh a new choice when no rule settles the question. A **Procedure** preserves a method someone can use again. A **Fact** keeps an observation tied to its source and conditions. An **Episode** explains a turning point, including what changed and why. A single discussion can contribute to several categories if each entry answers a different future question. Repeating the same rule under two labels adds little.

### Who gets to use what Atlas learned?

A useful preference in one project can be a poor default in another. Imagine a user who generally wants concise interface text but asks for a detailed investigation journal. If Atlas turns the first instruction into a universal rule about writing, it will confidently shorten the very document the user wants to read in depth.

We separated saving a memory from widening its audience. A project can keep the original instruction and its evidence. The owner can choose to share just the wording of a preference across one graph or across the library on that Mac. Another project can ignore it. A current instruction takes precedence over broader guidance. Sharing the wording does not grant the receiving project access to the source conversation.

There is a second decision about which assistant roles may receive selected entries. A grant to a role can apply across its conversations, so a detail suitable for one chat may be too specific for that grant. Withdrawing access affects future requests. It cannot undo a previous delivery. The [access guide](FEATURES.md#agents-and-memory) describes the controls.

This is why the [original plan](AGENT-MEMORY-PLAN.md#phase-tracker) separated project maintenance and preference sharing from a future coordinating agent. Reading an approved preference, inspecting the state of several projects and asking an agent to change one of them are different powers. We left the central agent undecided and external orchestration outside this release.

### Designing a Dream around a project changed how we divided the work

The first flow let the user select one investigation, such as checking a tower's landscape bonus. It was easy to explain that example in isolation. It was also easy to miss how much work Atlas would repeat if it ran the whole process for every question in a project.

The owner's alternative was to start one Dream for the project. Give it a consistent view of the unread conversation, saved memory and authorized workspace. Let each operation ask the questions it needs to answer. A later edit belongs to a later run. That gives the user a meaningful answer to “What did this Dream see?” even while development continues.

Two distinct paths emerged.

**For new work**, Extraction identifies claims in unread chat. Similarity search looks for relevant saved memories. Consolidation decides whether a claim repeats a rule, adds something useful, stands on its own or appears to contradict a previous choice. It can research the comparison. A compatible proposal can go directly to Dream result. Suspected conflicts go to Reconciliation.

**For existing knowledge**, a separate search compares saved entries with one another. Corroboration investigates claims that need support. Forgetting considers whether an older entry remains useful and whether evidence justifies removing the whole entry or only part of it. Existing-entry Consolidation receives the relevant comparisons and findings. It can investigate further, propose a rewrite and send disputes to its own Reconciliation step.

The owner pointed out that we could use the same operation in two places. That resolved a disagreement about how complicated the diagram needed to be. We could keep one definition of Consolidation and make each instance's inputs and outputs explicit. Forgetting could start without waiting for comparisons it did not consume. At the end, Atlas still had to check that separate proposals did not make incompatible changes to the same memory. The [labor-shortage case](#why-the-labor-shortage-preference-survived) shows why this last step remains difficult.

### Evidence has to answer the question being asked

The tower example exposed a distinction we had blurred. Source code can establish that a bonus decreases with distance. It cannot establish whether the owner intended to abandon a citywide bonus. A conversation may establish that the owner adopted a new rule while the code still implements the old one. Both observations can be true at the same time.

Each operation therefore needs a purpose for its investigation. Corroboration asks which part of a claim is independently supported. Forgetting asks whether an older detail still changes how a future agent should act. Consolidation asks whether a single statement can preserve the useful meaning of several entries. Reconciliation asks which apparently incompatible claims apply under which conditions. They may read the same source and reach different, entirely legitimate conclusions.

This is also why we wanted the memory module to remain separable from Atlas. The host can provide a read-only file reader, a conversation adapter, an isolated project-agent consultation or an embedding index. The module should decide how the evidence affects the memory. Changing the provider should preserve the unread position and make any change in research access visible. The [implementation guide](../modules/memory/README.md) describes where those responsibilities sit today.

### How we balanced recall and review work

We changed the search policy twice for two different reasons. First we were missing useful matches. In a December 27 replay, local search found ten candidates for a housing question about separate planning and automatic merging. The model used to rank them left none. We kept the union of local matches and model suggestions so that one method could recover what another missed. All ten became available for comparison. Whether any should merge was still a separate decision.

The next problem was the number of pairs generated when comparing saved memories with one another. Hundreds of weak matches could tie up the run. In a December 28 offline test, tighter selection reduced the candidate count from 575 to 285 while retaining four previously flagged conflicts. The later live run reported 275 candidates. Those were different observations. Four retained conflicts give us a useful regression case, but cannot tell us how many other contradictions we missed.

A larger multilingual embedding model also missed a conflict candidate in the local comparison. We kept the smaller model for that configuration. We wanted a way to change encoders and rebuild compatible vectors independently of the language model. The project can reuse an embedding index for both searches without passing every pair from one branch into the other. Separating the branches lets them start independently. Filtering weak pairs and reusing unchanged exclusions reduce the work.

This experience suggests two questions for the next search change. Did we still find the previously missed rule? How many unrelated pairs did we send for judgment to find it? A lower pair count on its own would have rewarded the earlier search that returned nothing.

### The diagram became a way to check the implementation

We started by asking when a Dream would happen, what it would do and where the results would go. Those questions eventually gave us a way to challenge the code. If a node is waiting, which input is missing? If an agent was consulted, what did it return? If a writer rejected a merge, which entries remain in the project?

The distinction between permission and activity became particularly important. A stored schedule may be disabled. A project agent may be enabled and never consulted. A researcher may complete an investigation that produces no publishable change. Each state implies a different action for the owner. A short label is useful when the inspector can answer the next question.

## What made the iteration productive

The best exchanges started with a concrete example and ended with a rule that would help on another project. The owner asked whether Atlas could follow a clue from an interface file to the underlying simulation. That made the difference between keyword retrieval and investigation immediately apparent. The owner asked whether an old anecdote could be forgotten without losing the lesson. That gave us a reason to support evidence-based compression alongside retirement.

The drawings helped because they gave us something specific to disagree about. When I simplified the flow too far, the owner could point to a missing input. When I added an extra operation, the owner could ask which new decision it made. Distinguishing a node type from its instances emerged from that exchange. It would have been difficult to discover by reviewing a list of settings.

We should preserve this method. Take a difficult example, draw how it moves through the proposed design, and ask what a person can see or do at each step. A second example that breaks the drawing is useful design work. Having to repeat an accepted requirement after the implementation quietly omits it is a different problem.

## Where implementation cost us avoidable rounds

### I treated a local fix as completion of a broader decision

The research request is the clearest case. I first withheld code access, then allowed a few selected excerpts, then removed an overall limit while leaving one excerpt per question. Later we enabled several researchers, lost access during a provider switch and discovered that the new-claim branch still lacked the behavior I had described for Consolidation generally.

These failures had different immediate causes. They shared a gap in how I verified the work. I repeatedly checked whether the component I had just edited could do its job. I did not carry the original question across every operation, provider transition and final decision that depended on it. The journal traces the [first restriction](#workspace-access), [remaining limit](#following-a-clue), [provider change](#changing-providers) and [missing branch](#the-missing-comparison).

### I turned implementation choices into product rules

A limit on excerpt count was easy to enforce. A restriction on which categories could be retired seemed conservative. Rechecking files immediately before publication seemed to protect accuracy. Each choice imposed a cost that I had failed to test against the owner's workflow. A researcher could miss the decisive file, an old procedure could be effectively immune to retirement, and an active developer could repeatedly invalidate a long run.

We should have recorded the problem each restriction was solving, what evidence would justify keeping it and who could change it. That would have made it easier to distinguish a provider constraint, a user preference and a temporary engineering choice.

### I reported progress using numbers that answered a different question

I reported matching files when the owner wanted to know whether the investigation reached a conclusion. I reported successful pair checks when they wanted to know how much work Resume would spare them. A large passing test suite accompanied several of these reports. The owner still had to refresh the application, wait for a real run and supply the counterexample.

A better report would identify one representative input, show the actual outcome and say what remained untested. This is particularly important when a fixture exercises a provider response we supplied ourselves. The fixture can demonstrate how Atlas handles that response. It says very little about whether the live provider will produce it.

## Three incidents worth replaying

1. **Five claims hidden behind 48 comparisons.** Ask a reviewer to name the five claims and follow one to its destination while another branch is running. Then interrupt publication. The completed judgment should remain readable, and the reviewer should be able to tell that no write occurred. [Read the incident](#node-outputs).
2. **Fifty-six unresolved checks after substantial research.** Compare a run where research was off with one where investigators found material for 50 of 56 checks. Pick a current numeric rule, an old test result and a statement of intent. Establish what evidence each would require and whether the investigator could reach it. [Read the investigation](#research-results).
3. **Ten apparent additions while the collection shrank.** Compare the saved revisions before looking at the dashboard. Twenty originals became eight rewritten entries, two other entries were added, and the total fell from 164 to 154. A separate duplicate remained. Check the arithmetic and the surviving wording independently. [Read the revision comparison](#revision-comparison).

<a id="how-to-change-the-development-process"></a>

## A reusable review protocol

### Before implementation, agree on the outcome

When research enters a design discussion, record the problem as it was understood before reading, who proposed the change, which source they cited and what the proposal changed. If the connection only becomes apparent later, record it as a comparison. This lets a future reader distinguish the reason we made a decision from a good argument for it that we found afterward.

Choose a task a successor should be able to perform and one mistake it must avoid. Write down the statements that should survive, which source can establish each statement, and what should happen if the source is unavailable. For a new operation, draw the incoming and outgoing information. For another instance of an existing operation, say which guarantees it inherits.

### During implementation, follow one example all the way through

Start with a new claim, one saved rule and a correction. Inspect the search matches, the evidence actually supplied, the comparison, the proposed wording, the saved revision and the next handoff. Introduce one complication at a time. Add a complementary rule, an independent rule with similar vocabulary and an obsolete example attached to a useful procedure. Keep the starting evidence fixed when comparing approaches.

The [labor-shortage replay](#why-the-labor-shortage-preference-survived) illustrates why this matters. Search had already found the right Decision. Changing embeddings would have changed many unrelated comparisons. Adding one relationship at a time exposed how the publisher handled a larger group.

### Before calling the work complete, test the difficult transitions

Repeat the research case with permission denied, a different provider, an offline project agent and a question fully answered in chat. Where file access is authorized, put the decisive fact in a second file that the researcher has to discover. Run that check for each operation that promises research. Verify what reaches the writer as well as what the researcher collected.

Append a message and edit a file during a run. Stop it, restart the application and resume where supported. Check the unread position, the stored memories and the status visible to the owner. For a settings change, compare the immediate confirmation with what is visible after reopening the page. These checks would have caught the difference between saving a schedule and enabling one.

### At handoff, say what remains uncertain

Identify the tested build, the inputs, the actions that changed durable state and any limits on the evidence. Separate simulated responses, read-only replays and live provider results. When a failure record cannot explain a decision, preserve that uncertainty in the report and propose the smallest additional observation that would settle it.

## What to measure next

**Continuity is the primary outcome.** Compare three versions of the same successor task. Start with the compact handoff that existed before the memory module, then add selected memories, then allow targeted retrieval. Keep the task, source cutoff, provider and permissions fixed within each comparison. Include a task where old advice would lead the agent astray and one where prior experience is irrelevant. Ask it to explain how casualties affect production, distinguish the two population rules and identify any open design question. Record which decisions it applies correctly, what it invents and what the owner has to repeat.

**Track the quality of retained knowledge.** Keep examples of known duplicates, reversals, partial overlaps and independent rules. Measure which are found separately from which are correctly resolved. Read the resulting text for lost exceptions, measurements, references and turning points. Include rejected rewrites in the sample.

**Measure the work returned to the owner.** Count repeated unresolved checks where the evidence has not changed, unnecessary referrals and distinct owner corrections. A reduction in the review queue means little if Atlas has silently stopped investigating.

**Check reliability against saved state.** Compare the inspector with adjacent revisions. Track skipped messages, repeated processing and how much completed work survives failure. A run that safely changes nothing can be a good result when the evidence is insufficient. The owner should be able to see why.

The [release readiness review](RELEASE-2.0-READINESS.md) records what was tested for this build. The [original plan](AGENT-MEMORY-PLAN.md) and [research register](AGENT-MEMORY-RESEARCH.md) preserve the alternatives we considered. Global dreaming and central orchestration remain future work.

---

## Investigation journal

### What this account is based on

I reviewed the conversation from the first switching request on December 25, including the explanations and completion claims I gave at the time. I compared those with the [engineering decisions](DECISIONS.md), [original plan](AGENT-MEMORY-PLAN.md), [Dream Flow design](DREAM-FLOW-REVIEW.md), current implementation and retained run records. Times are Pacific. A time beside a conversation refers to the exchange. A run time refers to the saved completion record unless otherwise noted.

I use “I” for the assistant's proposals, changes and reports. When I gave a reason in the conversation, I describe it. When I can only infer a cause from the implementation, I say so. An earlier report that a test passed is evidence of what I claimed then. It does not establish that the installed application behaved that way. I have paraphrased project examples and left out private paths, original messages, session identifiers and raw model responses.

### Following the request for workspace research

For a shorter reading path, follow the four moments when we thought the research requirement was covered and the next real use exposed a gap.

- [Workspace access](#workspace-access) — I recommended a read-only capability the owner had already requested.
- [Following a clue](#following-a-clue) — Removing the overall excerpt cap left a hidden one-excerpt limit on each question.
- [Changing providers](#changing-providers) — We preserved the conversation position but failed to show that neither reviewer had file access.
- [The missing comparison](#the-missing-comparison) — Existing entries could receive research while a new paraphrase still went through a narrower path.

### December 25, 21:04–22:39 · What happens when the first agent comes back?

My first answer put Atlas in charge of continuity. We discussed how much of another client's native history an agent could actually resume. The owner proposed a practical starting point. Give the successor the last conversation. Then came a much better test. Suppose the user leaves Codex, works with someone else, and comes back to Codex. Starting another Codex session every time would throw away the advantage of returning.

This separated two jobs. A native session reference lets the user return to the original conversation. A portable handoff tells that returning agent what changed while it was away. A copy of the first conversation alone cannot describe the decisions made in the second one.

At 21:48 I reported persistent project memory and switching. Over the next hour the owner had to ask where the transcript lived, clarify that they meant the agent conversation, ask when Atlas exported it, and ask whether they could see it. I had described the feature from the perspective of a successful switch. The user needed to know what Atlas had actually retained if the original client disappeared. An early demonstration should have included opening the saved copy, finding one decision in it, switching back and showing the new context received by the original agent.

### December 25, 22:48–December 26, 00:14 · Shorter output could still be the wrong output

I measured how much artifact material Atlas sent to agents. I reduced the source index across ten projects from about 212,000 characters to 60,000 and reported a successful optimization. The owner asked how I had obtained the shorter descriptions. I had imposed character limits of 100 and 240. A cut at that point can remove the very qualification that explains why an article matters.

The owner wanted short and long summaries generated together, plus a way to fill the gap for older artifacts. That changed the operation from cutting text to selecting information. It also exposed a second problem. The preview could show a much longer representation than the agent actually received. I checked a project with 22 artifacts and made the preview reflect the compact handoff.

There were operational warnings too. A count timed out and disabled generation. The user asked whether completed batches would survive. Later they reported apparently missing projects and a slow first render. The reports establish that the interface looked empty. They do not establish data loss. A useful failure message would have said what had loaded, what remained to be scanned and what could safely be retried. The same need returned during Dream recovery.

### December 26, 11:55–17:26 · Importing a mature project changed the problem

The owner wanted Atlas to manage this existing development conversation. Important decisions had already been made outside Atlas. Then they asked whether memory would improve if they stayed with the same agent for six months. Both questions exposed a flaw in tying memory maintenance to switching.

We distinguished linking a conversation, rebuilding what matters from its history, and maintaining that knowledge over time. Linking gives Atlas a source. Rebuilding interprets that source. Later maintenance must compare new evidence with earlier conclusions. The user should be able to start these together during import, while still being able to tell which part failed.

At 13:45 the owner asked whether memory would stay current without switching agents. I suggested incremental updates, checks against the repository and rollback after a rebuild. At 13:49 they asked for papers and engineering blogs. In my reply I explicitly recommended combining ideas from Anthropic, OpenAI, Letta and REM. By 14:43 they were questioning how much of “dreaming” required anything beyond hierarchical storage and model inference. At 14:57 I reported the [six-phase plan](AGENT-MEMORY-PLAN.md) and [research register](AGENT-MEMORY-RESEARCH.md). The [research discussion](#how-the-research-shaped-atlas) distinguishes the recommendations I attributed to those sources from ideas already on the table and proposals the owner made later.

The owner wanted to be able to move the memory module out of Atlas later. The host supplies conversation readers, model access, file permissions and a user interface. The memory module owns the rules for deciding what to retain and how to revise it. A future coordinating agent could use that module. Building orchestration was outside this request.

### December 26, 19:41–22:33 · Who was going to maintain the memory?

After I reported the first implementation, the owner could not find the expected shared memory. At 19:41 I checked the running application and found an older build. That explained some missing controls. It did not explain why my proposed review inbox required the user to continuously evaluate suggestions.

My concern was that an agent can make a wrong inference and another agent can later mistake it for an instruction. I tried to address that by asking for approval before storage. The owner pointed out what that workflow would cost. Every productive conversation would create another administrative obligation. The agreed direction was to save supported project knowledge automatically, keep its origin and evidence visible, and let the user correct or revoke it. Deciding who may read an entry is a separate question.

I then mixed up agent identity, conversation history and the scope of a memory. I exposed controls for creating agents before there was a reason to manage multiple agents per role. I also presented operations such as updating, rebuilding and saving a chat copy side by side. The user had to understand our storage model to decide how to begin.

We moved project-specific work into Projects and gave Agents a cross-project view. Import and enabling memory on an existing or completed project became natural occasions to build it. A writing project was a useful counterexample to my assumption that the user would always have a source repository and a running coding agent.

### December 27, 07:42–11:07 · We were retaining too much and still losing important information

An imported project appeared to favor recent work. The owner asked what happened to earlier decisions and what prevented outdated instructions from returning. Broadening retrieval helped find older material, but the user then saw a large review queue and many entries carrying the same importance, volatility and evidence labels. A ranking system cannot prioritize much if almost everything receives the same ratings.

I had also introduced an Unverified category after assistant speculation appeared among facts. At 09:32 I reported 28 such facts in a project with 261 entries. My stated aim was to prevent agents from repeating each other's speculation. The owner caught the contradiction. If a statement was speculative, why had we ingested it? If it was useful and supported but needed another check, why ask the user to manage two review categories?

The owner explicitly accepted some information loss during an agent switch. They wanted to maintain fewer memories in the first place. At 09:44 I reported a 53% reduction across seven projects. At 11:07 I reported reclassifying 66 of 209 remaining entries. Those figures describe the cleanup. The next morning we discovered that some valuable events and facts were underrepresented. A smaller total alone could never have told us whether that cleanup was good.

The game supplied a better test. An old description said a tower improved the entire city. The project agent reported measuring a bonus of four one tile away, two at four tiles, about two-thirds at six and zero at seven. A successor needs the distinction between the historical description and observed behavior. Likewise, a proposal to change how grain moves through a mill must not become a statement that the code already enforces it. These were concrete reasons to give Atlas an independent way to inspect evidence.

The owner was using the Codex GUI. A handoff that depended on launching the CLI through Atlas missed that workflow. Project instructions and accessible context files also had to work when a conversation continued outside Atlas.

### December 27, 11:32–13:56 · The productive part of drawing the flow

The owner asked three questions. When will the project Dream? What steps will it take? Where will the results go? I showed an interactive example with a selector for individual investigations. The owner liked the flow chart and objected to the unit of work. Running the whole pipeline for the tower and again for grain would make Atlas revisit the same chat and project files repeatedly.

The important change was to put a project through one Dream and let individual questions travel through it. New chat supplies potential claims. Project memory supplies entries for comparison, entries needing corroboration and older entries worth revisiting. Workspace files can answer particular questions. The Budget tab controls resources. The project owner can inspect the outcome of a particular question without starting a separate Dream for it.

This took several useful iterations. I drew rigid columns, then removed too much detail when asked to make the flow easier to read. The owner pointed out that a stateless operation can appear twice. That observation let us give new claims and existing entries separate Consolidation steps while retaining the same meaning of consolidation. It also gave us a way to ask whether a particular arrow represented a real dependency.

By contrast, the repeated questions about the manual button were avoidable. A preview displayed a long description of a future call and returned immediately. The user reasonably asked if the run was over. A preview had not produced a single judgment. We should have put source details under New evidence and shown the state of the actual command at the point of use.

<a id="workspace-access"></a>

### December 27, 14:09–16:27 · The first research promise broke at the workspace boundary

At 14:09 the owner asked whether Shared sources included the codebase. At 14:16 I answered that I had deliberately isolated the memory agent from the project agent and disabled file and shell tools. I cited cost and unintended access. I also recommended purpose-driven, read-only investigation as the next improvement. The owner's response was that they had already asked for it.

That was a missed requirement. I had treated two different permissions as one. The memory model can be denied shell access while Atlas reads an authorized file on its behalf. Most checks can finish with the chat or project guide. The exceptional check should be able to follow a specific question into the source. The owner had already drawn that boundary.

At 14:31 I reported read-only investigation. The implementation admitted selected excerpts. The next question was why only five of 37 flagged entries received checks and only one older entry reached Forgetting. I had placed limits on the work before the investigator saw the questions. The user wanted to choose a maximum if necessary, with no small default cap. They also wanted age to reflect rapid iteration. A memory can become outdated after dozens of versions in a single day. Ranking by time since meaningful verification made more sense than treating the creation date as a permanent measure of age.

The run ending at 16:15 was a better test because we could follow it through the whole selection. It included 37 flagged entries and 28 older ones. Nineteen belonged to both sets, leaving 46 distinct checks. All 46 came back without a supporting citation. The investigation examined 180 files and retained four excerpts. My inspection at the time found all four came from historical utility scripts. Only six flagged entries had a targeted excerpt. A large scan had created the appearance of broad coverage.

The user supplied two important counterexamples.

- One memory combined a historical market redesign, its inventory and delivery behavior, and a claim about hundreds of tests. A reader could verify today's delivery logic in code. That would still leave the old test result unproved. By judging the whole paragraph together, Atlas allowed the least verifiable clause to keep the useful rule open.
- Another described a campaign that could be won before winter, followed by a change requiring the player to survive it. The historical anecdote could become irrelevant. The procedure of testing whether a scenario can bypass its central challenge could remain valuable for years.

At that point Forgetting had a further restriction. The age selector could send it many candidates, but automatic retirement demanded a narrow combination of age, importance, type and contrary evidence. My analysis found no eligible retirements in this run. We could have identified that before making the model calls. The owner had never requested categorical immunity for procedures.

<a id="following-a-clue"></a>

### December 27, 16:36–20:11 · Removing one limit left a second one in place

The owner asked why a project workspace excluded ordinary Markdown. I had given a special role to the project guide. That missed specifications, change records and test reports where the answer might actually live. Then we compared a newer project overview with older working notes. Different dates alone could not tell us whether the agent had failed to maintain the notes. An overview might describe a new release while the notes preserved an older observation. We needed to keep the sources identifiable and ask what each could establish.

We added Current state as shared context. The owner also suggested consulting the project agent when its implementation knowledge would help, without writing investigative questions into the active working thread. This gave us a useful distinction. An isolated consultation can tell Atlas where to look. A second assertion from the agent that originally made a claim still needs support.

At 19:01 I reported removing the four-excerpt cap. A read-only replay found 34 excerpts and file matches for 40 checks. The subsequent run did a better job reaching files. It still left all 46 checks unresolved. The owner then asked a very specific question. If Atlas finds the interface in `ui.js`, can it follow that clue to the rule in `sim.js`?

At 20:11 I checked. The guide in this project explained memory use and supplied no feature-to-file map. The file selector kept the single highest-scoring excerpt per investigation. Removing the cap across the run had left that per-question limit intact. There was also no step in which the investigator could read the first answer and decide what to inspect next.

This is the clearest example of my reporting the wrong success criterion. The replay established that more questions received a file. The request was to follow a question until the available evidence could answer it. A two-file test with the decisive behavior only in the second file would have exposed the gap immediately.

### December 27, 20:18–21:05 · Who actually asks the next question?

The owner explicitly asked for an agent that could choose the next action with a limit on depth. At 20:33 I described an agent loop that could follow references. A few minutes later the banner said Atlas was researching project files while **Current state** was spinning. The owner selected the consulted project agent and saw a count of hints beside the original questions. The answers were invisible. Even the Budget tab was inaccessible during research.

I first treated this as a problem of where to show a spinner. I proposed a Research spinner. The user pressed for the reason and then stated the actual design. Corroboration, Forgetting and Reconciliation should each run their own investigation. If a researcher finds evidence that delivery behavior changed, Corroboration may ask whether the current rule is supported. Forgetting may ask whether an old benchmark explains anything useful today. Reconciliation may ask whether two statements refer to different versions. Those are different questions even when all three read the same file.

At 20:58 I reported separate work for those three operations. That statement had a narrower scope than the product eventually needed. Consolidation still had to be considered separately. At 21:05 the owner also noticed that the project agent appeared to feed only the workspace. I had treated its answers as search hints for an initial scan. The researcher interpreting a procedure needed those hints when it decided what to check next.

The interface amplified the problem. When a run stopped before consultation, an empty result could make an enabled agent appear to have been switched off. “Enabled for this project,” “asked on this run” and “returned usable leads” are three different facts. Each needed its own source of truth.

<a id="node-outputs"></a>

### December 27, 21:08–23:05 · The diagram began to expose errors in execution

The user asked why Consolidation would skip duplicates, where existing contradictions were detected, and why Reconciliation appeared only after new claims. Similarity can find two rules about the same subject even when they prescribe opposite actions. We needed a way to distinguish repetition, complementary information, independent rules and real conflict before deciding what to do.

At 22:09 the owner noticed Forgetting waiting while Similarity search processed hundreds of pairs. I checked and confirmed there was a real ordering constraint in the implementation that the diagram did not require. The user's generalization mattered. If the code hand-orders every operation, each new node risks adding another invisible delay. Today the [execution graph](../modules/memory/dream-graph.mjs) declares dependencies and the [executor](../modules/memory/pipeline.mjs) starts ready work. The two searches were separated the following morning, so work on existing entries could proceed without new claims.

At 19:16, 20:36, 20:38 and again at 22:12, the user asked to see actual output. I had repeatedly delivered some combination of totals, inputs, comparisons and progress. A panel saying “5 claims” followed by 48 comparisons forced the user to guess which five sentences were moving forward. The direct test was to ask someone to read those five sentences from the panel while another node was still running.

At 23:05 the owner asked whether 431 pairs were the output of existing Consolidation. The screenshot showed 418 independent pairs, seven merge proposals and six potential conflicts. Those numbers account for the 431 comparisons. Only six were potential conflicts for Reconciliation. The separate 46 checks described evidence about entries. A row of counts that mixes all these units makes a correct computation look incoherent. The same run failed before publication. “Human review interrupted” suggested that a person had been reviewing something. No such conclusion followed from the failed write.

### December 27, 23:05–December 28, 01:45 · Why a successful investigation had to start over

I had been trying to prevent Atlas from publishing a claim about a file that had changed. The implementation rechecked live file ranges late in a run. When a developer edited a file, the run could lose its ability to publish. Retrying just the affected work helped once. Two researchers could still have seen different versions of the same lines. A later change could invalidate a retry too.

The user then made the time boundary explicit. Once a Dream starts, subsequent edits belong to the next Dream. For a host that supports snapshots, Atlas can capture the authorized view, use it consistently and still check that it has permission to publish. That protects the meaning of the evidence while allowing the developer to keep working.

Three other failures became visible during recovery.

1. **Resume appeared to start from scratch.** I had demonstrated that Atlas could reuse hundreds of pair classifications. The expensive extraction and research could still repeat, especially after a backend refresh. Telling the user what would be reused before they pressed Resume would have been a more honest test of the promise.
2. **The user was discussing military design while Extraction still reported housing.** I had coupled the amount of text handled per model request to the amount of work in a Dream. Earlier unread text was processed first and maintenance repeated. The owner proposed reading all unread parts through the starting cutoff, combining their claims, and running maintenance once. The arbitrary 32,000-character split and eight-item instruction had been our own choices.
3. **A provider switch threatened 230 unread messages.** I initially directed the owner to restart tracking. That could move the cursor to the current end of the chat. Changing who analyzes a conversation does not change which conversation it is. We separated the cursor from the choice of memory provider and added a switch action. A different problem with workspace permissions survived that fix.

The owner had to keep asking whether a retry was safe and whether a failed run had been stopped by a person. A cancellation, a recoverable error and a successful publication have different consequences. Every one of those states should tell the user what was saved, what remains unread and what action is available.

<a id="changing-providers"></a>

### December 28, 00:39–02:24 · Research was available in the code and absent from the run

The first successful Codex run after the switch exposed a failure that our tests had missed. At 00:42 the owner saw 46 merge proposals and only two applied. At 00:44 they asked whether Corroboration and Forgetting had actually researched anything. Both questions happened to involve the number 46. One counted relationships between entries. The other counted distinct entries after overlap between review queues.

The ledger confirms that file investigation was off at 00:39. The run had 37 flagged entries and 29 older entries, with 46 distinct checks. My reply at the time reported zero project-agent consultations, zero research turns and zero file reads. All 46 checks ended without a supporting citation. The user saw the same message they would have seen if an investigator had searched thoroughly and come up empty.

The previous grant applied to the earlier provider. It was reasonable to respect the boundary on who could receive excerpts. It was my mistake to treat a successful cursor transfer as a complete provider switch. The user had asked for research as normal behavior. We needed to show the effective permissions for the new provider before the next run and verify them afterward. A passing test for “unread count unchanged” could never answer that question.

At 00:47 the owner explicitly named **Corroboration, Forgetting and Consolidation**. At 00:55 I reported that research was preselected and that Consolidation could reuse review findings and investigate uncovered pairs. I had described the existing-memory path. That reply was too broad. It did not establish that the branch comparing a new claim with a saved rule had the same ability. We paid for that omission later in the morning.

By 01:45 a completed run inspected files and recorded 591 selected file ranges. All 51 review outcomes still had the old no-citation reason. Some model findings were useful leads, but a lead did not itself satisfy the rule for confirming a memory. The user asked whether code counted as fresh evidence and why a confirmed housing design seemed to need another confirmation. I checked the original conversation and found the user's explicit instruction for eight commoner levels and five gentry levels. The memory already had the citation. The review display had led us toward the wrong question.

We separated evidence of implementation from evidence of user intent. A targeted test can establish how many levels the current implementation supports. A user message can establish what was requested. Neither alone establishes both. The useful behavior is to retain the proof already available, investigate the remaining clause and ask the user only about questions that really require their judgment.

This run also demonstrated why aggregation alone was insufficient. I reported that 36 existing entries had become 15. The owner found that the resulting prose often just joined old paragraphs together. We introduced a writing pass and a separate check against the originals. For a partly stale memory, Forgetting would identify the passages and the evidence for removing them. Consolidation could investigate further and write the retained lesson. Another check would verify the shortened wording. This was an explicit correction to my earlier assumption that Forgetting could decide only whether an entire entry lived or died.

<a id="working-notes-replay"></a>

### December 28, 08:18–09:35 · How old information came back as new

The owner recognized a housing paragraph that had already been processed overnight. The working notes had changed because the project agent added material about other subjects. Atlas read the updated file as a source for Extraction and encountered the old housing passage again. An edit to one section had made every other section look new.

We removed working notes from Extraction. They can still help establish current state when authorized. This also clarified why the two searches must be separate. A new statement needs plausible stored matches. Existing entries can be compared with one another while Extraction is still working. Each Consolidation branch needs the pairs relevant to its task. Both can ultimately suggest changes to the same saved memory, which becomes important in the next incident.

The cleanup had also missed a different kind of information. The owner noticed only three episodes. A settled decision about the military system could survive while the reason for abandoning the earlier approach disappeared. Some facts were compressed until a future reader could no longer tell what had been measured, under what conditions, or why it affected the design.

An isolated project-agent consultation supplied leads. The relevant conversation was checked before backfilling. By 09:35 I reported eight episodes, 24 facts and 164 active entries. The point of expanding this collection was to recover missing kinds of knowledge. A useful episode explains the change, its cause and its consequences. A useful fact preserves the source and the observation that made it matter. A useful preference can be expressed as a question, such as why the system should reserve resources on a player's behalf. Storing every individual complaint as a preference would repeat the earlier mistake.

<a id="the-missing-comparison"></a>

### December 28, 10:58–12:08 · The labor-shortage example exposed a missing branch

The owner expanded a new Preference about battle losses. The first retrieved Decision already said that heavy militia casualties should reduce labor, disrupt production and strain supply, even if immigration later replaced the population. At 10:59 I checked both entries against the conversation. The existing Decision cited the same two user messages.

Search had done its job. The new-claim comparison could discard an exact repeat, but these statements used different words and categories. Semantic judgment was happening later in Reconciliation. That stage could handle some corrections, but had no good way to express a compatible extension. The run also failed in a separate review assessment. No change was published in that attempt.

At 11:28 I reported a fix for cross-category merging and for malformed provider responses. I had tested a simulated review of 56 memories. At 11:41 the owner's screenshot still showed one claim forwarded and zero exact duplicates. The simulated review had answered whether a failed assessment could recover. It had not followed this Preference through the real new-claim path. I should have kept the two acceptance questions separate.

At 11:43 the owner restated two prior decisions. Reconciliation resolves conflicts. Consolidation should be able to research. The two questions were connected. As long as I left semantic comparison in Reconciliation, the Consolidation node could appear to finish without ever investigating the rule. The owner had to ask once more why both Consolidation nodes could not send compatible proposals directly to Dream result.

At 11:55 I reported that both branches now had research and a direct publication path. I had tested a complementary example and a conflict with Antigravity. At 12:08 I reported multi-entry merging after fixture tests. Those were meaningful improvements. The missing test combined them. What happens when a strong duplicate and several weaker relationships arrive from different branches during the same Dream?

### Why the labor-shortage preference survived

#### December 28, 12:08–12:19 · What the saved run proves

I initially described two matches and a failed synthesis. That account stopped at the new-claim panel. Following the links from the existing-memory branch reveals **four entries in one proposed rewrite**.

1. The incoming **Preference** expressed the user's aim. The economic cost of war should come from the interruption of work and supply, even if immigration restores the population.
2. A saved **Decision** applied that aim to militia casualties. It already included both user messages cited by the Preference. Atlas marked this pair as duplicates.
3. Another **Decision** described how militia are raised and how survivors, wounded residents, deaths and immigration affect work and housing. It included mobilization ratios and limits.
4. A third **Decision** distinguished regular troops from militia in population accounting. A regular soldier who has already left the household must not be deducted again on death.

The incoming branch proposed two relationships. The Preference duplicated the first Decision and complemented the mobilization rule. The existing branch also marked each pair among the three saved Decisions as complementary. That made **five links**. The fourth entry became part of the same proposed rewrite even though the incoming Preference had no direct merge link to it.

The [new-claim logic](../modules/memory/operations.mjs) sends a duplicate with different categories for synthesis. This is how the earlier fix allowed a Preference and a Decision to be considered together. The [result handler](../modules/memory/staged.mjs) collects proposals from both branches. The [synthesis planner](../modules/memory/synthesis.mjs) connects overlapping groups. It considers duplicates first, but does not finalize a duplicate before adding complementary links. The final group gets one proposed text and one fidelity decision.

This matters because “these statements help explain each other” is a weaker claim than “a future agent should retrieve these statements as one rule.” A designer balancing labor disruption may need the first Decision. A programmer fixing double deductions needs the last one. It is reasonable for a writer to hesitate to combine them. **That is a plausible explanation for the difficulty of the rewrite. The model's actual reason is unknown.**

All five links carry the same stored reason, `synthesis`. In the implementation, that reason covers an absent or unusable draft, a draft rejected by local checks and a draft that did not receive a positive fidelity verdict. A check may never have run. The ledger retained no rejected draft or stage-specific reason. My earlier wording that it “didn't pass synthesis” sounded more diagnostic than it was.

The consequence is certain. The group received no accepted rewrite. Atlas kept all three old entries and added the incoming Preference. It had no fallback to reconsider just the duplicate. The other addition was a separate Fact about the distinction between current residents and housing capacity.

#### What I reproduced after the owner's question

I copied the four entries and five recorded relationships into memory and passed them through the real planner and publisher with controlled model replies. No live model was called and no project data was written.

- When the writer declined to draft anything, all five links received `synthesis`. Four entries remained.
- When the writer proposed text and the auditor rejected it, the same five links received the same reason. Four entries remained.
- When I supplied only the duplicate pair and a simulated accepted Decision, the two entries became one and the two other Decisions remained separate.

The third experiment demonstrates that the smaller operation is possible. It cannot predict whether a live model would endorse that wording. The first two demonstrate why we cannot recover the rejection stage from this historical record.

My recommendation is to preserve the distinction between an exact repetition of an adopted rule and a broader value it might illustrate. In this example, check whether the Preference contains any independently useful scope beyond the Decision. If the cited messages add no meaning or evidence, keep the Decision without duplicating it. If the user meant a wider principle about all warfare, preserve that scope explicitly. A failed larger rewrite should allow that smaller comparison to be reconsidered without discarding safeguards for conflicting, approved or independent entries. Record a specific failure stage and the members of the group. This remains a proposed change to synthesis policy.

<a id="research-results"></a>

#### Did the research actually run this time?

Yes. The 12:19 Codex record shows a research turn for Corroboration, six for Forgetting, four for new-claim Consolidation and one for existing-entry Consolidation. Both Consolidation branches included all three relevant saved Decisions among their research targets. The workspace record links the labor Decision to 20 file ranges, including labor and simulation code. This rules out the earlier explanation that workspace access was off.

There is still a boundary worth questioning. The comparison stages can use targeted research. For an ordinary merge the writer and auditor receive the original statements and category information. The extra evidence supplied for proposed cuts is attached to edits. General research from the comparison stages does not automatically accompany every ordinary rewrite. We therefore cannot infer that the writer saw the same evidence as the investigator.

The broader result was also sobering. There were 36 flagged entries and 42 older entries, with 22 in both lists. All 56 distinct review outcomes remained unresolved. Atlas recorded 32 historical questions, 11 partial matches, 11 questions of intent and two cases of missing evidence. Fifty of the 56 had at least one finding. These are recorded classifications. Some may be wrong. They give us a better sample to inspect than a total number of file reads.

The four entries in the failed merge were outside those 56 review judgments. A failed corroboration did not veto this merge. No standalone compression was proposed, and Forgetting retired nothing. A useful next investigation would sample each reason, separate the currently verifiable clause from the historical one, and check whether the investigator had access to the cited user messages.

<a id="revision-comparison"></a>

### December 28, 12:23 · The count concealed the actual change

The previous revision contained 164 entries. Eight successful rewrites absorbed 20 saved entries. Their group sizes were two, two, three, three, four, two, two and two. Atlas also added two separately stored records. The next revision contained **164 − 20 + 8 + 2 = 154 entries**.

The eight rewrites received fresh identifiers so history could preserve their originals. The interface called every fresh identifier a new memory and counted each absorbed original again in Dream result. The screenshot consequently showed ten new entries, zero updates and 30 changes. One regression test explicitly expected a saved-only rewrite to count as new. I had encoded the implementation's behavior into the expected answer.

The corrected interpretation is **two additions, eight updates and a net decrease of ten entries**. Thirty detail rows are still useful if the reader wants to trace the sources. An independent count from the prior and next revisions exposed a mistake that repeating the renderer's own calculation would have missed.

### December 28, 12:47 · Save trigger appeared to do nothing

The owner had previously asked to edit a schedule without first enabling it. That was a good reason to keep activation independent. I implemented a switch in the panel header and a button labeled Save trigger at the bottom. With the switch off, the button stored the rule for later and left the graph saying Off. It provided no local confirmation. A test expressly required the stored mode to remain manual and never asked whether a person could tell what had happened.

The saved configuration at 12:47 contained delayed readiness at 20,000 unread characters with a daily local check at 02:00. The schedule was inactive. The record establishes what Atlas saved. It cannot tell us whether the user saw or tried to change the switch.

The revised controls separate **Save while off** and **Save & enable**. The node identifies the type of inactive rule. The form confirms the state returned by Atlas. A desktop test saves while off, reopens the panel, enables the stored rule, checks the stored calendar, refreshes and checks the countdown. It also verifies that a schedule can be turned off again. The test uses an isolated project. The owner's actual schedule was left as found.

This is the same error as the output panels in miniature. I had made the data structure express the agreed distinction and then left the user to infer it from an unchanged screen.

[Return to the research discussion](#how-the-research-shaped-atlas) · [Return to the design discussion](#how-the-design-changed) · [Return to the review protocol](#a-reusable-review-protocol)
