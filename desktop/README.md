# Atlas desktop app

## Run and package

`npm install`, then `npm run desktop`. `npm run desktop:pack` creates a local Mac application under `desktop-release/mac-arm64/Atlas.app`; `npm run desktop:release` additionally creates a ZIP. Windows packaging is configured but unverified. Desktop graph backends bind OS-assigned ports. Canonical graph/artifact writer leases prevent duplicate writers independently of ports; the browser development server defaults to 4173.

First launch opens setup. Open the existing **Data folder containing atlas.json**, or create a new library in a chosen parent folder. A new `Atlas Library` child is created exclusively; existing files are never overwritten. Settings are available through Atlas/File → Settings (Cmd/Ctrl+,). Model choice and credentials belong to this installation; the portable library stays unchanged. Codex mode requires a separately installed, signed-in Codex executable (and its runtime requirements). It does not import `.env.local` keys or native auth sessions. API billing is explicit, never automatic fallback.

## Modules and lifecycle

- `main.mjs`: native lifecycle, picker/trust dialogs, menus, safeStorage and backend process; rejects untrusted settings IPC frames.
- `preload.cjs`: scoped settings, appearance, power and application IPC, no general filesystem/IPC bridge.
- `backend.mjs`: utility process composition; injects credentials and provider adapters into `startAtlas`, never through argv. Browser code retains existing same-origin feature contracts.
- `ui/`: setup-only HTML/CSS/JS with local CSP.
- `modules/desktop`: testable settings/credential namespace rules.
- `modules/provider-plugins`: versioned external adapter boundary.
- `modules/library/location.mjs`: vendor-independent folder open/create boundary.

Renderer sandbox and context isolation are on; Node integration is off. Loopback requests require an unpredictable per-launch header injected by the Electron session, invisible to page JS. External HTTP links open in the system browser. Saved PDFs open in a sandboxed app window. Library files remain behind existing declared HTTP routes; no generic file access exists. Close hides the main window so in-flight work can finish; Quit checks active model/artifact jobs. Native `atlas://open` focuses the installed app; it carries no artifact payload or credential.

## Current limits

Desktop releases are available through the public downloads repository. Extension 0.3.0 now uses a separate native capture/wake bridge on macOS; older extensions retain browser-server transport. Open the updated packaged app once to register its local host, then install the new extension. Do not weaken desktop authentication to work around this. Phone sharing uses the folder Inbox; email ingestion remains deferred. A phone Shortcut runs in Apple's Shortcuts app without an Atlas iPhone app; future email or file capture can enqueue items for desktop ingestion.

Local development builds may be unsigned; OS credential prompts may repeat when those builds change. Public Atlas 1.0+ packages use Developer ID signing and Apple notarization. Settings → App downloads, verifies, installs and restarts signed updates; moving from an older unsigned preview requires one final manual replacement. No cloud conflict merge engine is included. The selected iCloud/Google Drive folder relies on its sync client. Use one writer and wait for uploads/downloads before switching computers. No iCloud account SDK or Google Drive OAuth is needed for a managed folder.

## Verification and revision reasoning

Offline settings/plugin/library/security tests run in `npm test`. Packaging excludes `.local`, env files, snapshots, tests and private library data. Actual external providers require user configuration; normal tests do not call them. Frontend, graph geometry and saved data schemas are unchanged.

2026-11-18: Added Electron shell around existing modules to preserve graph/artifact functionality. Kept folder synchronization independent of installation and model plugins independent of feature code. Chose an isolated utility process and narrow setup bridge instead of exposing Node to the renderer. Reserved the backend port before initialization to protect active stores from a competing instance.

## Provider update (0.2.0)

A Settings gear beside the graph's library actions and Cmd/Ctrl+, reopen settings at any time. The LLM provider tab offers Codex, Claude Code, Antigravity, Grok Build, OpenAI API, OpenRouter, Muse, Claude, Gemini and installed private plugins. Subscription providers use their signed-in CLI. API providers use separate credentials and model profiles. API keys for these new adapters are not configured or live-tested by the developer. Use exact model IDs supporting the requested structured output/images/research features. The optional economical model handles background work; otherwise the selected default is used. New API adapters currently expose vendor-default effort rather than guessing unsupported effort controls.

