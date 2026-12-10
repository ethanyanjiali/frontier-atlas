# Save to Atlas 0.7.2 — Hosted pages and image proportions

- Capture the visible page state of ChatGPT-hosted sites from the open browser tab, including directory entry labels and visible profile details. This avoids blank print output or failed direct URL retrieval for browser-rendered pages.
- Preserve image proportions in cleaned reading PDFs. Removing stale lazy-image sizing hints prevents landscape and portrait images from being squeezed into a placeholder size.
- Add fixture tests for hosted-page capture and actual printed image proportions.

## Install and compatibility

Extract the ZIP and load its folder in chrome://extensions. To update an unpacked installation, replace its folder and click Reload. Permissions, stable extension identity and native protocol are unchanged from 0.7.1.

Use Atlas 0.12.0 for the accompanying Inbox formatting, SVG chart and source capture fixes. Existing saved PDFs are not automatically rewritten; recapture affected pages after updating.

Hosted-page capture includes only the currently displayed state. Hidden profiles, unloaded records and other interactive states are not captured, and access restrictions are not bypassed. Offline fixtures and isolated desktop checks do not certify every website or installed Chrome profile. Chrome Web Store distribution is not included.
