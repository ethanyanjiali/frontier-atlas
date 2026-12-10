# Desktop application updates — design and implementation

Status: unsigned interim check/download flow implemented locally, not published. See modules/desktop-updates/README.md for current scope. Automatic installation and signed updater integration below remain future work. The current app is unsigned. This module updates software; library import/export remains a separate feature.

## User flow
- Packaged production app: after opening the library, check the public `ethanyanjiali/frontier-atlas-downloads` GitHub Releases feed once per process launch. Do not block startup or open a modal for ordinary checks. Developer mode disables network update checks/downloads and continues using local source Refresh.
- Settings → App → Updates shows installed version, newest compatible release, release notes and Check for updates. Multiple windows share one updater instance/check. Failures leave the current app usable; no repeated prompts.
- Update available: show a small notice with View update. User initiates download, sees progress, then chooses Install and restart or Later. Never interrupt active discussions, artifact captures, imports or Inbox processing. Check busy state again at install time.
- Restore graph windows/routes after successful restart, using the existing validated restart-session mechanism. The Dock/desktop shortcut keeps opening the same installed application path.

## Ownership and safety
A dedicated modules/desktop-updates package owns release discovery, compatibility/version selection, download validation, state machine and updater adapter. Main process owns orchestration/permissions and native installation; renderer gets status and narrow commands only. The updater cannot call graph/artifact mutation APIs or overwrite library paths. Provider plugins, encrypted credentials, developer preferences and source selections remain in the installation profile; library and Inbox files remain in their configured managed folder. Do not bundle or upload any user data.

Versioning: semantic release versions, stable channel by default, ignore drafts/prereleases and equal/older versions. Select exact platform/architecture; never guess an asset. Each release includes version, platform, architecture, minimum OS, library schema compatibility, asset digest and release notes. GitHub downloads require no personal access token because the binary-only release repository is public; the source repository remains private.

Download to an installation-local temporary cache, validate size/digest and platform identity, then hand to a replaceable installer. HTTPS and SHA256 detect transport/corruption; they do not replace publisher signing. Never update a running bundle. Retain a rollback app until first successful startup. An interrupted or failed download/verification leaves the existing app untouched. Installer rollback must not roll back user data.

Data migrations are explicit application-startup work, not installer work: take a verified backup before schema upgrades, record compatibility/minimum-reader version, and refuse an incompatible downgrade instead of reseeding data. Do not assume an old app can read a library already migrated by a newer app. App updates and downloading a newer graph archive are separate operations.

## Installer options
Recommended production path: signed macOS app + electron-updater (GitHub provider), signed Windows installer when that platform is supported. Electron/electron-builder document that macOS automatic updates require signing. Set autoDownload false; keep download/install under user control. Publish required platform updater metadata/assets along with the ZIP/installer, and mirror identical release artifacts to iCloud under the existing release policy.

Unsigned interim path: automatic release detection + verified download + reveal installer/release, with explicit replace-app instructions. This still preserves the external library/profile, but is not a silent one-click auto-install. Do not label it automatic installation or bypass Gatekeeper. A custom unsigned self-replacement helper would add separate trust, permission, shutdown and recovery work; it is not the recommended initial path.

## Offline regression tests
Inject feed, transport, clock, cache, installer and job status. Cover dev-mode zero-network behavior; one check per launch across windows; semver/platform selection; drafts/prereleases; incompatible releases; malformed/untrusted URLs; checksum/size mismatch; interrupted downloads; busy/cancel/retry; install failure rollback; restoring valid routes. Use a fixture library/profile and assert byte-identical graph, artifact, conversation, Inbox, credentials and plugin files across an app-only update. Test schema migration backups separately. Native integration tests must use an isolated app/profile and never the user's running window.

References: https://www.electronjs.org/docs/latest/api/auto-updater and https://www.electron.build/auto-update.html (current docs also available under /docs/features/auto-update/).
