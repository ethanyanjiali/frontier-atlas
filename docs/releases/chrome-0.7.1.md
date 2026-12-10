# Save to Atlas 0.7.1 — X media and capture reliability

- Fix Download video / audio on public X posts whose player exposes only a blob or playlist URL: resolve the selected post's available direct MP4 from public embed metadata, without requiring playback. Multiple videos require selecting the intended video; unavailable or protected sources fail explicitly.
- Preserve RedNote publication evidence during automatic media capture, including the selected post's visible date and valid source timestamp. This lets Atlas estimate dates from saved evidence rather than share-link timestamps.
- Ship regression coverage for source ownership, quality selection, navigation changes, metadata limits, publication evidence and packaging.

## Install and compatibility

Extract the ZIP and load its folder in chrome://extensions. The stable extension identity and native protocol are unchanged. Chrome may ask you to accept the added permission for `cdn.syndication.twimg.com`, used only for public X video metadata.

Use Atlas 0.11.1 for automatic RedNote media attachments and the new source-integration error diagnostics. Those diagnostics are a desktop change; reloading only the extension does not update the backend or resolve private-document authentication. Existing saved captures are not silently rewritten.

Direct downloads use Chrome's save dialog. This release does not implement segmented-stream assembly, protected playback, audio extraction, transcription or automatic X video attachment. Offline tests cover adapter behavior; the reported public X source was probed successfully during development, but installed-profile permission acceptance and every website are not certified. Chrome Web Store distribution is not included.
