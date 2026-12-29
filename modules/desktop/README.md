# Desktop installation settings

Owns installation configuration and OS-encrypted credentials. `DesktopSettings(directory,crypto)` injects encryption, provides `read()`, `public()` (credential key names only), `secrets()` (main/backend only), and serialized atomic `save(settings,secretChanges)`. Empty secret changes explicitly remove a credential; omitted values retain it. `providerConfig` scopes credentials and fields to the selected provider. No feature-store imports.

Disk files under Electron's machine-local userData directory:

- `settings.json`: schema 1, selected `{type:'folder',path}` library, model/provider, executable, approved plugin records and nonsecret fields.
- `credentials.enc`: JSON encrypted by Electron safeStorage using OS key protection. Never sync/copy it to a new computer. Refuse plaintext fallback.
- `storage.json`: compatibility locator consumed by the shared library resolver.

The Electron composition is in [desktop/README.md](../../desktop/README.md); provider API is in [provider-plugins](../provider-plugins/README.md). Credentials never enter renderer state. Only user-entered changed values cross setup IPC; browser features have no secret-read interface. Readable settings are not a secrets store. Tests inject reversible fixture encryption rather than using personal OS credentials.

2026-11-18: Separate machine secrets/provider choice from portable user data so another installation may use a different model vendor and sync-folder provider.

## Provider settings after installation — 2026-11-18

The graph's Settings gear and native Cmd/Ctrl+, open Library / LLM provider tabs. `providers.mjs` owns built-in field descriptors and pure configuration validation; private manifest fields use the same renderer. Credentials (including custom keys) are shown in one dynamic section, blank-retain/remove semantics are explicit, and fields declared secret are excluded from plaintext settings even if supplied incorrectly. Only the selected provider's namespace reaches its adapter. Per-provider model profiles and endpoints survive switching; legacy single-provider settings remain readable. Saving is blocked while jobs run. No credential is sent to a model during setup.

The native bridge opens settings only for the trusted top-level Atlas renderer. Developer-kit export uses a native folder picker and creates a new folder exclusively; it never overwrites an existing kit. APIs stay unavailable to arbitrary frames/sites. No library or feature data schema changed.

### Model discovery
`model-discovery.mjs` performs read-only catalog requests with injected transport (no generation). The native setup-only IPC supplies only the selected provider credential; the renderer receives normalized IDs/labels and recommendations, never secrets. Uses provider model-list endpoints for OpenAI, Muse, Claude, Gemini and OpenRouter; Codex reads its local catalog. Claude/Gemini pagination is bounded. Redirects are rejected, requests time out, and errors never include provider bodies. Known defaults are labeled suggestions until a successful catalog load; custom IDs remain available. Model presence is not a guarantee of every feature's capability. Main/background choices replace raw ID inputs; setup refreshes after credential or endpoint changes, preserving saved choices. Private plugins can expose their existing `models(config)` interface once installed/saved. Reference docs checked 2026-11-18: Muse `/docs/models`, Claude `/docs/en/api/http/models`, Gemini `/api/models`, OpenRouter `/docs/api/api-reference/models/get-models`, OpenAI `/api/docs/models`.

2026-11-18 setup clarity: Custom integrations are explicitly optional for built-in providers. “Download developer kit” exports the starter folder for an agent; “Install finished plugin” selects a local provider.json and uploads nothing. Separate responsive action cards explain the sequence. Settings actions share fixed-size decorative icons plus visible text, and credential/action rows wrap without input/button overlap. No plugin/credential contract changed.

### Developer controls and async credential fix — 2026-11-18
`safe-storage.mjs` normalizes Electron 45's `decryptStringAsync` object (`result`) to the store's string contract. The old wrapper passed the whole object to JSON.parse, preventing Settings from reopening after a credential was saved. Reading old encrypted files now works without rewriting them; a fixture regression preserves ciphertext across reopen.

