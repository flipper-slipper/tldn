# PDF and PNG relationship-label fix

This review package includes the latest Conversation Workspace changes and corrects exported text obscured by architecture blocks.

## Changes

- Component cards and frame titles now reserve screen space before relationship labels are placed. Captions only render if a collision-free location exists.
- Full relationship descriptions and endpoint names are printed in a separate, paginated section after each architecture view in the PDF. Dense diagrams no longer need to fit long captions between components.
- Short relation captions can still appear on diagram pages when there is sufficient space. Missing captions are not lost: the relationship index has the complete description.
- PDF, PNG share the corrected diagram renderer. Component text is clipped to its own card bounds.
- Frames draw behind arrows and component cards so connected lines are not accidentally erased by a filled frame.
- Added tests for export-caption collision handling.

## Test on Windows

From the extracted tldn-main folder, run:

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run build:plugin
```

Then start `RUN_CLAUDE_LOCAL.cmd`, open Acme Shop, and export both PNG and PDF. PDF diagrams with relationships now have relationship-list pages after the diagram pages; check both and confirm long labels no longer cross boxes.

No GitHub changes were made.
