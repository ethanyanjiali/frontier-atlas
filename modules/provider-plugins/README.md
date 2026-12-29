# Model provider plugins — API v1

Owns manifest validation, explicit code approval/integrity checks and adapter loading. It does not own prompts, stores, credentials or provider UI. Desktop composition installs adapters into both existing model registries. Feature modules never import plugins.

## Installation and contract

Create a folder with `provider.json` and an ES module entry. Choose **Atlas → Settings → Install provider plugin**. A native confirmation authorizes execution of trusted local Node code. This is not a sandbox: a plugin can access the computer as the current user. Keep the entire plugin folder local and stable; the manifest and entry digest detect changes and require approval again. Dependency files are not covered by this digest. Review dependencies too.

Example manifest:

```json
{"apiVersion":1,"id":"private-lab","label":"Private lab","entry":"provider.mjs","fields":[{"key":"endpoint","label":"Endpoint","type":"text"},{"key":"token","label":"Access token","type":"secret"}],"capabilities":{"webSearch":false}}
```

Entry exports `createProvider({apiVersion})`, returning `{generation,conversation}`. Each adapter implements:

- `models(config) → [{id,label,contextWindow?:number,efforts?:['low','high',…]}]` (no credential data). Report the available context window in tokens when known. Atlas uses it to size extraction requests before calling a provider.
- `available(config) → boolean` (optional; no billing-producing probes).
- `defaultEffort` (optional, defaults to `none`).
- `generateText(config, request) → {text,model,provider,reasoningEffort?,usage?}`.

`config` has `model`, `settings` (this provider’s nonsecret manifest fields), `credentials` (only its namespace, e.g. `{token}`), and compatibility `apiKey`, `baseUrl`. Never log config. No other provider’s credentials are passed. Secrets are loaded from OS-encrypted desktop settings, not the library.

`request` has `instructions`, `input`, optional `images` (data URLs), `jsonSchema`, `maxOutputTokens`, `reasoningEffort`, `signal`, and `onActivity`. Propagate cancellation to transport and response-body reading while retaining a bounded deadline. Honor structured output schemas: Atlas tools and revision proposals parse the returned text. The two roles must remain separate:

- **generation**: bounded transformation of supplied material; disable browsing, shell and other native tools at the provider transport, not only in the prompt.
- **conversation**: may use all available authenticated tools implemented by its transport; declare actual web-search capability. Host sandbox and approval rules still apply. Atlas application tools remain in the existing application-level agent loop. Report actual searches/read events using `onActivity({id,tool:'web_search'|'open_page',status:'running'|'complete',query?,url?,sources?:[{title,url}]})`; never fabricate citations. Unsupported browsing must be described honestly.

Use deadlines and bounded outputs. Throw generic errors without credentials/provider response bodies. The loader sanitizes generation failures; `available()` and `models()` must likewise avoid leaking secrets. For authentication refresh/custom enterprise sign-in, implement it inside the trusted provider using its own machine-local configuration; API v1 setup supports text/secret fields only, not OAuth UI.

Copy `examples/private-provider/` as a runnable Responses-compatible starting kit; adapt its transport for other private protocols. Another agent can build the adapter on the target computer without modifying graph/artifact/discussion features or recompiling Atlas. Provider ID and API version are stable compatibility identifiers. Do not use names reserved for built-in providers (`codex`, `openai`).

## Failure boundaries and verification

Unknown API versions, escaped entry paths, changed entry/manifest files and incomplete adapters fail before use. There is no fallback to another vendor or billing mode. Plugin code remains outside the packaged app. `node --test modules/provider-plugins/*.test.mjs` uses fixtures/injected importers without network or credentials.

2026-11-18: Added separate external provider contract because future installations may use private, currently unknown providers. Reuse existing generation/conversation service contracts, preserve restricted artifact generation and keep credentials per installation.

## Agent-ready developer kit — 2026-11-18

The installed desktop Settings screen now exports `examples/private-provider/`: a complete agent instruction document, TypeScript interfaces, runnable Responses-compatible provider and `node --test verify.mjs` fixtures. This supersedes the earlier throwing scaffold. Feature purposes/roles are explicitly enumerated in `modules/llm/contracts.mjs`; service composition rejects a known purpose sent to the wrong role. `modelClass:'economy'` is resolved centrally; features no longer interpret Codex/OpenAI model names. Optional secret `required:true` drives setup validation, and custom credential keys stay encrypted under that provider's namespace. Built-in IDs now also reserve muse/claude/gemini/openrouter.

