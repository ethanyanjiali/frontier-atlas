# Desktop app updates

Owns fixed public GitHub release discovery, compatible-version selection, cancellable streaming download, checksum verification and a narrow signed macOS installation adapter. No library, graph, credentials or feature-store dependencies.

## Flow and contracts

`DesktopUpdater` checks once at packaged launch, outside developer mode. Settings can check explicitly. Download, install and restart performs a fresh check, downloads the selected compatible ZIP, verifies its size and SHA-256, then rechecks cached bytes before passing them to `nativeInstaller`.

`installer.mjs` gives Electron’s built-in autoUpdater a random-token loopback feed containing only that verified ZIP. It accepts only exact GET/HEAD paths and closes the server after completion or failure. Electron/Squirrel.Mac verifies the signed replacement against the running app, stages it, and owns installation after quit and relaunch. Atlas never rewrites a running bundle, clears quarantine or implements its own replacement shell script. Timeout keeps the app running and requires a restart before another native attempt, avoiding overlapping native update operations.

The main process waits for active jobs to finish, records graph window routes, stops backends and sidecars, then calls native quitAndInstall. If busy, it leaves the verified update ready with an Install and restart button. Renderer IPC cannot provide paths, feed URLs or commands. Signed end-to-end acceptance requires actual Developer ID builds; mocked installer tests do not establish that acceptance. Existing unsigned previews need a one-time manual move to the first signed release.

## Release feed and failure boundaries

Repository: `ethanyanjiali/frontier-atlas`; source and downloads are unified here. The repository was renamed for 1.0.1; older clients enforce the previous URL and may need one manual update. Latest 30 releases, stable semantic versions only, no draft/prerelease/downgrade. Manifest schema 1 declares exact version, librarySchema 1, platform, architecture, minimumOS, name, byte size and SHA-256. Only the expected macOS arm64 asset and fixed repository/tag URLs are accepted. HTTPS redirects are restricted to GitHub delivery hosts. Checks time out after 20 seconds, downloads after 20 minutes. Partial bytes are discarded. SHA-256 checks transfer integrity; native code-signing checks publisher identity.

States: idle/checking/current/available/downloading/downloaded/installing/ready/error, with disabled projected in development or unpackaged mode. Concurrent installation clicks share one operation. No automatic download occurs merely because launch discovers an update. Failures preserve the installed application and all user data. Cached downloads are process-local and reverified; completed native staging is not trusted across launches.

## Owned files and verification

`updater.mjs`, `installer.mjs` and their offline tests; settings view in `desktop/ui/updates.js`; native composition in main/preload. Public installer ports are `prepare(file,release)` and `quitAndInstall()`. Download ports remain injected transport, enabled predicate, cache directory and state observer.

Tests cover feed compatibility/trust, checksums, truncation, cancellation, developer-mode zero I/O, coalesced install, native failure privacy, loopback route confinement, shutdown ordering and busy preservation. No actual signed app is installed by normal tests.

2026-11-19: introduced manual verified downloads for unsigned previews.
2026-12-09: added signed native installation and restart, preserving the existing feed and data boundary. See [1.0 release readiness](../../docs/RELEASE-1.0-READINESS.md).

1.0 verification: a disposable two-version fixture using the configured Developer ID passed verified download, Squirrel signature checking, replacement at the original app path and relaunch into the new version. It used a separate bundle ID/profile and never replaced the user’s running Atlas app.
