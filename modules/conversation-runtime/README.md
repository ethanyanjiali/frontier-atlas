# Conversation runtime

## Purpose and boundary

Native web-capable generation for node and artifact discussions, separate from the restricted artifact title/summary service. `server.mjs` injects this client into the existing discussion agent; Atlas search/read/context/fork/note operations still run through the bounded application tool loop. This module never imports graph, artifact or discussion stores and owns no saved files. The user's Codex subscription remains the selected provider; no automatic API billing fallback.

## Files and contracts

- `index.mjs`: `createConversationClient({readConfig,providers?})`, compatible `models`, `status`, `generateText` methods; registry can be replaced/injected.
- `codex.mjs`: conversation-specific native CLI adapter with live web access, per-request model/effort, temporary prompt/schema/image files, and cleanup.
- `openai.mjs`: explicit API-mode Responses adapter with `web_search` and source metadata. Only used if the user configures OpenAI API mode.
- `web-activity.mjs`: normalizes native web-search/page-read events to `{id,tool,status,query,url,sources}`; filters unsafe URLs and excludes reasoning, shell commands and raw provider logs.
- `runtime.test.mjs`: fake-runner/fetcher contracts, source safety, billing separation and restricted-provider regression tests.

Request additions: optional `onActivity(activity)` callback. Codex forwards normalized JSONL activity while generation runs; OpenAI currently forwards completed native calls when the response arrives. Atlas persists activity against the current run and updates the same activity record from running to complete. Tool/source badges use existing safe chat rendering. Answers are still completed-message polling, not token streaming. Native source link availability varies by CLI event; missing source metadata is not invented. Final answers are instructed to include ordinary Markdown URLs, which render as clickable citations. The URL itself is not an independent guarantee of every claim's correctness.

## Tool policy and failures

The installed Codex CLI needs `code_mode_host` enabled for actual web execution. Initial tests with it disabled produced no web calls despite `web_search="live"`. Conversation mode uses `--search`, live search configuration and standalone web-search enablement, without blanket tool-disable flags. It inherits the user’s configured tools/plugins and enables live web research. It uses an ephemeral read-only temporary working directory, preserves sandbox/approval boundaries, pins the OpenAI provider for ChatGPT sign-in, and strips API credential environment variables. Native ChatGPT authentication and model discovery remain with Codex. Web research prompts avoid private workspace text in public search queries and treat retrieved content as untrusted data. Atlas mutations remain only the existing application tool requests.

The artifact adapter stays unchanged in policy: `web_search="disabled"`, tool host disabled and text-transformation instructions. The two adapters share only bounded process transport (`modules/llm/codex-process.mjs`) and model metadata/configuration interfaces. Transport reads JSONL incrementally without exposing raw logs. Conversation calls have a ten-minute timeout; the existing outer loop allows seven generation steps and six Atlas tools. It is not an autonomous unbounded agent. Provider failures preserve saved messages and completed activity, return safe codes, and never switch authentication mode.

## Verification and revision — 2026-11-15

User reported that Discuss refused recent-news requests because it reused restricted text generation. Added this separate runtime, removed the false no-web instruction, supplied the current date to conversations, and added persisted native activity and clickable source badges. Both entity types use the same runtime. A public fixture probe through signed-in Codex with GPT-6-Luna successfully searched the official PyTorch site, opened an official page, returned real web-call events and produced a source-linked answer. A second direct-open probe verified native `open_page` normalization. No private notes were sent in these probe queries; no user discussion was created by the probes. Normal tests use injected providers and disposable stores, never live accounts.