## Conversation policy and plugin lifecycle — 2026-11-19
Optional manifest `version` is a semantic version; legacy manifests display unversioned. Optional `conversation:{instructions,internalTools}` configures the trusted conversation adapter. Atlas appends these instructions and passes `request.agentPolicy:{webSearch,internalTools,instructions}`; both capabilities are false for restricted generation. The plugin implements/authenticates its internal tools and any provider-specific agent options. It must preserve Atlas schemas and user-only revision approval; public web queries must not contain private workspace content. Observed internal activity uses internal_search/internal_read; web activity uses web_search/open_page. Capabilities describe implemented transport behavior, not automatic tool provisioning.

Settings → App lists versions and Uninstall; Save applies changes. Installing the same ID replaces an approved version (upgrade or downgrade). Uninstall leaves source files and encrypted credentials available for reinstall; credentials can be explicitly removed before uninstalling. Approved entry digests form module cache keys, preventing stale entry code on reapproval. Use separate version folders for dependencies because Node caches their imports independently. Tests verify role isolation, changed-entry reload and manifest validation.

Understanding now runs through discussion.turn with the understanding application tool. The old understanding.revise/diagram purposes are compatibility contracts, not a separate current agent. The exported kit documents this and includes an opt-in Responses web-search implementation.

2026-11-19: Optional `manifest.capture.hosts` + `createProvider().capture.fetch(config,{url,maxBytes})` enables authenticated URL retrieval by the selected plugin, ahead of built-in credentials. `capture.mjs` validates exact hosts, content bounds/types and sanitizes failure messages. The normalized capture capability travels on the generation adapter as a separate operation; it never enables tools in generateText. Missing capability preserves existing plugins. See developer-kit README for the complete contract. Tests cover host isolation, credential config forwarding, built-in precedence and no silent fallback.

## Optional bridge launcher — 2026-11-19
`sidecar.mjs` owns manifest validation, private token-file reads, startup deduplication, authenticated loopback probes, redacted diagnostics and process ownership. Desktop composition calls it for the selected plugin before starting graph runtimes. An existing healthy bridge is never killed by Atlas. Owned children inherit normal process.env and are stopped on provider change/quit. Startup scripts contribute to plugin approval digests; changing them requires reapproval. Settings can disable automatic launch. The complete additive API v1 manifest contract and generic Python lifecycle example are in the exported developer kit. Dynamic port selection and terminal/session impersonation are not implemented.

Conversation wrappers now pass toolAccess all-available and internalTools true; generation passes none/false. These allow implemented tools, not tools a provider has not supplied. Actual web support remains explicitly declared, and a plugin without it must not claim research. Privacy, output schemas, and user-only Understanding approval remain requirements.

## General source integrations
API v1 now also accepts `kind:plugin` with `capabilities.models:false` (or the source-only alias `kind:integration`), `plugin.json`, and `createPlugin` returning only capture. Desktop configures these independently in App settings, passes only their credential namespace, and injects them into server composition alongside the selected model. See `examples/google-drive/README.md` for CLI/bridge implementation, normalized metadata/comments, deadlines and limits. Existing provider plugins keep their contract. Exact-host conflicts fail explicitly. Created/modified dates remain source metadata and are never silently promoted to event dates.


### 2026-11-19 — Source metadata and capture feedback
Capture attribution now accepts authors/owners/contributors/lastModifiedBy as named people with optional source-provided email, and comments with attributed replies/resolution. Legacy author strings remain compatible. A combined 500 comment/reply limit and escaped HTML appendices preserve bounded source evidence. No owner-to-author or commenter-email inference.


### 2026-11-20 — Date preservation and Inbox throughput
Capture metadata accepts optional resourceType: post|document. Plugins should map an explicit post creation timestamp to publishedAt, or mark resourceType=post alongside createdAt. Never mark document/file creation as post publication. Normalized date metadata and contributor identities precede the saved body; comments remain after it to avoid crowding out source content. Existing raw API footer dates are also surfaced separately to date enrichment; this is evidence selection, not a provider-specific parser.

### Compatibility audit — 2026-11-29
API v1 is unchanged. See [the current capability matrix](../../docs/COMPATIBILITY.md) before claiming support for a feature. The developer kit table now covers every registered purpose, including Planning, Study, imports, Dashboard and podcast verification. A documentation contract test prevents a new purpose/role from silently disappearing from that table. `feature-compatibility.test.mjs` loads an approved fixture plugin around the exported example transport and routes every registered purpose through the real generation/conversation clients, checking schemas, model selection, output limits and wrong-role rejection before transport. This proves adapter plumbing, not real provider model quality, authentication or browsing availability. No installed private plugins or credentials are inspected by this audit.