Credentials are in one dynamic section with explicit removal and custom keys. Secret values never reappear in the UI and never enter the library. Export the integration developer kit from the App tab to hand a future agent the scaffold, feature contract matrix, types and offline tests. Research+structured responses can require two requests; search services may carry separate charges.

First-run setup is one page with Library, provider and credentials together. Tabs appear only when reopening Settings after a library has been configured. The floating gear is available in the visualizer. The 0.2.0 public preview is unsigned/unnotarized; GitHub hosting does not require an Apple Developer ID. Production builds now minify runtime JavaScript and omit internal documentation/source maps while retaining the readable plugin kit.

## Debug windows and release cadence
The normal app is single-instance: a second launch focuses the existing window. One process manages normal windows, each with its own graph selection and dynamically allocated backend port. Debugging must use a separate fixture window with temporary state and an ephemeral backend port, never the user's active window/library. The UI smoke window mocks IPC and the backend smoke creates a temporary library on port 0. Release only on explicit request; every requested release also mirrors the identical ZIP/checksum/notes to iCloud Drive/Agents/Atlas/Releases/Desktop-<version>.

### Developer windows and refresh (supersedes the independent-instance limitation above)
Enable **App → Developer mode** to expose Refresh. The CLI-only debug window is a separate process with a fresh temporary profile/library and an ephemeral port; no account credentials/plugins are copied and model calls are disabled. Use `npm run desktop:debug` for source debugging without interacting with the user's window. The normal production profile remains single-instance. Never open two backend writers against the same graph. Normal windows share its existing backend.

Select a trusted local source checkout under App settings to pick up frontend/backend edits with Refresh. Without it, a packaged app reloads its bundled snapshot, not development files. Refresh restarts the backend only when idle and preserves the current URL route. The arrows animate while the request is pending. The window reloads automatically. Cmd+R reloads the page from the running backend’s existing snapshot. Electron shell/preload changes need a build/restart; approved-source Settings UI changes load when reopened. Application and running-code paths are shown separately. Settings saves the developer toggle immediately without re-encrypting credentials.

Fixed Settings reopen on Electron 45: async safeStorage decrypt returns `{result,shouldReEncrypt}`, not a string. The credential adapter now extracts `result`; encrypted credential files remain unchanged.

### Free desktop ports — supersedes port 4173 restriction
All desktop backends now bind port 0 and use the OS-assigned URL; the browser development server retains its usual port 4173. The main process uses the returned URL for authentication and navigation. A busy unrelated port no longer prevents opening Atlas. Same-data safety is now a canonical-directory writer lease in the shared backend, acquired before store initialization, rather than relying on a shared HTTP port. Different libraries/debug fixtures can run concurrently. An already-open graph still requires a single backend; multi-window sharing of one production backend is separate from isolated debugging.

## Independent graph windows — 2026-11-18

File → New window (Cmd/Ctrl+N), or App settings → Open another window, creates a normal window. The isolated debug launcher is no longer user-facing; agents use `npm run desktop:debug`.

Each window keeps its own graph and page route. The left graph dock lists the library registry, switches only that window, and creates empty graphs. The last chosen graph is saved locally for the next app launch, without changing the synced manifest default. All graph-owned stores, including artifacts, resolve through that graph UUID. The sidebar is native-only; it appears in the visualizer and is hidden in Workspace to avoid covering the queue. The existing modal artifact store can be closed to return to the sidebar.

`modules/desktop/session-pool.mjs` deduplicates concurrent same-graph startup promises. `backend-host.mjs` encapsulates the authenticated utility process, job queries and graceful stop. Backends for visited graphs remain warm until app quit, so switching windows never cancels another graph's jobs. This uses additional memory for each visited graph; idle eviction is not yet implemented. Same-graph windows share storage, but live UI synchronization is not promised: stale presentation writes retain existing optimistic revision checks.

The header injector associates each webContents with its graph runtime and only sends that runtime's token to its own origin. Native IPC validates the owning managed window/main frame. Saved PDFs inherit their owning runtime without native IPC. Settings and provider changes are installation-wide and restart all graph runtimes after the global busy check. Developer Refresh restarts only the selected graph, preserving routes in all windows displaying it; unrelated graph windows stay untouched. Library changes deliberately move all windows to the new library.

