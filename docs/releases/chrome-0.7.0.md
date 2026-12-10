# Save to Atlas 0.7.0 — Video and audio capture

- Right-click the extension and choose Download video / audio to save a direct media file through Chrome's save dialog. RedNote's blob player can resolve its underlying MP4 without playing the entire video.
- Automatic RedNote capture can save post text and original video/audio together in an artifact when used with the updated Atlas backend. Known RedNote CDN HTTP URLs upgrade to HTTPS; media is bounded to 256 MiB on that backend.
- Improved source detection, selected-post scoping, navigation checks and explicit download failures. Playlists and protected/ambiguous streams are not saved as fake media files.

## Install and compatibility

Load the extracted atlas-chrome-capture-0.7.0 folder in chrome://extensions. The extension identity is unchanged. Chrome requires the new downloads permission.

Direct downloads work independently of Atlas. Automatic RedNote media attachment requires Atlas source/backend changes dated December 4, 2026; the public desktop 0.11.0 binary does not contain them yet. Existing non-media capture modes remain available. No automatic transcription, HLS/DASH assembly or Chrome Web Store publication is included.

The example RedNote MP4 was downloaded and verified as 165.65 seconds with H.264 video and AAC audio. Offline regression tests cover media discovery, navigation changes and download initiation; a live Chrome save-dialog end-to-end test was not performed.
