# Agent session adapters

Starts and resumes external conversations and supports read-only history and research where available. Projects no longer advertises agent reporting or accepts agent-written updates. The older report adapter remains for compatibility, separate from Dream research. It owns native process invocation, client flags, bounded outputs and safe failures. It does not own Projects, graph context, model configuration, user work files or progress persistence.

## Files and public interface

- `index.mjs`: `agentSessions({readConfig,runner?,env?,home?,clients?})` returns `list()`, `supports(client)`, `key(session) -> Promise<string>`, `resolve(session) -> Promise<session>`, `activity(session,{refresh?}?)`, `ask(session,question,checkpoint?) -> {text,client,sessionId,sourceSessionId?}` and `terminal`.
- `terminal.mjs`: native folder selection, quoted Terminal commands, private durable context handoff files and failed-launch cleanup.
- `terminal-focus.mjs`: exact interactive-session process/TTY lookup and existing Terminal tab focus, without reading terminal contents or sending input.
- `codex-thread.mjs`: creates a durable native Codex thread through its local app-server, without a model turn.
- `terminal.test.mjs`: temporary-process/fake-runner lifecycle, shell argument fidelity, cancellation and failure contracts.
- `terminal-focus.test.mjs`: exact interactive-session matching, focus/exit/startup races, failure isolation and safe handoff renewal after restart.
- `../projects/terminal-restart.test.mjs`: real Projects store/launcher composition with a harmless argv-printing client, disk reopen, focus, silent resume and credential rollback.
- `process.mjs`: bounded argument-array process runner, stdin prompt, no shell.
- `activity.mjs`: bounded exact-UUID log lookup and metadata-only activity observation.
- `activity.test.mjs`: temporary profile fixtures for growth, identity, ambiguity, missing files and symlinks.
- `sessions.test.mjs`: fake-runner client contracts plus harmless local Node process checks.

Composition injects this adapter into Projects. Dependencies are Node built-ins only. A session has `client`, `reference` (exact UUID), and optional HTTPS `url`. Supported link hosts can supply the UUID; arbitrary names, paths and “last session” are rejected. It never reads private client databases or chooses an unrelated session by title, folder recency or last-used state. The bounded Claude continuation check below examines candidate history fingerprints only inside the connected session’s native project directory.

## Clients and failure boundaries

Codex uses `exec fork <exact UUID>` with an ephemeral snapshot, read-only sandbox, no approvals, web/shell/apps/plugins/computer/tool-host disabled, and user config ignored. Native ChatGPT sign-in is required; API-key environment variables are removed so a check cannot silently switch to API billing. Claude Code uses `--print --resume <UUID> --no-session-persistence --safe-mode --tools ""` with an empty strict MCP configuration. Existing native sign-in handles credentials. Both receive a report-only prompt and return a bounded answer; they are not asked to continue project work or contact others.

Native session calls run in a temporary directory, use a three-minute timeout, cap stdout at 1 MiB and returned evidence at 48,000 characters, and clean temporary outputs. Failed authentication, invalid IDs, missing executables, unsupported clients, absent history and nonzero exits do not cause fallback to another session/client. Raw stderr and authentication data never reach the UI. Grok Build uses its exact-ID saved-session export for progress evidence, summarized by the configured Atlas LLM; other unknown clients retain only portable context handoff.

These adapters query history available to the native client on this Mac. Cloud-only/inaccessible IDs can fail explicitly. Projects may request manual or automatic checks while its backend is running; this adapter owns no scheduler. An ephemeral query does not persist a new turn in the original agent session. Atlas stores its own report/evidence separately. This is not independent verification that the agent's claimed work exists.

## Verification and revision

`node --test modules/agent-sessions/*.test.mjs modules/projects/progress.test.mjs`

Offline tests verify exact-ID arguments, disabled tools, sign-in policy, output bounds, error propagation, cleanup, custom provider compatibility and absence of false checkpoints. They use temporary profiles and fake/harmless runners, never a live account or personal session. Installed CLI help and separately authorized live acceptance are recorded in the dated revisions below; session availability, account limits and native model compliance remain runtime dependencies.

2026-12-04: Added after the user requested LLM-driven progress checks from one connected session, without a manual note or copy/paste workflow. Kept native session access separate from Atlas's restricted generation provider and Projects storage.

## Session activity — 2026-12-05

