# Chrome capture

A separately installable Manifest V3 extension for explicitly saving the open desktop Chrome page to local Atlas using a dedicated source importer where supported, or Chrome PDF capture otherwise. No automatic browsing, remote service, API key, cookie export, or public endpoint.

## Packaged extension version: 0.7.6 (macOS)

1. Open the updated Atlas desktop app once. It registers its native Chrome connection for this user. Finish setup and select the destination graph.
2. In `chrome://extensions`, use **Load unpacked** on the released `atlas-chrome-capture-0.7.6` folder for a new installation. For an existing unpacked installation, replace its files with the new version and press **Reload**. The extension identity is unchanged. Pin Save to Atlas.
3. Open the source article/PDF and click Save to Atlas. The extension wakes the app when closed. The artifact opens in Atlas, with topic suggestions awaiting review.

No development server or localhost browser tab is required. With several graphs, the native Atlas dialog asks where to save during the capabilities request. The active writable graph is the default. A single graph needs no extra step. The existing v2 extension sends the selected UUID through capture even when focus changes. Cancel stops this capture. Read-only destinations reject capture; unlock the intended graph first. API-first import, original PDF preservation and printable-copy fallback are retained. There is no automatic fallback to the browser server or offline queue. Windows native-host registration is not included in this macOS release.

Chrome uses nativeMessaging permission to launch the app's bundled Node host. The app registers only the stable extension ID, and the host checks the caller origin. PDF data travels over framed local IPC; session tokens remain in the desktop main process. The host wakes the installed bundle through macOS open. Move/open the app again to refresh registration after changing its location. The registration is installation-local, never part of the synced library.

The following v1 documentation describes the older 0.1/0.2 transport, retained as a separately tested adapter for compatibility; 0.3's toolbar uses only desktop.js/native protocol v2.

## Current permissions

`activeTab`, `debugger` and `scripting` serve explicit page captures; `nativeMessaging` connects to desktop; `contextMenus` exposes capture choices; `storage` preserves temporary capture state and update preferences; `downloads` saves explicitly requested media. The required web host permissions are `https://*.hf.space/*` and `https://cdn.syndication.twimg.com/*`. The optional host permission `https://*.frame.claudeusercontent.com/*` covers published Claude artifact frames. Chrome controls file access separately.

### Local reports and published Claude artifacts (local development)

Use **Save automatically** or **Print to PDF** after the report loads. After a source update, refresh Atlas and reload the unpacked extension at `chrome://extensions`.

- For a local HTML report, open **Save to Atlas → Details → Allow access to file URLs** in Chrome. Keep the .html or .htm tab selected. Atlas prints that tab, omits the folder, query and fragment from upload metadata, and uses the file stem as the initial title. The printed content itself can include personal information. Normal automatic title and summary processing applies. You can turn off file access again afterward.
- On `https://claude.ai/artifact/<id>`, grant frame access when prompted. The extension finds one visible report frame on the expected host and prints a sanitized copy including loaded content below the fold. The public page URL stays with the artifact. Load the desired view first. Unloaded states, nested frames, scripts and interactions are excluded. If the report is missing or ambiguous, retry after loading it or choose a visible screenshot.
- Print preparation requests exact colors, including pseudo-elements. Claude report copies retain the on-screen fills of CSS chart bars, markers and labels. The copy asks the browser to keep a chart grid with its axis when space permits. Already saved PDFs keep their original bytes.
- Run `node --test modules/browser-capture/report-capture.test.mjs modules/artifacts/browser-source.test.mjs` for routing and provenance. The desktop capture layout and native smoke scripts cover frame contents and PDF transfer with synthetic data. The layout check rasterizes a PDF with browser background printing disabled and verifies the colored bar and dot after sanitization.

## Legacy v1 transport permissions and failure boundaries

- `activeTab`: identifies the page explicitly selected by the toolbar action.
- `debugger`: Chrome's printToPDF API; attaches only during capture and always attempts detach. Chrome may display a debugging banner. This permission is inherently broader than printing, even though this code only invokes Page.printToPDF.
- `scripting` + host permission `http://127.0.0.1/*`: transfers the PDF to a newly created local Atlas tab. Chrome host patterns cannot constrain ports, but code enforces the exact origin http://127.0.0.1:4173. No all-sites content scripts.

