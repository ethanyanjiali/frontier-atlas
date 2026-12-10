# Save to Atlas 0.6.3 — Space capture and scrolling screenshot fixes

- Fix scrolling screenshots failing with “Failed to fetch” under the extension content security policy.
- Resolve Hugging Face Space article content and capture its scrolling surface while preserving the original source URL.
- Preserve article formatting and handle print-preview media without blocked remote playback requests.
- Add regression coverage for Space resolution, screenshot transfer and print-preview behavior.

Use with Atlas desktop 0.11.0. Load the extracted versioned folder through Chrome's Load unpacked action. The extension identity remains unchanged. This release adds scoped hf.space access; Chrome may require permission approval. Videos and interactive applications are not archived as playable offline media. Chrome Web Store publication is not included.
