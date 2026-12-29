# Atlas Integration Developer Kit

Give this kit to the coding agent on the target computer. It contains three independent integration surfaces:

- **llm-provider/**: model-provider plugin scaffold, versioned generation/conversation contracts, model catalog, encrypted credential conventions, all-available conversation-tool policy, optional authenticated Slack/GitHub/internal URL capture, and an optional generic bridge launcher. Install finished provider.json plugins through Atlas Settings → App → Developer integrations.
- **inbox/**: external ingestion producer contract, runnable enqueue example and tests. Works with any managed local folder, including Google Drive. It hands off URL envelopes; current v1 does not ingest raw local PDF/media files. Ingestion producers run independently and are not installed as model plugins.

Start with the README in the relevant folder. No Atlas source checkout or npm packages are required. Use Node24+. Validate with `node llm-provider/verify.mjs` and `node inbox/verify.mjs`. Never embed personal credentials or modify Atlas's canonical graph/artifact storage as an integration mechanism.

Provider API v1 and Inbox envelope v1 are separately versioned. A new integration must target supported contracts, fail clearly on unsupported capabilities and keep its own upstream secrets/configuration outside the synced library. Data belongs to the selected graph, identified by UUID; a graph's readable folder suffix is not permission to infer another graph's identity.

## Google Drive plugin
`google-drive/` is a separately installable Google Drive CLI/API adapter for Docs, Sheets and Slides, with no LLM requirement. It supports content, metadata and comments using local authentication, alongside any model provider. See its README and runnable fixture.

Projects agent launchers: `llm-provider/agent-launcher/` contains the optional API v1 native-client manifest and example. It supports a private Codex, Claude Code, Antigravity or Grok executable with literal argument prefixes while inheriting session management and context sharing.

For project memory and Dream Flow, follow **Project memory and Dream Flow** in `llm-provider/README.md`. The API v1 generation adapter handles all four memory purposes. Run `node --test llm-provider/verify.mjs` offline after adapting it.
For a connected custom project agent, see `llm-provider/custom-agent/README.md` for tracked history and optional isolated consultation, including a stateless implementation when native forks are unavailable.