`development.mjs` owns validated developer configuration, source-folder inspection, runtime planning and the idle refresh guard. `DesktopSettings.updateDeveloper` serializes a settings-only update without decrypting/rewriting credentials or changing the library/provider. Developer controls save immediately; source folders require a native picker plus explicit trust confirmation. Existing developer choices survive provider changes.

The App settings tab shows application location, active code location and source override. Developer mode exposes Refresh in the visualizer. Isolated debug is CLI-only. Refresh restarts only the backend utility process, restores the current route and reloads frontend assets from disk (no-store); it refuses while agents/imports are active. With an approved source folder it executes that checkout's backend and serves its frontend; otherwise it uses bundled files. Main/preload/Settings code is owned by the running Electron shell and requires a rebuild/restart.

`--atlas-debug` establishes a unique temporary userData/sessionData path before acquiring the instance lock. `desktop/debug-session.mjs` creates a fresh fixture library. The utility process binds port 0 with a unique session token, uses no saved credentials/plugins, and disables all model generation. Normal graph backends also bind port 0 and use writer leases. Debug library replacement and provider saving are rejected. Temporary profiles may remain under the OS temporary directory until cleanup; no real library is copied. `npm run desktop:debug` opens this independent window for agents, leaving the normal window alone.

### Graph session pool — 2026-11-18
`session-pool.mjs` owns graph-keyed startup promises and lifecycle aggregation. Concurrent windows for one graph receive the same runtime/writer; separate graph IDs receive separate runtimes. Failed starts remove only their own pool entry. `DesktopSettings.updateGraph(libraryPath,graphId)` serializes the last-selection preference without decrypting or rewriting credentials; provider changes preserve it only when the library is unchanged. Electron composition owns per-window membership, navigation and process spawning. This separation allows multi-window UI changes without touching graph/artifact stores.

### 2026-11-18 — Orderly quit
`quit.mjs` coalesces repeated async quit requests into one job check and graceful backend shutdown. Busy jobs and shutdown failures keep the app running; errors are surfaced rather than escaping an unhandled promise. Tests cover duplicate requests, busy rejection, failure/retry. This is preventive lifecycle hardening: the two observed macOS Electron crash reports were SIGABRT in _RegisterApplication during sandbox-blocked test startup, not evidence of an Atlas shutdown crash.

### 2026-11-18 — Refresh provenance and shell boundary
Developer status now reports the active source path, last refresh time and whether the selected checkout's Electron shell differs from the loaded shell. development.shellSignature hashes the explicit main/preload/window-lifecycle/Settings files; local packaging embeds the original signature before minification. UI/backend edits do not change that signature. Graph Refresh still recreates only that graph's backend and reloads attached windows at their original routes; the graph toolbar shows refresh feedback and an explicit restart notice when shell code differs. Selecting a source folder does not hot-swap already-running Electron main/preload code.

The actual saved source preference was confirmed enabled for the requested checkout. A copied-source integration fixture edits index.html, refreshes, checks the new marker and unchanged node route, checks the active path/time, and detects a separate preload change as restart-required. No personal window is manipulated.

## Desktop capture bridge — 2026-11-18
`capture-protocol.mjs` validates bounded protocol-v2 messages and owns framing. `capture-bridge.mjs` installs a macOS per-user Chrome native-host manifest/wrapper and binds a mode-0600 profile socket; `capture-actions.mjs` is an injected fixed-route adapter to authenticated graph runtimes. `capture-identity.mjs` stores the stable public extension identity. desktop/capture-host.mjs checks Chrome origin, relays one framed message and wakes the packaged app if needed. Main pins graph choice for each capture, keeps jobs alive on quit, and opens saved artifacts in the matching desktop window. No tokens or provider credentials reach Chrome. Registration is skipped in debug; a test-only socket flag enables isolated end-to-end checks. Current platform implementation is macOS only; Windows registration is future work.

