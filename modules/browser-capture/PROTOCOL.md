# Desktop capture protocol v2

Chrome calls native host `local.atlas.capture` with `{version:2,action,...}`. Host registration allows only extension `cckbedhfglioiafefpnioniepbpdaefn`; credentials never enter the extension. Messages use uint32 little-endian byte length plus UTF-8 JSON; input is capped at 46 MiB (32 MiB PDF base64 plus metadata), replies are small. The local socket is mode 0600 within the app profile. The desktop retains its authenticated ephemeral HTTP backend; native IPC is a narrow adapter, not a general HTTP proxy.

- `capabilities` returns `{version:2,graphId,graphName,maxBytes,bodyReader:true}` for the selected graph, or an error if locked/unconfigured.
- `import-url` accepts `{graphId,url,readerOnly?}`. With bodyReader support, readerOnly restricts the request to a configured source reader. The bridge uses the fixed dedicated importer API and returns `{id}` or `{unsupported:true}`. Only unsupported sources fall back to printing.
- `upload` accepts `{graphId,data,metadata}` where data is base64 PDF and metadata retains capture v1 provenance. The desktop forces unlinked intake and automatic enrichment. Returns `{id}` after save and opens that artifact in the desktop app.
- All failures return `{error}`. No credentials, arbitrary local paths, arbitrary backend endpoints or executable commands can be requested. Caller-supplied graph IDs are validated against the selected library by the normal catalog resolver.

A newly launched app must finish setup before capture. Native registration occurs when the packaged macOS app opens; debug instances do not register a host. 0.2.x desktop binaries lack this bridge and cannot use extension 0.3.0. App and extension versions remain independent; protocol v2 is the compatibility contract.

## Report provenance (local development)

Both routes use the existing v2 `upload` action. Published Claude reports keep their public HTTPS viewer URL in the normal `chrome-print` capture field. Local HTML reports use `{"protocolVersion":1,"method":"chrome-print","local":true,"title":"Report"}` with a PDF and no `url`. The title is a nonempty file stem of at most 150 characters without separators or control characters. The desktop never receives a source path to open. Local captures bypass URL import and URL deduplication. Older backends may reject the missing URL and need refreshing.

---

# Atlas browser capture protocol v1

The extension and main app have independent semantic versions. Wire protocol major versions are negotiated separately; they do not have to share a release version.

1. Extension GETs `http://127.0.0.1:4173/api/artifacts/browser-capture` before attaching to the source tab. Expected response:

```json
{"application":"frontier-atlas","protocolVersions":[1],"uploadPath":"/api/artifacts/upload","maxBytes":33554432}
```

Unknown response fields are ignored. Select v1 only if advertised; cap print size at the smaller client/server limit. A 404 means update Atlas; no mutually supported version means update to a compatible pair. Never accept an arbitrary upload origin/path from this response.

2. Via a script running at the exact Atlas origin, POST raw PDF bytes to `/api/artifacts/upload`. Header `X-Artifact-Metadata` is percent-encoded JSON:

```json
{"filename":"article.pdf","mimeType":"application/pdf","autoTitle":true,"autoSummary":true,"nodeIds":[],"capture":{"protocolVersion":1,"method":"chrome-print","url":"https://example.com/article","title":"Article"}}
```

Response 201: `{"artifact":{"id":"UUID", "...":"other fields"}}`. Ignore additional response fields. Open `/artifact/UUID` in Atlas. No automatically assigned topic IDs. Invalid protocol is HTTP 426; invalid metadata 400; oversized upload 413. Errors use `{"error":"message"}`. Source URL records provenance only.

## Compatibility policy

| Extension | Supported wire protocols | Required main app |
| --- | --- | --- |
| 0.1.x | v1 | Any local Atlas advertising v1 |
| 0.2.x | v1 + optional URL import | v1 apps; API-first requires `urlImportPath` |

Additive optional fields keep v1. Removing/renaming fields, changing meaning, authentication or transport requires a new protocol major. Atlas should advertise both old and new versions during a migration; old extension releases continue using v1. Keep v1 contract fixtures in both sides' tests. Removing support requires explicit release notes and an intentional compatibility change. Never rely on matching repository commits.

Local-only v1 is not a remote/mobile authenticated ingestion API. Those can be introduced through a new negotiated protocol while leaving this desktop contract intact.

## Optional dedicated URL import (0.2.0)

Capabilities may add `"urlImportPath":"/api/artifacts/browser-capture/url"`. The extension accepts only that exact path, never an arbitrary returned endpoint. In an Atlas-origin isolated script it POSTs `{"url":"selected page URL"}` to the fixed path. Atlas responds 201 with `{"supported":true,"artifact":{...}}`, or 200 with `{"supported":false}` for ordinary pages. The latter alone permits Chrome PDF fallback. Non-2xx or malformed responses stop capture and display an error. Source selection and provider credentials remain server-owned. Existing PDF upload semantics and protocol version are unchanged.


## Optional original PDF upload (0.2.2)
Capability `originalPdfUpload:true` permits `capture.method:"chrome-pdf"` with PDF bytes obtained through the browser session. Method chrome-print remains unchanged. Old apps without the capability require an update for PDF-tab capture; normal-page capture stays compatible with v1. No arbitrary transfer endpoint is accepted.

## Optional custom capture capability
`capabilities.customCapture:true` advertises action `custom-capture`, still protocol v2. Request `{graphId,url,title,text,mode:'custom'|'screenshot'|'scrolling-screenshot'|'selection',files:[{name,mimeType,data}]}`; data is base64. At most eight files and 32 MiB decoded total, text at most 1 MiB, title 300 chars. Only HTTP(S) source URLs without credentials. Desktop forwards only `/api/artifacts/browser-capture/custom`, rejects read-only graphs, saves unlinked, returns `{id}`. A supplied title is preserved; empty title enables automatic generation. Unknown capability must produce an update message, never silently upload as PDF. Existing upload/import-url semantics are unchanged.

`custom-capture` mode `rednote-media` accepts exactly one file descriptor `{url,kind:'video'|'audio'}` instead of base64. The existing native bridge forwards it unchanged. Desktop restricts the source to RedNote/Xiaohongshu and the HTTPS media endpoint to rednotecdn.com/xhscdn.com, uses public-address-validated fetching, bounds media to 256 MiB and text to 1 MiB and validates MP4/MP3 headers before saving. Unsupported media, oversized responses and failed downloads create no artifact. No browser credentials are forwarded.
