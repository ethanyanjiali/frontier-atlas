# Atlas desktop downloads

Atlas is a personal knowledge workspace with graph and hex-tile visualizations, saved sources, research discussions, revision-based Understanding documents, a separate Study reader for long sources, reviewed photo/audio imports, graph-scoped Planning, Projects with curated context for external agents, highlighted excerpts, podcast transcript supplements, and a Dashboard that opens inside the main window.

**[Download Atlas 2.2.0 for Apple Silicon Macs](https://github.com/ethanyanjiali/frontier-atlas/releases/tag/v2.2.0)**

Desktop 2.2.0 adds verified custom agent imports, interactive CLI resume, and more selective Dream research and recovery. Read the [release notes](releases/2.2.0.md) and export a backup of your library before upgrading.

This repository contains audited application source, documentation and downloads. Earlier private development history is not included. No personal library, API keys or account sessions are included.

## Install or update

- Apple Silicon Mac (M1 or newer), macOS 13 or newer.
- Download `Atlas-2.2.0-mac-arm64.zip` from release Assets and unzip it. Install Atlas.app in Applications, or replace your existing Atlas.app at its current location after quitting it.
- Existing data stays in your chosen library folder. Settings, credentials and provider plugins stay in the installation profile. Do not delete your library or uninstall the profile when replacing the app.
- Atlas 2.2.0 is **Developer ID signed and notarized by Apple**. Keep Gatekeeper enabled. Managed computers may apply their own installation policies.
- First launch: open the Data folder containing `atlas.json`, or create a library. Choose a model provider and enter your own credentials. On another computer, configure credentials again and import a library archive from Settings → Library if needed.
- Later: use the Settings gear or Cmd+, for Library, LLM provider and App settings. File → New window opens another window; each can select a different graph.

Atlas checks public releases once on launch outside developer mode. Settings → App offers checks, release notes, progress/cancellation and **Download, install and restart**. Atlas verifies the download, stages a signed replacement, waits for active work to finish and restores your graph windows after restarting. Moving from an older unsigned preview to 2.2.0 requires one final manual app replacement; subsequent signed updates use the built-in installer. Desktop backends use dynamic ports, so a browser development server need not be stopped unless it is writing the same graph.

## Providers and integration

Built-in choices: Codex/ChatGPT sign-in, Claude Code, Antigravity, Grok Build (local CLI sign-ins for text), OpenAI, OpenRouter, Muse (Muse API), Claude and Gemini. Billing and model availability belong to the chosen provider; there is no automatic billing-provider fallback. Codex needs a separately installed, signed-in Codex CLI. Main/background model selectors use available catalogs with custom IDs as a fallback. Credentials remain OS-encrypted on this computer.

Settings → App exports an integration developer kit: provider contracts/scaffold/tests plus an independent Inbox URL producer for iCloud, Google Drive or local managed folders. Install only trusted model plugins: they execute local code and receive their configured prompts/credentials.

## Phone and Chrome sharing

Settings → Library contains the one-time iPhone Shortcut guide. It writes a URL into a fixed per-graph Inbox folder without asking for a path on every share. Desktop Atlas must be running to collect. Review pending captures in Workspace → Inbox, then Keep or Discard. Reading does not publish the artifact.

The optional [Chrome Capture 0.7.6 ZIP](https://github.com/ethanyanjiali/frontier-atlas/releases/tag/chrome-v0.7.6) is available separately. Open Atlas once and Load unpacked from the extracted atlas-chrome-capture-0.7.6 folder. The extension identity is unchanged from 0.3.0. It saves into the desktop app and wakes it when closed. No localhost browser tab is required. Permissions are unchanged from 0.7.1. Pair this extension with Atlas 2.2.0 for the latest source capture and reading fixes. Unpacked extensions require replacing the extracted folder and clicking Reload in chrome://extensions. Windows native-host integration and Chrome Web Store updates are not included.

## Storage and limits

Use a local library or a folder managed by iCloud Drive/Google Drive. Use one writing computer at a time, wait for synchronization before switching, and keep backups. Export/import transfers selected graphs and their content; it does not transfer credentials or plugins. Inbox v1 accepts URL envelopes, not arbitrary local files. Photos / audio import stages sources for extraction, glossary cleanup and review before saving an artifact. Optional audio transcription requires a separately configured, separately billed API credential. The iOS app has a separate TestFlight release process; this download updates only the Mac app.

Windows/Intel builds and simultaneous multi-device conflict resolution are not included. Runtime JavaScript is minified but Electron applications can be inspected. This packaged distribution is not an open-source license grant; third-party components retain their licenses.
