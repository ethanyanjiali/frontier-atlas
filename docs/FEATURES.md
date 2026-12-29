# Atlas feature guide

This guide covers the desktop 2.0. See [release readiness](RELEASE-2.0-READINESS.md) for verification and [Compatibility](COMPATIBILITY.md) for provider and platform limits.

## Appearance

Use **Appearance** in the graph rail or **Settings → App → Appearance** to choose System, Light or Dark. The desktop choice is shared by its windows. The rail starts with icons; expand it to show names. Tiles retain their layout and branch colors with theme-aware shades. Settings uses a compact sidebar and keeps Save/Cancel visible while the form scrolls. Extension and mobile screens follow their host system appearance.

## Organize and resume work

| Feature / entry | What to demonstrate | Important boundary | Owner |
| --- | --- | --- | --- |
| Library and graph picker | Create/select separate work and personal graphs; open the same portable Data library | Graph content and Planning are isolated. Credentials remain installation-local. Sync is not collaborative conflict-free editing | [Library](../modules/library/README.md), [Storage](STORAGE.md) |
| Tiles and Graph | Navigate the same topics in hex territories or free-form graph; select, zoom, drag/reparent and undo | Layout controls do not change source content. Undo is graph-only. Visibility granularity is a presentation setting | [Graph](../modules/graph/README.md) |
| Topic codebase shortcut | Select a topic → folder/code icon → save a folder or Codeviz link; click again to open | Mac with Codeviz installed; adjacent chevron changes/removes the link. No code is imported, and local paths are omitted from published snapshots | [Graph](../modules/graph/README.md#topic-codebase-shortcuts--2026-12-08) |
| Workspace | Resume recent entities or discussions; switch to Inbox review | Hosts the actual feature-owned details/chat panes, not separate copies of records | [Recent work](../modules/recent-work/README.md) |
| Navigation | Move between Workspace, Planning, Artifacts, Dashboard and Projects in the same desktop window | Nested Escape handling closes the active surface first. No claim of identical keyboard behavior on mobile | [Workspace](../modules/workspace/README.md), [Desktop](../modules/desktop/README.md) |

The local tile update preserves geometry on renames and tries to reuse placements for nearby moves. Re-layout favors compact alternatives. Drag near an edge to pan. Decorative roads pause when idle.

### Transfer between graphs

Use **Settings → Library → Transfer between graphs**. Finish active imports and unlock both graphs before confirming.

- **Move a project** keeps its identity, sessions, conversation archive, progress, memory history and local Dream settings. Its working folder stays in place. Its Context starts empty in the destination. Historic output names remain in Overview.
- **Topics and artifacts** copies selected branches with their descendants and linked artifacts. You can also choose individual artifacts. Check the preview before archiving branches or sending original artifacts to Trash. Discussions, Understanding and Study records remain in the original graph. To reconnect sources, use the moved project's **Context** tab.

## Capture and preserve sources

When you capture from Chrome with several graphs, choose a destination in Atlas. Switching windows after choosing a graph leaves the destination unchanged. In styled desktop editors, use **⌘⇧C** to copy a selection as plain text and **⌘⇧V** to paste using the destination style.

| Feature / entry | What to demonstrate | Important boundary | Owner |
| --- | --- | --- | --- |
| Artifacts → Add | Capture a URL or upload a file; inspect title, summary, event date, original and reading PDF. A matching first-page arXiv version stamp supplies a publication date during summary generation. | Original bytes/provenance are retained separately. A reading PDF may omit unsupported interactive content; enrichment is model-dependent | [Artifacts](../modules/artifacts/README.md) |
| Save to Atlas Chrome extension | Save the current page, selection or screenshot; download supported direct video/audio | Requires installed extension and configured integration. RedNote capture and public X and Bilibili MP4 downloads have separate limits. Screenshots do not archive playable media. Protected/segmented-stream assembly is unsupported | [Browser capture](../modules/browser-capture/README.md) |
| Workspace → Inbox | Review a queued capture, then Keep or Discard | Unsaved drafts live under Inbox/Drafts, outside saved Artifacts and saved-store Trash. A duplicate saved URL warns instead of silently creating another record | [Inbox](../modules/inbox/README.md) |
| Add → Photos / audio | Sort pages by filename or drag to reorder, extract, edit, apply glossary suggestions and save; discard unused drafts | Drafts are separate until approval. Images up to 32 MiB are extracted before PDF compression; first extraction generates a title. Audio has separate credentials. Cleanup proposals require Apply | [Import & Review](../modules/import-review/README.md) |
| Topic suggestions | Generate proposed topic links and explicitly apply selected matches | Model suggestions do not silently reorganize the graph | [Artifacts](../modules/artifacts/README.md) |
| Artifact actions | Read/star, edit, refetch, download, Trash/Restore and navigate linked topics | Refetch is explicit; opening a saved preview does not fetch the original website | [Artifacts](../modules/artifacts/README.md) |
| Artifact Store sorting | Toggle calendar/clock mode for artifact event time versus added time | Saved text edits use the last edit time in both modes. Other artifacts keep their event or capture time. Search and filters still apply; missing event dates are distinct | [Artifacts](../modules/artifacts/README.md) |
| Supplemental files | Attach material, read supported formats, delete a supplement, or ask artifact chat to save a passage verbatim | Original capture files cannot be individually deleted. Chat text stays on that artifact, including an unsaved Inbox draft; it does not become a discussion note or publish a draft | [Artifacts](../modules/artifacts/README.md), [Discussions](../modules/discussions/README.md) |
| Saved audio or video → Transcribe (local update) | Select Mandarin or English and review duration and estimated USD cost. Work elsewhere in Atlas while the progress indicator tracks the recording | Requires FFmpeg and a separately billed OpenAI transcription key. Keep Atlas running. A notification confirms attachment or flags a failure. A forced quit interrupts the job and processed parts may be billed | [Media transcription](../modules/artifacts/README.md#media-transcription) |
| Paste text instead / Add text | Write rich text saved as Markdown | A new artifact has its own ID. A supplement belongs to the open artifact | [Artifacts](../modules/artifacts/README.md) |
| Artifact Store → Calibre | Search by title or author, link to a new or existing artifact and read one EPUB section at a time. Find searches the book and Study resumes at the last passage. Linked books skip automatic AI summaries | Existing PDF and its annotations stay separate. Manage the connection in Settings → Integrations | [Artifacts](../modules/artifacts/README.md) |
| Podcast transcript action | Search in the background, inspect a matching candidate, explicitly Add transcript and open its reader | Exact episode only; fetched evidence must support public access and completeness. Unknown/gated/partial candidates are rejected. This does not transcribe audio or guarantee word-perfect transcripts | [Artifacts](../modules/artifacts/README.md) |
| YouTube captions and chapters | Inspect saved captions and creator-defined chapters in Study | Availability depends on the source. HTML entities are decoded as text; creator chapters must map to preserved source coverage before replacing AI organization | [Artifacts](../modules/artifacts/README.md), [Study](../modules/studies/README.md) |

Settings → Integrations controls Codeviz features. Review local exports in Inbox before keeping them. Enable automatic X thread fetching or use the X action where supported.

## Learn, discuss and write

Planning, Study and discussions accept queued follow-ups. Active-turn delivery depends on provider support. Use the composer controls for model and effort. In discussions the Codeviz picker is separate from @ sources.

| Feature / entry | What to demonstrate | Important boundary | Owner |
| --- | --- | --- | --- |
| Discuss topic/artifact | Resume a thread, select model/effort, inspect source pills and follow citations | One entity can own multiple threads. Background replies must not switch the current thread. Research depends on provider capabilities | [Discussions](../modules/discussions/README.md) |
| Manage conversations | Rename, fork, switch and recover deleted conversations | Discussion data is independent of artifact read status; a read checkmark belongs to the artifact | [Discussions](../modules/discussions/README.md) |
| Study | Choose the original or a supported supplemental source, read sections with inline images and select text to Ask AI; YouTube creator chapters take precedence when available | Missing/unmappable chapters fall back to AI organization. Source-specific annotations remain attached to their source. Questions do not automatically become excerpts | [Study](../modules/studies/README.md) |
| Highlight / Add note | Save an excerpt or a personal note without invoking the assistant | These are distinct from Ask AI; personal note saving must not make a model call | [Study](../modules/studies/README.md) |
| Artifact Store → Excerpts | Browse/search highlights across artifacts, or use an artifact's Excerpts action to filter to it; remove an excerpt from its highlighted passage | AI questions and ordinary notes are excluded unless separately highlighted | [Artifacts](../modules/artifacts/README.md), [Study](../modules/studies/README.md) |
| Topic → Journals | Write and edit a personal Markdown entry | Journal notes differ from Study annotations. Compatibility APIs still say `notes`; journals are excluded from the Artifact Store list | [Notes/Journals](../modules/notes/README.md) |
| Topic → Understanding | Ask in discussion for a synthesized topic document; review and approve the proposal | Current approved Understanding is separate from pending proposals/history. User approval commits a proposal; the agent cannot approve it | [Understanding](../modules/understanding/README.md) |
| Rich content | Read Markdown, code, source badges and supported diagrams/figures | Rendered visuals are sanitized; arbitrary scripts/network access are not enabled. Mobile visual support is narrower | [Discussions](../modules/discussions/README.md), [Mobile](../mobile/README.md) |

## Plan and monitor

Planning is one space and one continuing assistant conversation per graph. The left side contains long-term priorities and tasks; the selected item's summary, latest situation and context timeline are on the right.

- Priorities are equal-level items labeled P1, P2, etc.; these labels are identifiers in the current list, not importance ranks. They occupy a separate pinned shelf with an expand control.
- Tasks use A: Important & Urgent, B: Urgent, C: Important, D: Later. Dragging changes their section/order. Display labels can change; stable internal IDs keep links/history intact.
- A task may have a priority badge or be unlinked; these are not two different task types. Adding a priority reviews active tasks for clear relationships without overwriting existing parents. Deleting a priority clears active relationship badges; closing one leaves its tasks open.
- Topic/artifact planning shortcuts stage context pills. The separate **Review later** artifact action creates a linked task and changes state when it is already planned. Multiple sources can be attached through `@`. The assistant can search saved artifacts; it need not ask for a pill when the supplied title is enough to find one.
- The assistant records updates in a timeline. Source pills navigate to their topic/artifact. A completed or abandoned item goes to Archived; deletion is excluded from that view. Archived has search, filters and bounded pages.
- Completing a task with links schedules background source enrichment after closure. It uses the selected provider, including compatible custom providers, and does not reopen the task.
- Signal bars show recency, not urgency or progress: under one day four green bars; under seven days three green; under thirty days two yellow; otherwise one red. Unknown dates are neutral. Created/Updated timestamps remain available in details.

Owner: [Planning](../modules/planning/README.md). Mobile can read this data but cannot create tasks or run the assistant.

Dashboard contains saved visual tiles and their conversations. A compact left bookmark rail switches dashboards; expanding it reveals names. The last dashboard and rail preference are restored per graph. Title and sidebar stay fixed as tiles scroll. The configured model picks a saved semantic icon for each dashboard from a safe icon set. External tile links open in the browser without replacing the tile. Ask to create/update a tile, inspect sources and configure refresh. Refresh checks occur when entering/returning to Dashboard; a configured daily interval does not imply an always-running cloud scheduler. Failed refresh must preserve the last usable result. Owner: [Dashboard](../modules/dashboard/README.md).

## Read on iPhone and iPad

Native tabs: Workspace, Topics, Artifacts and Planning. iPhone emphasizes a topic tree; iPad can use Tiles and side-by-side details. Read saved artifacts/supplements, journals, approved Understanding and supported saved conversations. Planning is a read-only list/detail/archive experience rather than a desktop editing surface.

Choose the Data folder through Files. Mobile caches opened data locally and offers refresh; last snapshot time does not prove iCloud is fully synchronized. No mobile Planning assistant, task mutation, Inbox processor, Dashboard or Study annotation writes. Device/cloud behavior needs separate physical-device verification. Owner: [Mobile Reader](../mobile/README.md).

Text artifacts and Journals keep local drafts when you close the editor. Reopen the same target to recover work. Save or explicitly discard it. Use **⌘⇧V** to paste plain text in a Mac text artifact.

## Projects: create with your knowledge

Open **Projects** → create an objective → **Choose branches** on the graph → select branches → **Add branches**. You can also select a graph node and use its **Add branch to project** icon. Descendants and future artifacts follow that scope; **Add artifact** and **Exclude** refine it. The context index reuses existing summaries and lists available files.

Choose **Pause project** beside the project title to move an active project out of the Active filter. Select **Paused** in the project list to find it again, then choose **Resume project**. Dreams wait while the project is paused. Atlas keeps the schedule, unread position, memory and linked conversations. Open agent sessions can keep running.

Projects reopens the last selected project in each graph. **Overview** brings together dated status, blockers, next steps, agent controls, and an expandable read-only CONTEXT.md preview. **Context** manages the selected sources. A preview or export does not establish that the external agent read it.

Choose Codex, Claude Code, Grok Build, Antigravity or an enabled compatible launcher plugin and press **Start**. Codex and Antigravity also offer desktop launch on supported Macs. For the default Terminal launch, choose an external working folder once. Atlas creates one native session, opens Terminal and supplies context once. **Show** focuses that exact running session; **Open** silently resumes it after it exits. Atlas refresh/restart must not create a second session or inject another setup prompt. Work files remain in the external folder. Disconnect revokes the context connection and permits a different agent, preserving selected sources and project history; it does not terminate the old terminal or erase files.

A moon beside a project’s status means scheduled Dreams are enabled on this computer. Hover over it for the trigger type. Manual tracking alone leaves the moon hidden.

If an older agent conversation still expects to report progress, choose **Copy instruction** in the amber Overview reminder. When the green check appears, paste the message into the chat and choose **Done**. Atlas remembers this for the linked conversation. It never sends the message for you.

**Dream Flow** can update the status from chat during a successful run, with no separate report request. Older projects keep saved summaries. Atlas removes earlier agent reports when the graph opens with write access. Opening a session makes the project active. Complete or abandon it explicitly.

Context follows current selected branches and saved artifacts. Adding/removing links, moving/archiving topics, changing summaries or attachments updates membership/revisions; exclusions win and unsaved Inbox drafts stay out. A connected client can fetch live `/context.md` and source files, while a downloaded file remains a snapshot. Agents are instructed to compare revisions and reread changed sources; Atlas cannot force them to forget already-read content. The local bridge needs Atlas running.

The linked connection file survives shutdown as an offline notice. Reopening the owning writable graph renews that same file's connection without a replacement handoff. Explicitly revoked or disconnected access stays revoked; pending agent reports must wait until Atlas is available again.

For a demo, use a fictional career branch for a resume project. Exclude irrelevant material, add an artifact, then inspect Overview, Context, Memory and Dream Flow.

Project completion: Complete or Abandon can link existing Artifact Store items and an optional closing note. Overview links each deliverable; Projects stores references, with no uploads or file copies.

Planning can find Projects by name or through the @ source picker, read their status, saved summaries, user notes and outcomes, and link that evidence to a task. Project pills reopen the corresponding Project. Reads reflect saved updates; they do not trigger a new agent progress check or independently verify project outputs.

For equally relevant artifacts, the project agent prioritizes **My writing**, then **Marked read**, then **Not marked read**. A read mark suggests familiarity only. The agent should introduce unfamiliar sources and cite them without assuming agreement.

### Project memory

Select **?** beside **Project memory** for diagrams of daily work, working notes, Dream and agent handoff. Atlas syncs marked sections of FOCUS.md, STATE.md, DECISIONS.md and PREFERENCES.md. You and the project agent can write outside these sections. Atlas generates BRIEF.md and HANDOFF.md. A returning agent can resume a linked conversation and read the latest handoff. Atlas keeps project memories across conversations. A provider may also remember information independently. Switching providers in Atlas does not transfer those private memories. Dream extracts claims from unread chat. With working notes enabled, it uses the original parts of STATE.md, DECISIONS.md and PREFERENCES.md to check current context. It excludes the sections Atlas wrote.

Use **Add memory** for a decision made outside the linked chat. **New evidence** identifies the session for the next Dream. Workspace research can check existing claims. It does not automatically extract new decisions from every repository change.

**Start in a desktop app.** In a new project’s **Overview**, choose **Codex** or **Antigravity** on macOS. Select **Desktop app (GUI)** and press **Start**. Codex needs its local CLI to create the thread, then opens it in the desktop app. For Antigravity, start a chat in the app and send a first message. Back in Atlas, press **Refresh**, select the conversation, and confirm its working folder and link. You can also link a chat later from **Overview → Conversations**. Terminal remains the default.

**Bring an existing conversation into Atlas.** Choose **Projects → + → Import from agent**. Find a local Codex conversation or choose **Desktop app** or **Terminal (CLI)** for Antigravity. Confirm the exact session, suggested working folder and memory model, then choose **Import and build memory**. Finish the current turn before importing. Long histories may take many calls. Check coverage for unavailable messages. Screenshots in the chat are excluded.

**Extraction batch size** sets the approximate number of input tokens per request. Leave it blank for Auto. Atlas uses a quarter of the selected model’s reported context window or 32,000 tokens when the size is unknown. Enter at least 1,024 to override it. Atlas uses at most half of a known window for this input. Smaller batches can give a dense discussion more room for detailed answers. The entire selected history stays in scope.

Import saves this setting for the project on this device. Change it in **Dream Flow → Budget**. When tracking is off, **Save batch size only** leaves it off. A rebuild can use a different size for that run. Opening an existing project's **Memory** tab also offers setup for eligible legacy projects, including completed ones.

If the provider runs out of quota during initial setup, switch providers in Settings. Open the project's **Memory → Review sources…**, keep the original sources and choose **Preview usage**. Check the completed batch count before choosing **Continue with** the new provider. Atlas retries the unfinished portion with the new model's batch size. The provider can see relevant memories from earlier batches. Messages that arrived after setup began remain available for the next update.

**Switch agents.** Pause the outgoing agent. In **Projects → Overview → Switch agent**, choose the next agent. On macOS, Codex and Antigravity offer **Open in → Desktop app (GUI)** or **Terminal (CLI)**. Codex can reopen the same conversation in either app without changing memory or unread progress. Antigravity keeps separate histories. Choose a desktop conversation from the same working folder. If Antigravity recorded no workspace, confirm the project folder shown for the handoff and working notes. This keeps the folder in Atlas without changing Antigravity’s workspace. When the app opens, select the named chat in Antigravity.

When the conversation changes, Atlas saves available messages, updates project memory and syncs managed working notes before opening the destination. You can leave Projects while Atlas stays open. The project list and the banner above the tabs show progress. No manual Dream is required. If memory or note sync fails, the outgoing agent stays connected. Retry the update, cancel the switch, or explicitly choose **Use last saved memory**. A running terminal or an existing desktop chat may need a reminder to read the latest `.atlas/<project ID>/HANDOFF.md`.

**Keep the original chat.** Switching agents archives the available outgoing conversation for handoff. The original session stays with its client. A new agent can use linked sources, the handoff and saved guidance. It may interpret them differently. Completing a project checks for new evidence separately from final analysis.

**Manage conversations.** Open **Projects → Overview → Conversations**. Choose **Link conversation…** to add another thread or reconnect an earlier one. You can paste a local Claude Code session ID. Confirm the working folder. The new chat becomes primary. **Make primary** changes which agent opens, supplies working notes and handles supported consultations. Conversation rows show the agent, launch surface, short ID and available activity. A saved count comes from the project archive.

**Dream Flow** keeps the project’s schedule when you switch agents, change the primary chat or link a conversation. Scheduled runs and **Run once** read unread messages from the primary chat and earlier linked chats through their recorded switch points. Check **New evidence** for counts by conversation. Each chat keeps its own read position. Later messages in a paused chat wait until it becomes primary again. If Atlas could not read the outgoing history at switch time, make that chat primary again to catch up.

**Unlink** stops future reads of the selected chat. If you unlink the primary, another linked chat takes its place when available. The original chats, archived history and saved project memories remain intact. You can use project memory even with no conversations attached. Reviewing a citation still requires access to its original evidence.

**Open a linked desktop chat.** Codex detects desktop threads and opens the exact ID. You can override **Open in** when linking. Antigravity keeps separate desktop and CLI conversations. For a desktop conversation, Atlas opens the application and shows the title to select. The linked local transcript supplies the messages even when a different chat is on screen.

**Rebuild project memory.** Memory → Maintenance → Rebuild memory starts with the linked chat selected when available. Check its session ID before previewing. Rebuild includes saved history from linked conversations and the selected primary chat. It preserves previous memories and flags conflicting replacements for review. Use Dream to catch up across conversations. Repository guides and Git history are optional. Resume preserves your prior choices.

**Use a GUI client.** In a linked Codex or Antigravity project, **Connect working notes** places a pointer in AGENTS.md and manages marked sections under .atlas. Ask an already open conversation to reread AGENTS.md. Atlas cannot force a client to consult memory on every task. Keep your own notes outside managed sections. Check local edits when Atlas warns that it could not update a file.

**Inspect saved knowledge.** Decisions record adopted choices. Preferences guide future trade-offs. Procedures explain how to repeat work. Facts keep source, conditions and limitations. Episodes explain dated turning points. Expand a category to see its entries and outstanding reviews. Open **View evidence** for provenance. Importance, volatility and evidence inform retrieval and review. Age alone never removes a memory.

- **Needs review** marks a claim worth checking. A flag alone permits recall. Unresolved conflicts stay out of recall. Human review shows explicit referrals. An inconclusive check can remain open for later evidence.
- **Approve** confirms an inference. **Edit** corrects wording or resolves a conflict. **Revoke** excludes a memory from recall and allows reinstatement. **Forget** permanently removes it and its versions from project memory. Both suppress identical regeneration. Paraphrases can recur. Original evidence and separately shared copies remain.
- **Share preference** requires confirmation of wording and destination. Choose graph or library scope deliberately.

### Dream Flow

Atlas checks enabled schedules across the current library while the desktop app is running, including graphs you have not opened. When several projects are due together, each graph runs its scheduled projects in sequence. Different graphs may work at the same time. A busy project can wait for a later scan without blocking the rest.

Projects that inherit **Budget** defaults use the current defaults at run time. A project override stays pinned. If you change provider in Settings, **Switch scheduled Dreams** applies the new provider, model and default effort to the listed recurring schedules in one confirmation. Keeping the old settings pauses mismatched schedules. Either choice preserves unread positions. Manual projects retain their own choices.

1. **Choose the source and scope.** Tracked projects require a [supported conversation reader](COMPATIBILITY.md#projects-external-clients). First-time tracking for an ordinary single session starts at the current end. A newly linked chat starts with its available history, skipping verified imports. Older imports without a matching record may be revisited. Preview the sources and model before rebuilding. A non-code project can use its chat and notes.
2. **Choose when to run.** Manual **Run once** processes unread text through the start of the run. Later messages wait. **Scheduled** lets you edit the rule while scheduling is off. Choose **Save & enable** to activate it, or **Save while off** to keep it for later. Check the saved state beside the buttons. Readiness triggers at 100% and can grow past it. Time checks for unread chat at a local time. Delayed readiness requires both. Select a date, daily or weekdays. Automatic runs require Atlas open, AC power, ten quiet minutes and the automatic allowance of one run per 24 hours. Manual runs can repeat on battery.

   In **Scheduled**, choose **Time** or **Delayed readiness** and set **Retry until**. A 2 AM schedule defaults to 5 AM. Atlas can start at 4:59 AM if every condition passes. At 5 AM, a missed start expires. A running Dream may finish. An end time earlier than the start means the next morning. This window does not resubmit a failed model call.

   Before quitting, Atlas lists active work by graph and project. Choose **Quit when finished** to let it complete. On the next launch, review any unfinished Dreams. **Resume** reuses eligible work. **Start again** repeats processing when no checkpoint is available. **Dismiss** clears the reminder and keeps unread messages. **Decide later** leaves the reminder for the next launch. Check Dream Flow if the project, permission or provider has changed.
3. **Review data sharing in Budget.** Choose the model, effort and optional maximum entry counts. Blank means no user cap. Check working notes and project file access. During a Dream, Extraction reads chat only. Original notes can inform Current state. File research is read-only. Allowed excerpts and filenames can reach the selected provider. When Atlas offers a workspace for the first time, saving a trigger or starting a Dream enables file and documentation checks by default. Change either in **Budget** and set depth in **Workspace**. **Project agent** can supply search hints through a supported isolated session. Its response alone cannot confirm a claim.
   **Corroboration** can verify which document replaces an old instruction even when the reason for the change is uncertain. Open the node to read a pending correction. Atlas counts it as verified only after it saves the change. A failed Dream leaves the original memory intact.

   Public fact checks are also on by default. Select **Publishers** in Dream Flow to manage this project’s sources. **Add** a domain to prefer it. **Remove** allows later rediscovery. **Block** excludes the domain and its subdomains. The memory agent adds newly cited publishers after a successful Dream. On the first eligible Dream the memory agent selects starting sites from the project name, objective, saved memories and linked sources. Look for **Agent selected** and the reason under each domain. A starter is a lead. Each citation still needs evidence. **Only use listed publishers** stops general search and automatic additions. With an empty list this switch prevents all public reads. Turn public research off in **Budget** to disable all public reads. With general search enabled, Atlas can send two to six public topic keywords from a fact to Bing. Search results only suggest pages to read. Atlas also matches topics locally against linked articles and publisher feeds, then follows relevant references one level. The feeds help find articles. Publishers outside those feeds are equally eligible. It can also look up RFC and arXiv identifiers. Publishers see page requests. The memory provider can receive the fact and relevant passages. Open **Corroboration** or **Forgetting** to see the sources considered and why the agent relied on each citation. For a mixed entry, Atlas can check public statements separately and show partial support. Private advice remains outside that verification. **Verified in project documents** means that cited files directly establish a documented instruction or correction. Expand **Original** to see any prior wording and check the remaining caveat. A citation verifies only what the publication can establish. For example, an interview can confirm a statement by the speaker. It cannot establish a private hiring plan.
4. **Follow the output.** Select a node to inspect its inputs, resulting entries and destination. Separate searches compare new claims with memory and saved memories with each other. Both Consolidation nodes can research and combine related entries. Only possible conflicts need Reconciliation. Corroboration can verify an observable rule without claiming user approval. Forgetting can propose a supported cut or retirement. Dream result audits merged wording before saving.
5. **Read the totals.** New counts independent additions. A merge of four existing entries into one counts as one update and reduces the total by three. Its four source rows explain the result. Proposals can be held when wording or evidence fails verification.
6. **Recover safely.** Stop before publication leaves memory and unread position unchanged. After a failure, **Resume** reuses compatible work when available. A provider switch on the same tracked source can retain unread chat with **Switch to…**. A changed identity or revoked grant can prevent saving. **Rerun last dream** replaces eligible prior results only after success. It incurs usage again.

**Search settings.** Atlas manages the encoder separately from the language model. Use **Settings → LLM provider → Project memory search** or the project's Embedding index. Local search combines available embeddings with keywords. An optional [multilingual model](../modules/embeddings/README.md) requires separate installation. Keywords only skips embedding. OpenAI embeddings require a separate key and may send eligible memories and source excerpts beyond the final shortlist. The generation provider still receives its inputs with local search. Changing encoders may require rebuilding vectors. Inspect usage in **Agents → Memory → Dreaming activity**.

### Agents and memory

**Agents → Directory** shows one agent per role in this graph. A spinner and count identify busy roles. Select one to see its active tasks and stop a task before it starts saving. Use **Estimate Date** on an undated artifact to research its date. Atlas can also estimate a date with the first summary of newly captured content. Opening a library or regenerating an existing summary skips date research. Planning, Node discussion, Artifact discussion, Study discussion and Dashboard chat are distinct roles. A conversation owns its history and model choice. Starting a new chat or switching models keeps the role’s memory policy. Workspace remains the place to find recent conversations.

Expand a memory scope and select exact entries. Use **Save access** for later provider calls. **Select none** followed by saving withdraws optional access. Earlier deliveries and independent source evidence remain.

- Graph preferences belong to the selected graph. Personal preferences span this library on this Mac. An assistant can receive selected project entries across all its conversations, including unrelated ones. Grant only entries suitable for that entire role.
- Summary and research composition receive only selected shared preferences. Lookup workers and fixed extraction roles get no additional memory. Project final analyses use only their own project’s entries and permitted preferences.
- **Memory agent** is first under Background in Agents → Directory. Its spinner shows active jobs on this graph. Select the row to see the project, provider, model and Stop control. It compares new evidence with permitted memories to save changes, avoid repeats and flag conflicting guidance. Choose the prior entries it may read for each project. Original working notes can inform Current state during a Dream. Extraction excludes them.

Open **Agents → Memory** to see the three scopes. Click a project name for its own Memory controls.

- **Overview** shows personal, graph and project counts. The project row counts entries and distinct projects with saved memories. Enabled projects also includes empty projects. Session context stays separate. Current instructions take priority, followed by applicable project guidance, graph preferences and personal preferences. Only eligible entries are sent.
- **Project** lists projects with memory enabled in this graph. Select a row to open that project’s Memory tab. When entries are flagged, select **Needs review** beside the heading to see the reasons grouped by category. Select it again to return to your previous pages. Its three-dot menu offers **Inspect agent access**, **Needs review** and **Revoked entries** where applicable. Access shows which roles may receive the entry in future requests. Conflicting alternatives stay out of recall. Open a revoked entry’s menu and choose **Reinstate** to undo a revocation.
- **Personal** and **Graph** each show the preferences shared at that scope, eligible projects here and exceptions. Use **Ignore here** on one project or **Stop sharing** for everyone. Eligibility does not establish that a project read the preference.
- **Dreaming activity** lists manual and background runs, coverage, failures and reported usage. Expand **What changed** to compare wording. Totals cover up to 200 recorded runs per project starting with this update.

### Navigation and appearance refinements

Find a node is wider and stays at the top. The expandable navigation rail sits at the right edge, vertically centered; the graph icons below it switch graphs. The active icon opens the full chooser. A spinning ring identifies a graph with agent or memory work in progress. Escape closes that chooser before affecting the selected node. Graph mode separates overlapping cards as you zoom without modifying saved coordinates; Tile geometry is unchanged. Desktop and Chrome share the refreshed connected-tile mark, and extension capture/update/error screens follow system light/dark appearance. Workspace details blend into its canvas.

2026-12-09 additions: Codeviz-linked topics show badges in both graph presentations. Topic Codebase settings can enable agent questions; chats read architecture or ask Codeviz about that exact indexed folder, with visible progress and revision evidence. Saved screenshot/photo supplements participate in artifact summaries as images; large images use transient resized copies. Expanded navigation labels all actions and keeps focus styling specific to keyboard use.
