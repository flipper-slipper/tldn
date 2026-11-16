# VibeBlocks: chat-driven diagram suggestions

This review build keeps the usual Claude Code chat as the starting point. You do **not** need to run `/vibeblocks:review` or click a special review button to create suggestions.

## Try it with Acme Shop (Windows)

1. Install Node.js **22.22.3+** and Claude Code if you haven't already.
2. From this `tldn-main` directory run `RUN_CLAUDE_LOCAL.cmd` in PowerShell (`.\RUN_CLAUDE_LOCAL.cmd`). It builds the local plugin and opens Claude Code inside `example-projects/acme-shop`.
3. Use `/vibeblocks:map` **once** if no map exists. Keep the browser diagram open.
4. Ask Claude a normal question in the CLI, such as:

   - `What are the three biggest architecture improvements you'd recommend for Acme Shop?`
   - `Why does checkout talk to the payment provider? Is there a risk in this connection?`
   - `Walk me through how orders get created, and point out any fragile steps.`

5. When Claude offers code-grounded, component-level suggestions, it should call `set_map_insights`. Numbered pins and linked explanations appear on the existing diagram within a few seconds. Click a pin or the related suggestion card to focus the node or arrow. The link does not change on every update while the server is running.
6. You can also ask questions directly in the browser map's chat. Its independent Claude session has been updated to load the same local plugin, so it can call the annotation tools too.

## How this works

- `plugin/hooks/hooks.json` registers a `UserPromptSubmit` hook. Once the current project contains `.vibeblocks/model.yaml`, the hook adds a small instruction to ordinary Claude prompts: when Claude's response includes grounded architecture suggestions or multi-component explanations, write matching map insights too.
- The normal question is **not altered or replaced**. The hook runs locally and only reads its event JSON and checks for the local model file. It does not send data over the network, write to the repository, or execute a command from the user's prompt.
- The `set_map_insights` MCP tool validates all target IDs against the actual model/view and saves annotations into `.vibeblocks/insights.json`. The map polls for changes. Annotations replace the previous collection, rather than accumulating hundreds of old pins.
- The browser chat launches a separate Claude Code process with `--plugin-dir` pointing at the local plugin (when available), and the relevant VibeBlocks tools allowed. It sends instructions to link suggestions to the diagram as part of natural answers.
- The `/vibeblocks:review` command still exists as an optional shortcut, but is no longer the required trigger.

## Important limitations

- **Agent-mediated, not guaranteed:** Claude still needs to decide that the answer calls for diagram insights and successfully invoke `set_map_insights`. If it only produces prose, no automatic pins appear. Look for `set_map_insights` in Claude Code's tool activity when troubleshooting. This ZIP has not been end-to-end tested with an authenticated Claude session.
- New suggestions are **not code changes**. They do not grant approval to modify the repository, and `propose_change`/approval remains the correct workflow for proposed structural changes.
- A question unrelated to the architecture should not overwrite your existing pins. A model is needed before suggestions can be attached. For a brand-new project run `/vibeblocks:map` first.
- This is a source review package. `plugin/server/mcp.mjs` is a placeholder until `npm.cmd run build:plugin` runs locally. Use `RUN_CLAUDE_LOCAL.cmd`, or run `npm.cmd ci` and `npm.cmd run build:plugin` yourself.
- The browser-chat subprocess needs the local Claude Code CLI available on PATH and permission to use the MCP tool. Without those, it can still answer in prose, but cannot save pins.

## Local validation performed for this ZIP

- Hook lifecycle manifest parsed as JSON.
- Four Node tests covered active-map hook output, unmapped projects, invalid events, and portable plugin paths.
- Modified TypeScript/TSX files passed TypeScript syntax parsing.
- Full npm build and live Claude Code tests could not be executed in this environment because the pinned dependencies were not cached or available offline.