`activity(session)` returns `{bytes,modifiedAt,identity}` or null. It searches filenames for the exact connected UUID under `$CODEX_HOME/sessions/YYYY/MM/DD/rollout-…-<UUID>.jsonl` (default `~/.codex`), or `$CLAUDE_CONFIG_DIR/projects/<project>/<UUID>.jsonl` (default `~/.claude`). The activity probe itself reads stat metadata only. For Claude, the continuation resolver first verifies which native log continues the connected conversation; that separate fingerprint check is described below. Identity is a hash of file identity metadata; no path is persisted in Projects. Lookup is bounded to 12,000 entries and the known directory depth, refuses ambiguous initial matches and symlinks, caches the exact path, and retries missing lookups after ten minutes. Unavailable/changed layouts return null so Projects retains time/manual checking. Archived/cloud-only sessions may lack local activity metadata.

This is a best-effort native layout adapter, not a stable cross-client protocol. Source references: [Codex rollout layout](https://github.com/openai/codex/blob/main/codex-rs/rollout/src/list.rs), [Claude Code session persistence](https://code.claude.com/docs/en/how-claude-code-works). Tests exercise only temporary fixtures. Metadata growth can include tool output or compaction; only the subsequent LLM report determines meaningful project deltas.

## Interactive Terminal launch — 2026-12-05

The injected `terminal` interface is `isRunning(session) -> boolean|null`, `focus(session) -> boolean`, `refreshContext(session,markdown) -> {contextFile}|false`, `prepare({client,session,name}) -> {client,binary,directory,reference}|null`, `create(prepared,name) -> UUID`, `open(prepared,session,{markdown,fresh}) -> {opened,contextFile}`, and `close()`. Preparation checks the installed executable and reuses the session's working directory; on first use it opens the native folder chooser. Cancelling has no session or handoff side effect. macOS Terminal supports Codex, Claude Code, Grok Build and registered compatible launchers; unsupported clients/platforms and debug-disabled libraries fail explicitly.

Focus first matches the native client and exact interactive `resume`/`--resume`/`--session-id` UUID in process arguments, then selects and unminimizes the Terminal tab with that TTY. Report-only progress processes and UUIDs merely mentioned in prompts are excluded. Discovery works after an Atlas restart and never uses conversation history, shell input, window titles or the latest session as identity. A five-second startup guard uses the TTY returned by Terminal before the new CLI appears in the process table. Exited sessions return false so normal resume can proceed; lookup/focus errors or a running session in another terminal return an error instead of starting a duplicate.

When the bridge has expired or Atlas restarted, Projects automatically renews the original CONTEXT.md path on graph startup; it can also renew a legacy temporary path found in matched first-launch arguments or its saved `contextFile` pointer. This path contains no credential; the document remains private local connection metadata. Silent resumes reuse that path so subsequent refreshes need neither command-line prompts nor transcript inspection. Renewal accepts only private, current-user-owned Atlas directories beneath the dedicated local connection root or legacy OS temp root, rejects symlink files/directories and atomically replaces the document. It sends no prompt or keystrokes to the running agent. The agent must reread that file to use a renewed credential; Atlas cannot replace a token already retained in its conversation. Sessions launched without an Atlas handoff can be focused but have no original document to renew.

Codex initialization uses `app-server --listen stdio://`, `thread/start`, `thread/inject_items` and `thread/name/set`. A bounded initial user history item makes the empty session durable before a separate process resumes it. No `turn/start` or model request occurs. `thread/inject_items` currently requires the experimental API capability; incompatible installations return a visible version/configuration error, never a guessed session ID. Claude Code accepts an assigned UUID using `--session-id` on first launch. Later launches use `codex resume <UUID>` or `claude --resume <UUID>` for the exact remembered session, with no positional prompt. `fresh` means the first launch of either client, not every Codex resume. Only that initial launch includes the setup prompt; focusing and resuming never submit a new user turn. Previously attached external sessions also resume silently; use the explicit handoff when they have never received Atlas context.

Interactive clients retain their normal native configuration, tools and permission prompts. The report-only restrictions above apply only to progress queries. A constant AppleScript receives a separately supplied, shell-quoted command; working paths, context paths and prompts are literal arguments. New connection documents are written beneath `~/Library/Application Support/frontier-atlas/agent-context/` in private directories (0700) and files (0600), outside the synced library/project workspace. Tests inject a disposable `contextRoot`. Existing temporary paths remain supported. Only its path appears in the first-launch command; the initial prompt tells the client to read it and fetch live context before working. Failed launches remove new files or restore the previous bytes of a reused file; Projects closes the bridge and overwrites linked files with a credential-free offline notice before adapter shutdown. The adapter retains the path across shutdown. This connection material is not a managed project draft.

Tests inject Terminal/folder selection and never open the user's agent sessions. A separate manual check of the installed Codex CLI created and resumed a temporary-profile thread across processes without a model turn. Terminal acceptance confirms dispatch, not successful native authentication or that the agent has read the context; those remain native-client responsibilities.

2026-12-05 refresh regression: removed repeated setup prompts from resumed sessions, fixed detection of the actual generated prompt (which has a comma after “before working”), and persisted the non-secret handoff path for later silent resumes. Tests execute the real generated shell command against harmless Codex/Claude fixtures, reopen the real Projects store, and verify both legacy path recovery and repeated refreshes after a prompt-free resume. A focus-only native check selected the user’s existing Codex Terminal tab with zero launches and zero submitted prompts; no model request or conversation-history read was made.

Running-state label (2026-12-05): `isRunning` uses the same exact-session process/TTY matcher without invoking AppleScript, focusing a window, rotating credentials or starting a client. A just-dispatched tab uses the existing five-second startup guard. Unsupported/debug environments return unknown (`null`). Process lookup failures are surfaced to the caller, which can keep a neutral label; the actual launch/focus action always rechecks native state.

## Grok Build and compatible launch plugins — 2026-12-05

Grok Build uses `grok --session-id <UUID> <initial-context-prompt>` for the first start and `grok --resume <UUID>` for silent resume. Exact interactive process/TTY discovery provides Show/focus. The installed `grok 2.0.13` help and official [session](https://docs.grok.com/build/features/sessions) and [headless](https://docs.grok.com/build/cli/headless-scripting) contracts were checked. Headless prompts persist new turns, so progress uses `grok export <UUID> <private-temporary-file>` instead; at most 47,000 bytes of recent transcript are read, with truncation labeled, then the configured Atlas LLM produces the summary/delta. Export failure creates no checkpoint. No model is invoked by export, and no clipboard or original-session mutation is requested. The temporary file is removed on success/failure. Grok has manual and three-day progress checks; metadata-growth activity detection is currently Codex/Claude only.

Composition supplies approved `clients:[{id:'plugin:<id>',label,protocol,executable,args?,auth?,modelProvider?}]`. The registry delegates to the inherited Codex, Claude Code or Grok protocol and preserves the plugin's public ID in returned evidence. Only IDs/labels/capabilities are exposed in the chooser. A missing plugin fails explicitly. Native creation, interactive launch and report calls all preserve literal prefix arguments; no shell command templates or executable values enter project data. Discovery recognizes the configured executable plus the native client after a wrapper's exec, matching the exact UUID and excluding headless progress invocations. Wrappers must preserve those protocol contracts.

Private Codex may declare `auth:'native'` to accept its own successful login check and native configuration rather than the built-in ChatGPT-only policy. Optional `modelProvider` selects the configured private backend. Report flags still explicitly disable tools/web and use ephemeral read-only execution. Default Codex behavior is unchanged, including no API-key fallback. Interactive sessions retain native permissions. The existing model-provider plugin remains separate from the external agent client, although one manifest may expose both.

Tests cover approved launcher manifests, literal command arguments, first-start/silent-resume/focus for all three built-ins, private Codex initialization/report flags, selected-session Grok export bounds/cleanup, and disconnect/switch history preservation. They use temporary files and injected clients; no personal agent conversation or model was run to validate the new integrations. Private server authentication must be verified against the installed compatible client.

2026-12-05 active-session progress fix: an ephemeral resume still acquires the original Codex thread writer lease and fails beside a running terminal. Checks now fork the exact source UUID ephemerally, retain restricted report flags, and attribute the result to the original project connection. Unsupported snapshot commands fail explicitly, with no resume fallback. Codex 0.172.0 returned a successful live report from the reported running session. `scripts/codex-progress-smoke.mjs` independently reproduces the native resume lock and verifies a distinct fork with the source history unchanged in a disposable profile, without model calls. Because the CLI requires a prompt for ephemeral forks, that no-model fixture uses a durable fork only inside the temporary profile; the separate live report verified ephemeral execution.

2026-12-07 Terminal tab focus: enumerate a stable window-ID snapshot and skip windows/tabs whose TTY metadata is unavailable (for example Terminal tab-group container windows returning AppleEvent -10000). Select the matched window's tab explicitly before bringing that window forward. Permission denial (-1743) still stops immediately; other focus failures no longer claim Automation permission is missing. Existing-session detection continues to prevent duplicate launches or prompt injection. Offline tests distinguish native failure codes and preserve the no-input contract; native focus verification reads only window IDs/TTYs and changes selection.

## Antigravity CLI — 2026-12-08

`antigravity.mjs` owns ACP v1 initialization and native conversation creation through `agy acp`. It advertises no client file/terminal capabilities, sends no `session/prompt`, rejects unexpected capability requests, and checks the returned UUID by loading it in a second subprocess before returning it to Projects. Missing sign-in, unsupported capabilities, nonpersistent/invalid IDs, process exit, oversized output and timeout stop launch without substituting a random ID or the latest session. Output is capped at 1 MiB; individual RPCs time out after 15 seconds; subprocesses are closed on every path.

Terminal launches `agy --conversation <UUID> --prompt-interactive <context prompt>` once; later launches omit the prompt. Exact interactive process/TTY discovery supports Show/focus and restart recovery. Existing native permission settings apply. No CLI installation or sign-in is performed by Atlas. A compatible plugin can provide its own executable/prefix arguments with `protocol:'antigravity'`.

The initial December 8 implementation supported only terminal launch, context handoff and the shared progress-report endpoint. It advertised no progress-check capability pending a verified non-disruptive read contract. The December 9 extension below adds saved-history checks without a headless progress turn or private database access.

References checked: [CLI flags](https://antigravity.google/docs/cli/reference/), [exact conversation resume](https://antigravity.google/docs/cli/commands/resume/), [Antigravity ACP](https://antigravity.google/docs/ide/extensions/acp/), and [ACP session setup](https://agentclientprotocol.com/protocol/v1/session-setup). Offline tests execute temporary JSON-RPC subprocesses, verify durable identity across process restarts and safe failures, and exercise quoted commands/Show/Open through real Projects persistence. The isolated Electron smoke covers chooser persistence and Start/Open/Show. At initial implementation, live acceptance was unavailable because `agy` was not installed. See the December 9 history-read acceptance below.

2026-12-08: Preserve handoff paths across Atlas shutdown and automatically renew them on owning-graph startup. The native adapter writes/validates files only; Projects owns connection authorization, revocation, lifecycle and the offline message. No transcript or Terminal interaction is needed for renewal.

## Current client capability summary — 2026-12-09

Codex and Claude Code support exact-session report checks and Terminal launch/focus/resume. Grok Build supplies saved-session export for progress checks. Antigravity supports ACP-backed exact-session Terminal launch/focus/resume and saved-history progress checks, described below. Custom launcher protocols inherit these separate capabilities; no automatic fallback to another client is permitted. See the dated implementation evidence below and the compatibility guide for live acceptance limits.

## Claude continuation and accurate checkpoints — 2026-12-09

Claude can continue an existing conversation under a new native UUID after login/restart. `claude-continuation.mjs` finds the exact original log and compares the complete ordered user/assistant history against candidate prefixes in that same native project directory. Every UUID, role, working directory and content hash must match; parent links are intentionally excluded because native resume can rewire them. Sidechains, symlinks, partial overlap and unrelated conversations are rejected. A single continuation, or a proven linear chain, is accepted. Divergent branches fail explicitly rather than choosing the most recently modified file. Files, entries and total candidate bytes are bounded; results are cached for one minute. Missing or unreadable original history retains exact-ID behavior. No conversation text is returned from discovery or persisted in Atlas.

Activity follows the resolved log while retaining the original file’s activity identity, so new work does not vanish into a fresh baseline. Reports, resuming and focus use the verified continuation. Focus also checks the original process identity, since a surviving process may retain its initial UUID in argv. Returned evidence names the actual queried UUID and the original anchor as `sourceSessionId`; the Agent tab displays the resolved ID. Nothing rewrites native transcripts, posts prompts to the interactive session, or creates additional project connections. Keys resolve to the actual session for cross-project concurrency control.

The optional checkpoint argument contains the previous Atlas summary/time and recent recorded deltas. It reaches the report-only native prompt directly. An agent’s historical failed checkpoint post is not proof of a current Atlas outage, and an existing Atlas baseline must not be reported as first-time progress.

Validation: deterministic continuation fixtures cover full-prefix recovery, native parent rewrites, divergence, linear restarts, unrelated history, symlinks, cache refresh, custom Claude launchers, preserved activity thresholds and unchanged source logs. A separate user-requested live report from the Software codebase visualizer continuation correctly described December 9 releases through v0.9.2 and local unpublished D-038 work. It used disabled tools and no session persistence; it did not independently rerun Codeviz’s tests or verify publication endpoints.

A newly verified continuation with at least 32 KiB of unreported growth and five quiet minutes gets one recovery check even when the last stale-session check was less than an hour ago. After a report from that native ID succeeds, the usual one-hour cooldown applies again. This repairs stale checkpoints on backend startup without requiring a manual check.

2026-12-09 progress diagnostics: `report-error.mjs` classifies bounded native failures without returning raw stderr/stdout. Usage limits, temporary service errors, missing sign-in/session, context limits and unsupported CLI options have separate actionable messages. A live report-only verification reproduced the reported generic failure as a Claude usage-limit response. This does not establish later availability; retry after the native limit resets.

## Antigravity saved-history checks — 2026-12-09

Antigravity and compatible launchers now advertise `progressCheck:true`. `readAntigravityHistory(binary,exactId,options)` starts `agy acp`, initializes with no client capabilities, and requests `session/load` for only that UUID and working directory, with no MCP servers. ACP replays saved messages before the load response. Atlas sends no prompt, resume, cancellation or session-close request, grants no file/terminal/permission capability, and terminates only its own read subprocess. It does not inspect private native databases or select a recent conversation.

The reader retains a bounded recent tail of user/assistant text, combines streamed chunks without corrupting UTF-8, and ignores other session IDs, reasoning and tool output. Attachments and truncated earlier context are explicitly marked omitted. Returned evidence is under 48,000 characters; replay transport is capped at 32 MiB with a 60-second RPC deadline. Empty/unavailable history, unsupported ACP, authentication, timeout and oversized output fail without fabricating progress. Atlas's configured generation provider summarizes this evidence through the existing Projects flow. Custom Antigravity launchers inherit the same capability and literal executable/argument handling.

Manual checks and the existing three-day automatic fallback are supported. Antigravity does not yet expose a lightweight activity probe here, so the 32 KiB activity trigger remains Codex/Claude-only. Claims in saved messages remain agent evidence, not independent verification of files or tests.

Validation: temporary subprocess tests cover exact identity, chunked Unicode, excluded reasoning/tools/foreign-session messages, denied capability requests, empty/missing/bounded history and custom launchers. Project regression tests preserve Codex history when switching to Antigravity, feed saved evidence into a custom Atlas provider, and attribute the new report to the current connection. Read-only live acceptance on the user's requested connected Antigravity conversation returned user/assistant history successfully, without a prompt or model turn; no personal text or identifiers are included in fixtures.

### 2026-12-14 — Exact Claude Code session override

An explicitly selected Claude Code connection with `pinned:true` uses its exact native UUID for status, focus, Open, activity, concurrency keys and progress reports. Unpinned sessions retain verified continuation discovery. `activity(session,{refresh:true})` bypasses both positive and negative caches for a new selection. This checks local file metadata only. It cannot confirm the contents, login state or availability of a future CLI resume. Pinned connections use only their own saved context path so a process or cached path from another connection cannot redirect a handoff. The continuation fixture verifies a pin when a longer descendant exists and a previously missing log has just appeared.

### Independent CLI protocols

custom.mjs dispatches approved plugins without native command flags, process matching or UUID parsing. The plugin owns creation and open/resume. Atlas keeps the working-folder picker and private CONTEXT.md lifecycle, including rollback on launch failure. IDs stay case-sensitive and are keyed by plugin. Only checkProgress enables automatic and manual review. The custom-agent fixture runs a synthetic CLI and verifies retry, resume and exact report identity.

## Explicit project switch
transcript(session) uses history.mjs for exact saved user and assistant text on demand. Codex pages thread/items/list via the local app server, with thread/read and exact rollout fallback. Claude reads the resolved session JSONL, Antigravity replays ACP user/assistant chunks beyond its short progress tail, and Grok uses its Markdown export in a disposable directory. These readers never submit a model turn. Native reads are bounded and can fail. Activity checks do not export. An explicit switch may provide a handoff prompt even on resume. Ordinary Open stays silent. Custom drivers may exportHistory and importHistory as described in provider-plugins. Verify with history.test.mjs and antigravity.test.mjs.

Projects passes memory=false on legacy launches so first-start prompts omit memory and handoff instructions. Existing native resume behavior remains silent.

The initial Projects launch asks the agent to check the live revision before reloading the index. Terminal focus recognizes both the earlier fetch prompt and the revision prompt when recovering the private handoff path. Resuming an existing session stays silent.

## 2026-12-26 — Exact Codex import and incremental reads

`codex-import.mjs` separates local discovery from authorization. Search the session index by title, date or ID. An exact pasted UUID works without an index. Preview verifies the rollout session_meta ID and reports the original folder separately from the work folder. The title index alone is insufficient. Client capabilities distinguish discovery, historyRead, nativeImport, resume, incrementalRead and progressCheck. Only a compatible custom driver can import another agent’s native history.

For raw Codex logs above 64 MiB, skip the bounded app-server path and stream JSONL with a 4 MiB line bound and a separate 96 MiB candidate text budget. When a message exceeds the row bound, compact inline base64 image data as chunks arrive and keep the surrounding text. The 4 MiB bound still applies to the remaining row. Track original byte offsets for incremental reads. Omitted images, oversized or incomplete rows and overflow yield partial coverage. Text after a giant tool row can still be read. Ordinary transcripts can omit compacted messages or attachments. The project archive has an independent limit. Full imports can re-read the file. Dreaming uses byte ranges with exact local identity and a 4 KiB tail hash at each boundary. These checks detect replacement and boundary changes, not every edit deep in an old prefix. Changed ranges above 64 MiB or 512 KiB of candidate text require manual review. No scheduled native prompt. Verify with codex-import.test.mjs, history.test.mjs and the scheduler fixtures.

### 2026-12-26 · Project import providers

`agentSessions().importers` is a server-owned map keyed by client ID. Only Codex is registered. A future client supplies a pure `normalize(value)` returning a canonical ID or null, local `search(query)` returning rows with id, title and updated date, and `inspect(id)` verifying that exact local session and returning its working directory (cwd) and stable identity and change metadata. Folder choice and optional history use the existing terminal and transcript interfaces. A client’s native history migration support alone does not enable project import. Codex accepts a UUID or a local `codex://threads/<UUID>` link without opening it. See codex-import.test.mjs and the Projects import contract.

### 2026-12-26 · Codex conversation discovery

Internal review sessions crowded real conversations out of the first 60 matches. Before limiting results, look up source and archived status by ID in the newest numbered local Codex state database using read-only node:sqlite. Skip subagents and archived threads, since the active session reader only resolves files under sessions/. If metadata is unavailable, hide the exact Guardian review title during browsing and allow an exact ID through to preview. A real chat with that title stays visible when its source is known. Preview verifies the selected rollout's own identity and rejects subagent sources independently. Discovery reads no message bodies. Verify with codex-import.test.mjs.

### 2026-12-27 · Import folder hint

Projects can pass a verified `suggestedDirectory` to terminal preparation. The macOS folder chooser receives a separate argument for its initial location. If it is unavailable the chooser uses its normal location. The returned selection remains authoritative. Verify with `terminal.test.mjs` and the Projects import tests.

### 2026-12-27 · Large Claude Code conversations

A raw log full of tool results could exceed 64 MiB even for a short human conversation. Claude history now shares the bounded JSONL reader in `records.mjs` with Codex. It accepts a complete final JSON record without a newline for Claude only. Oversized (over 4 MiB) or malformed records mark the result partial while later records remain readable. Stop after a 64 MiB text budget including per-message overhead. Skip tool results, thinking blocks, other sessions, sidechains, metadata and generated compaction summaries. Only the requested session is read. Verify with `history.test.mjs` and `codex-import.test.mjs`.

### 2026-12-27 · Recent evidence for one dream

`codexRecent(id, to)` verifies the exact top-level conversation, identity and pinned end, then reads up to 8 MiB of the log tail. Drop a possibly incomplete leading record. Reuse the role and content filters from `codexLog`, retain at most 20 whole messages within 24,000 serialized characters, and disclose partial text. The caller handles empty evidence and preview confirmation. No enrollment, cursor writes or model access. Verify with `node --test modules/agent-sessions/codex-import.test.mjs`.

`codexLog` and `codexDelta` keep the import coverage flag `partial` and separately report `omittedImages` and `textIncomplete`. A recognized `input_image` contributes only to the image count. Keep text before and after it. Malformed records, unrecognized message parts and exceeded text limits still signal incomplete text. `codexRecent` uses text coverage for its partial flag and reports excluded images separately. Counts describe the scanned range, even when a consumer selects a smaller batch. The image bytes stay out of the result.

### 2026-12-27 · Large unread Codex ranges

codexDelta streams the verified append range without a raw 64 MiB rejection. records.mjs recognizes overflow only through a caller-supplied outer-envelope test. Large compaction snapshots contain replayed history. Windowed reads also skip oversized recognized tool results. Unknown or unreadable chat rows still block publication. With both `whole` and `windowed`, tracked Dream Flow streams every eligible message through its pinned end. Record validation and identity checks still apply. Legacy readers using a 512 KiB extracted-message window can finish before the next whole message and returns a fingerprinted nextBoundary. A single large message within the record limit may occupy a window alone. Tests cover multi-byte text, oversized non-message records, bad chat, endpoint checks and continuation identity.

### Isolated search hints · 2026-12-27

canConsult(session) and consult(session, question, signal) are separate from history reading. Only the exact Codex session supports this contract today. A single read-only ephemeral fork uses the existing restricted snapshot invocation with a search-only prompt, cancellation and a 90-second process deadline. Each question uses an opaque Q handle. The answer can supply up to 24,000 characters of handle-specific search hints. Memory uses redacted hints in the local scan and the matching project research requests to the selected provider. Never fall back to resume. Other clients can add a verified adapter later. sessions.test.mjs exercises the contract with a fake runner.

### Consultation diagnostics · 2026-12-28

Isolated consultation failures can carry a short `consultFailure` code for timeout, login, quota, context capacity, unsupported command, unavailable executable, output size, empty reply or fork failure. Inspect error events and stderr locally. Never send the diagnostic text to project memory. An abort still propagates to the caller. See `sessions.test.mjs` for a simulated usage limit.

### 2026-12-28 · Verify a tracked conversation

`codexBoundary(id, end?)` can verify a saved byte position through the same exact thread lookup, metadata and record boundary checks used for a new endpoint. Dream Flow uses this to validate an existing cursor before changing providers. The call returns a fingerprint and no chat text.


### 2026-12-28 · Antigravity project memory

The built-in Antigravity CLI importer reads paginated ACP `session/list` metadata for search and exact UUID verification. A recorded working directory is a suggestion. No discovery path opens chat text or starts a turn. The signed-in CLI must advertise listing and loading. The full text reader streams replay updates with a bounded pending JSON frame. Existing report-tail limits apply only to reports.

`antigravity-memory.mjs` exposes an exact-session reader for Projects. Its cursor uses the byte length and digest of complete JSON-framed user and assistant messages. This is a logical offset in visible chat. ACP replays from the beginning, so the adapter checks both requested prefix hashes before slicing. Only the explicitly untracked recent sample uses the last 20 messages within 24,000 characters. A fresh replay checks the pinned endpoint before publication. Later messages remain unread. A changed prefix fails closed.

Polling shares a short-lived list response and caches cursor metadata by session ID. Unchanged metadata can reuse a cursor for up to one minute. Chat text lives only within the requesting reader. The isolated Codex consultation capability stays separate. Atlas never sends an Antigravity prompt for memory import, tracking or Dream research. Fixture tests cover discovery, exact session selection, flowing Unicode chunks, attachments, prefix changes, and appended messages.

For agent-authored procedures the isolated Codex consultation asks for guide, implementation and test locations covering prerequisites, steps and exceptions. Its search terms guide independent verification. Antigravity supports conversation history only for this purpose.

Custom project agents can opt into Dream tracking with readMemory and optionally answer isolated questions with consultMemory. See examples/private-provider/custom-agent/README.md for the exact contract. No progress, launch or resume fallback is permitted. Readers verify session identity and complete visible history. The shared message-replay.mjs frames chronological text and checks hashes, retaining existing Antigravity cursors. Antigravity consultation stays off. Tests cover cancellation, identity, prefix changes and missing isolation.

### Linked desktop conversations

`desktop.mjs` owns read-only Antigravity desktop discovery, history and macOS app opening. `agentSessions().desktopImporter` reads top-level local conversation metadata from the desktop summary index and checks for a matching transcript. The signed-in CLI has a separate ACP catalog. The same working folder can have independent chats, so folder similarity never selects a replacement. The built-in Antigravity adapter routes by the stored session surface. Desktop reads only completed explicit requests and visible planner replies from the selected UUID's local JSONL log. It excludes attached metadata, tools, thinking, system messages and generated notes. A shorter fallback log marks coverage partial. Unsupported or missing files fail without falling back to another session. This relies on the installed desktop log format, which can change. The existing replay reader uses a separate desktop identity and rechecks the visible prefix. Antigravity consultation stays disabled.

`codex-import.mjs` supplements the title index with top-level desktop metadata and checks originator, since the same source value can occur in both apps and terminals. Verify the exact rollout before import. Desktop history uses that local rollout. `surface(session)` honors a saved choice and detects older Codex links when possible. `openDesktop(session)` passes a validated Codex UUID to the registered thread URL or opens the Antigravity bundle by identifier. Antigravity has no verified thread URL. Atlas shows the title for manual selection. Opening sends no prompt or terminal command to the conversation. For first start, `startAntigravityDesktop()` opens only the macOS app. Projects requests the exact conversation separately through the desktop importer. The existing `openDesktop(session)` still requires a valid linked ID.

Run `node --test modules/projects/desktop-session.test.mjs` for isolated desktop discovery, launch arguments, CLI migration, role filtering, incremental replay, archive retention and link restoration.

Codex can archive JSONL rollouts as Zstandard streams. `records.mjs` streams them using the runtime's built-in zlib and reports logical byte positions for history and incremental reads. `activity.mjs` caches uncompressed sizes by file identity, size and modification time. A desktop continuation can have a second UUID in its filename. Only the path selected by the local thread index under the sessions directory is eligible for that variant. Import and Dream still verify the header UUID. A change of file identity invalidates the prior cursor.

### Linked project conversations

Codex accepts a verified zero-byte start for an entire unread rollout. The Claude Code importer accepts an exact local UUID and does no title discovery. Its incremental reader replays visible text using the same message boundaries as Antigravity. It excludes tool and sidechain content, rejects incomplete histories and checks saved prefixes on reopen. Explicitly linked Claude IDs stay pinned. These capabilities grant no permission to consult an agent. Verify with the Projects desktop session tests.

### Conversation summaries

localStats(session) reads local Codex, Claude Code and Antigravity desktop history with the same message filters as import. Only metadata and counters survive the scan. The cache matches a session and file stamp. No CLI, plugin or model runs to populate Overview. Antigravity and Claude can use the request snapshot for an empty prefix while rechecking nonempty boundaries for publication. See the Projects desktop session tests.

### Project switch destinations

Codex and Antigravity advertise `desktopLaunch` on macOS. Use `surface` to select desktop or terminal. Codex shares the native thread ID. A fresh desktop thread requires the local Codex app server and carries a workspace handoff path in its initial history item. This creates no model turn. Antigravity desktop has a separate importer and opens the app, where the user chooses the named chat. Desktop handoffs use local notes without a live Terminal token. Existing chats and focused terminals receive no injected keystrokes.

### Custom CLI verification

Atlas prepares the approved agent bridge on each operation with that plugin's current settings. Session discovery and attachment require read-only inspectSession. A stable identity must survive a second inspection at attach. searchSessions enables discovery. The terminalSession and terminalStatus pair enables interactive opening. A metadata lookup, context delivery, browser URL or legacy opened flag cannot satisfy it.

On macOS, run `node modules/agent-sessions/custom-terminal-smoke.mjs` to exercise Terminal with an isolated interactive fixture. It creates a temporary project, ends the first CLI, resumes the saved ID, focuses the live tab and ends the fixture. A plugin author must also verify their own command against the provider's real session history.
