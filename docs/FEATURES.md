# Atlas feature guide

Working tree reviewed December 19, 2026. Atlas connects saved sources, topic knowledge, conversations, plans and external projects inside separate graph libraries. This guide is a foundation for user documentation; see [1.2.0 release notes](releases/1.2.0.md) and [local changes](REVIEW-2026-12-19.md) for availability. For provider and device limitations, see [Compatibility](COMPATIBILITY.md).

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

## Capture and preserve sources

| Feature / entry | What to demonstrate | Important boundary | Owner |
| --- | --- | --- | --- |
| Artifacts → Add | Capture a URL or upload a file; inspect title, summary, event date, original and reading PDF | Original bytes/provenance are retained separately. A reading PDF may omit unsupported interactive content; enrichment is model-dependent | [Artifacts](../modules/artifacts/README.md) |
| Save to Atlas Chrome extension | Save the current page, selection or screenshot; download supported direct video/audio | Requires installed extension and configured integration. RedNote media capture and public X MP4 discovery have separate limits; screenshots do not archive playable media. Protected/segmented-stream assembly is unsupported | [Browser capture](../modules/browser-capture/README.md) |
| Workspace → Inbox | Review a queued capture, then Keep or Discard | Unsaved drafts live under Inbox/Drafts, outside saved Artifacts and saved-store Trash. A duplicate saved URL warns instead of silently creating another record | [Inbox](../modules/inbox/README.md) |
| Add → Photos / audio | Sort pages by filename or drag to reorder, extract, edit, apply glossary suggestions and save; discard unused drafts | Drafts are separate until approval. Images up to 32 MiB are extracted before PDF compression; first extraction generates a title. Audio has separate credentials. Cleanup proposals require Apply | [Import & Review](../modules/import-review/README.md) |
| Topic suggestions | Generate proposed topic links and explicitly apply selected matches | Model suggestions do not silently reorganize the graph | [Artifacts](../modules/artifacts/README.md) |
| Artifact actions | Read/star, edit, refetch, download, Trash/Restore and navigate linked topics | Refetch is explicit; opening a saved preview does not fetch the original website | [Artifacts](../modules/artifacts/README.md) |
| Artifact Store sorting | Toggle calendar/clock mode for artifact event time versus added time | Saved text edits use the last edit time in both modes. Other artifacts keep their event or capture time. Search and filters still apply; missing event dates are distinct | [Artifacts](../modules/artifacts/README.md) |
| Supplemental files | Attach material, read supported formats, delete a supplement, or ask artifact chat to save a passage verbatim | Original capture files cannot be individually deleted. Chat text stays on that artifact, including an unsaved Inbox draft; it does not become a discussion note or publish a draft | [Artifacts](../modules/artifacts/README.md), [Discussions](../modules/discussions/README.md) |
| Saved audio or video → Transcribe (local update) | Select Mandarin or English and review duration and estimated USD cost before sending audio | Requires FFmpeg and a separately billed OpenAI transcription key. The text file joins the same artifact | [Media transcription](../modules/artifacts/README.md#media-transcription) |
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

## Projects: create with your knowledge

Open **Projects** → create an objective → **Choose branches** on the graph → select branches → **Add branches**. You can also select a graph node and use its **Add branch to project** icon. Descendants and future artifacts follow that scope; **Add artifact** and **Exclude** refine it. The context index reuses existing summaries and lists available files.

Projects reopens the last selected project per graph, falling back to the first. The **Agent** tab shows its client/session, source and update counts, last check/export, and live read-only CONTEXT.md. Selected context is visible before any agent connects. A preview/export is not proof that the external agent has read it.

Choose Codex, Claude Code, Grok Build, Antigravity CLI or an enabled compatible launcher plugin and press **Start**. Choose an external working folder once; Atlas creates one native session, opens Terminal and supplies context once. **Show** focuses that exact running session; **Open** silently resumes it after it exits. Atlas refresh/restart must not create a second session or inject another setup prompt. Work files remain in the external folder. Disconnect revokes the context connection and permits a different agent, preserving selected sources and project history; it does not terminate the old terminal or erase files.

**Check progress** uses Atlas's configured LLM and the exact connected session. Codex/Claude supply a report from their history; Grok supplies recent saved-session evidence for Atlas to summarize. Errors remain visible, and the current summary sits above a read-only timeline of meaningful deltas. Planned becomes Active after the session opens; Complete/Abandon icons close it explicitly. State is shown with color and a short label, without a toggle row.

Automatic checks run while Atlas's backend is open: after three days, or for supported Codex/Claude session logs after 32 KiB of growth, a one-hour cooldown and five quiet minutes. Grok and Antigravity support time/manual checks using saved-session history. The clock icon can disable checking. Reports are agent claims, not independent verification of project outputs.

Context follows current selected branches and saved artifacts. Adding/removing links, moving/archiving topics, changing summaries or attachments updates membership/revisions; exclusions win and unsaved Inbox drafts stay out. A connected client can fetch live `/context.md` and source files, while a downloaded file remains a snapshot. Agents are instructed to compare revisions and reread changed sources; Atlas cannot force them to forget already-read content. The local bridge needs Atlas running.

The linked connection file survives shutdown as an offline notice. Reopening the owning writable graph renews that same file's connection without a replacement handoff. Explicitly revoked or disconnected access stays revoked; pending agent reports must wait until Atlas is available again.

For a demo, use a fictional career branch for a resume project, exclude irrelevant material, add an artifact, start the selected client, focus it again, then check progress. Show selection-only graph pills and Timeline / Context / Agent. Native clients must be installed/signed in locally and support the adapter's command contract. See [Projects contract and limits](../modules/projects/README.md) and [client compatibility](COMPATIBILITY.md#projects-external-clients).

Project completion: Complete or Abandon can link existing Artifact Store items and an optional closing note. The final timeline entry opens each output through a pill; Projects stores references, with no uploads or file copies.

Planning can find Projects by name or through the @ source picker, read their saved status/current summary and timeline, and link that evidence to a task. Project pills reopen the corresponding Project. Reads reflect saved updates; they do not trigger a new agent progress check or independently verify project outputs.

### Navigation and appearance refinements

Find a node is wider and stays at the top. The expandable navigation rail sits at the right edge, vertically centered; the graph icon below it opens the infrequently used graph chooser. Escape closes that chooser before affecting the selected node. Graph mode separates overlapping cards as you zoom without modifying saved coordinates; Tile geometry is unchanged. Desktop and Chrome share the refreshed connected-tile mark, and extension capture/update/error screens follow system light/dark appearance. Workspace details blend into its canvas.

2026-12-09 additions: Codeviz-linked topics show badges in both graph presentations. Topic Codebase settings can enable agent questions; chats read architecture or ask Codeviz about that exact indexed folder, with visible progress and revision evidence. Saved screenshot/photo supplements participate in artifact summaries as images; large images use transient resized copies. Expanded navigation labels all actions and keeps focus styling specific to keyboard use.