## Optional Projects agent launcher — 2026-12-05

API v1 accepts `agent:{protocol:'codex'|'claude-code'|'grok'|'antigravity',executable:string,args?:string[],auth?:'chatgpt'|'native',modelProvider?:string}`. Executable is a command name or absolute path, arguments are literal bounded strings; no shell templates or credentials. The last two fields apply only to Codex. A standalone launcher uses `kind:'plugin'`, `capabilities:{models:false,webSearch:false}` and `createPlugin(){return {}}`, without capture hosts or model adapters. Existing model/source plugins may add the same optional block. Changed manifests still require integrity reapproval.

The loader returns a declarative `agent` definition only after validation/approval. Desktop composition includes enabled definitions independently of the selected LLM. They appear in Projects as `plugin:<id>`. Settings lists/enables/uninstalls them through the existing plugin controls. Unavailable plugins cannot silently substitute public clients. Compatible native session behavior remains owned by agent-sessions; the provider loader neither launches agents nor reads sessions. The [exported launcher example](../../examples/private-provider/agent-launcher/README.md) explains wrapper contracts and private authentication. Use the custom adapter below for unrelated protocols.

## Pre-release contract review — 2026-12-06

The exported transport now combines caller cancellation with its deadline through response-body reading and rejects late results. JSON parse errors are sanitized inside the example as well as by the existing loader. Kit tests reproduce the prior cancellation/error gaps; the approved-plugin/real-client fixture verifies signal propagation for both roles. API v1 and installed plugins are unchanged; existing private transports need to adopt equivalent behavior explicitly. See [the review](../../docs/REVIEW-2026-12-06.md) for local evidence versus live acceptance limits.

### Source error contract — 2026-12-07

API v1 is unchanged. Capture wrappers classify known `code`, HTTP `status`/`statusCode`/`response.status` and bounded nested causes through `lib/capture-errors.mjs`. Adapter exceptions, invalid normalized output and the 60-second deadline produce distinct safe diagnostics; no raw messages or CLI output are copied. Plugins should preserve structured errors instead of replacing them with a generic exception. Unrecognized process exit numbers remain generic. Classifier and capture tests cover redaction, deadline and invalid data. This shared infrastructure dependency introduces no access to artifact state.

2026-12-08: Added the `antigravity` launcher protocol. It shares the native ACP/Terminal adapter, including exact conversation identity and silent resume. It advertises no progress-check capability yet; adding a launcher does not grant model-provider capabilities or reuse model API keys. Manifest integrity and reapproval rules are unchanged.

1.1.4 reserves claude-code, antigravity and grok-build for the built-in providers.

Planning completion overrides normal conversation capabilities. The host fetches the exact links through capture before synthesis. Honor cancellation and toolAccess none. See the private provider kit and feature-compatibility.test.mjs.

Custom Projects protocol — An approved agent manifest with `{"protocol":"custom"}` requires createSession. Interactive launch uses terminalSession and terminalStatus. Verified attachment uses inspectSession and optional searchSessions. Each call prepares the approved bridge and receives fresh plugin-scoped configuration. See [the custom CLI kit](../../examples/private-provider/custom-agent/README.md) and custom-agent.test.mjs for the executable fixture and exact-session checks.

### Optional custom project agent history hooks
A trusted custom agent driver can implement exportHistory(config, {directory, sessionId, signal}) returning {sessionId, messages:[{role:'user'|'assistant',text,at?}],partial?:boolean}. Only export the requested session, oldest first, without credentials, reasoning or tool output. The response identity must match. On the first switch to this agent in a folder, importHistory(config,{directory,name,source:{client,sessionId},signal}) can copy a compatible native history without altering the original and return {sessionId} for the new session. Return {unsupported:true} to use createSession and the Atlas handoff. An import failure aborts the switch. terminalSession receives handoff:true on a switch. Read the private context file and follow its memory instructions. Never inject into a running terminal. Returning to a previously used client resumes its saved ID without importing again.

Project memory uses API v1 generation with per-request schemas for extraction, assessment, ranking, investigation, reconciliation, synthesis and fidelity checks. Return the configured provider ID. Only explicit capacity codes survive plugin error sanitization for memory requests so the host can split eligible work. See `examples/private-provider/README.md` for transport requirements.

Custom agent drivers can opt into readMemory and consultMemory. Consultations require the reader and an isolated reply. A stateless request over a read-only snapshot is supported. Generation providers alone need no fork API. See the kit's custom-agent guide.
