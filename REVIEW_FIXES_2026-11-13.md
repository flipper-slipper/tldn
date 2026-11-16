> **Chat-driven update:** This package adds a Claude Code UserPromptSubmit hook plus a browser-chat plugin connection. Normal improvement questions can now generate map pins without `/vibeblocks:review`. See `CHAT_DRIVEN_MAP_REVIEW.md`.

# VibeBlocks: map interaction and Claude-guided walkthrough review

This is a **local review build**, not a Git commit, published plugin, or GitHub update. It is based on the uploaded `VibeBlocks_Windows_Fixed_Review.zip` and retains the previous action-plan fixes.

## Changes in this iteration

1. **Hover descriptions:** Node descriptions appear on hover or keyboard focus. Arrow paths and, importantly, the **visible arrow labels** now also show floating information. Tooltip positioning uses the diagram canvas instead of screen positions inside a transformed world, keeping the card within the viewport. The full arrow text and evidence remain available in the side panel.
2. **Long arrow labels:** Keeps 90-degree, continuous paths and a visible arrowhead, instead of carving a label-sized gap in the line. Labels are now short screen-space callouts beside the line so they remain readable regardless of zoom; hover to see the full connection details.
3. **Pan vs. zoom:** Mouse-wheel and normal two-finger scrolling **only pan**. Browser-recognized trackpad pinch (`ctrlKey` + wheel) zooms around the pointer and can still drill through levels if the user deliberately keeps pinching. `Ctrl+mouse-wheel` is technically indistinguishable from a trackpad pinch in browser `WheelEvent`; it will also zoom. Dragging on empty canvas still pans. `Fit map` resets framing.
4. **Export is always visible:** The `Export PNG` and `Export PDF` buttons are now in a floating diagram toolbar at upper-right, not in a crowded or hidden header. PNG exports the current level; PDF exports the computed levels. This uses the previous dependency-free export engine.
5. **Claude insights on the diagram:** Added `set_map_insights` and `clear_map_insights` MCP tools. The agent can associate up to eight suggestions with real node/edge IDs, validated against the current map. Notes live in the **project being analyzed** at `.vibeblocks/insights.json` and are displayed as **numbered pins**, plus clickable cards in the side panel. Clicking a pin/card selects the exact component/connection, switches levels if needed, and smoothly centers the diagram on it. The browser view checks for new notes automatically.
6. **Diagram-linked chat:** Browser chat renders links in Claude responses of the form `[[node:real-id|Friendly title]]` / `[[edge:real-id|Friendly title]]` as buttons that navigate the map. IDs are validated against the current model so links are not allowed to target fabricated nodes. The browser chat prompt encourages such references, and a `Review on map` action requests grounded architecture improvements and pins them to the diagram.
7. **CLI workflow:** New `/vibeblocks:review` command instructs the CLI agent to inspect the repo, save grounded insights and show the updated browser map. This is the intended CLI-to-map bridge; **ordinary terminal chat output cannot be automatically intercepted and transformed into interactive UI**. The agent must call `set_map_insights` or the user must run the new review command. No code changes are made by the review command.

## Build locally on Windows (required)

The package contains the **source edits**, not freshly rebuilt frontend/server bundles. Dependencies are not available in this build environment, so stale build outputs have been replaced by an explicit rebuild-required message. **Rebuild before testing**.

PowerShell:

```powershell
cd "$env:USERPROFILE\Downloads\VibeBlocks_Diagram_Interaction_Review\tldn-main"
node --version
npm.cmd ci
npm.cmd run build:plugin
cd .\example-projects\acme-shop
claude --plugin-dir "..\..\plugin"
```

Or run `RUN_CLAUDE_LOCAL.cmd` from the `tldn-main` folder to do the installation/build and launch. Close the previous Claude Code session first, so it does not keep using an older compiled plugin server.

In Claude Code:

```
/vibeblocks:map
/vibeblocks:review
```

The browser map should show numbered pins after Claude successfully calls `set_map_insights`. You can also click **Review on map** in the browser map's side panel. It can use a separate Claude Code session and may require a working Claude login and tool permissions.

Node.js **22.22.3 or later** is required by `likec4`. An earlier Node version might let `npm ci` or a partial build finish, but is not supported. This ZIP requires an npm install with access to the registry on the user's own machine.

### Manual QA checklist

- Hover an architecture **box**, arrow **path**, and arrow **label**. All three should show a floating description, even with the map panned or scaled.
- Check an extremely long arrow label, including at a small zoom. The arrowhead should remain visible and the text should truncate instead of covering the connection.
- Scroll normally and confirm it pans without zoom. Pinch a trackpad or Ctrl+wheel and confirm it zooms. Test double-click drill down and the `Fit map` button.
- Find **Export PNG** and **Export PDF** in the fixed toolbar. Open the downloaded files and inspect all diagram pages.
- Run `/vibeblocks:review` from the CLI with the map open; verify numbered pins appear in the browser within a few seconds. Select a pin and verify the relevant map level and component appear centered.
- Use the browser-side **Review on map** action. Check if Claude has permissions to call `set_map_insights`. Try the clickable links in its chat response.
- Refresh the browser and confirm the pin annotations remain while the project `.vibeblocks/insights.json` exists. Run `clear_map_insights` via the agent if needed to remove them.
- Validate all previously marked issues in `ACTION_PLAN_STATUS.csv`, especially with a keyboard and screen reader.

## Checks completed in the preparation environment

- Parsed/transpiled all changed TypeScript / TSX files with the local TypeScript compiler; no **syntax** diagnostics found.
- Executed a pure-code regression smoke test: continuous arrow path ends at the target node; saving, reloading, rejecting invalid IDs, and clearing diagram insights all passed.
- Existing PDF/PNG exporter has previously passed a Chromium export smoke test in the preceding review, but was **not retested with this iteration's live React UI**.
- **Not yet performed:** `npm ci`, full TypeScript typecheck, Vite build, full unit suite, VS Code build, or an actual Claude Code → browser walkthrough test for this iteration. They require dependencies and/or Claude Code unavailable in this environment. Do not treat them as passed.

## Known limitations

- Numbered notes are model-linked, not source-proven automatically. Claude must inspect the code, and the user should critically review the suggestions.
- Link/pin updates depend on Claude using the new MCP tool; normal CLI chat responses do not directly control the browser map.
- Browser pinching is reported as Ctrl+wheel, so the web app cannot reliably distinguish a trackpad pinch from Ctrl+mouse-wheel across browsers.
- The ZIP does not alter the three sample checkout issues marked out-of-scope in the earlier spreadsheet.
- Nothing in the ZIP creates, updates or pushes a remote Git branch.
