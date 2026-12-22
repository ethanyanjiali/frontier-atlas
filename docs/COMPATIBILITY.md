# Compatibility and capability boundaries

Source audit updated December 19, 2026. “Supported interface” means implemented contracts with offline tests, not certification of every live endpoint, installed private plugin or external website. No installed plugin code, accounts or credentials were inspected during this audit. See [verification and outstanding checks](REVIEW-2026-12-19.md).

## Platforms

| Surface | Read | Write / agent | Distribution caveat |
| --- | --- | --- | --- |
| Desktop Atlas | Full desktop library and feature surfaces | Graph, artifacts, discussions, Study, journals, Understanding, Planning, Dashboard, Projects context/progress, reviewed imports | macOS Apple Silicon distribution; local working-tree changes may be newer than an installed/downloaded build |
| Local browser development | Desktop web features through local server | Server-enabled features; native integrations require desktop | Node 24+; not a hosted collaborative service |
| Chrome Save to Atlas | Page/selection/screenshot capture | Sends capture through configured integration | Separate extension version/install/reload; live permission/CSP/frame behavior is not proved by unit tests |
| iPhone/iPad Reader | Saved graph/library projections and Planning | No library writes or model execution | Separate native app, iOS 17+ deployment; signing/cloud/device checks independent of desktop |
| Hosted snapshot | Explicitly packaged saved snapshot | Writes rejected | Snapshot, not live sync; feature export support must be checked before a public demo |

## Model providers and feature requirements

Built-in choices include Codex, OpenAI, Muse, Claude, Gemini and OpenRouter. Claude Code, Antigravity and Grok Build use signed-in CLI subscriptions. The local image update supports text and images without native web search. Use a vision-capable model for both default and economy work. Antigravity and Grok Build require ACP image support. Project connections are configured separately. A model appearing in settings does not guarantee vision, browsing, schema support or every reasoning level. Custom API-v1 plugins join the same generation/conversation service boundaries. Never silently substitute another provider/account/billing mode.