There is no externally_connectable listener or page-to-extension messaging. Source page data cannot choose the upload endpoint. A function injected into the local Atlas page uploads through its same-origin API, retaining existing server Host/Origin checks; no CORS bypass or wildcard origins. Print output is capped at 32 MB and its PDF header is checked before upload. Source navigation during printing aborts the operation. Printing errors do not upload a partial artifact. Failed transfers report an error; no offline retry queue yet. A failed final tab navigation after successful upload can leave a saved artifact, so check the store before retrying.

This captures Chrome's printable rendering of already-loaded content. Websites can hide content in print CSS; lazy-loaded images, collapsed sections, video and interactive widgets may be absent. It does not unlock inaccessible articles, solve access challenges, download a video, or guarantee an exact screen replica. Open/expand the material you need before capture. For unsupported pages, DevTools conflicts, managed browser restrictions, or existing PDF viewer tabs, use Chrome Print → Save as PDF and drag the file into Atlas.

## Public Bilibili video downloads · 2026-12-26

On a desktop Bilibili BV video page, open the intended part and choose **Save to Atlas → Download video / audio…**. Localized URLs and the part number in `?p=` are supported. Chrome prompts for a single MP4 containing the video and audio. This action downloads locally. It does not add an artifact or start transcription.

The Bilibili adapter verifies the current BV ID, part, content ID and download rights. It requests public progressive playback metadata for up to 720p in the selected document without cookies or share parameters. The file must match the part duration and content ID. Only published Bilibili CDN files with a matching MP4 header and total length are eligible. Stale metadata, previews, restricted playback and separate or segmented streams do not fall back to arbitrary player URLs. Reload the unpacked extension after updating. This change uses existing tab permissions and requires no desktop update.

## Owned files and interfaces

- `extension/manifest.json`, `background.js`: Chrome permission/action lifecycle and status badge.
- `extension/capture.js`: injected Chrome adapter for printing, bounded transfer and navigation.
- Public boundary: existing `/api/artifacts/upload` with `capture:{method:'chrome-print',url,title}` metadata. Artifacts validates and stores provenance; it does not fetch this URL. No graph/discussion dependencies.
- `capture.test.mjs`: fake Chrome contract tests for cleanup, navigation races, local-only transfer and unlinked capture. Tests do not control Chrome or use private sources.

Mobile sharing is deferred. A future phone share target can send PDF bytes through the artifact import contract without depending on Chrome/debugger. This desktop extension is not a phone sharing implementation.

## Revision

2026-11-16: Introduced browser-owned capture because server URL fetches can be blocked while the user can view the page in Chrome. Installation/permissions remain an explicit one-time user action. Unit-tested with injected Chrome APIs; actual extension capture must be verified after installation.

## Independent releases

This directory is a dependency-free package with its own package/manifest version, CHANGELOG and PROTOCOL contract. From the repository root:

```sh
npm --prefix modules/browser-capture run release
```

This runs only extension tests and emits a versioned unpacked directory plus ZIP. The output directory comes from `ATLAS_CAPTURE_RELEASE_DIR`, then the optional ignored `.release-output.json` file (`{"directory":"/absolute/path"}`), then `.release/browser-capture/` for CI or an unconfigured checkout. This workstation is configured to use iCloud Drive → Agents → Atlas → Releases → Chrome Extension. Neither app build, private data, app dependencies nor publication is involved. The dedicated Chrome capture CI workflow runs on extension changes or manual dispatch and uploads the ZIP independently of the main app. To publish a release later, version package.json and manifest.json together, update CHANGELOG and compatibility matrix, run release, and distribute that ZIP; Chrome Web Store publishing/automatic extension updating are not configured yet.

Atlas's own tests independently enforce its side of protocol v1. The extension negotiates capabilities before capture rather than relying on the main app version. See PROTOCOL.md for evolution rules and compatibility failures. Inside a ZIP, load the extracted directory (manifest.json at its root); in a source checkout, load the extension subdirectory.

