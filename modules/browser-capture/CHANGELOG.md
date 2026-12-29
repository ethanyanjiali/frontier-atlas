## Unreleased

- Download eligible Bilibili videos as a single MP4 from the selected part, including localized video pages. No additional permissions are needed.

# Save to Atlas 0.7.6 — Prefer supported source readers

With Atlas 1.3.0, capture can use a configured body reader for supported pages before falling back to a browser snapshot. No additional Chrome permissions are required.

Extract the ZIP, replace the files in your unpacked extension folder and click Reload in chrome://extensions.

# Save to Atlas 0.7.5 — Capture Voyager figures

Preserve diagrams and charts from the Voyager article in the saved reading copy. Capture errors now explain when to update Atlas or when a media stream cannot be saved.

Extract the ZIP, replace the files in your existing unpacked extension folder, then select Reload in chrome://extensions. No new permissions are required.

# Save to Atlas 0.7.4

Printed captures now carry publisher dates from article metadata to Atlas 1.1.4. Replace the unpacked extension folder and select Reload in chrome://extensions. No new permissions are needed.
## 0.7.3 — 2026-12-09

- Publish the refreshed Atlas icon and consistent light/dark styling for custom capture, errors and extension updates.
- Check updates against the unified public frontier-atlas repository after its rename.
- Keep capture behavior, permissions, native protocol and extension identity unchanged. Updates remain manual for unpacked installations; Reload uses the updated files and protects active captures.

## 0.7.2 — 2026-12-09

- Capture the visible state of ChatGPT-hosted sites from the open browser page, retaining directory entry labels and visible profile content instead of producing a blank PDF. Unloaded records and hidden states are explicitly outside the capture.
- Fix compressed images in cleaned reading PDFs by removing lazy-image size placeholders after pinning the loaded image source.
- Add fixture coverage for hosted-page routing, blocked direct imports, snapshot content and PDF image proportions. Pair with Atlas 0.12.0 for Inbox article formatting and stylesheet-defined SVG charts.
- No new permissions, extension identity or native protocol changes. Existing captures require recapture; unpacked extension updates require replacing the folder and Reload.

## 0.7.1 — 2026-12-07

- Fix Download video / audio on public X posts whose player exposes only a blob/HLS stream: resolve the selected post's highest-quality direct MP4 through X's public embed metadata, without requiring playback.
- Add narrowly scoped `cdn.syndication.twimg.com` host permission. Reloading the development extension may require accepting Chrome's permission notice.
- Retain the selected RedNote post's publication label and timestamp during automatic media capture; pair with Atlas 0.11.1 for media attachment and safe source-integration diagnostics.
- Cover the reported post, multiple-video selection, source ownership, invalid/unavailable metadata, response limits and navigation races. No stream assembly or protected-media support is implied.

## 0.7.0 — 2026-12-04

- Download direct video/audio from the selected page, including RedNote blob-player sources.
- Automatic RedNote media attachment with an updated Atlas backend; public desktop 0.11.0 does not include that backend change.
- Adds Chrome downloads permission.
- Regression coverage for source ownership, navigation races, media validation and download failures.

## 0.6.3 — 2026-11-28

- Fix scrolling screenshots failing with “Failed to fetch” under extension CSP.
- Capture Hugging Face Space article scrolling in a temporary tab, preserving the wrapper URL.
- Add scoped hf.space host permission; updated desktop resolves automatic Space imports for extension and Inbox.

## 0.6.2 — 2026-11-24

- Fix scrolling capture failing with Chrome’s “Value is unserializable” error. Optional scroll coordinates are omitted when not needed.
- Add serialization regression checks for scrolling, Google export, URL import, PDF upload and progress cleanup.
- Permissions, extension identity and desktop compatibility are unchanged.

## 0.6.1 — 2026-11-23

- Compatibility release alongside Atlas 0.8.0. Capture behavior, permissions and native protocol remain unchanged.
- Large-PDF extraction and original-page display in Study are desktop improvements; previously saved PDFs do not need recapture.

## 0.5.1

- Show visible elapsed-time progress while Atlas retrieves a source, including large Google documents.
- Warn before leaving the page while retrieval is running (subject to Chrome restrictions).
- Remove status before PDF/screenshot fallback; closed tabs do not cancel backend retrieval.

## 0.5.0 — 2026-11-19