The extension is independently versioned under modules/browser-capture; release 0.3.0 uses native protocol v2. Unit tests cover validation, framing, graph pinning, readonly rejection and private registration; scripts/desktop-capture-smoke.mjs verifies the real host process, socket, desktop composition and authenticated fixture backend without touching the user's profile or Chrome installation.

### 2026-11-18 — Confirmed restart instead of a passive shell notice
The developer refresh surface offers a native Restart Atlas / Not now prompt when the source shell signature differs. Declining leaves a compact Restart action; isolated debug windows do not prompt automatically. The restricted requestRestart IPC shares the orderly quit coordinator: check active jobs before confirmation and again before shutdown, stop backends, then schedule app.relaunch and quit. Cancel/busy/shutdown failure never schedules relaunch. Concurrent prompts coalesce. An installation-local, one-use restart-session.json preserves graph/window routes; restoration accepts only registered graph IDs, local routes and the same library path. Credentials and portable graph data are unchanged. Source changes to native controls still need a rebuilt bundle before restarting can load them; restart does not compile code.

Tests cover confirmation/cancel, concurrent requests, busy races, shutdown failure, ordinary quit isolation and multi-window route validation. Initial adoption of this new IPC requires one manual restart of the locally rebuilt app; subsequent shell-change prompts can perform the restart themselves.

### 2026-11-19 — Restart is an explicit Refresh action
Supersedes automatic shell-change prompts above. Opening/reloading a renderer never asks to restart, even if the bundled shell differs from the selected source. Only clicking developer Refresh rechecks shell status and offers the existing confirmed restart when needed; otherwise it refreshes UI/backend. A restart cannot compile source shell changes, so a persistent signature mismatch must not cause a startup prompt loop. `refresh-ui.test.mjs` exercises repeated page loads and both explicit-click branches with a mocked bridge.

### 2026-11-19 — Refresh, restart and rebuild are distinct
Supersedes the earlier restart-on-any-signature-mismatch behavior. Native status exposes `shellAction: none|restart|rebuild`: restart applies only to an unbundled shell running from the changed source itself. Packaged/external source shell changes require a rebuild. Refresh still reloads UI/backend in that case; legacy shells exposing only restartRequired also retain normal Refresh. No startup prompt is introduced.

Settings HTML/JS/CSS are refreshable assets, excluded from shell signatures. On each Settings open the main process resolves the approved developer source (or bundle when disabled), validates the source project, and registers that exact Settings URL for the owning window. Settings IPC still requires that managed window's top frame at that exact URL; arbitrary file pages receive no access. This native loader change needs a one-time new bundle, after which source Settings edits load on reopening Settings without another build.

Tests cover legacy status, refresh/restart/rebuild branches, UI-vs-preload signature changes, graph-specific sharing guide paths, and a copied-source isolated Electron check proving the guide appears and Settings IPC works with the source URL.

Refresh feedback: native rebuild status remains in Settings; visualizer startup no longer displays a persistent rebuild notice. The renderer shows a busy indicator and status until the native request finishes or navigation replaces the page. Slow requests keep the same pending action. A completed UI refresh shows a temporary timestamp, which a page reload suppresses. Native source changes require rebuilding the installed Dock app.

2026-11-19: Settings → App exposes installed plugin versions and pending uninstall; Save applies the selection and runtime restart guard. Installing the same provider ID replaces it. Credentials remain machine-local for reinstall, and removing an active plugin selects Codex in pending settings. No library data or plugin source files are deleted.

2026-11-19: App settings configure source-only integrations separately from LLM selection. Generic sidecar launch inherits the app environment, probes/reuses healthy external bridges, imports only declared private token files and shuts down only owned children. The exported kit includes independent source integration and bridge examples.

Plugin discoverability: Settings → App → Plugins uses a shared Install plugin action for Google Drive plugin.json and LLM provider manifests. The installed list shows capability type, version, configuration and uninstall, with a visible empty state. Kit export describes all three supported integration surfaces.

