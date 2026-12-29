# Frontier Atlas

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)

A local-first AI knowledge workspace with graphs, saved sources, discussions and project memory.

[Download Desktop 2.2.0 for Apple Silicon](https://github.com/ethanyanjiali/frontier-atlas/releases/tag/v2.2.0) · [What’s new](docs/releases/2.2.0.md)

## Documentation

Start with the [documentation map](docs/README.md), [current feature guide](docs/FEATURES.md), and [provider/platform compatibility](docs/COMPATIBILITY.md). The [demo and article outline](docs/PUBLISHING-GUIDE.md) organizes features into reproducible user journeys. Read the [memory retrospective](docs/MEMORY-RETROSPECTIVE.md) and [2.0 readiness review](docs/RELEASE-2.0-READINESS.md) for design decisions, verified coverage and open release checks.

## Desktop app

Download the macOS Apple Silicon build from [public downloads](https://github.com/ethanyanjiali/frontier-atlas/releases). The public repository contains audited source and releases; earlier private development history is not included. Open or create a folder library on first launch. Later use Settings → Library, LLM provider, App or Integrations. Credentials stay OS-encrypted in the installation profile. See the [desktop downloads guide](docs/DESKTOP-DOWNLOADS.md) for signed release details. Settings → App provides download, install and restart for subsequent signed updates; older unsigned previews need one final manual replacement. See [release verification](docs/RELEASE-1.0-READINESS.md). See [desktop guide](desktop/README.md).

## Run locally

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:4173. Requires Node.js 24+. Browser modules are buildless; `npm ci` generates local Markdown/Mermaid vendor bundles. Restart the development server after source edits, or use desktop **Refresh Atlas**: each running backend serves a matching snapshot of its frontend, including lazy imports. `npm test` runs offline fixture tests; it never uses credentials or edits personal data.

## Current experience

- **Tiles:** shared hex grid, compact multi-cell parent capitals, hierarchy shades, roads that animate briefly on interaction, selection highlighting and whole-sibling semantic zoom. **Graph:** original free-form coordinates and curved links. Their layouts/cameras are separate from underlying graph data.
- Node details share the desktop window with the map; mobile details use a bottom sheet. Dragging reparents a branch; Tiles Undo and Re-layout affect the presentation only.
- Node timelines show linked artifacts by event date, newest first, with separate undated entries. Dates retain source precision; timestamp display uses UTC calendar dates.
- Add an artifact through compact URL/file intake. URLs require confirmation; files upload directly. Originals remain local and summaries, titles, event dates and topic suggestions (prefer specific children, allow relevant parent and author matches) are generated separately. Suggested topics use Parent › Topic labels, toggles, explicit Apply and Suggest more.
- Artifact details provide recoverable Trash/Restore, Read and Star icons, PDF/new-tab and download actions, and linked-topic navigation. Timeline cards have no Read/Star controls. Metadata changes can be requested through artifact chat.
- Discuss resumes the last thread for a node or artifact; Manage threads supports side conversations and forks. Local chat uses a separate web-enabled agent runtime plus bounded Atlas tools. Model/effort are selectable. Replies support Markdown, code, diagrams and citations. Question-list UI is paused.
- Stable UUID URLs restore node/artifact details and conversations on refresh.

- **Workspace and Inbox:** resume saved work and conversations; review staged captures before Keep publishes them to the store.
- **Calibre** — Click the books icon beside Study on a saved PDF or EPUB to link that artifact. **Artifact Store → Calibre** also lets you search for books, existing artifacts and topics. Manage the connection under **Settings → Integrations → Calibre**. Study prefers its EPUB and keeps the original PDF available.
- **Study and Excerpts:** read saved material, ask contextual questions, save personal notes, or explicitly highlight excerpts collected across artifacts.
- **Planning:** graph-scoped priorities and task sections, shared assistant, linked source pills, context timeline and searchable archive.
- **Dashboard:** saved visual tiles with conversations and entry-triggered refresh intervals.
- **Projects** can carry context between external agents. Import a supported conversation, connect working notes and use Dream Flow to keep decisions, preferences, procedures, facts and episodes current. Inspect a run before relying on it.
- **Agents** shows running tasks by role, optional memory access and activity across your projects.
- **Import & Review:** extract photos/audio into editable drafts, apply glossary corrections, then explicitly save an artifact.
- **Mobile Reader:** separate read-only iPhone/iPad app for saved graph content and Planning; no mobile assistant or task writes.

## Local data and configuration

Personal records live in `iCloud Drive/Agents/Atlas/Data/Graphs/<name>--<short UUID>/`: graph, artifacts, discussions, Understanding, layouts and workspace preferences are independent per graph. `.local/storage.json` is the installation's data locator; old `.local` records are recovery copies. Back up the whole Data directory and its manifest; never commit it. See [Storage](docs/STORAGE.md).

For browser development, the ignored `.env.local` contains provider configuration. Desktop installations instead use Settings and encrypted credentials; they do not automatically import that file. Choose Codex, Claude Code, Antigravity or Grok Build with CLI sign-in, a configured API provider or an installed provider plugin. See [LLM](modules/llm/README.md) and [conversation runtime](modules/conversation-runtime/README.md). `X_BEARER_TOKEN` enables official X API capture; without it, capture uses a labeled partial embed preview. Configured API failures are reported, not silently downgraded. Reviewed audio import is available with a separately configured transcription credential; the local working tree also supports [audio and video transcription](modules/artifacts/README.md#media-transcription).

## Releases

[Source and downloads](https://github.com/ethanyanjiali/frontier-atlas)

Publish only when explicitly requested; use patch versions for fixes and minor versions for compatible new features. Desktop, extension and mobile have separate lifecycles. `npm run build:snapshot` captures graph/artifacts and original bytes into an ignored Worker, without changing local records. `npm run preview:snapshot` serves it on port 4174. Hosted releases are read-only: no uploads, edits, model calls or live chat; discussion histories remain local. Use `npm run build:snapshot -- --text-only` for the current metadata/text-only release: saved tile placements are included, but originals/PDFs stay local and their download controls are hidden. Source pushes do not publish. Credentials, personal data, generated Workers and release archives stay out of GitHub. See [release module](modules/release/README.md).

## Development guide

Start with [AGENTS.md](AGENTS.md), [architecture](docs/ARCHITECTURE.md), [testing](docs/TESTING.md), and the relevant module README. Features own their storage/UI/routes/tests and connect through events or injected interfaces. Maintain documentation and reasoning alongside changes. [Current code review](docs/REVIEW-2026-12-09.md) records verification and limits.

Chrome capture is independently versioned and released; see [extension module](modules/browser-capture/README.md). Saved HTML can receive a separate reading PDF with embedded available charts; arXiv links capture the official PDF. Originals remain unchanged and missing images are reported. See [storage proposal](docs/STORAGE.md) before expanding hosted storage.

## Workspace and Understanding
On your Mac, open **Workspace** from the graph and choose **Recent work**, **Discussions**, or **Inbox**. Open a topic’s Understanding from the detail pane. Ask for a revision in a discussion, review the proposed changes, and choose **Approve revision** to save a checkpoint. All threads share the pending proposal and approved history. Atlas Reader on iPhone and iPad shows recent saved work and the latest approved Understanding. Inbox review happens on the Mac.

iPhone Shortcuts or independent producers can drop URL envelopes into the graph’s managed-folder Inbox. Collection runs on entry and every five minutes while its desktop backend is running. Captures stay pending until Keep; opening only marks the Inbox receipt read.

Understanding data lives in the selected graph’s `Understanding/understanding.json`; include it in library backups. The read-only web snapshot excludes Understanding documents. Module entry points: [recent work](modules/recent-work/README.md), [Understanding](modules/understanding/README.md), [revision agent](modules/revision-agent/README.md).

## Portable data

Personal data now lives in `iCloud Drive/Agents/Atlas/Data`, with independent readable directories keyed by graph UUID, and sibling `Backups/`. The source installation stores only a data-folder locator and local credentials. Tile Re-layout Undo survives refresh/restart; randomized alternatives preserve each top-level topic's direction within 30 degrees. See [Storage](docs/STORAGE.md) and [Library module](modules/library/README.md) for migration and opening the library on another computer. The desktop graph dock and File → New window support independent graph windows. Settings → Library exports selected graphs as one archive and imports updates by UUID with a backup. The portable library excludes installation credentials and plugins.

## Historical desktop 0.10.0 readiness
The desktop release includes staged photo/audio import, linked-page artifact collection and same-window Dashboard with entry-triggered freshness checks. See [download/install instructions](docs/DESKTOP-DOWNLOADS.md), [release notes](docs/releases/0.10.0.md), and the [module/interface readiness review](docs/REVIEW-2026-11-26.md) before adding features. Source pushes run tests; desktop publication and iOS/TestFlight distribution remain separate explicit operations.
