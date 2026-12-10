# HTTP infrastructure

`http.mjs` owns only `HttpError(message,status)`, `sendJson(res,status,value)`, and `readJson(req,limit)`. It has no graph/artifact imports or filesystem access. `application.mjs` exports `createApplication({port,handlers,assets,readAsset,logError?})`, a pure composition boundary for request dispatch, host/origin policy, asset allowlisting and error handling. Feature handlers and asset reading are injected. Importing/testing the handler never opens a server, reads user data, or starts a model. `server.mjs` supplies concrete dependencies and owns startup.

`assets.mjs` owns the explicit public frontend path/file/MIME allowlist, shared by local serving and read-only release composition. Generated snapshot/server output, configuration, saved data and arbitrary project paths are never part of this list.

Read JSON as bounded raw buffers and decode UTF-8 once after assembly. This preserves non-ASCII text split across network chunks. Send JSON errors with explicit status and no-store headers. API content/range streaming is owned by artifacts, not by this helper.

Key revision, 2026-11-15: Extract shared JSON infrastructure while isolating graph and artifact routes. Motivation: neither feature should import the other just to parse a request or return an error. Multibyte parsing has a regression test in `modules/artifacts/routes.test.mjs`.

Key revision, 2026-11-15: Extracted the injectable application handler to test dispatch and failure isolation without binding ports or loading user stores. Tests are in `lib/*.test.mjs`; shared in-memory HTTP fixtures live in `test/http-fixture.mjs`.

Deep-link shell contract (2026-11-15): `dist/page-routes.js` is a pure infrastructure helper shared with workspace navigation. Only declared node/artifact/chat/library paths fall back to index.html; APIs retain feature dispatch and unknown/private project paths remain 404. The HTML base href makes deep-link assets absolute. No arbitrary filesystem path is added to the asset reader.

`storage-paths.mjs` resolves the configurable absolute artifact directory from a data directory’s storage.json, falling back to its artifacts/ subdirectory only when configuration is absent. Invalid configuration fails within the artifact initialization boundary; no credentials or paths are served to the browser.

### 2026-11-18 — Portable data location
The current storage contract supersedes historical `.local`/browser-only paths above: atlasPaths resolves the selected graph's files under the visible Atlas/Data/Graphs/<UUID> library. Feature schemas and IDs stay unchanged. Presentation preferences/drafts and tile Undo now persist through the library state endpoints. Credentials remain local; legacy sources remain recovery copies. See [library documentation](../modules/library/README.md) for migration, graph isolation, failure boundaries and portable installation setup.

Shared visual rendering (2026-11-18): dist/html-visual.js is a pure shared presentation primitive exposed through the asset allowlist. It returns escaped iframe markup with an empty sandbox and restrictive CSP; it has no feature-state, filesystem or model dependencies. Both Understanding and discussion use it.
