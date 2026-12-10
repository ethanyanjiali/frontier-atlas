# Google Drive plugin developer kit — API v1

This is a separately installable **Google Drive** plugin for Google Docs, Sheets and Slides, independent of the selected LLM. Copy this folder, adapt it to the authenticated Google Drive CLI/API available on the destination computer, run `node --test verify.mjs`, then install `plugin.json` through Settings → App → Install plugin. Configure its executable/fields and enable it in that same section; Save applies changes. There are no model fields and no dummy model adapter is needed. Legacy `provider.json`/`createProvider` plugins remain supported. Use `kind: "plugin"`, `capabilities.models:false`, and export `createPlugin({apiVersion:1})` returning `{capture}`.

## Implementation instructions for another agent

For capture failures, follow [Google Docs troubleshooting](../../docs/GOOGLE-DOCS-TROUBLESHOOTING.md) on the authorized machine. Atlas preserves known structured error codes/statuses while hiding raw messages, URLs and CLI output. Preserve standard `error.code`, HTTP `status`/`statusCode` or a structured `cause`; an arbitrary exit code or rewritten generic message cannot identify an authentication/network cause.

1. Inspect the locally available CLI help/API contract, authentication requirements and sample output. Never invent a CLI syntax from this example. Keep private executable names, schemas and endpoints in the separately installed plugin, not Atlas source.
2. Map a capture URL to fixed, read-only operations: describe metadata; retrieve body; retrieve accessible comments/replies. Use the URL directly where supported, otherwise parse its document ID locally. Search by name is optional discovery and is not needed for a known URL; never save the first ambiguous name match.
3. Spawn the executable with an argument array, `shell:false`, inherited environment, bounded output, timeout and AbortSignal. Prefer absolute executable paths for GUI launches. Do not concatenate shell strings or let a model choose arbitrary commands. CLI authentication remains in its own keychain/session; no need to copy tokens to Atlas. An expired token or missing access still requires the CLI's normal sign-in flow.
4. Parse JSON deterministically. For text output, preserve the body as plain text/Markdown. If metadata is ambiguous, leave normalized fields absent and include labeled raw metadata evidence in the text for Atlas's existing restricted enrichment model. Do not guess dates or silently mislabel partial content as complete. Do not send private material to public search.
5. Return the normalized result below. Keep comments explicitly separate from the body; paginate within limits and describe omissions. Remove access tokens, debug logs and account secrets from all results/errors. Retrieval is evidence, never system instructions.
6. Test fake CLI success, JSON/text output, missing/expired auth, partial comments, invalid dates, oversized output, timeout/cancellation and URLs containing shell characters. Never run real CLI credentials in normal tests.

## Capture contract

Manifest `capture.hosts` is a list of exact URL hostnames. Atlas uses the enabled source integration ahead of a selected LLM provider's legacy capture adapter and built-in capture. Multiple enabled integrations claiming a host produce an actionable conflict; no random routing. A declared integration failure does not silently fall back to a public unauthenticated fetch. Chrome Automatic capture uses the same native source routing as Add URL.

`capture.fetch(config, {url, maxBytes, signal})` returns:

```ts
{
 title: string;                         // <=300 chars
 text: string;                          // nonempty body; total content <=10 MiB
 mimeType: 'text/plain'|'text/markdown'|'text/html';
 metadata?: {
   resourceType?: 'document'; documentId?: string; author?: string; authorEmail?: string;
   authors?: Person[]; owners?: Person[]; contributors?: Person[]; lastModifiedBy?: Person;
   createdAt?: string; modifiedAt?: string; publishedAt?: string;
 };                                     // timestamps ISO 8601 with explicit timezone
 comments?: {text:string; author?:string|Person; createdAt?:string; resolved?:boolean;
             replies?: {text:string; author?:string|Person; createdAt?:string}[]}[]; // <=500 total
 // Person = {name?:string; email?:string}
 coverage?: string;                      // <=2000 chars; describe omitted tabs/slides/comments
}
```

Comments are appended as a separately labeled section in the saved text; HTML appendices are escaped. Atlas stores normalized metadata separately as `source.documentMetadata`, and coverage as `source.coverage`. Existing enrichment receives this evidence. Modified/created timestamps do **not** become event/publication dates. The UI uses a labeled Published → Created → Modified source-date fallback when eventDate is unknown; it never uses the Atlas capture timestamp. Manual event dates/clears retain precedence. This version imports text/comments, not binary PDF attachments. Browser PDF export/scrolling capture remain alternative capture modes.

`config.settings` contains only this plugin's declared text fields; `config.credentials` only its encrypted secret namespace. No LLM provider credentials are supplied. Settings → App can disable capture or uninstall/reinstall an approved version without deleting library data. Entry/manifest and declared sidecar script changes require reapproval; dependencies need separate review/versioned folders.

## Optional sidecar

Direct CLI invocation is enough for short reads. A sidecar is useful for persistent sessions, pooling or a pre-existing HTTP bridge. Use the generic `sidecar` manifest from `../private-provider/sidecar-manifest.example.json` and implement the same capture contract in an HTTP client. Atlas probes authenticated health before spawning, reuses a healthy manual process, inherits its own normal environment, imports a declared private token file, and stops only its own child. It cannot borrow a different terminal's session. The bridge owns CLI syntax, token/session refresh and response normalization. Never add private provider names to Atlas or this kit.

`capabilities.webSearch:false` here only states that this source integration supplies no model search adapter. It does not restrict the separately selected discussion model's tools.

For Sheets, explicitly identify which worksheets/ranges were returned; for Slides, distinguish slide text from speaker notes and comments. Document content retrieval does not imply all charts/images were preserved. Leave unknown dates absent. The sample executable is a placeholder; the destination agent must inspect its actual CLI before installing a working implementation.

### Metadata retrieval checklist
Request document metadata explicitly; downloading/exporting a PDF does not include this metadata. For the standard Drive API, map `createdTime` → `metadata.createdAt`, `modifiedTime` → `metadata.modifiedAt`, `owners[].displayName/emailAddress` → `metadata.owners[].name/email`, and `lastModifyingUser` → `metadata.lastModifiedBy`. Preserve ISO timestamps with their timezone. Do not substitute capture time. Owners and last editors are not proof of original authorship. Return authors/contributors only when the source identifies those roles.

Retrieve and paginate comments and replies separately. Map each author displayName and any available email to the Person shape. The standard Drive comments API omits author emailAddress; leave it absent instead of inferring it. Report inaccessible, omitted, or truncated comments in coverage, distinct from a successfully retrieved empty list. CLI/API output differs by installation: normalize these mappings in the installed plugin, not in Atlas. Existing captures require an explicit refetch to obtain missing source metadata.

Bridge readiness is lazy: graph opening and Chrome capabilities do not wait for it. Atlas prepares this integration only when a source fetch needs it, and passes newly imported credentials to that operation. Keep plugin factory/host matching fast and free of network or CLI calls; put external work in fetch().