Verification: `scripts/desktop-graphs-smoke.mjs` uses the actual main/preload/backend with a disposable debug profile. It checks same-graph sharing, AI/Golf window independence, artifact isolation, cross-origin authentication, switching back, refresh and Settings, plus captures a sidebar image. Unit tests cover session-pool deduplication/failure cleanup and registry safety. No personal data or model calls are used.

2026-11-18 — Library transfer: Settings → Library lists graph export checkboxes and native export/import actions. The restricted setup bridge calls the library transfer module; renderer receives only graph metadata/results, never arbitrary filesystem methods. Import restores a new library and stages it as the chosen folder until Save and open Atlas. Export rejects active model/artifact work and detects intervening file changes. No release is implied by this local implementation.

### 2026-11-19 — In-app iPhone sharing guide
Settings → Library → Share from iPhone contains the complete one-time Shortcut instructions, destination graph selector, and its exact intake path (including an iPhone-friendly iCloud path). Guide selection does not switch the active graph or enable capture. Collection starts automatically for writable graphs when their backend opens. Hide this post-installation guide during first-run setup; library changes hide stale graph paths until the new library is saved/reopened. `desktop/ui/phone-sharing.js` owns this read-only rendering; offline tests cover UUID paths, graph selection and non-iCloud libraries. Settings assets load from the approved source checkout in developer mode; otherwise they use the installed bundle.

### 2026-11-19 — Necessary local builds authorized
The user identified low battery as the earlier slowdown and now authorizes builds whenever required. Routine source-refresh changes still need no build. Use `ATLAS_DESKTOP_OUTPUT` to build into a separate ignored directory (for example desktop-builds/<revision>) instead of replacing a running bundle. The packaged runtime smoke accepts the same output override. Publication/version bumps/iCloud release copies still require an explicit release request.

2026-11-19: Settings and Inbox now share the pure inboxFolderName function. The Settings renderer is an ES module, uses the readable graph-name/short-ID path, and leaves legacy Shortcut compatibility to the backend collector. No native shell changes are required when approved source UI/backend loading is enabled.

App updates: Settings → App hosts the isolated desktop-updates service. Packaged non-dev startup checks public releases once and notifies without blocking. Atlas 1.0 stages verified signed updates through the native installer, preserves active work before quitting and restores graph windows after restart. Update installation never rewrites library data. Older unsigned previews require manual replacement. Developer mode uses local Refresh instead.

### 2026-11-20 — Graph rename consistency
Graph catalog responses refresh names of open windows belonging to the same library, including cached runtime names. Catalog name reconciliation fixes existing stale labels on startup/focus without changing graph identifiers or paths.

### Provider readiness isolation — 2026-11-20
Graph backend startup and existing-session lookup no longer probe or start provider bridges. Backend provider adapters request readiness from the native host only for models, availability, generation or source fetch. Exact-host source matching stays synchronous. The host validates the enabled plugin and approved digest, manages the sidecar, then returns scoped refreshed credentials (including first-run token import) over private utility-process IPC. Readiness failure affects that provider operation, not local graph loading. Capture capabilities/uploads do not wait for unrelated LLM bridges. Plugin factories should construct adapters without making network/model calls.

Verification: `modules/desktop/provider-readiness.test.mjs` covers blocked readiness, credential refresh, selected-model preservation and source matching after readiness failure. Artifact store regression holds model discovery/generation unresolved while opening storage and saving/reopening a URL.

### 2026-11-22 — Dashboard window (historical)

Superseded on November 26: the main Dashboard action now opens a same-window host, with nested Escape handling. The standalone route remains supported for compatibility.
The visualizer's Dashboard action opens `/dashboard.html` as another managed window associated with the same graph runtime, like Study. It retains developer Refresh, authentication and route restoration. The module owns tile layout, discussions and generated visuals, and contributes to busy/quit checks. Dashboards start empty and make model calls only when a tile message is sent. Changes to native window routes require a local build.

Window titles identify Main, Dashboard, or Study, followed by the graph name; Study also includes its reading title. Native title handling preserves that distinction across page loads and graph renames instead of overriding every surface with the graph name alone. `modules/desktop/window-title.mjs` owns the formatting, with fixture-only unit coverage.

