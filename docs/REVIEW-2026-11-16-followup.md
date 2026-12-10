# Follow-up release review — 2026-11-16 (Pacific)

## Scope and rationale

Checkpoint before the next major feature. Preserve the approved tile geometry/colors/roads and independent Graph presentation. Include node search/recent shortcuts, inherited topic icons, compact panel/thread controls, artifact timeline/filter/status improvements, recoverable Trash, reading PDFs and the independently released Chrome capture extension.

## Review results

- Feature storage boundaries remain separate. Artifact capture and PDF conversion receive injected services; graph data is not rewritten by those operations. Source commit excludes local records, provider credentials, generated private snapshots and release ZIPs.
- Extension protocol v1 negotiates capabilities with the app. Its package, compatibility matrix, changelog, tests and CI release workflow live under its own module; the user verified Chrome capture 0.1.1 works.
- Fixed a real PDF worker lifecycle race: obsolete proxy cleanup threw after the result message. Use loadingTask.destroy(); test clean exit so a successful first message cannot conceal the error.
- Added regression coverage for small-model icon selection/fallback, live ancestor icon inheritance, bounded labels, excluded Trash records, verified PDF sidecars and range serving.
- Updated stale current guidance around parent/author suggestions and deletion, preserving dated histories and motivations. Storage proposal is explicitly future work, not a claimed migration.

## Verification

- Full offline suite: 181 passed, zero failures after the PDF lifecycle fix.
- Independent extension suite: 8 passed.
- git diff --check passed.
- Built current read-only snapshot: 102 graph records, eight active artifacts, 14,503,257 packaged artifact bytes; graph revision 124. Data can continue changing locally after this capture.
- Brief Chrome desktop review: tiles render; artifact timeline, Read checkmark, linked topics, saved PDF preview and download/new-tab actions appear; editing controls hidden. No extended browser automation or mobile revalidation.

## Release limits

Hosted data is a point-in-time view. No live chat, uploads, edits, credentials or local discussion history are exported. Original/current captured bytes and ready PDF copies are included; Trash/history blobs remain local. Live web/provider behavior is outside offline tests. Snapshot payload remains below the 20 MiB guard, but scaling beyond that needs the private object-store adapter proposed in STORAGE.md. No new storage service is activated here.
