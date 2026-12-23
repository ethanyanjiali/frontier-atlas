# Private agent launcher

For an unrelated CLI protocol use the [custom agent adapter](../custom-agent/README.md).

This ready-to-adapt API v1 plugin adds a Projects agent without changing Atlas’s selected LLM provider. Edit `plugin.json` for the installed client, then use **Settings → App → Install plugin** and Save. The example executable is a placeholder; Atlas does not install or download an agent for you.

`agent.protocol` is `codex`, `claude-code`, `antigravity`, or `grok`. `agent.executable` is an absolute executable path or a command name. `agent.args` is an array of literal prefix arguments, for example `["codex", "--profile", "company"]` for a company launcher. Never place credentials or shell scripts in these fields. Arguments are quoted individually; command substitution and shell operators are not executed.

The same prefix is used for initialization, interactive start/resume and progress access. The wrapper must forward all protocol arguments unchanged, preserve the supplied UUID, and preferably `exec` the native client so Atlas can identify its Terminal TTY. Node wrappers may place their script path in `args`. Extra private flags that follow a subcommand require a wrapper which translates the native argument array. Custom session protocols or GUI launchers are not part of this contract.

For private Codex authentication set `auth: "native"`: Atlas checks the client's login exit status and preserves its native configuration, while explicitly disabling tools for progress requests. Set optional `modelProvider: "company"` if your compatible Codex uses that configured provider ID. Omit these fields to retain the normal Codex ChatGPT-sign-in check. `auth` and `modelProvider` apply only to Codex. There is no fallback to public Codex, another vendor or API billing.

A compatible Codex must support app-server thread creation, `exec fork --ephemeral`, read-only/no-tool query flags and ordinary exact-ID resume. Claude Code must support the existing no-session-persistence/safe-mode report flags. Grok must support `--session-id`, `--resume`, and `export <UUID> <file>` (verified against 2.0.13). Grok progress uses an exported recent transcript summarized by Atlas’s LLM rather than adding a headless turn to the session.

You can add the same `agent` block to an existing model-provider plugin. Manifest and entry changes require reapproval through the existing trusted-plugin installer. Launcher definitions remain installation settings; Projects saves only `plugin:<id>` and the external session pointer. Disabled/uninstalled/changed plugins do not fall back to a different client. Disconnect the project to choose another one; existing files and native session histories remain in their original tools.

Activity monitoring inherits the native client’s default history location; a private wrapper using a different history layout may have only manual/time-based progress checks. The automatic three-day check remains available. Test your actual private build against the inherited flags before distributing the plugin. The fixture suite proves Atlas routing and isolation, not private-server authentication.
