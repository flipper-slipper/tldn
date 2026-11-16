# VibeBlocks: Chat navigation and PDF readability review

This is a local review ZIP. No files were pushed to GitHub, and the local Claude agent still requires its own credentials.

## Changes in this version

1. **ChatGPT-style question navigation.** A narrow rail of dots sits at the right edge of the Chat transcript. Click the ellipsis or a dot to expand a scrollable list of questions in the panel itself; choosing a question jumps to that message. The list never overlays the diagram, and does not obscure the composer.
2. **The user controls the panel tabs.** Clicking nodes, connections, numbered suggestions, and links embedded in a Claude reply selects/focuses the diagram location without silently changing Chat to Details or Review. Details, Chat, Review and Key continue to be available as explicit tabs.
3. **Reading position is preserved.** A conversation-scrolling record lives above the tab's render lifecycle. Switching tabs and returning to Chat restores the user's prior scroll position. Streaming replies scroll to the latest message *only if the reader was already near the bottom*; jumping back to an old question keeps the reader there.
4. **Selected context is visible while chatting.** A subtle label in the composer names the block or relationship selected for the next question.
5. **Clearer code explanation.** Replaced the term "symbol's source range" with plain language explaining that highlighted lines belong to the selected code element.
6. **PDF/PNG export collision safety.** The diagram export places abbreviated edge labels only where there is room. Connection text that cannot fit is omitted from the diagram, but complete labels and relationship endpoints are printed on extra "Relationships" pages in the PDF. Component text is clipped to its own card, not painted across other cards. This addresses the screenshot of arrow text behind component boxes.

## How to test on Windows (Acme Shop)

Extract the ZIP and run from inside `tldn-main`:

```powershell
.\RUN_CLAUDE_LOCAL.cmd
```

The launcher runs `npm ci` if necessary, rebuilds the updated plugin, opens Claude Code in `example-projects/acme-shop`, and does **not** publish anything. In Claude Code run `/vibeblocks:map`, then open the newly generated local map URL; **close any older VibeBlocks map tabs**.

Try this sequence:

- Open Chat, ask three questions about the Acme Shop architecture.
- Scroll upward in the transcript and click a map block. Chat should stay visible and at the same position.
- Click a `[[node:...|...]]` or `[[edge:...|...]]` linked phrase in a Claude reply, if one is present. The diagram should focus the target while Chat remains open.
- Switch manually to Details, then back to Chat. You should return to the position you left.
- Click any right-edge dot or the ellipsis, select an earlier question from the list, then ask another question. The transcript should remain at that older question until you scroll down yourself.
- Export the architecture as PDF. Verify that connections do not cover component boxes and that any long relationship details appear on subsequent relationship pages.

## Verification and limitations

- Targeted Chat and PDF layout regression checks pass.
- A browser-generated Acme-style PDF passed validity/render inspection with two pages (diagram + relationships). PNG was generated successfully too.
- Source TSX/TS transpilation diagnostics pass.
- Full npm compilation is not verified here, because the available dependency installation is incomplete. This package intentionally ships **source**; use the launcher to rebuild locally.
- The UI does not yet restore a complete model Undo/Redo timeline; this version does not claim to fix that separate regression.