2026-11-20: Capture acknowledgement ends at durable artifact commit. `captureActions` opens the artifact independently and routes view failures to `onOpenError`; a slow renderer or PDF cannot hold Chrome's success badge. `provider-readiness.mjs` wraps only external operations, keeping capabilities/graph readiness independent. Test fixtures hold window/provider promises unresolved and verify local operations remain available.

2026-11-24: Optional source credential `capture:transcriptionToken` enables explicit audio imports through a dedicated OpenAI adapter. It uses the existing encrypted credential store and setup blank-retain/remove controls. It never enters `providerConfig` or synced library exports. Initially limited to Import & Review. The December 19 update also injects the audio adapter into audio and video transcription. Neither feature borrows chat credentials.

### 2026-11-24 — Preserve framework links during local installation
Use `scripts/install-local-app.mjs <staged Atlas.app> <installed Atlas.app>` for local replacement. It checks the destination process is closed, copies via `copyAppBundle` with `verbatimSymlinks:true`, verifies links remain relative and inside the bundle, then swaps with a backup. Node's default recursive cp rewrites relative links into absolute paths to the staging folder, causing helper startup crashes after relocation. The regression fixture moves the source folder and verifies the installed framework remains readable. External-Electron backend smoke tests alone do not verify the actual installed native helpers; also launch the installed executable with `--atlas-debug` (temporary library/profile).

2026-11-26 — Dashboard's launcher no longer opens a native window. Its same-window host sets the trusted page title `Atlas Dashboard`; `windowTitle` recognizes this while preserving graph/debug suffixes and returns to the previous surface on dismissal. Direct `/dashboard.html` remains compatible. The title helper is native startup code and requires rebuilding/restarting an installed shell; source-only UI/backend changes remain refreshable. Never replace a running installation.

2026-11-26 installation contract: `app-bundle.mjs` owns `validateBundleLinks(root)` and `copyAppBundle(source,destination)`. Source/destination may be a full bundle or its Contents directory; the destination must not exist. Framework links must be relative, resolve inside that root, and remain valid after staging is removed. The release install entry point delegates to this implementation, so local and public installs use the same checks and tests.

2026-11-26: Native titles recognize the same-window Planning surface and retain the current graph name (`Atlas — Planning — AI`). Dismissing restores the prior view/title; Planning is not a separate native window or a library-global surface.

2026-11-28: Library shortcuts run Dashboard, Planning, Artifacts, Workspace from top to bottom below utility controls. Native duplicate capture responses require an explicit warning-dialog choice before opening the saved artifact; Cancel performs no navigation.

### Settings Escape — 2026-11-29
Settings handles Escape through the existing return-to-app bridge, just like Back, without saving draft settings. First-run setup without a running graph stays open. Nested dialogs, consumed key events, IME composition and repeat presses do not trigger navigation. The listener is owned by `desktop/ui/navigation.js`; offline tests exercise dismissal from an input and these guards.

### Projects surface — 2026-12-04

The desktop launcher mounts Projects through its public host; the feature owns its iframe, styling and nested Escape behavior. Native title mapping recognizes Atlas Projects and preserves the selected graph name. The Projects connector runs in that graph's backend and is independent of the desktop's authenticated all-API origin. Library transfer support requires the updated native bundle; no new native IPC or provider credential permission is added.

Projects interaction revision (2026-12-04): desktop composition also exposes Add branch to project in the selected-node toolbar. It uses public node-selection events and the Projects host API. The host temporarily yields to the graph picker, restores the same project on commit/cancel, and restores the previous window title synchronously on close to avoid rapid close/reopen races. Progress runs in the backend and is included in busy/refresh protection. These UI/backend changes load through the approved source Refresh path; no new shell IPC is required.

2026-12-05: approved plugins may expose Projects agent launchers. Settings enables them independently of the selected LLM; backend composition loads approved declarations and supplies them to agent-sessions. Changed/unavailable launchers are omitted without breaking graph startup, and their saved project connections never fall back to another client. Native installer validation and its shell signature include the additive manifest validator.

