# Atlas 1.0 release readiness

Release candidate: 1.0.0. Publication is gated on notarization, final archive verification and the audited public-source commit.

## Implemented changes

- Project branch selection retains node search and staged pills. Escape first closes focused search; a subsequent Escape cancels branch selection. Navigation remains hidden in this focused mode.
- Agent metadata uses consistent body typography; only numeric counts use the larger statistic style. Other app surfaces now reference the shared font token.
- Claude continuation checks use verified conversation lineage and previous Atlas checkpoints. Native progress errors distinguish usage limits, service availability, sign-in, missing sessions, context limits and incompatible flags. They do not expose native logs or overwrite saved progress.
- Software Update offers download, verify, native signed staging, install and restart. Active work blocks quit while retaining the ready update. Window routes are restored.

## Verification recorded December 9, 2026

The final exported source snapshot passed all 1,046 offline tests after generating its vendor assets. Codeviz uses its actual app icon inside linked cards and in the connection control; isolated light/dark and shortcut checks passed. Dashboard, import review, shared artifact presentation, podcast supplements, Study chapters/sources/images and Planning smoke checks also passed. The isolated Projects smoke passed branch search, Escape, staged context, timeline and connection flows. Updater tests cover checksum and native failure handling, busy shutdown and loopback feed confinement. A separate live report-only Claude check reproduced a usage-limit response; no project work was executed or session transcript persisted. A separate two-version signed app fixture passed real download verification, native signature validation, replacement at the original location and relaunch into the new version.

## Public-source boundary

The development repository has 48 historical commits. A term/path audit found flagged text in 68 historical file versions; it is not safe to expose that history merely by changing repository visibility. Personal test examples and documentation references in the current tree have been replaced with synthetic fixtures. A Gitleaks history scan found two credential-shaped entries; both were verified as the Chrome extension's public RSA identity key, not private credentials. Scanner results alone do not certify absence of confidential content.

The public source will be a fresh audited snapshot copied into the existing downloads repository. Preserve that repository's existing public commits, old releases and static update feed. Keep the original development history private. The prepared source export contains only application code, synthetic fixtures, documentation and reviewed brand assets. The historical development repository remains private. Public source availability does not by itself grant an open-source license; choose a license before describing Atlas as open source.

## Publication procedure

1. Require Developer ID signing and successful Apple notarization for the final package, including the Codeviz icon refinement.
2. The notarytool Keychain profile is configured locally. Never paste its password or export a private key into source.
3. Two signed fixture versions passed download, native signature verification and installation/relaunch in an isolated app/profile; offline fixtures cover failure preservation. Verify the final release with codesign, stapler and Gatekeeper.
4. Regenerate the clean source manifest after final changes; scan that exact directory with Gitleaks, review allowed image assets, inspect the public checkout diff, and run tests from the exported snapshot. The reviewed public checkout contains 738 source files plus the existing public update feed. Its only Gitleaks finding is the verified Chrome public identity key.
5. Use the unified publisher with the committed audited public checkout and 1.0.0 version to publish the audited source and matching signed bytes. Mirror identical ZIP, checksum, update manifest and notes to the local release archive.

Apple guidance: [Developer ID certificates](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/) and [notarization workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow). Electron's [update documentation](https://www.electronjs.org/docs/latest/tutorial/updates) describes the signed native installer used here.
