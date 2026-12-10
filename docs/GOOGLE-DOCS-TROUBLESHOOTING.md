# Debugging Google Docs capture

Keep internal document URLs, contents, credentials and raw CLI logs on the authorized computer. A diagnostic code, Atlas/extension/plugin versions and which step failed are usually enough to identify the next check.

## Separate the two retrieval paths

Chrome **Automatic** first asks Atlas whether an enabled source integration handles the URL. When one does, its retrieval result is authoritative. A plugin failure is reported; it does not silently switch to an unauthenticated fetch or browser export. When Atlas explicitly reports unsupported, the extension tries Google PDF export in the clicked tab's browser session.

Artifact Store **Add URL** uses the backend/source integration. It does not inherit Chrome's Google login. Thus the same failure in Automatic and Add URL can come from a shared integration, even while the document opens in Chrome. This is a routing explanation, not proof that a particular failure is authentication-related.

## Checks on the internal machine

1. In the same Google account/profile, open the document and try **File → Download → PDF**. If it fails, investigate that account's access, export restrictions or network first. If it succeeds, a local PDF upload is a separate capture path; it will not include all API-only metadata/comments.
2. In **Atlas Settings → App**, check which enabled integration claims `docs.google.com` / `drive.google.com`. There should be one matching source integration. Check its approved version/configuration; a changed plugin file requires reapproval. Model-provider login is not automatically source-integration login.
3. Run that plugin's documented read operation locally using the same configured account and actual CLI/API contract. The Google Drive kit's command is a placeholder, not a universal command to copy. If the CLI fails too, fix its authentication/access/service first. Do not send its raw output or private URL to a public troubleshooting service.
4. If the CLI works in Terminal but Atlas fails, check the configured absolute executable path, required environment, bridge startup/authentication, VPN/proxy and runtime certificate trust. A GUI application does not necessarily inherit a terminal's PATH or environment. Check a declared bridge's diagnostic status in Settings; direct CLI errors must be investigated locally in that integration.
5. Retry Add URL and Automatic after loading the updated backend. Report the safe `CAPTURE_*` code and whether browser PDF export and the integration's own read operation succeeded. No document link is needed.

## Diagnostic codes (December 7 working tree)

| Code | Meaning / next check |
| --- | --- |
| `CAPTURE_PLUGIN` | Integration could not load; inspect approval, installed files and configuration |
| `CAPTURE_BRIDGE` | Declared provider/source bridge did not become ready; inspect Settings diagnostics |
| `CAPTURE_EXECUTABLE` / `CAPTURE_PERMISSION` | Executable missing or could not run; check absolute path and OS permissions |
| `CAPTURE_AUTH` / `CAPTURE_ACCESS` | Integration reported HTTP 401 / 403; check its account and source permissions |
| `CAPTURE_PROXY` / `CAPTURE_RATE_LIMIT` | Reported HTTP 407 / 429; proxy authentication or rate limiting |
| `CAPTURE_DNS` / `CAPTURE_NETWORK` / `CAPTURE_TLS` | Known resolver, connection or certificate-validation error; check the integration runtime's network configuration |
| `CAPTURE_TIMEOUT` | Source request or integration deadline expired |
| `CAPTURE_FORMAT` | Integration returned empty, unsupported or invalid normalized capture data |
| `CAPTURE_INTEGRATION` | Integration threw an unclassified error; inspect its local CLI/bridge diagnostics |
| `CAPTURE_FETCH` | Other URL retrieval failure; no more specific safe structured cause was available |

These codes preserve known error names/codes and HTTP status numbers, including bounded nested causes. They do not infer access errors from stderr text or arbitrary process exit numbers. Plugins that discard structured errors internally can still produce only the generic integration code. Plugin authors should retain standard `error.code`, `error.status` / `statusCode`, or a structured `cause` before Atlas sanitizes the user-facing failure. Do not return credentials, command output or private source text as error messages.

Existing specific Atlas validation/HTTP errors remain unchanged. Failed retrieval creates no artifact and does not replace a saved original on refetch. Browser/native transport passes the safe message through without a protocol or extension update. These backend changes must be present on the failing machine: use **Refresh Atlas** with its updated approved source checkout, or install the updated packaged desktop version. Reloading Chrome alone cannot update the Atlas backend.

## Verification boundary

`lib/capture-errors.test.mjs` exercises safe classification and redaction. `modules/provider-plugins/capture.test.mjs` covers deadline/normalization failures. `modules/artifacts/capture-failures.test.mjs` runs the plugin → capture → store → authenticated request handler → desktop native adapter → extension path with synthetic Google URLs, checking that failures neither save content nor trigger fallback. Ordinary fetch/refetch fixtures preserve existing bytes. No internal document or live Google account is used; the underlying private retrieval failure still needs the local checks above.