- Gmail Automatic capture saves a clean PDF of loaded conversation messages, including headers/dates; excludes navigation and compose drafts. Collapsed/unloaded messages and attachment omissions are labeled.
- Google Docs/Sheets/Slides consult installed source integrations before browser export. Failed browser PDF export falls back to a clearly labeled scrolling screenshot.
- Scrolling screenshots stitch the main rendered scroll pane with overlap removal, bounded canvas memory and original scroll-position restoration. Hidden tabs/slides/columns and virtualized content may be omitted.
- Check for updates and reload from the extension menu. Unpacked installations still require replacing/downloading files manually; no automatic self-update claim.
- Native protocol v2 and extension identity unchanged. Atlas 0.5.0 adds independent Google Drive plugins and accurate scrolling capture provenance.

## 0.4.1 — 2026-11-19

- Explicit Print to PDF now uses the same cleaned-page fallback as Automatic when Chrome blocks debugger access to another extension. Regression coverage checks success and cleanup without upload on failure.

## 0.4.0 — 2026-11-19

- Google Docs/Slides/Sheets browser-session PDF export.
- Focused Slack, Google Chat and GitHub capture with explicit loaded-content coverage.
- Expand nested scroll panes for print, preserve wide content, restore source after capture.
- One-click Automatic retained; right-click Print, visible Screenshot, selected-text and Custom capture.
- Custom title/text and pasted/dropped/chosen attachments; one artifact, negotiated custom capture support.
- Explicit per-website defaults. Added contextMenus/storage permissions.
- Distributed as an unpacked folder and ZIP in iCloud. New custom/screenshot modes require an Atlas build advertising customCapture; protocol v2 and extension identity stay unchanged.

## 0.3.0 — Desktop native capture
- Replace localhost-tab transfer with a narrow native-messaging desktop bridge; wake the app on capture.
- Pin graph destination and honor whole-graph read-only mode.
- Preserve API-first imports, original PDFs and browser PDF fallback.
- New stable extension identity: reinstall once using Load unpacked. macOS desktop bridge required; older 0.2.x extension releases remain available.

## 0.2.2 — 2026-11-18

- Capture original PDF files through the clicked tab’s browser session instead of printing Chrome’s PDF viewer.
- Validate source bytes and size; explain blocked/invalid downloads without saving a false PDF.
- Negotiate originalPdfUpload with Atlas; no new host permissions.

## 0.2.1 — 2026-11-17

- Clean article-only reading layout for fallback PDFs, excluding site navigation and sidebars.
- Preserve article tables/images with consistent typography, margins and page-break styling.
- Keep whole-page fallback when article detection is uncertain; do not modify source tabs.
- No new permissions or protocol changes. Existing saved PDFs require recapture.

## 0.2.0 — 2026-11-17

- Prefer Atlas dedicated URL importers before printing; ordinary pages retain PDF capture.
- Negotiate optional URL-import capability without breaking v1 app compatibility.
- Keep API failures explicit; no silent PDF fallback after a supported importer fails.
- New ingestions trigger background topic suggestions in current Atlas, retaining explicit Apply.
- No additional extension permissions; credentials stay in the app.

# Save to Atlas releases

## 0.1.1 — 2026-11-16

- Handle Chrome refusing debugger access when another extension injects a frame: print a sanitized, scriptless copy in an extension-owned temporary tab instead. The source tab is not changed.
- Printable copies visibly disclose omitted frames/interactive content.
- Show failures in a readable error tab instead of relying only on a badge tooltip.
- Retain wire protocol v1 and existing permissions.
- Vendor DOMPurify 3.4.18 with license for safe snapshot sanitization.

## 0.1.0 — 2026-11-16

- Explicit one-click desktop page-to-PDF capture and local upload.
- Protocol v1 handshake before capture, bounded source metadata and PDF size.
- Independent release ZIP, dependency-free tests and compatibility contract.
- Requires one-time manual installation and debugger permission.
- Live capture validation pending user installation; offline contract tests cover the Chrome adapter and main-app upload path.

## 0.5.2
- Bound source-page progress injection waits to 500ms so a hung page cannot indefinitely block capture/cleanup.
- GitHub update checks fall back to the fixed public release feed on API 403/429.
- Pair with Atlas 0.6.0: save confirmation follows durable capture, without awaiting artifact-window loading or summary/topic enrichment.

## Unreleased

- Preserve visible Voyager figures as still images within the searchable article PDF. The extension checks the selected tab during capture and restores the starting scroll position.