## 0.1.1 capture conflict fallback
Chrome rejects debugger attachment if a tab embeds another extension’s frame. On that specific error only, scripting serializes a clone of the loaded main document, strips frames/interactive inputs, resolves resource URLs, and transfers it to this extension’s own temporary print page. Vendored DOMPurify 3.4.18 sanitizes the snapshot; CSP blocks page scripts and embedded objects. The temporary page is printed and always closed; the source DOM and other extensions are untouched. Loaded images/styles can be requested again for the copy, so authenticated or unloaded resources may be absent. A notice inside the PDF labels the reduced coverage. The ordinary direct-print path is unchanged. Tests cover the observed error, fallback routing, temporary-tab cleanup, and failed preparation. The user confirmed successful capture in Chrome after reloading 0.1.1 (2026-11-16). Automated tests cover the adapter contract; they do not replace that manual browser check.

Failures now open error.html with the message rendered as text. No new permission or app protocol version is required. purify.min.js and DOMPurify-LICENSE are vendored release assets so independent packaging needs no npm install.

## 0.2.0 API-first capture

Atlas advertises the optional fixed `urlImportPath` capability. Before attaching the debugger, the extension asks Atlas to import the selected URL through a dedicated importer. The app owns resource matching (X status, arXiv paper, YouTube video) and credentials; adding an importer does not require embedding provider knowledge in the extension. X uses the configured API token, or the existing partial embed policy when absent. arXiv saves its original PDF; YouTube saves available metadata/captions, not video bytes.

Only an explicit unsupported-source response falls back to printing. API failures (including authorization/quota errors) are reported, never silently converted to PDFs. An old v1 app without the optional capability keeps the previous PDF behavior. No new Chrome permissions. All imports remain explicit toolbar actions and use the same local origin.

New artifacts immediately queue saved-source topic suggestions on the backend, independent of the tab staying open. Unlinked artifact details reveal the initial results automatically; Apply remains explicit. Automatic suggestions do not modify node links.


## 0.2.1 article reading layout
The foreign-extension fallback first selects a substantial semantic article/main region, rejecting link-heavy navigation. It removes navigation, related sidebars, hidden UI and website layout styles from the detached copy only, retaining article text, tables, links, inline SVG and images. A bundled print.css supplies readable typography, A4 margins, table headers, image sizing and page-break rules. If no substantial article is identified, the existing whole-page fallback remains. API-first/direct print behavior, permissions and protocol v1 are unchanged. Existing PDFs are immutable captures; this fix applies on recapture. Motivation: NVIDIA’s collapsed mega-menu appeared as full pages in a fallback PDF. Tests guard article selection, asset packaging and unchanged transfer contracts. Final live recapture remains a manual check if Chrome blocks extension automation.


## 0.2.2 original PDF tabs
For HTTP(S) URLs whose pathname ends in .pdf (case-insensitive, query/hash allowed), download original bytes in the extension service worker using the clicked tab’s temporary activeTab origin permission and browser credentials. Never attach the debugger or inject into Chrome’s PDF viewer. Require the optional originalPdfUpload capability, validate the PDF header, bound the streaming download to negotiated maxBytes, and upload with method chrome-pdf. Session cookies are used by Chrome, never read or sent to Atlas. CSP connect-src now allows HTTP(S); host access remains constrained by existing activeTab/local host permissions, with no all-sites grant. Redirects/access challenges may still fail; report an actionable manual-download/upload fallback rather than printing or saving challenge HTML. Other API-first imports are unchanged.

## Authenticated capture and nested panes — 2026-11-19
Desktop toolbar capture recognizes Google Docs/Slides/Sheets and downloads a PDF export in the clicked tab's isolated world, using that browser session. Sheets exports the workbook, fits columns to landscape pages; no active-sheet restriction is imposed. Download restrictions/authentication errors remain errors; no editor screenshot masquerades as a document. This browser export route is separate from the OAuth Drive API and may require adaptation if Google changes its editor routes.

Slack, Google Chat, and GitHub PR/commit/repository pages use a sanitized focused loaded-page copy. PDFs label coverage: unloaded/virtualized history, collapsed diffs, and attachment file bytes are not claimed. Authenticated requests stay in Chrome; cookies are not exported. GitHub Enterprise/custom chat hosts are not auto-detected yet.

Other pages use reversible print-only overflow overrides, wider PDF pages for loaded horizontal content, and cleanup even after failure. Snapshot fallback expands loaded scroll containers in its clone. This cannot materialize virtualized/unloaded rows or cross-origin iframe contents. Google exports and source routing are independently tested; the isolated Electron capture-layout smoke validates real Chromium print geometry and restoration. Live private-site authentication/DOMs still need user verification.

