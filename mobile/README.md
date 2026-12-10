# Atlas Reader for iPhone and iPad

A separate, read-only native iOS 17+ app. The desktop remains the only writer. No Node backend, local port, provider, credential, agent, discussion composer, lock file or heartbeat runs on mobile. Saved discussions are readable without running a provider.

## Current documentation checkpoint (2026-12-09)

The project currently declares marketing version 0.1.5; this is not verification of the latest uploaded TestFlight build. The dated build/setup notes below are historical. Current scope is read-only, including Planning; desktop Projects is not exposed. See [the feature guide](../docs/FEATURES.md), [compatibility boundaries](../docs/COMPATIBILITY.md) and [current audit gaps](../docs/REVIEW-2026-12-09.md) when preparing public material. Mobile mutation/assistant options remain deferred. See the current audit for rerun results; physical-device acceptance remains separate.

## Current experience

- iPhone: Workspace / Topics / Artifacts / Planning bottom tabs; expandable topic tree with independent expand and open controls.
- iPad: Topics opens in Tiles, reusing the desktop pure tile allocation/rendering modules. Pan, pinch, fit and zoom; tap opens a topic alongside the map on regular-width screens and in a sheet at compact widths. Tree/search is available too.
- Topics: direct/descendant artifacts with deduplication, journals, latest approved Understanding (never pending proposals).
- Artifacts: searchable title/summary, unread/starred filters, saved flags as indicators, source selector for PDFs/images/text/supplements. PDFKit supports crisp zoom, scrolling and text selection. No annotation writes.
- Understanding/journals: Markdown, sanitized HTML/SVG figures in sandboxed frames. Figures use fixed viewport-height frames in this prototype; advanced desktop visualization types are not yet portable.
- Workspace: latest 100 saved/kept artifacts and 20 journals. This does not expose Inbox processing; saved topic discussions open from topic details.
- Settings: choose Data folder, graph picker, manual refresh, last local snapshot time and warnings. This timestamp is not a claim that iCloud has finished synchronizing.

## Ownership and boundaries

`Core/` is an independently testable Swift package. `LibraryReading` exposes only `read(path)`. `FolderReader` enforces paths inside the selected folder, resolves symlinks, coordinates iOS reads, and requests materialization of unavailable iCloud files. `LibraryDecoder` validates the manifest, decodes graph/artifact/Understanding stores and builds projections. It never creates missing stores, migrations, leases or metadata.

`App/ReaderModel.swift` owns security-scoped folder access, a machine-local bookmark, selected graph, metadata snapshot cache and opened-file cache in the app's private Application Support directory. Folder access comes through the system Files picker, not a hardcoded iCloud path. Reconnect reads the same desktop Data/atlas.json. Shared library JSON and blobs are never written. Cache files are isolated by library + graph + file IDs. Cache is currently unbounded; cache management is a follow-up before wide distribution.

A complete cached graph is retained when a new read is incomplete. First-time partial reads show warnings and available sections. Unopened cloud files require connectivity; opened files remain cached. Refresh is explicit so an incoming sync cannot replace the user's reading surface mid-read. No atomic multi-file cloud snapshot guarantee is made; corrupt/incomplete metadata must never be reseeded or written back.

`Web/tiles.js` imports pure existing map code through an esbuild bundle. The only native message is a topic ID selection. No desktop app entry point, API calls, layout persistence or editing handlers are bundled. `Web/reader.js` owns the read-only Markdown renderer; external resources are blocked, raw HTML is sanitized and generated figures have an empty sandbox with a restrictive CSP. Explicit http(s) link taps open the system browser.

App/UI capability is selected by device class (Tiles default on iPad) and available width (side detail vs sheet). Same data schema; no duplicated mobile library.

## Build and run

Requirements: Xcode with iOS 17+ SDK; Node dependencies already installed at the repo root. Build web assets first:

```
node mobile/build-web.mjs
node mobile/build.mjs
```

Open `mobile/AtlasReader.xcodeproj`, select AtlasReader and an iPhone/iPad simulator. For physical devices, select your signing team and a unique bundle ID in Xcode, then run on your connected device. Automatic signing is configured for the owner’s team; distribution still requires completing Xcode Cloud and App Store Connect setup. No public release is created.

