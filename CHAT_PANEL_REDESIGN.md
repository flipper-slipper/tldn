# VibeBlocks: Conversation Workspace Review

## What changed

The old inspector had architecture details, a long legend, review suggestions, a chat transcript, and the chat composer in one vertical column. On laptop screens this compressed and overlapped content. The inspector now has four distinct tabs:

- **Details** for the selected node or connection, including full relationship descriptions and code references. Text is larger and connections have readable, explicit type labels.
- **Chat** for the Claude conversation and a compact composer. The transcript is the only scrolling area in this tab. Enter sends, Shift+Enter adds a line. Sending clears the draft immediately. The user message appears in the transcript and Claude's pending response is shown in one place. It is not duplicated as a separate “Sending…” line below the composer.
- **Review** for map-linked suggestions. Selecting an annotation pin opens the Review tab; choosing a suggestion focuses the diagram. An empty state explains how to ask for suggestions.
- **Key** for the diagram legend and the meaning of request/event/data/command/other relationships. No unlabeled colored dots are needed.

On narrow screens the panel continues to sit beneath the architecture map. Tabs preserve state across switches; chat history stays in the parent component. The tabs support Left/Right arrow navigation and Home/End.

## How to test in Windows

1. Extract this ZIP; open PowerShell in `tldn-main`.
2. Run `./RUN_CLAUDE_LOCAL.cmd` (or `npm.cmd ci`, `npm.cmd run build:plugin`, then `cd example-projects/acme-shop` and `claude --plugin-dir "..\\..\\plugin"`).
3. In Claude Code, run `/vibeblocks:map` and open the new browser link. Close old map tabs so you're not looking at the previously built plugin.
4. Open **Chat**. Type `How can I improve my code?` and press Enter. Confirm that the input clears immediately, your message appears once, and Claude's thinking/answer appears in the same conversation. If the agent cannot answer, the error should display in that reply, not overwrite your draft with a stale “Sending” state.
5. Open **Details** and select an arrow. Read the full description and verify the relationship type is large enough to read. Open **Key** to see the legend.
6. Ask Claude to link code improvement suggestions to the map. Open **Review** and click a suggestion. Confirm that the map focuses on its target, without placing suggestion cards over the diagram.
7. Resize the browser to narrow and tall layouts. Check that the tabs and Send button remain visible without covering the diagram or other controls.

## Tests performed in this environment

- TypeScript/TSX syntax parsed successfully with TypeScript's parser.
- `node --test test/conversation-workspace.test.cjs` provides local UI contract checks without external dependencies.
- Full typechecking, Vite build, and live Claude Code browser testing **were not available in the build environment** due to missing package contents and unavailable npm registry access. The Windows launcher performs a full build from source with local npm.

## Unchanged

This update does not change how Claude Code connects to the project, what gets sent to the model, the underlying architecture engine, or the export functionality. The map never publicly publishes code by itself.