2026-11-22 — The Dock icon uses connected hexagonal tiles in Atlas's green palette, replacing the temporary letter A. The SVG in desktop/assets is the editable source; its 1024px PNG is the packaged macOS icon.

2026-11-23 — Opening Study for an already-open artifact focuses/restores that window without reloading its reader or drafts. Matching uses the graph runtime key plus artifact ID, including windows still loading; separate graphs/artifacts remain independent. The desktop-owned study-windows helper is fixture-tested for loading, minimized, closed and cross-graph cases. This is a native-shell change requiring a rebuilt app.

2026-12-10: Busy quit and restart now offer waiting or interrupting unfinished background work. Main guards captures/transfers; backend receives a cancellation signal and a ten-second cleanup deadline only for explicit interruption. This is a native shell change requiring a staged application rebuild, not just source Refresh. The application-lifetime provider wrapper lives in `lib/job-cancellation.mjs`; it owns no feature data and preserves provider/authentication selection.

2026-12-10 Settings layout correction: every tab panel, including Integrations, belongs inside `.settings-content`; the nonshrinking footer is its sibling in the form. Distinct Library/provider/App/Integrations icons identify navigation. Settings verification must inspect each visible panel’s position, scroll bounds and footer separation in light/dark and compact windows, not only button presence or color. Source-mode Settings picks up this HTML/CSS change when reopened.

2026-12-10 — Settings save restarts idle graph backends with ordinary graceful close. The interrupt flag belongs only to the explicit Stop work quit/restart flow; Settings must never reference that flow’s local variable. An isolated regression executes restartAll with fake windows/backends and checks route preservation, library switching and startup-state cleanup.

Settings → Maintenance can generate missing short summaries for project sources or the current graph. Check the saved provider and count before starting. Stopping finishes the active batch. Completed work persists across restarts.

In Settings → Maintenance, choose the scope and press **Generate artifact short summaries**. If graph loading delays the count, use Refresh count. The count can be retried independently of the current batch. Startup reads the graph registry and defers sibling label reconciliation to the graph list.

2026-12-27 · **Settings → LLM provider → Project memory search** controls discovery during memory builds independently of the review model. Local mode uses installed macOS sentence models when available. Keyword-only mode disables embeddings. The optional OpenAI setting sends source and memory excerpts across manual and automatic builds for separate API charges. The key is device-local. Debug profiles disable embedding requests. See [provider boundaries](../modules/embeddings/README.md). Changes to the native setup and backend require the updated desktop runtime.

The Edit menu binds Paste and Match Style to Cmd/Ctrl+Shift+V. The bundled Integration Kit includes the API v1 memory contracts and optional isolated consultation example.

## 2026-12-28 · Graph-aware work

Main checks missing sessions every five minutes. A graph with only calendar schedules stays closed until a slot is due or within ten minutes. Readiness-only schedules still start their graph on launch. The sidebar receives active IDs through graphActivity without retrieving other graphs' task details. Settings offers one confirmation for switching recurring Dreams to a different provider. Chrome capture prompts for the graph before returning a destination ID. The Edit menu supplies Copy as Plain Text and Paste and Match Style in focused editors.

Settings → Library mounts ui/graph-move.js. The settings-only moveGraphItems bridge previews project or content transfers, asks for native confirmation and closes affected graph sessions before applying. Test with scripts/desktop-graphs-smoke.mjs and scripts/desktop-capture-smoke.mjs in disposable profiles.

### Graph shutdown during a settings change

Chromium can open a spare connection without sending a request. During shutdown, the graph server stops listening, closes connections still waiting for their first request and drains requests already in progress before releasing its writer lease. Settings reports when the configuration is saved, when scheduled Dreams are being updated and when the graph windows reopen. The progress channel sends only a stage name.

## Recovering graph services

main.mjs starts scheduled graph discovery, local intake, browser capture, updates and window restoration independently. backend-host.mjs reports process exits and allows up to two minutes for startup. backend.mjs forwards Dream clock health over private IPC. An initial loading page can reconnect automatically. Replacing an editor after a disconnect requires confirmation. See [the incident review](../docs/DREAM-RECOVERY.md).