## Alternate and custom capture (local update, 2026-11-19)
Toolbar click remains Automatic unless the user explicitly chooses a per-website default. Right-click the toolbar icon for Automatic, Print to PDF, visible Screenshot, and Custom capture. A selection context menu saves highlighted text. Website defaults (automatic/print/screenshot) live in Chrome local storage; choose Automatic to reset. `contextMenus` and `storage` permissions are newly required; reload the unpacked extension and accept Chrome's permission notice if shown.

Custom capture opens an extension-owned editor with page title/source URL, pasted text or Markdown, and up to eight dropped/chosen/pasted files (32 MiB total). Mac region screenshot: Cmd+Shift+Control+4, then paste. Explicit Save preserves the supplied title and creates one artifact with attached files, then generates summary/topic suggestions. No offline queue: unsaved editor content stays in that tab and closing warns. Original bytes are preserved, with attachment downloads in Atlas. Raw audio/video remains deferred.

Screenshot captures only the active visible viewport, verifies tab identity before/after, and never scrolls/stitches or claims unloaded content. Print mode bypasses dedicated importers. Existing Automatic source routing remains unchanged. `modes.js` is the transport/mode boundary; custom.html/js/css own the editor. New modes require negotiated native `customCapture:true`; old apps continue supporting Automatic/PDF. The desktop owns graph validation, source validation, payload bounds, object persistence and read-only enforcement.

## Local development: scrolling capture and updates
Google export keeps /u/N account selection. An unavailable export falls back to a PNG of the rendered vertical area, labeled google-export-unavailable; it does not claim a complete PDF. Slides/Sheets hidden content and cross-origin frames remain outside coverage. Scrolling screenshot is also an explicit toolbar context-menu mode. It captures the main visible scrollable pane (or document), hides small sticky overlays, crops overlap, restores position/styles in finally, aborts on tab navigation/resize/manual scrolling, and caps output at 24 viewports/16000 CSS pixels/32 million pixels. Frames are spaced at least 650ms apart. Infinite/virtualized content may remain partial. No OCR or hidden-tab traversal.

Check for updates opens a small GitHub version-check page with no credentials sent. It filters independent chrome-v releases, excludes drafts/previews/downgrades, and opens the trusted release page. Unpacked extensions cannot overwrite their own files. Reload extension reloads updated on-disk files and refuses while captures or Custom capture tabs are open. Chrome-managed onUpdateAvailable can reload when idle; this does not create automatic GitHub installation for unpacked copies.

## Gmail conversation capture — 0.5.1
Automatic capture on mail.google.com builds a sanitized reader PDF from the open conversation's loaded message bodies, senders, recipients and Gmail-displayed dates. It excludes inbox navigation and compose dialogs, does not click/expand messages, and labels missing bodies plus attachment-file omissions. Expand messages before capture for best coverage. Only already-loaded non-tracking images are eligible; unread/unloaded content is not fetched. Gmail DOM changes can require adapter updates; failures never save an inbox screenshot as email. No Gmail API/CLI or extra Google sign-in is required for this browser path. Google Chat keeps its existing separate route. Tests include deterministic transport/escaping/routing and an isolated real Chromium DOM/PDF fixture; no live mailbox validation is claimed.


### 2026-11-19 — Source metadata and capture feedback
Pending native URL imports show a source-page status with elapsed seconds and a best-effort beforeunload warning. The warning cannot guarantee prevention of Chrome tab closure. Progress UI is removed before any PDF/screenshot fallback and on failure/success; injection failure or tab closure does not cancel backend retrieval. The toolbar tooltip also identifies active saving. Unit fixtures cover cleanup, closed tabs and guard lifecycle.

2026-11-19: HTTP 403/429 release-discovery failures retry the fixed public raw GitHub releases.json feed, without credentials. Failed fallback remains an error. Version/platform/asset checks remain unchanged. Released 0.5.2 desktop and 0.5.1 extension predate this fallback.