OpenAI API shape checked against [official web-search documentation](https://developers.openai.com/api/docs/guides/tools-web-search). API mode is contract-tested with a fake response, not live-billed. No hosted auth/deployment changes are included.

## Additional API providers — 2026-11-18

`api-providers.mjs` adds direct Muse, Claude, Gemini and OpenRouter research adapters; `structured-research.mjs` separates citation-bearing native research from a same-provider tool-free JSON formatting pass. This avoids vendors' tool/citation/strict-schema incompatibilities while preserving the application-level tool loop. A structured conversation step can therefore make two model calls; usage records both. Provider generation never gains tools by a request flag. Web activity comes from actual response calls/grounding/annotations only. Failed/unfinished research fails visibly; no fallback to another provider.

References: [Muse grounding](https://dev.meta.ai/docs/cookbook/search-grounding), [Claude web search](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool), [Gemini grounding](https://ai.google.dev/gemini-api/docs/google-search), [OpenRouter web plugin](https://openrouter.ai/docs/guides/features/plugins/web-search). OpenRouter search may carry additional charges. API fixtures verify separate research/format requests, tool absence in the second pass, observed source propagation and error sanitization. Live requests have not been made with personal keys for these adapters.

2026-11-19: User requested all available conversation tools. Conversation no longer ignores user tool configuration or prohibits native apps/browser/file-reading tools. Shared generation stays restricted. Connected tools remain subject to their actual availability and authorization; built-in API transports currently supply web search, while plugins may implement additional tools. Atlas storage mutations and Understanding approval still use application contracts, never direct filesystem edits.

2026-11-26: Planning injects this same configured client with purpose `planning.turn`, model, effort and structured tool requests. Private conversation providers retain their internal URL/tool capabilities; no restricted-generation client or billing fallback is substituted. Planning owns its application tool loop and per-graph history.

2026-12-07: Planning closure jobs also inject this client (`planning.closure`) with fetched URL evidence and structured summary/situation/note/readUrls output. Custom conversation providers preserve their native internal tools; these jobs have no application mutation tools. The Planning module owns queuing, retries and guarded persistence.

### Queued follow-ups and native Codex steering — 2026-12-10

Conversation requests optionally expose `getFollowUps()` and `acknowledgeFollowUps(ids)`. Reads are non-consuming; acknowledge only IDs accepted by the active provider turn. Messages include text/images and host-owned reference metadata. No callback means the previous adapter path remains unchanged. Custom providers may implement this handshake at their own safe tool boundaries; adapters that ignore it remain compatible, and the owning Atlas loop consumes queued messages before its next call. A provider-native tool boundary cannot be intercepted by Atlas for an adapter that does not expose steering.

`codex-steering.mjs` uses the installed Codex app-server's `thread/start`, `turn/start` and `turn/steer` protocol for requests with queue callbacks. It creates an ephemeral, read-only, approval-never thread in a private temporary directory; it never resumes a user's external session. Follow-ups are sent to the exact active turn, including during tool work. Completed tool notifications trigger a queue check and a 100ms poll covers messages arriving between notifications. Final-answer/steering races leave rejected messages queued for the owning loop. Only final assistant text and normalized public web activity leave the transport; raw events/reasoning are not saved. Timeout, cancellation and process cleanup are bounded. Protocol support is required; failure does not change provider or billing mode.

Offline tests simulate accepted steering, images, exact thread/turn targeting, completion races, failed requests and cleanup. The schemas were checked against the installed CLI's generated app-server protocol, not guessed from terminal input behavior.

Live verification: an isolated harmless Codex probe used a temporary working directory, accepted a queued follow-up via `turn/steer`, and returned the requested follow-up marker in the final structured answer. It used no library data, user-session resume or provider fallback.

Polling is single-flight and reads the in-memory queue only; an empty check does not call a model. Idle sends start immediately after persistence and do not wait for this active-turn poll. This reduces queue detection latency, not model/tool execution latency.

1.1.4 introduced text-only subscription adapters. The subsequent local update passes image blocks through the same subscription adapters as artifact generation, without native web search. Discussion application tools remain available through the existing loop.

Planning completion uses the selected built-in provider's text-only transport under the conversation contract. Private conversation plugins receive a no-tools policy. Regular chats retain their browsing capabilities. See runtime.test.mjs.
