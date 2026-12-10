# Save to Atlas 0.6.0 — More faithful article figures

- Preserve computed SVG fills, strokes and text so technical diagrams retain their colors.
- Include article hero images outside the main text container and preserve displayed image proportions.
- Snapshot supported interactive figures with their current visible values and styles; retain a static readable representation in the saved PDF.
- Continue the existing one-click capture and optional print, screenshot, scrolling screenshot and custom modes.

Use with Atlas 0.7.0 for the latest source preview and X API image support. Extension identity and desktop pairing are unchanged. Extract the ZIP, select the versioned folder in Chrome → Extensions → Load unpacked (or update the existing folder and reload). GitHub unpacked extensions do not silently install themselves. Only loaded source content can be captured; private or virtualized pages may still need an alternate capture mode.

Validated with offline capture tests and an isolated Chromium capture-layout fixture. No new extension permissions.