### 0.5.2 — Capture completion boundary
Desktop 0.6.0 replies after the source commit and opens its view independently. A failed/slow view cannot turn a saved source into an extension failure. Actual source retrieval still must finish. Progress injection/cleanup each has a 500ms wait bound; page feedback is best-effort, while the action badge is authoritative. The 403/429 public update-feed fallback is now included in this extension release. Tests hold window opening and page-script responses unresolved to verify acknowledgement completes.

### 2026-11-22 — Preserve SVG diagram paint in reading copies
Reader cleanup now freezes computed SVG paint and text presentation on the cloned SVG elements before dropping page styles/classes. This preserves class-defined fills, strokes and label typography without retaining the site's layout styles or mutating the source page. Local fragment paint references remain local after moving to the print document. The sanitizer still removes active content. The isolated capture-layout smoke test checks blue/orange/green fills and text size after both reader cleanup and DOMPurify, then prints a PDF. Interactive canvases are still best captured with screenshot mode.

2026-11-22 — Article cover preservation: when a single article has preceding media inside its surrounding main container, and that container is not dominated by unrelated text, include that article context rather than dropping the title/cover siblings. Visible readable canvases become bounded PNG stills in the clone before hidden fallback images are removed. Tainted or oversized canvases get an explicit screenshot-fallback notice. The source DOM remains unchanged. Isolated fixtures cover a Monet-style sibling cover with a hidden static fallback and visible animated canvas, alongside the SVG-color checks.

2026-11-22 — Static interactive-figure layout: figures containing controls/canvas/group visuals retain bounded computed layout, typography and paint in the reader clone. Inputs and buttons become inert spans showing current values/text, rather than disappearing. Print preparation fits frozen figure geometry to the A4 reading width. Image/canvas stills retain displayed width with a responsive maximum, so low-resolution art intentionally enlarged on the source page does not revert to thumbnail size. Tests cover current numeric input values, bit-button text, flex layout, source immutability and enlarged canvas dimensions. `scripts/manual-article-capture.mjs` is an explicit public-site visual check (not part of offline unit tests).

2026-11-22: X dedicated imports now preserve API-attached photos through Atlas's local attachment storage. This is a backend fix: the extension's `import-url` contract is unchanged and no extension reload/version update is required. Older text-only captures need Refetch in Atlas after refreshing the backend; repeated extension saves may reuse the existing artifact.

2026-11-24: Scrolling capture omits the optional scroll position from begin/measure/restore script arguments. Chrome rejects explicit undefined in executeScript args before page code runs. Regression coverage enforces JSON-safe arguments on every injected call, including cleanup.

### 0.6.3 — Embedded articles and screenshot decoding
Automatic Hugging Face Space imports use desktop's dedicated resolver (requires the updated desktop backend). Scrolling screenshot on a Space opens the observed HTTPS hf.space article in a temporary active tab, captures its scroll surface, then closes it and returns to the source. New scoped `https://*.hf.space/*` permission permits scripting in that temporary tab; accept Chrome's permission notice when installing/reloading. The source wrapper is not navigated or modified. Redirected/navigated temporary pages are left open rather than closed unexpectedly. Other cross-origin embeds remain outside automatic scrolling coverage; captures retain existing size/partial limits.

PNG data URLs are decoded directly into Blob bytes instead of fetched, avoiding the extension's connect-src restriction without broadening CSP. Isolated Chromium tests exercise actual stitched pixels and scroll restoration with data-URL network requests blocked. No live-model calls or user library data are used by tests.

Temporary Space-tab screenshots use the existing debugger permission because activeTab grants do not transfer to newly opened tabs. Debugger attachment is scoped to the temporary tab and detached in cleanup; no all-sites host permission is requested.

### 2026-11-28 — Static print media
Printable snapshots and the final DOMPurify boundary omit video, audio, source and track elements before inserting content into the extension document. The restrictive media CSP stays unchanged. The real Chromium print fixture executes the shipped sanitizer under the manifest CSP and checks preserved prose, absent media and zero CSP violations.

2026-11-28: Space PDF mode uses dedicated desktop article capture, including its discovered original publisher PDF, instead of printing the outer iframe wrapper. Automatic capture uses the same backend. Scrolling screenshot continues capturing the embedded rendered page. The source HTML and original publisher PDF are preserved separately by Atlas; PDF figures are static.

### Editorial lightbox images (2026-11-29, local source change)

