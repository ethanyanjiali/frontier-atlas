# Save to Atlas 0.5.2 — Responsive progress and reliable update checks

- Progress overlays cannot indefinitely block capture when a source page is unresponsive.
- Update discovery falls back to the public release feed on GitHub API 403/429 responses; no GitHub credentials are required.
- Use with Atlas 0.6.0 for save acknowledgements that do not wait for artifact-window loading or background enrichment.

Extract the ZIP and load atlas-chrome-capture-0.5.2 through Chrome → Extensions → Developer mode → Load unpacked. Keep the extracted directory. Unpacked extensions cannot install downloaded updates automatically. Existing extension identity and capture modes are unchanged.