Choose **Open library**, then the existing **Data** folder under iCloud Drive/Agents/Atlas. Keep all content changes in desktop Atlas.

## Isolated verification

```
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer swift test --package-path mobile/Core
node mobile/make-fixture.mjs
ATLAS_MOBILE_FIXTURE=1 node mobile/build.mjs
```

`--atlas-fixture` (Debug only) opens the generated bundled synthetic library; it never reads personal data. `Web/Fixture`, bundled JavaScript and build/cache outputs are ignored. Fixture generation is explicit, not run for normal builds. Native simulator boot/install checks should use the approved GUI tool path, not sandboxed simulator startup.

Core tests cover graph manifests, unsupported schema, path traversal/symlink escape, missing metadata, archived branches, descendant deduplication, pending/trashed/journal filtering, approved Understanding and cached snapshot Codable round trips. Desktop tests remain independent.

## Remaining validation / scope

Validation on 2026-11-25: unsigned iOS simulator build passed, four Swift core tests passed, and three repository architecture checks passed. Native screen validation is blocked by this Mac’s simulator startup failure (`launchd_sim` could not bind its session); no simulator or device UI pass is claimed.

Real iCloud download timing, cross-device refresh, Files bookmark recovery and physical-device installation need device testing. No sharing extension, bulk ingestion, editing, read/star mutation, journal edit, Understanding proposal/approval, discussion editing, Study or Dashboard. Saved last graph and filter preference are device-local; PDF page/zoom, tree expansion and list scroll restoration across app termination are not implemented yet. HTML originals currently show inert source text; prefer the saved PDF. Search is title/summary only, not all file bodies. These limits must not be presented as completed desktop parity.

## Decisions

2026-11-25: Read-only first avoids distributed writer coordination and mobile provider compatibility. iPad retains Tiles by default; iPhone uses a tree and bottom navigation. Keep native read/cache adapters independent from desktop persistence. Reuse the pure tile renderer instead of introducing a second layout algorithm that could drift or rewrite the user's map.

### Simulator diagnostic follow-up

2026-11-25: Xcode first-launch checks pass, the iOS 17.5 runtime is listed as Ready, and its signature verification passes. Restarting CoreSimulatorService and SimLaunchHost, then creating a new isolated iPhone 15 simulator, still fails before app installation. Host launchd reports a missing `com.apple.xpc.sim.launchd.rendezvous` service, followed by `launchd_sim` session binding failure. Existing simulators were not erased. A Mac restart is the next troubleshooting step; the underlying cause is not yet established.

## Xcode Cloud and private TestFlight

The shared `AtlasReader` scheme archives Release for iPhone and iPad. Bundle ID is `com.ethanyanjiali.atlas.tgq63w454u.reader`; the configured Apple Developer Program team is `TGQ63W454U`. Register the bundle ID under this team before the first archive. Version 0.1.0 is an initial read-only beta. Xcode Cloud manages signing and increments build numbers; do not store certificates, private keys, or Apple account sessions in this repository.

`ci_scripts/ci_post_clone.sh` installs locked Node dependencies with lifecycle scripts disabled (no desktop/Electron download), builds only the five runtime web assets, including shared theme tokens, validates the release resource allowlist and runs the Swift core tests. The selected cloud environment must provide Xcode 26 or newer, even though the deployment target remains iOS 17. Build source is private; no user library, fixture, credentials or cache is included in the released app.

One-time account setup in Xcode: select the paid team in Signing & Capabilities, then Integrate → Create Workflow. Connect the existing private GitHub repository, choose this project and shared scheme, and create the App Store Connect product if prompted. Configure:

- Workflow: Atlas.
- Branch: `mobile/testflight`; Manual Start only. Disable push, pull-request and scheduled start conditions.
- Environment: a current supported Xcode release (26+).
- Action: Archive for iOS, Release; App Store deployment preparation (also used for TestFlight).
- Post-action: TestFlight internal testing for the owner's internal testing group.
- Start a build manually for this authorized beta. Future releases remain explicit requests.