Printable snapshots unwrap images inside lightbox buttons before removing interactive controls. The source DOM is unchanged and event handlers remain stripped. The isolated desktop capture-layout fixture covers div-based editorial text, definition-list deal sheets and button-wrapped images. This source change requires reloading the extension; no extension release is published automatically.

### Direct media download — 2026-12-04 (local development)
Right-click Save to Atlas → Download video / audio. The explicit action inspects only the selected page, resolves the current RedNote note's media metadata or HTML media element, and supports a single blob player backed by one observed direct media resource. Multiple ambiguous observed files are not guessed. Chrome's save dialog downloads the file locally; it does not add an artifact or start paid transcription. The action requires the new `downloads` permission and preserves signed URL parameters without exporting cookies. Chrome Downloads owns completion, cancellation and retry; the badge reports started, not completed.

Direct MP4, audio and other media URLs are supported. Blob URLs without a discoverable direct source, HLS/DASH playlists, protected playback and multi-player ambiguity are not downloaded as fake media files. Segment assembly and audio extraction from a downloaded video are not implemented in this increment. Navigation races fail before download. Tests cover RedNote note scoping, blob/resource fallback, URL rejection, save dialog options and navigation changes.

### Automatic RedNote artifact media — 2026-12-04
Automatic capture inspects RedNote/Xiaohongshu posts before normal URL/PDF fallback. A detected video/audio post sends its direct media URL and post description through custom-capture mode `rednote-media`, pinned to the chosen graph. Desktop downloads and saves the original as an associated file with the text artifact. Download failure is explicit and never silently becomes a text-only capture. Ordinary non-media posts retain existing behavior. This is not audio extraction or transcription. Reload the development extension and refresh Atlas backend to activate.

Automatic RedNote media capture supports files up to 256 MiB. Desktop normalizes known CDN HTTP metadata URLs to HTTPS; signed query parameters remain intact. Ordinary custom captures remain capped at 32 MiB.

### RedNote publication evidence — 2026-12-04
The automatic media path includes the selected post's visible `.note-content .bottom-container .date` label and validated millisecond `note.time` in the primary saved text, before the description. This fixes missing date evidence when media capture bypasses the ordinary page/PDF capture. It excludes comment dates, `lastUpdateTime`, other note records and URL `apptime`. Unknown/invalid timestamps remain absent; a visible label is retained independently. The existing custom-capture text contract transports this evidence without a native bridge change. Regression tests cover the reported Nov 6 example, invalid timestamps and transport preservation. Existing captures are not silently refetched or rewritten.

### Public X video download — 2026-12-05 (local source change)

The explicit Download video / audio action now resolves X/Twitter status URLs through `extension/x-media.js` before generic player inspection. `xPost(url)` identifies the selected post/media slot; `resolveXVideo(post, {fetcher})` reads bounded public embed JSON and returns the highest-bitrate direct MP4, with resolution as a fallback. `xVideo(metadata, post)` is the pure selection boundary. Metadata must match the selected post ID, while a video originally published by another account may legitimately have a different media/uploader ID. Replies and quoted-post records are not searched. Multiple videos require opening the intended `/video/N` URL; unavailable or stream-only responses fail explicitly.

This fixes posts whose visible player exposes only a blob/HLS URL even though X offers progressive MP4 variants. The public embed endpoint requires no account cookies or API key; requests omit credentials, refuse redirects, use a 20-second deadline and cap metadata at 512 KiB. Downloads accept only HTTPS `video.twimg.com` MP4 URLs and retain signed query parameters. Tab navigation still cancels before Chrome's save dialog. X's public embed format can change and is isolated in this adapter.

The manifest adds only `https://cdn.syndication.twimg.com/*` to existing host permissions; `release.mjs` includes the new module. Reload the development extension and accept Chrome's permission notice if shown. Native protocol, desktop compatibility and automatic X artifact ingestion are unchanged. This does not implement HLS/DASH assembly, protected playback, audio extraction or automatic video attachment to X artifacts.

`x-media.test.mjs` covers the reduced public response fixture for post `2128264430538621403`, quality selection, legacy progressive paths, ambiguity, ownership, malformed/gated/oversized responses and Chrome download/navigation behavior. The 2026-12-05 live HTTP probe used the shipped resolver, then requested only bytes 0–31 of its 1080p MP4: HTTP 206, `video/mp4`, `ftyp`, total length 117,192,250 bytes. No complete video was downloaded. This verifies the current public source, not the installed Chrome profile's permission acceptance or Downloads UI.

