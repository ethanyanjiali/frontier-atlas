# Bring an internal CLI to Projects

This example uses fictional commands. Adapt plugin.mjs to the CLI on your internal machine. No Codex, Claude Code, Grok or Antigravity compatibility is required. Keep the plugin ID stable across updates. Use a different ID for an unrelated session namespace.

1. Implement the two required methods below. Use a trusted executable with literal arguments and its own login. A terminal-only CLI needs a launcher that opens an interactive terminal and returns promptly. Atlas does not allocate a terminal for a custom plugin.
2. In Settings → App → Install plugin, select plugin.json, review and approve the code, fill in the executable path and save. Reapprove after changing the manifest or entry. The plugin can also be added to a model provider by including the agent manifest block and returning agent alongside conversation and generation.
3. In Projects → Agent, disconnect any current client before switching. Select Internal CLI, click Start and choose a working folder. Opening the project again reuses the saved session.

## Adapter API v1

Return an agent object from createPlugin or createProvider. Each method receives (config, request). The config contains this plugin's settings and credentials. Requests contain directory and an AbortSignal. Honor cancellation. Never return credentials, private context or shell commands as IDs. No secrets belong in arguments or logs.

- createSession receives name. Return {sessionId} within 60 seconds. Use a stable, case-sensitive string up to 2,000 characters without control characters or surrounding whitespace. If your CLI creates sessions on first launch, reserve a durable local ID and map it to the native ID in the plugin.
- openSession receives sessionId, contextFile and fresh. Start or resume the exact session and acknowledge with {sessionId, opened:true} within 60 seconds. Use the private CONTEXT.md path provided. Its contents include a revocable access token. Reread the file after Atlas restarts. A failed first open can retry with fresh still true, so make opening idempotent.
- Optional checkProgress receives sessionId and question. Return {sessionId,text} within 120 seconds using up to 48,000 characters from this session only. Do not continue the task. Omit this method if read-only checks are unsupported.
- Optional isRunning and focusSession receive sessionId and return a boolean within five seconds. Match the exact session. Return false if unavailable. Without these hooks, Open delegates to openSession.

Atlas retains project context, access revocation and progress summaries. An agent-only plugin does not change the chat provider. Plugins run trusted local Node code with the user's permissions.