Account connection, developer agreements (if required), repository access approval, signing team selection and internal tester membership are account-side steps, not implied by checking in this setup. **No successful cloud build or TestFlight upload is claimed until App Store Connect confirms it.**

2026-11-25: Added the shared archive scheme, cloud preparation script, Atlas app icon, local-preferences privacy manifest, and strict runtime resource allowlist. Generated test libraries cannot enter normal cloud archives. Local unsigned device Release build passed on Xcode 15.4; that SDK is too old for current TestFlight uploads and the cloud archive remains required.

2026-11-25: Set the built product name to **Frontier Atlas** after App Store Connect rejected the already-used AtlasReader name. The shared scheme/target remain AtlasReader, the Home Screen display name remains Atlas, and the bundle identifier is unchanged. App Store Connect name availability must still be confirmed during registration.

### 0.1.1 — First device feedback

Artifact filters now share a toolbar menu; source files and Summary use directly tappable horizontal tabs. Topic search stays visible in the navigation drawer. A parent row expands/collapses across its label, with a separate 44-point open-details action; leaves open directly. Topic details align to the top without a duplicated title. Dates are formatted for the device locale, preserving date-only/month/year precision rather than exposing raw ISO timestamps.

Graph selection resets every tab’s navigation identity. Request tickets reject late graph completions; same-graph refresh preserves navigation. A graph without a loaded snapshot shows an explicit loading/retry surface with a graph switcher instead of stale node details.

Cloud placeholder reads request download and retry asynchronously for up to roughly 15 seconds. Required graph metadata remains in loading state during download; cached complete snapshots remain the offline fallback. File selection tasks cancel when changed or dismissed. Local files still use coordinated reads on the repository actor, not the UI thread. Download retries are bounded and only apply to the explicit downloading state; missing/corrupt files remain errors. No shared library writes are introduced. Real device iCloud latency and visual behavior require TestFlight verification.

Regression coverage includes localized date/precision formatting, transient download retries and bounded/permanent failures, and graph request ownership/navigation reset. The initial Xcode Cloud archive succeeded and the user installed the first TestFlight build; local simulator UI validation remains unavailable.

### Device follow-up — saved conversations and figures

Topic details now distinguish labeled Artifacts, Journals, Understanding and Discussions pills. Discussions are loaded on demand through a read-only adapter over the graph’s Discussions/discussions.json; node ID/UUID ownership is checked, deleted threads and tool payloads are excluded, and downloaded thread stores have a graph/library-scoped offline cache. No AI sends or store writes are available. Missing/cloud-unavailable stores show a retry state rather than an empty list. Cached conversations can be older than the current desktop copy.

Mobile now decodes the persisted atlas-diagram HTML figure contract before rendering in an empty-sandbox iframe with sanitization and no script/network access. Unsupported figures show an explicit desktop fallback. This fixes JSON shown as code without modifying saved Understanding. Reader prose follows dark mode. Source/content/main navigation pills use a solid green selected state with white labels. Tree parents keep full-width expansion labels, a single separate open arrow, and bounded indentation; the redundant NavigationLink chevron is removed.

Verification: Swift tests cover thread ownership, UUIDs, archived exclusion and user/assistant-only presentation. JS tests cover saved HTML figure decoding and size bounds. Device visual checks still require TestFlight.

### 0.1.3 — Navigation and reader corrections

Restored the original native bottom TabView and removed the custom bottom overlay: hiding the native bar at the container level did not suppress it on the tested iOS release, producing duplicate bars. Content pills retain their stronger selection styling. Tree expansion now rotates a fixed-width chevron so the label cannot shift with the glyph’s width; the separate node-open action uses a circled right arrow with a 44-point touch target. Empty Journals use the same centered ContentUnavailableView presentation as empty Understanding.

The reader recognizes atlas-html, SVG/XML/unlabeled markup fences as well as atlas-diagram and HTML fences. Read-only inspection confirmed that the reported NVFP4 discussion and Understanding use atlas-html, which was missing from the mobile renderer. Ordinary code and the explicitly inert html-source view remain code. Rendering still uses sanitized markup in scriptless, network-blocked frames. Added regression fixtures for unlabelled SVG, XML SVG, style-prefixed HTML and ordinary-code preservation. Native appearance and source-specific diagram results require device confirmation; compilation alone does not establish visual correctness.