| Feature family | Required interface | Capability / failure boundary |
| --- | --- | --- |
| Titles, summaries, dates from source, topic suggestions | Restricted generation + JSON schema | No browsing/native tools; factual quality depends on supplied source and model |
| Discussion and Understanding proposals | Conversation + application tool schema | Provider-native research only if implemented/authenticated; Atlas validates mutations and user approval |
| Planning assistant and priority reconciliation | Conversation; current graph IDs and schema | Same custom provider path; no direct plugin filesystem edits to Planning records |
| Study sectioning / Study questions | Generation / conversation respectively | Preserve source coverage; optional visual output must meet sanitization rules |
| Dashboard conversation and refresh | `dashboard.routine` / `dashboard.research` conversation; `dashboard.research-plan` / `dashboard.render` generation; `dashboard.table-plan` generation / `dashboard.table-data` conversation for fixed tables | Schema includes complete visual and fetch plan; refresh scheduling remains Atlas-owned |
| Podcast discovery / verification | Web-capable conversation / restricted generation | Public candidate retrieval is separately bounded; complete/public-access verdict required. Internal provider tools do not automatically unlock a gated transcript |
| Photos | Generation with image input | Provider/model must actually support vision; do not manufacture extracted text |
| Audio and video (local update) | FFmpeg, ffprobe and a separate OpenAI transcription key | Mandarin and English only. No automatic paid transcription. See [setup](../modules/artifacts/README.md#media-transcription) |
| Audio import | Separate transcription adapter | Current shipped path requires an explicit OpenAI transcription credential; installing a model plugin does not supply audio transcription |
| Projects progress | Restricted generation + independent native session adapter | Atlas's model prepares/summarizes evidence; it does not replace the external coding client or grant it library-wide access |

Every purpose and role is enumerated in [the exported provider kit](../examples/private-provider/README.md) and [the canonical registry](../modules/llm/contracts.mjs). New feature schemas travel in requests; adapters must not hardcode a small historical purpose allowlist. API v1 does not need a version bump for these additive purposes.

## Extension points

| Integration | Contract | What it does not imply |
| --- | --- | --- |
| Model plugin | `provider.json`, API v1, `createProvider` with generation/conversation adapters | No automatic tools, OAuth UI or audio support |
| Optional authenticated capture | Exact `capture.hosts`, bounded `capture.fetch`, provider-scoped credentials | Conversation URL-reading capability alone is not an artifact capture adapter |
| Source-only integration | `plugin.json` / `kind:integration` or models:false; capture adapter only | Does not need or replace the selected model; host conflicts fail explicitly |
| Google Drive example | Source kit with CLI/bridge and normalized metadata/comments | An example implementation, not proof every account/document/permission works |
| Inbox producer | Atomic version-1 link envelope in configured intake folder | Does not create saved artifacts; Atlas must be running to collect/review |
| Optional sidecar | Approved launcher, authenticated health probe, owned lifecycle | Does not inherit another app's login session or allow arbitrary model shell execution |
| Compatible agent launcher | Optional `agent` manifest block; Codex, Claude Code or Grok protocol with executable/literal arguments | Independent of selected Atlas model; not a generic shell template or support for an arbitrary session protocol |

Plugins are trusted local Node code, not sandboxed extensions. Entry/manifest/launcher integrity checks require reapproval after changes; dependency imports have separate caching/integrity limitations. Keep versioned dependency folders. Credentials stay machine-local and namespaced. Source-only capture and model selection remain independent.

## Evidence and outstanding checks

Offline tests cover manifest/API compatibility, reserved IDs, approval/digest changes, wrong-role rejection, tool policy, credentials, host routing, capture bounds, metadata, sidecar ownership and transport errors. The new all-purpose integration runs the approved loader, real service clients and exported example transport with fake HTTP, preserving schemas/model/output bounds across every registered purpose. The kit's types and purpose table are checked against the canonical registry.

This does not test live authentication expiry, real provider output quality, arbitrary enterprise endpoints, rate-limit behavior of a specific deployment, endpoint support for combined search/schema, physical iCloud synchronization or live Chrome lifecycle. Before claiming a plugin is supported publicly, record its version, declared capabilities, target model, successful authenticated flows and failure behavior in a separate opt-in acceptance report. Never include keys, private prompts or personal libraries in that report.

The exported example advertises only `default` reasoning effort. It combines caller cancellation with a 180-second deadline through fetch and body reading, rejects late results, and sanitizes transport/JSON-body failures. Fake-transport and real-loader/client tests cover cancellation; each private implementation still needs to map its own transport correctly. This does not establish arbitrary reasoning-level parity.

## Projects external clients

Codex, Claude Code, Grok Build, Antigravity CLI and compatible launchers share portable Markdown plus an authenticated local HTTP context handoff. Browser-only remote clients cannot reach this Mac's loopback bridge without a future relay. Projects is desktop-only; mobile Reader does not expose it.

| Client | Context handoff | Start / Resume in Terminal | Check progress |
|---|---|---|---|
| Codex | Supported with file/local HTTP access | macOS; installed CLI with app-server thread initialization/injection | Exact accessible UUID; `exec fork --ephemeral` and ChatGPT sign-in for the built-in client |
| Claude Code | Supported with file/local HTTP access | macOS; installed CLI with session-ID/resume flags | Native CLI, exact locally accessible session UUID and native sign-in |
| Grok Build | Supported with file/local HTTP access | macOS; installed CLI with session-ID/resume flags | Exact-ID saved-session export summarized by Atlas; time/manual checks, no log-growth trigger |
| Antigravity CLI | Supported with file/local HTTP access | macOS; installed `agy` CLI, durable ACP conversation ID | Saved user/assistant history via exact-session ACP replay; configured Atlas LLM summarizes it; manual/three-day checks |
| Compatible private launcher | Same as declared protocol | Approved API-v1 plugin specifies executable and literal argument prefix | Inherits declared Codex/Claude/Grok/Antigravity protocol; actual private authentication/CLI compatibility needs acceptance |
| Other | Portable handoff when file/local HTTP access is available | Not connected | Not connected |

The Atlas LLM that prepares and summarizes a check uses the existing provider interface, including custom providers. It is independent of the connected external client. No client credentials are copied into Projects. This audit verifies fake-runner command contracts, harmless fixture processes and provider substitution. Earlier opt-in native acceptance is recorded separately in the [adapter history](../modules/agent-sessions/README.md); it is not a normal test or blanket client certification. Native session availability and model behavior remain runtime dependencies.

Supported Codex/Claude sessions use the same native report path for manual and automatic checks. Local exact-UUID log metadata can trigger activity checks; absent/cloud-only logs retain the three-day/manual path. Grok export supplies recent bounded evidence without a new turn. The configured summary provider must honor `{summary,delta,hasChanges,blockers,nextStep}`. No native model/client fallback is added.

Projects live context: clients with local HTTP access can refresh `/context.md` using the existing token, compare context/per-source revisions and re-read changed sources. Old exported files still use the supported `/context` and `/sources` endpoints. The new preview needs no agent installation. Refresh instructions are advisory to external agents; Atlas does not rewrite their conversation history or local files.

Terminal launch keeps normal interactive client permissions and configuration. Start sends context once; Show focuses an exact running Terminal session; Open silently resumes it after exit. Restart detection and private handoff renewal must not send another prompt. Disconnect revokes access and clears the current connection, retaining knowledge/history without terminating the external process. Native authentication or unsupported CLI versions can still prevent launch/checks; Atlas never substitutes another client/session.

Native contract versions recorded during the December 5 implementation were Codex 0.172.0 (`exec fork --ephemeral`, avoiding an active session's writer lock) and Grok Build 2.0.13 (saved-session export). These are tested adapter assumptions, not minimum-version guarantees for every build or private wrapper. See [agent-session verification](../modules/agent-sessions/README.md).

## Chrome public X media — available since 0.7.1

The explicit Download video / audio action can resolve public X posts through their public embed metadata when the visible player uses blob/HLS. The extension adds the exact `cdn.syndication.twimg.com` host permission and needs a reload/permission acceptance; no desktop/native-protocol update is required. Public direct MP4 variants only, with no account credentials, stream assembly or protected-video support. Automatic X artifact capture remains separate. The reported post's current 1080p MP4 was verified with a 32-byte HTTP range request; installed-profile permissions and Chrome's save dialog remain manual checks. See [browser capture](../modules/browser-capture/README.md).

Projects development compatibility (2026-12-05): a renderer receiving 404 for `/context-preview` renders from existing project-detail and paginated-source APIs with the same pure template as the server. It verifies matching revisions, does not issue credentials, and does not conceal authorization or server failures. Selection uses the existing portable graph preference API instead of port-scoped browser storage.

### Codeviz topic shortcuts

Mac only, through the installed app's `codeviz://open?source=<encoded folder or Git URL>` handler. Optional `backend`, `path` and `sel`/`select` retain the chosen dev box, diagram level and part. Local folders must exist on this Mac; Codeviz resolves dev-box folders and Git sources itself. Atlas reports local missing-folder or OS dispatch failure, but dispatch success does not establish remote access or loading completion. Browser access to the local Mac backend works too. Non-Mac and hosted snapshot views do not expose the control; the snapshot server rejects dispatch. This integration opens a codebase without importing it into Atlas or granting Codeviz access to the Atlas library. No LLM provider or plugin is required.

### Appearance compatibility

Presentation is shared across buildless browser pages, native desktop windows and embedded feature pages. The native appearance bridge requires the new shell/preload build; source refresh alone cannot install it. Extension theme files are bundled independently and mobile copies tokens during its web build. Extension/mobile follow system appearance rather than the desktop's explicit preference. No API/provider/plugin contract or artifact/project schema changed. Safari 17 receives paired variables/media-query fallbacks. This work did not publish a release or validate Windows/physical iOS devices.