2026-12-06 — UI/backend consistency: public application HTML, JS and CSS are captured by `lib/asset-snapshot.mjs` when the backend starts. Ordinary renderer reloads cannot load a new button against older routes. Explicit Refresh (when idle) restarts the backend and loads both together. This fixes the supplemental-delete “Not found” deployment mismatch without touching the active user window. The copied-source desktop refresh fixture verifies old/new revision boundaries and real supplement deletion; native shell code is unchanged.

2026-12-07 — Source diagnostics: backend plugin-load failures and bridge-readiness failures carry internal marker codes to the capture error boundary. The native adapter forwards the resulting safe message to Chrome unchanged. Source-refresh loads this backend change; browser/native protocol versions and shell/preload are unchanged. The fixture pipeline in `modules/artifacts/capture-failures.test.mjs` covers source errors through native transport, without launching the normal app or using a private document.

### Appearance and Settings — 2026-12-09

Settings now uses a compact left navigation, scrolling form and fixed save/cancel footer, following Codeviz 0.9.2. Its existing setup, credentials, provider selection, save/cancel and Escape contracts remain unchanged. First-run setup still shows every required section.

`DesktopSettings.updateAppearance(system|light|dark)` is a serialized atomic device-only preference update. Native `getAppearance` / `setAppearance` / `onAppearance` IPC is available only to trusted app windows, persists `settings.json.appearance`, sets Electron nativeTheme and broadcasts to windows. General provider saves retain the latest appearance rather than overwriting it with an old form snapshot. Credentials and graph data are untouched. The shell's initial/background color follows native appearance. This main/preload update requires a staged local rebuild and restart.

Local app intake (2026-12-10): main composes the Inbox loopback gateway and library catalog with `runtimeFor(graphId)`. It starts a backend on demand without opening/navigating a graph window. Private discovery lives in Application Support/Atlas (debug uses its disposable profile); only main holds backend session credentials. Trusted settings IPC exposes intakeStatus/configureIntake/rotateIntakeToken, never the token. Integrations controls are device-local. Intake jobs participate in busy/quit coordination, and shutdown removes this process's discovery file while retaining the token. Gateway startup errors do not block Atlas. `scripts/desktop-intake-smoke.mjs` exercises the actual native path with synthetic data and disabled models. Main/preload changes require a staged build and closed-app installation.

### Busy quit/restart choices — 2026-12-10

The warning offers Keep running, Quit/Restart when finished, and Stop work and quit/restart. Capture/startup/library-transfer activity suppresses the interruption choice; waits coalesce with repeated quit requests. Stop forwards cancellation through the backend's application-lifetime model wrappers, preserves existing per-feature persistence/recovery, and allows ten seconds for backend cleanup before terminating an unresponsive utility process. Completed writes/messages remain saved; unfinished work is not promised to finish or resume automatically. Provider adapters receive AbortSignal; noncooperative plugin results are ignored after cancellation. Native external project-agent sessions are not terminated by this action. Restart restores graph routes using the existing session record. Tests cover choices, critical-work guards, cancellation, late plugin results and restart ordering.

2026-12-10 — Codeviz integration is installation-wide, defaults on for existing installations, and saves through the existing Settings form. The shared HTTP adapter lib/integration-settings.mjs exposes only the boolean via GET /api/integrations, guards launch/intake routes, and supplies the agent permission check. No secrets or library data are returned. Saving settings uses the existing idle/restart workflow.


### Calibre preference — 2026-12-14

Settings → Integrations includes a separate, installation-wide Calibre checkbox. It defaults on and persists as `calibreEnabled` through the existing validated provider settings save. `GET /api/integrations` projects the two independent booleans to the renderer. Disabling Calibre blocks browsing, linking and opening in Calibre. Saved books, annotations and EPUB reading remain available. Verify with `integrations.test.mjs` and the isolated desktop intake and Calibre smoke tests.

