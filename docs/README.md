# Atlas documentation map

Updated December 28, 2026 for the desktop 2.0. Desktop, Chrome capture and Mobile Reader have separate version/release lifecycles. Check the exact installed build before recording a demonstration.

## For users, writers and video creators

1. [Feature guide](FEATURES.md): what each feature does, where to start, what persists and what it does not do.
2. [Compatibility](COMPATIBILITY.md): desktop/mobile boundaries, model providers, source integrations and separate transcription requirements.
3. [Demo and article outline](PUBLISHING-GUIDE.md): a short first-use story, optional deep dives, expected outcomes and claims to avoid.
4. [Desktop downloads](DESKTOP-DOWNLOADS.md) and [mobile setup](../mobile/README.md): installation and distribution details.

## For maintainers and plugin authors

- [Architecture](ARCHITECTURE.md): ownership, injected interfaces, public events and portable UI styling.
- [Storage](STORAGE.md): canonical library layout, isolation, transfer and recovery.
- [Testing](TESTING.md): commands and detailed regression coverage.
- [Desktop 2.2.0 release notes](releases/2.2.0.md) and [startup recovery design](DREAM-RECOVERY.md).
- [Desktop 2.1 release notes](releases/2.1.0.md).
- [Desktop 2.0 readiness](RELEASE-2.0-READINESS.md) and [release notes](releases/2.0.0.md).
- [Memory retrospective](MEMORY-RETROSPECTIVE.md) tracks design iterations, failure cases and the acceptance process for future changes.
- [Dream Flow](DREAM-FLOW-REVIEW.md) covers scheduling, research and publication.
- [Provider plugin contract](../modules/provider-plugins/README.md) and [exportable developer kit](../examples/private-provider/README.md).
- [Google Drive source kit](../examples/google-drive/README.md) and [Inbox producer kit](../examples/inbox-integration/README.md).
- [Google Docs capture troubleshooting](GOOGLE-DOCS-TROUBLESHOOTING.md): separate browser export from source-plugin failures without sharing private documents.
- [Projects](../modules/projects/README.md), [native agent sessions](../modules/agent-sessions/README.md), and [compatible agent launcher kit](../examples/private-provider/agent-launcher/README.md).

Feature READMEs under `modules/` are the technical source of truth for their current APIs and schema. The feature guide links to their owners. `mobile/` owns the separate native reader.

## History versus plans

For project continuity and the proposed central agent, start with the [six-phase memory plan](AGENT-MEMORY-PLAN.md). It compares the starting system with the first local implementation, lists remaining checks and keeps coordination and delegation pending discussion. The [research register](AGENT-MEMORY-RESEARCH.md) links primary sources to repeatable experiments and future review decisions.

[Decisions](DECISIONS.md), dated `REVIEW-*` files, `releases/` and dated module revision sections explain why behavior changed. They are historical evidence, not a second current specification. Prefer the current guide and the latest explicitly superseding revision when an older design disagrees.

[Mobile Planning writes](MOBILE-PLANNING-WRITES.md) is a deferred design discussion, not shipped phone editing. Older Inbox/Dashboard planning documents must also be read as plans; module READMEs describe implemented behavior.

## Keeping this useful

For a new feature or behavioral change, update its module README, the relevant feature-guide row, compatibility requirements, and a dated review/revision. Record the test command and what it proves; label manual/live/device checks separately. Add or update a demo step only after its visible behavior is checked. Preserve historical notes but mark superseded descriptions clearly. Do not infer release status from a version string, local test pass or screenshot.

- [1.0 release verification and public-source boundary](RELEASE-1.0-READINESS.md)