## Authenticated ChatGPT Sites — 2026-12-08

Both desktop-native and localhost Automatic capture recognize HTTPS `*.chatgpt.site` pages and serialize the already-loaded main content into the sanitized reader page. They bypass unauthenticated URL import and the source's print stylesheet. Motivation: the Piñata directory requires sign-in and its print stylesheet hides every body child except an empty `#print-document`; directly printing or refetching therefore cannot archive the visible directory. Visible button labels become separate static paragraphs, selected-person details/links and images remain, hidden records are excluded, and original DOM/filters are unchanged. Capture explicitly labels its loaded-view coverage; it does not click through filters, scrape hidden application data or claim the entire directory. No cookies leave Chrome, new permissions, source scripts, or source credential integration are introduced.

Tests: `hosted-site.test.mjs` covers both transports, host validation, skip-server-fetch and temporary-copy cleanup; the isolated Chromium capture-layout smoke reproduces the empty print container, retains roster labels/profile/evidence and excludes hidden content. This is a fixture print check, not a live extension save into a personal library. Existing saved blank PDFs require recapture.

2026-12-09 — Responsive image proportions: detached printable snapshots remove `sizes` along with `srcset` after pinning the selected image source. Keeping a lazy image's `sizes="auto"` while removing its original dimensions caused Chromium to use a 300×150 placeholder, squeezing landscape and portrait images vertically in the saved PDF. The isolated capture-layout smoke reproduces this failure with synthetic responsive images, runs the shipped sanitizer and print preparation, verifies actual PDF image transforms and checks that the original DOM stays unchanged. Existing distorted PDFs require recapture; refreshing Study does not change their embedded layout. Reload the updated extension to use the capture fix.

### Shared appearance — 2026-12-09

Custom capture and error pages use local `theme.css` / `controls.css` mirrors of the public presentation assets. The standalone release includes both and its packaging test guards against drift. Extension pages follow Chrome/system appearance; they do not share the desktop device preference. Capture/print content, permissions, transport and package version are unchanged.

## Shared appearance and brand — 2026-12-09

The toolbar and extension manager use the shared Atlas mark at native icon sizes. Custom capture, failure and update screens use the same semantic light/dark tokens, compact controls, rounded surfaces and brand header as desktop. They follow system appearance. Print content is unchanged. `release.test.mjs` verifies mirrored theme/vector bytes, icon dimensions and packaged paths. This is a local UI revision: no version bump, Chrome permission, identity or capture-protocol change.

### Linked cards and diagrams

Print keeps linked cards and figures together where they fit. When Chrome requires the isolated printable copy, Atlas reconstructs sibling cards containing headings and descriptions, groups definition-list statistics and fits article figures with their captions. A linked full-size image can replace a Next.js resize URL when both refer to the same local image path. The reader never follows linked articles or activates controls. Verify with the isolated `scripts/desktop-capture-layout-smoke.mjs` fixture.

Chrome PDF capture reads explicit publication metadata from the active source page. An article publication meta tag takes precedence over an unambiguous Article or BlogPosting datePublished field. The optional publishedAt field travels with the existing PDF upload and Atlas validates it before recording the date.

### Voyager article capture

For the OpenAI Voyager article, Save automatically and Print to PDF use extension/voyager.js. Keep the article selected, maximize the window and dismiss overlays. Atlas scrolls to the publisher's figure panels and embeds cropped still images alongside searchable prose. Video playback, hidden slides and interactive states are outside the PDF. Only stable, visible panels are copied. Missing panels get a notice. The local image budget is 6 MiB of encoded data across up to 30 panels. The original scroll position is restored after the attempt. Verify with voyager.test.mjs and the desktop capture layout smoke test.

The release includes the repository MITNC-1.0 license. Third-party components retain their own licenses.

### Automatic body reader preference

When Atlas advertises bodyReader, automatic capture checks for a connected reader even on browser-specific pages. A readerOnly probe cannot invoke a generic public fetch. Unsupported pages retain their browser handling. Explicit print remains a snapshot. See desktop.test.mjs.
