# Shared LLM service

## Purpose and ownership

Provide vendor-independent model access for features. The artifact module supplies its title prompt; this module knows nothing about nodes, artifacts, files, or titles. No model credentials or provider response formats appear in browser code.

- `index.mjs`: live local configuration and provider registry/normalized interface.
- `providers/openai.mjs`: OpenAI Responses HTTP adapter and response normalization.
- `providers/codex.mjs`: local Codex CLI adapter using the existing ChatGPT subscription login, without extracting auth tokens.
- `client.test.mjs`: provider substitution, credential boundaries, and local configuration refresh.

## Public interface

`createLlmClient({readConfig,providers?})` returns:

- `status()` → `{configured,provider,model}`. Never includes the key or endpoint.
- `generateText({instructions,input,images?:dataUrl[],maxOutputTokens?:number,model?:string,jsonSchema?:object})` → `{text,provider,model,usage?}`.

A provider implements `generateText(config,request)` with the same normalized return value. Optional `requiresKey:false` permits local/no-API-key implementations; `available(config)` can verify native sign-in. The Codex adapter requires a native ChatGPT login rather than an API-key login. Add a vendor adapter and register it in the composition root; feature modules do not change. Changing models within OpenAI requires only `LLM_MODEL` configuration.

`localLlmConfig(path)` returns an asynchronous config reader. Environment variables override `.env.local`; config is reread for every request. A non-OpenAI provider never inherits `OPENAI_API_KEY`; use its generic `LLM_API_KEY` instead.

## Local setup

The active local provider is Codex, explicitly selected by the user. In `.env.local`:

```dotenv
LLM_PROVIDER=codex
# Optional; omitted selects the first visible model in local Codex metadata and passes it explicitly.
# CODEX_MODEL=your-available-model
# CODEX_BINARY=/path/to/codex
```

`codex login status` must report “Logged in using ChatGPT.” If needed, the user completes `codex login` in their own browser. The adapter uses native `codex exec`, not a copied OAuth token. It runs in an empty temporary directory, read-only, ephemeral, ignores user project configuration, disables shell/exec/apps/plugins/browser/computer tools, and passes source content via stdin. API-key environment variables are removed from the child so billing cannot silently fall back to API usage. A successful live title+summary request through this adapter was verified. Subscription models/allowances are those available to that login. This is a local integration; a hosted deployment needs a separately reviewed authentication arrangement.

API-key mode remains available by explicitly setting `LLM_PROVIDER=openai`, `OPENAI_API_KEY=...`, and `LLM_MODEL=gpt-6-luna` (or another supported model). The user's key stays in ignored `.env.local`; never display it. Configuration is reread per request without restart. The initial live API check encountered exhausted credits before the user topped up; this is not a claim about the current balance. Current generation uses the chosen Codex subscription provider.

OpenAI-specific JSON schema formatting stays in its provider adapter. Codex maps the same schema to `--output-schema`. Features supply prompts and a vendor-neutral schema, not provider request bodies. OpenAI requests use `store:false`, reasoning `none`, 30-second timeout and bounded output tokens. Codex generation has a 120-second timeout for low effort and up to 600 seconds for higher effort; native authentication/model handling stays with Codex. Temporary prompts/images/outputs are cleaned up. Provider error bodies, keys, and raw auth tokens are not exposed; safe error codes distinguish quota/subscription/transient issues.