### Regression gates

`.github/workflows/mobile.yml` runs the Swift core suite and mobile JS checks on mobile changes. Its isolated, network-blocked Electron renderer test executes the actual bundled reader through Markdown parsing, sanitization and frame creation: atlas-html SVG/HTML, atlas-diagram JSON, older fence variants, inert code, and unsafe markup. It uses only synthetic inputs and a temporary profile. Xcode Cloud's post-clone script runs the core, release and UI composition checks with `set -eu`, so failures stop the archive.

`ui-contract.test.mjs` guards one native bottom tab bar with no custom overlay, fixed rotating disclosure geometry, the 44-point topic-open target, and matching native empty-state components. These are structural regression guards, not pixel tests; they cannot prove layout correctness across iOS releases. Device visual verification remains required. Test-only changes do not bump the app version. A push may still start Xcode Cloud through the configured branch-change condition.

Local verification: seven JS tests, nine Swift tests, and nine bundled-renderer integration cases pass. GitHub's workflow must report success separately; repository branch-protection requirements are not configured by this file.

## Read-only Planning — 2026-11-26

Planning is the fourth native tab on both iPhone and iPad. It shows pinned priorities, searchable/collapsible A–D task sections, linked-priority badges, colored freshness bars, creation/update timestamps and context timelines. iPad regular width uses a list/detail split; iPhone and compact width push details. Archived offers a flat searchable list with type/outcome filters, rendered in batches of 30. Topic/artifact pills navigate only within the current graph; external URL pills accept http(s).

`Core/Sources/AtlasReaderCore/Planning.swift` owns schema validation and projections over `Graphs/<graph>/Planning/planning.json`. `ReaderRepository.planning` retries cloud materialization, validates before caching, and falls back to a graph/library-scoped saved copy on unavailable or malformed files. It never creates or repairs shared stores. A failed first read shows unavailable/retry, not an invented empty list. Request tokens and graph/library checks reject stale loads; graph changes reset navigation. Explicit refresh updates the view.

Only item/timeline fields are cached; provider settings and planning chat are excluded. There is no composer, task creation, editing, closure, reordering, merge queue or write endpoint on mobile. Future assistant-driven task creation remains a requirement documented in [mobile writing options](../docs/MOBILE-PLANNING-WRITES.md).

Verification: 13 Swift core tests passed and the unsigned iphoneos target compiled with Xcode. Planning tests cover reference derivation, pinned priorities during task search, archived/deleted exclusion, invalid schemas/IDs, sanitized cache round trips and recency boundaries. Native iPhone/iPad visual validation is still outstanding: this host's simulator services failed before the simulator build could complete. A device compile is not a UI verification or TestFlight upload.

### Mobile Planning scrolling revision — 2026-11-27
The read-only overview now uses one native grouped List: priorities first, followed by nonempty task sections. This supersedes the pinned, height-limited priority shelf. Search is in the native navigation drawer and still filters only tasks; matching tasks appear even when their group was collapsed. Empty categories and the collapse-all control are omitted. Priorities and tasks scroll and pull to refresh together, using only the system refresh indicator. Initial loading retains its own full-page state; the duplicate corner spinner is removed. iPad keeps the list/detail split. Structural regression tests guard the single overview scroll container; device appearance still requires verification.

### Mobile patch version policy — 2026-11-27
User-facing mobile fixes increment the patch version, including minor UI changes. Test-only changes do not require an app version bump. Version 0.1.5 contains the unified Planning list and refresh fixes; Xcode Cloud assigns its build number.

### Shared appearance — 2026-12-09

The native accent/canvas adapt to system light/dark appearance. `build-web.mjs` copies the shared presentation tokens as a fifth runtime asset (`theme.css`) for Tiles and the reader; source images/PDFs retain their colors. No desktop preference, new tab or write capability is introduced. The simulator target compiled successfully and asset/UI contracts passed; physical-device visual acceptance is still outstanding. No TestFlight upload or version bump was made.
