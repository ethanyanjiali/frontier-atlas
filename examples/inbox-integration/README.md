# Atlas Inbox integration contract v1

Build an external producer that writes to an Atlas graph's intake folder. It can run beside Google Drive, iCloud, OneDrive or a normal local folder. Atlas consumes local files; it does not require a cloud API. No LLM provider plugin, Atlas source checkout, localhost token or credential access is required for this handoff.

## Task for the agent on the destination computer
1. Ask the user which installed Atlas library and graph to target. Use the graph's intake path from Settings/Workspace documentation; default is `<library root>/Inbox/<graph-name-slug>--<first-8-UUID-characters>`. Do not invent a graph UUID or infer identity from name alone. A Google Drive managed local library uses exactly the same layout. Configure Drive so the intake folder is available locally, not cloud-only placeholders.
2. Adapt the producer in `enqueue.mjs` to your upstream feed/email/service. It writes a complete temporary file then atomically renames it. Use a stable intake UUID for retrying the same source, and a new UUID for a genuinely new capture. Credentials for the upstream service stay outside the library and envelope.
3. Run `node verify.mjs`. Then enable a fixture-based integration test on that installation before pointing at a real graph. Poll conservatively; do not create an unbounded backlog or rewrite existing input files.
4. Atlas checks when the graph backend starts, every five minutes while it remains running, and on entering Inbox. Only one desktop should collect the shared folder. The app need not be open on the phone, but desktop Atlas must be running and the destination graph opened once in that session.

## Supported wire format (version 1)
A direct file named `<unique-name>.atlas.json`, UTF-8, at most 16 KB:

    {"version":1,"id":"11111111-1111-4111-8111-111111111111","url":"https://example.com/article","sharedAt":"2026-11-19T00:00:00Z"}

`id`: 16–80 ASCII letters/digits/hyphens; use UUID. `url`: http(s), at most8192 characters, no embedded username/password. `sharedAt`: optional ISO datetime, provenance only. Alternatively `.atlas.txt` contains one URL; JSON is preferred for producers because the stable ID survives filename changes. Files starting with dot, nested paths, symlinks and other extensions are ignored. Files newer than two seconds wait for the next pass. The producer must place the envelope directly in the graph's intake folder. Never copy a partially written file into the final name.

Version1 is a **URL handoff**, not a raw-PDF/image/audio/file uploader. A URL can point to a PDF that Atlas can fetch normally. Do not put a local filesystem path into `url`, or drop raw PDFs and claim they are ingested. A future file-ingestion adapter needs a separately versioned contract plus bounded payload size, content hashes, path/symlink validation and crash-safe payload cleanup; coordinate that with the Atlas agent instead of mutating Atlas's internal stores. This limitation is explicit so another agent does not silently lose files.

## Review and lifecycle semantics
- Atlas captures/preserves bytes and generates title/summary/topic suggestions using its configured source/model integrations. Provider integration is separate from ingestion.
- Pending captures are only in Inbox: they are not published to the artifact store, topic timelines, recent work or general agent search.
- Opening an item marks Inbox attention state read; it stays pending. Red badges count unread review/error items. Artifact read flags are separate.
- Keep publishes the saved artifact without refetching, then clears the review receipt. Discard removes the pending review item and trashes only still-pending captured content. Already-published duplicate artifacts are never deleted by Inbox discard.
- Successful capture commits artifact bytes/metadata and a durable review receipt before deleting the matching unchanged transport file. Failure retains the envelope for retry. Missing input after success is normal, not a reason to resend it. Stable intake IDs prevent duplicate captures after an interrupted cleanup; an intake ID may not be reused for another URL.
- Review state is owned by Atlas. Do not read/write its graph.json, Artifacts/index.json, Inbox/state.json or credentials. Do not use internal JSON edits as an integration API. Export/import retains private pending data; public snapshots exclude it.

## Example
`node enqueue.mjs "/path/to/Google Drive/Atlas/Data/Inbox/AI--11111111" "https://example.com/article"`
The path is chosen/configured once in your producer. Thereafter its share/import command should not ask the user to select a folder each time. Your producer owns upstream scheduling, filtering and retries before handoff; Atlas owns fetching, enrichment and review after handoff.