References: [Codex noninteractive mode](https://learn.chatgpt.com/docs/non-interactive-mode?surface=cli), [authentication](https://learn.chatgpt.com/docs/auth?surface=cli), [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create).

## Failures and verification

The service throws sanitized errors; callers own fallbacks. The artifact feature persists content before requesting a model title and never deletes it on model failure. Tests: `node --test modules/llm/*.test.mjs`, plus artifact title tests when changing the contract.

## Key revision and motivation

- 2026-11-15: User requested cheap automatically generated titles, explicitly with a reusable vendor-replaceable LLM layer for future features. Chose an injected provider registry rather than embedding OpenAI calls in artifact capture/UI. Configuration stays local and can change without restart. No autonomous model-driven ingestion was introduced.

- 2026-11-15: Added structured title+summary output and a native Codex provider after the user chose Plus subscription usage. Preserved the API adapter as an explicit alternative, with no silent billing fallback.

- 2026-11-15: Strengthened provider substitution, credential-scope and error tests. Generation now enforces native provider availability, preventing an API-key-only Codex login from silently bypassing the selected subscription mode. Tests inject runner environment and never invoke a real provider.

## Model discovery and visible selection — 2026-11-15

`models()` returns `{provider,defaultModel,models:[{id,label}]}` without credentials. Codex discovers visible models, sorted by priority, from its local `models_cache.json` (`model-catalog.mjs`); it does not read auth files or invent a model list. This metadata is cached availability, not a guarantee of service access. The configured explicit CODEX_MODEL wins; otherwise the first listed model is explicitly passed with `--model`, so the picker and request agree. If metadata is unavailable, the fallback is honestly labeled “Codex default (model not reported)”. Codex generation returns the exact explicitly requested model; OpenAI generation prefers the returned response model ID. Status resolves the named default too.

Discussion-specific model overrides use the existing `generateText({model})` contract; they never change vendor/authentication or artifact enrichment configuration. Model cache readers are injected in tests. Normal tests never read the user's model cache or contact a live model.

Reasoning effort (2026-11-15): `generateText({reasoningEffort})` passes per-request effort through adapters. Codex defaults to low and receives an explicit model_reasoning_effort flag; OpenAI retains none unless explicitly overridden. `models()` includes provider defaultEffort and per-model supported efforts from Codex metadata. UI exposes only advertised levels (fallback: provider default). Tests inject models/runner metadata and verify high reaches the actual CLI arguments; no live account calls in tests. Artifact enrichment retains its existing low/none defaults.

## Separation from conversations — 2026-11-15

This service remains the restricted enrichment service. Conversations now use a separate provider registry in `modules/conversation-runtime/`, injected by server composition. The Codex adapters share only `codex-process.mjs` for bounded process execution/JSONL transport and model metadata; each owns its tool policy and prompt. Artifact generation continues to disable web search and the tool host. No request flag can turn browsing on in this restricted adapter.

## Multi-provider contract — 2026-11-18

Direct restricted adapters now include Muse (Muse Responses API), Claude (Anthropic Messages), Gemini (generateContent) and OpenRouter (chat completions), alongside existing Codex/OpenAI. All credentials and endpoint options are provider-scoped. No API adapters read Codex sessions. Models for these new API adapters are the explicitly configured default/economical IDs; Atlas does not invent live model availability. Default reasoning is honestly advertised as `default` (vendor-controlled); richer supported-effort discovery can be added inside adapters without feature edits. Invalid/unsupported IDs remain provider errors, never billing fallbacks. OpenRouter disables upstream fallback routing and requires requested parameters.

`contract.d.ts` specifies the normalized client/adapter API. `contracts.mjs` enumerates every LLM feature purpose, role and output shape, and guards wrong-role calls. Features pass `modelClass:'economy'` for background work; the client selects explicit `economyModel`, provider metadata (`costTier:'economy'`), then default. Only the Codex catalog interprets its native model names for legacy economy classification. Artifacts, graph, discussions and revision logic contain no vendor-name model heuristics.

The plugin authoring kit is in `examples/private-provider/README.md` and can be exported from installed Settings. It includes a feature contract matrix, images/schema/activity semantics, credential rules, version compatibility and offline fixture tests. Changing global provider retains historic provenance; a prior provider's unavailable discussion/revision model pin falls back to the new provider's configured default.

Protocol references checked for this revision: [Muse overview](https://dev.meta.ai/docs/overview), [Muse structured output](https://dev.meta.ai/docs/cookbook/structured-output), [Claude structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs), [Gemini generateContent](https://ai.google.dev/api/generate-content), [OpenRouter structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs). Actual key/model access still requires user configuration; normal tests use fake transports, never bill live accounts.

2026-11-19: API v1 Request has optional agentPolicy metadata for trusted provider plugins. Generation always receives webSearch/internalTools false; conversations receive approved manifest configuration. Internal activity labels are distinct from public web activity. understanding.revise/diagram purposes remain legacy compatibility contracts; current Understanding uses discussion.turn's application tool.

2026-11-22: `dashboard.routine` is the retained wire-purpose name for per-tile discussion. Input contains tile title, previous HTML and recent messages; output is headline/text/HTML/sources/fetchPlan. It uses the configured conversation provider and supported research tools. Opening or returning to Dashboard checks configured freshness intervals and may invoke a model for due tiles; arranging tiles does not. The shared discussion component supplies model/effort selection; there is no separate routine editor.

2026-11-26 contract review: Import & Review uses `import.extract` and `import.correct` through restricted economical generation, and `import.cleanup` through restricted main-model generation. Codex cleanup permits ten minutes; normal low-effort transformations retain two minutes. The canonical Purpose union and exported kit remain byte-identical under contract tests. Dashboard's additive `fetchPlan` is declared in the feature matrix and requested schema; providers must forward that schema, not hard-code an older four-field response.

2026-11-26: `planning.turn` is a conversation-role purpose, included in the public TypeScript/developer-kit contracts. The Planning feature forwards its per-graph model and effort choices through the configured conversation client.

2026-11-29: Registered podcast discovery (conversation) and episode/transcript verification (generation). A real-client integration test guards the role boundary; provider fakes alone previously missed rejected feature purposes. Canonical/private-provider interfaces include both names.

2026-12-04: `projects.progress-question` and `projects.progress-summary` are restricted generation purposes using the configured economical model and supplied JSON schemas. They compose a question and summarize the actual external-session reply; native session querying belongs to a separate injected adapter. The provider kit includes both purposes and the identical Purpose type. Custom providers remain supported without gaining native tools.

2026-12-05: `projects.progress-summary` now returns `{summary,delta,hasChanges,blockers,nextStep}`: current state is persisted separately from meaningful timeline changes. Manual and automatic checks share the same configured generation provider and validation. No-change reports do not append a timeline entry.

2026-12-07: `planning.closure` is a conversation purpose for background enrichment of closed tasks from supplied source evidence. It returns summary, situation, note and actually read URL references. Uses the selected provider/model/effort and its permitted native source capabilities; the canonical interface, developer kit and real-client regression include this purpose.

2026-12-07: `study.images` uses the configured main/default generation model (medium effort when supported) with up to four normalized saved images and bounded article passages. Return schema-constrained image/paragraph matches, using -1 for unmatched images. The configured provider supplies vision support; unavailable vision fails with retry and retains the gallery. Atlas validates indices and preserves immutable source offsets.

2026-12-07: Import draft titles use `import.title` through restricted economical generation. The feature supplies bounded extracted text and `{title:string}`; custom providers receive the same contract. Failure never discards OCR or silently switches providers.

2026-12-09: Dashboard adds registered `dashboard.research-plan` and `dashboard.render` generation purposes plus `dashboard.research` conversation purpose. Planning and final visual rendering remain tool-free; only bounded independent workers browse. Custom providers receive the same selected model/effort and must support concurrent independent requests. The developer kit and compatibility guide include these purposes.

2026-12-10: Fixed-table refresh adds `dashboard.table-plan` (restricted fixed-row eligibility) and `dashboard.table-data` (web-enabled structured row retrieval). Atlas applies returned cells locally without synthesis. Both preserve configured authentication and selected model/effort; the canonical types and custom-provider guide cover the new purposes.

2026-12-10: Dashboard research workers request the existing `modelClass: economy` selection with no explicit tile model/effort override. The configured provider's economy model and supported effort apply; planning/design remain selected-model calls. No provider or billing fallback is introduced. A deterministic supported stock-source refresh bypasses the LLM entirely.

2026-12-10: Conversation Request adds optional getFollowUps/acknowledgeFollowUps callbacks plus typed AbortSignal. Providers may steer the active turn at safe boundaries and acknowledge only accepted message IDs. Unsupported adapters ignore the callbacks; host loops handle delivery before the next generation. This adds no tools or permissions to restricted generation and never switches providers.

2026-12-12: `artifact.read-images` uses the configured economy generation model to return indexed saved-image text, visual descriptions and coverage. Artifacts sends two images per call with bounded concurrency before text synthesis; providers must honor the images and JSON schema. No tools, web access, provider fallback or API-key billing are enabled. The exported private-provider contract/guide includes this purpose.

### Codex privacy preferences

Restricted Codex generation and project checks explicitly disable built-in analytics and feedback even when the command ignores user configuration. Interactive clients also have their own settings. These options do not prevent a hosted provider from receiving requests, processing their contents or retaining permitted logs. Training preferences belong to the provider account. Verify with `node --test modules/llm/codex.test.mjs modules/agent-sessions/sessions.test.mjs`.

The Claude Messages adapter retries one empty completed turn on the same model with an explicit request for a final answer. Claude research continues paused server-tool responses with the returned content and a bounded request count. Refusals and output limits have distinct error codes.

### CLI subscriptions (1.1.4)
providers/subscription.mjs owns claude-code, antigravity and grok-build. Install claude, agy or grok in ~/.local/bin or a standard macOS binary folder, then sign in using that CLI. Each operation uses a temporary working directory, restricted environment, stdin, bounded output, no API fallback and isolated generation. Claude Code uses safe mode, Antigravity uses a custom agent excluding default tools, and Grok restricts tools and rejects custom credential routing. CLI accounts, administrator policies, usage limits and history remain under vendor control. Atlas does not verify billing entitlement. Structured output is requested in the prompt and JSON parsed before feature validation. Test with node --test modules/llm/subscription.test.mjs.

### 2026-12-19 — Image input for subscription and API models

Claude Code receives a user message with ordered base64 image blocks via stream-json on stdin. Both stream directions and verbose mode are required. Read only the terminal result. Antigravity and Grok Build use providers/image-session.mjs for one ACP prompt with inline image blocks. Check image capability and model before sending, deny client requests and reject tool calls. No prompt or image bytes in command arguments. CLI session history remains governed by the provider. Text-only requests retain the existing print paths.

OpenAI Responses uses automatic detail for screenshots. Muse, Claude, Gemini and OpenRouter use their existing native image formats. Model support varies. Never automatically route an image to another provider or replace a visual reading with caption-only success. Test with node --test modules/llm/*.test.mjs modules/conversation-runtime/*.test.mjs.

`projects.final-analysis` uses the configured economy generation model with a strict outcome, decisions and followUp schema. It receives bounded saved project evidence and linked output summaries, with no tools or agent session access.

The shared plugin types include an optional ProjectAgent independent of model adapters. Its custom session methods are used by Projects only. The same types ship in the integration kit.

Model catalogues report configuredOnly when a provider has no discovery method. Its default is not an exhaustive list of valid plugin models. Planning preserves explicit overrides in that case.

artifact.enrich requests title, summary, shortSummary and eventDate together. artifact.short-summaries is a separate economy generation purpose for user-initiated batches of saved summaries.

### 2026-12-26 — Memory synthesis

The generation-only purpose `memory.consolidate` requests structured changes referencing input keys. As of 2026-12-27 the default is the configured primary generation model. Memory can supply an explicit catalog model per build or schedule. A caller may bind `expectedProvider` to the reviewed provider ID. The host checks it at configuration read and before dispatch and removes the field from the adapter request. No automatic provider substitution. The memory caller requests no tools, web access or agent operations. Tests in contracts.test.mjs cover the private kit and a provider change during selection. Memory includes the selected model ID in each call and its checkpoint key. Provider endpoints and the underlying releases behind model aliases can change independently.

### Dream usage · 2026-12-27

Memory can pass the supported reasoningEffort alongside a selected model. The Claude Code adapter projects only nonnegative integer input and output token counts from reported usage, including cache reads and writes in input volume. Missing usage stays unknown. No cost or billing inference. Verify with node --test modules/llm/subscription.test.mjs.

### 2026-12-27 · Dream status output

The two progress purposes stay registered for SDK compatibility. Projects no longer invokes them. The memory.consolidate schema can request an overview from cited chat alongside changes and checks. Existing provider selection and effort settings apply.

### Project memory ranking · 2026-12-27

`memory.rank` is a tool-free generation purpose. The host selects a same-provider economy model for candidate and peer handles. It leaves the configured generation model and effort for `memory.consolidate` unchanged. Provider kit types and role checks live in `contracts.test.mjs`.

### Memory investigation · 2026-12-27

`memory.investigate` uses the configured generation model and effort. The Atlas application loop supplies context and previous results on each turn. The response has requested actions and findings with local evidence handles. The model has no native tools. Only the host can execute scoped read-only actions. No provider switch, session resume, unrestricted shell, plugins or web access. See `contracts.test.mjs` and the automatic agent fixture in Memory.

### Cancellation · 2026-12-27

Forward an optional generation abort signal to provider HTTP requests and subscription subprocesses. The caller must still guard publication against a late response. Aborting cannot retract data already sent or guarantee a billing reversal. Verify with the LLM and memory suites.

`memory.rank` can nominate related or opposing project entries and screen other candidates with page-local handles. Screening can use the same provider’s economy model. `memory.consolidate` uses the project model to classify each saved pair after review findings are available. Only potential conflicts reach `memory.reconcile` for a decision with scoped citations. These calls use structured output without tools. Permissions, citations and publication stay in Memory.

### 2026-12-28 · Capacity errors

Adapters report explicit context overflow as `context-length` and recognized output truncation as `output-limit`. The host decides whether a request can be divided safely. Provider diagnostics stay private. Subscription usage limits and timeouts remain separate. See `subscription.test.mjs`.

Project memory uses API v1 generation with per-request schemas for extraction, assessment, ranking, investigation, reconciliation, synthesis and fidelity checks. Return the configured provider ID. Only explicit capacity codes survive plugin error sanitization for memory requests so the host can split eligible work. See `examples/private-provider/README.md` for transport requirements.

### 2026-12-28 · Optional model context metadata

The shared catalog forwards a positive integer `contextWindow` in tokens when the adapter reports it. The Codex adapter reads `context_window` from each visible local model. Other providers and plugins may omit the field. Memory uses the selected model’s value to plan evidence batches. The adapter remains responsible for reporting runtime capacity failures. See model-catalog.test.mjs.
