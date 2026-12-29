# Desktop 2.0 readiness review

**December 28, 2026 · Desktop 2.0.0 · Apple Silicon**

[Release notes](releases/2.0.0.md) · [Design retrospective](MEMORY-RETROSPECTIVE.md) · [Compatibility](COMPATIBILITY.md) · [Release process](../modules/desktop-release/README.md)

Desktop 2.0.0 combines project memory, Dream Flow, agent activity and graph transfers. Chrome 0.7.6 and Mobile Reader ship separately. The records below describe earlier release candidates. Their hashes apply only to those test builds.

## Limitations carried forward from the candidates

A model can keep a duplicate after rejecting a proposed rewrite, and fixture tests do not establish reliable behavior across long live conversations or provider changes.

## December 28 follow-up · rc.2

The Scheduled panel now distinguishes saving an inactive rule from enabling it. A regression check saves delayed readiness while off, enables it, verifies the stored calendar, refreshes and checks the live countdown. The active project schedule was inspected read-only and left unchanged. See the [investigation journal](MEMORY-RETROSPECTIVE.md#investigation-journal) for the original report.

On a separate clean installation, all 1,615 core tests passed. The archive, license, runtime and temporary-profile executable checks passed. All 21 Integration Kit files matched and all 12 bundled tests passed. The application ASAR SHA-256 is `3c82307eb0f81133369ad4b3896b6a752d6961f8cebee0cbbff0f5fd27d7d452`. The checkout retains 1.3.1 and the version override applies only to the test build.

The updated Projects desktop check passed in the checkout. In the clean build it passed the scheduling section, then timed out once waiting for **Review unread chat** after a simulated stop. Two complete repeats passed. The cause is unconfirmed. Repeat the stop and resume workflow during acceptance before treating that transition as reliable.

The saved labor case involved a four-entry group spanning both Consolidation branches. A controlled replay showed that a writer decline and a negative audit produce the same recorded hold. The smaller duplicate pair could be published with simulated approval. The live rejection stage remains unknown. This candidate preserves the existing synthesis behavior.

## Earlier evidence from rc.1

| Area | Result | What this covers |
| --- | --- | --- |
| Core regression suite | 1,615 passed | Project and memory behavior, presentation, storage, host, transfer and package guards. No skipped tests. |
| Capture | 89 passed | Browser capture fixtures at the existing extension version. |
| Integration Kit | 12 passed in source and again from the package | All 21 files matched the packaged bytes. Checks include schema handling, session capabilities and offline adapters. The second run repeats the same tests. |
| Desktop interactions | 17 distinct smoke scripts passed | Projects, Planning, Notes, Writing, Dashboard, Import Review, Presentation, Refresh, tile startup, Capture, print policy, artifact host, podcast supplements, three Study checks and general UI. |
| Apple Silicon bundle | Two builds passed | The same clean lockfile installation produced identical 13,483-path ASARs. Both passed archive, license, backend and executable startup checks in temporary profiles. The local ZIPs passed integrity checks. |
| Documentation | 143 local file links resolved in 17 guides | Release notes, feature descriptions, provider compatibility, Dream Flow, module notes and examples. This checks file destinations only. |

The matching ASAR SHA-256 was `d67feed6e5b9c3f452300757b0734109f674f62d0be712929361a9c558613b12`. The archive hash applies to the application payload. ZIP checksums are recorded alongside the local files.

## Issues found during preparation

- **Misleading memory totals.** The completed run initially appeared as 10 additions and 30 changes. A read-only comparison showed two additions and eight synthesized updates from twenty originals. The inspector now counts destinations, preserving source rows for inspection. A regression fixture covers the same shape.
- **Projects startup.** Opening the view immediately could access the current Dream selection before initialization. The Projects and Presentation checks passed after the fix.
- **Missing runtime dependencies.** A repeat package built through a linked dependency tree dropped indirect packages. The original audit passed and the executable failed to launch. Staging now copies the installed tree. The strengthened audit rejected the incomplete archive and passed both replacement builds.

## Acceptance checklist from rc.2

1. **Verify a handoff.** On a disposable copy of a representative project, record the baseline, switch providers with unread messages, interrupt a run, resume it, append a new message during research and confirm the next run receives it exactly once. Compare the saved revisions to the inspector. Verify that the next agent can identify the current rule, the reason and what remains undecided. This preparation did not ingest the development thread or run a live Dream.
2. **Evaluate real providers.** Exercise a signed-in Codex fork, Antigravity history replay and a custom reader with consultation disabled. Repeat a review with malformed structured output and verify the failure points to the correct node. The kit tests use fixtures and do not establish live provider availability.
3. **Check merge quality.** Replay a held cross-category group, a genuine conflict and an independent pair sharing vocabulary. Verify that a rewritten memory preserves each supported qualification and source. Record whether drafting or fidelity review caused each hold. Keep the originals if synthesis cannot preserve them.
4. **Verify the upgrade.** Restore a 1.3.1 export to a separate library. Compare projects, artifacts, unread positions and plugin configuration before and after upgrade, relaunch and recovery. Confirm no private session data enters a distributable archive.
5. **Prepare the authorized distribution build.** Pin the final version, regenerate the source manifest and run the [release checks](TESTING.md#desktop-20-candidate). Sign, notarize, verify the downloaded app and test the updater from 1.3.1 before changing public links. The local build is unsigned. No tag, upload, updater change, installation or publication was performed.

## Changes after rc.2

The multi-graph scheduler, provider switch, activity indicators, transfer dialog, Chrome destination chooser and plain-text copy shortcut require a new desktop build. Repeat the packaged checks before release. With two disposable graphs, check simultaneous schedules and a provider change, move a project, verify the empty Context, then transfer and relink a topic.

### Later 2.x backlog

- [ ] Central agent for coordinating work.
- [ ] Cross-project memory with explicit sharing boundaries.
- [ ] Cross-graph memory with explicit sharing boundaries.

These are outside 2.0. Running independent schedulers does not grant access to sibling graph content.