### X thread capture preference — 2026-12-15

Settings → Integrations → X posts saves the installation-wide boolean `autoFetchXThreads`. The provider settings validator preserves it on unrelated changes and defaults to false to avoid unexpected X API usage. The token stays in LLM provider → Source credentials. The backend reads the preference via the local integration settings adapter. The checkbox never launches a lookup or rescans existing artifacts. Verify with `node --test modules/desktop/integrations.test.mjs modules/artifacts/x-api.test.mjs` and the isolated `scripts/desktop-ui-smoke.mjs` fixture.

1.1.4 adds subscription choices with no credential fields. Desktop main queries the CLIs for account readiness and models (stable aliases for Claude Code). Existing model profiles and economy overrides remain per provider.

The trusted renderer can query onBattery() and subscribe to onPowerChanged(callback) through preload. Electron powerMonitor supplies the power state. Display optimizations do not suspend backend jobs.

The native capture bridge advertises bodyReader and forwards readerOnly on automatic URL imports so authenticated pages can use configured readers before browser printing.

Settings → App → Install plugin registers approved custom agent adapters independently of the chat provider. The desktop backend passes each adapter its own settings and credentials. Debug mode skips external agents. Existing local launcher records remain readable.

Settings → Integrations → Web articles persists `autoRecover`. It defaults on and controls only automatic structural recovery. Manual repair asks separately before sending headings and counts to the configured generation provider.

Chrome intake keeps the current window in place when the target graph has an open text editor or active Journal textarea. The native host still acknowledges the saved item. A system notification can announce it without navigation. The isolated desktop capture probe exercises an import while typing and draft recovery on reload.

Settings → Maintenance is available after setup. The settings-only IPC handler addresses the owning window’s graph with its backend token. The tab shows the saved provider, count, batch progress and stop action. Only the active tab polls a running job. Unsaved provider changes have no effect.

The Artifact short summaries panel keeps scope and refresh available during the initial count. A six-second UI deadline and request sequence guard allow retry and discard stale responses. The native bridge limits backend requests to eight seconds and uses the running graph's provider. A timeout does not cancel an accepted job. Check status before retrying. Verify with maintenance.test.mjs and scripts/desktop-ui-smoke.mjs.

### 2026-12-27 · Project memory search

The LLM provider tab saves `memoryEmbedding` in device settings. Supported values are `local` (default), `keywords` and `openai`. Only the last requires `capture:embeddingToken` in the encrypted credential store. The separate field follows blank-retain and explicit removal conventions. Removal selects local mode. The backend passes the choice to the composition root and debug profiles force keywords. The memory model and session provider are unchanged. Test with `node --test modules/desktop/providers.test.mjs` and the isolated presentation smoke.

## 2026-12-28 · Multi-graph desktop controls

SessionPool exposes has and activity for graph discovery and active IDs in the selected library. The activity call never starts a session. `capture-destination.mjs` asks for a writable graph before a v2 Chrome capture. Cancel aborts the handshake. `plain-text.mjs` reads the focused frame selection for Copy as Plain Text and skips passwords and empty selections. See capture-destination.test.mjs and session-pool.test.mjs.

## Graph recovery

recovery.mjs owns independent wake checks and limits graph startup retries to one additional attempt for a busy resource, EAGAIN or a writer lease. Timeouts, unknown errors and repeated crashes suspend automatic opening until an explicit open or relaunch. SessionPool coalesces starts, tracks ready processes separately and removes exited sessions by identity. runtime-health.mjs writes an atomic, installation-local runtime-health.json containing the current PID and per-library graph IDs, backend state, clock state, startup phase durations, a sanitized failure code and timestamps. A late message from an old writer cannot update its replacement. The read-only runningGraph check requires a matching PID, graph key, recent report and writable clock. See recovery.test.mjs and session-pool.test.mjs.
