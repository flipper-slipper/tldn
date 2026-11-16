# VibeBlocks layout / interaction review

This package is a **local source review**, based on `VibeBlocks_Chat_Triggered_Map_Review.zip`. Nothing is published or pushed to GitHub. The original Claude-driven suggestions workflow is retained.

## Changes included

1. **Stationary overview.** Mouse-wheel and ordinary two-finger scrolling do not pan or zoom the canvas. Click-and-drag is disabled by default. Use **Pan off / Pan on** to opt into dragging the map. Pinch or the **+ / −** buttons to zoom. Zoom and focus are bounded so the entire model cannot disappear offscreen.
2. **Progressive connection details.** Connection descriptions do not appear as floating labels at initial fit. At more legible zoom levels, short labels appear only in free screen space. Positioning checks for collisions with all visible component boxes, the viewport, and earlier captions. Full relationship descriptions stay available in hover and the side panel at every zoom level.
3. **Nonoverlapping controls.** The top toolbar now takes up its own row above the canvas. Fit, pan lock, zoom, PDF/PNG export, Back a level, and Help cannot cover nodes or arrowheads. Help opens in the existing inspector column rather than overlaying the map; a selected Claude note also appears in that inspector, not in a popover over the drawing. The old floating drill pill and bottom guidance overlay were removed.
4. **Simpler visual language.** More deliberate dark/light theme tokens, clearer panel text and relationship chips, stronger selected/hover states, and less noisy connection annotations. Colored relationship dots, which had no obvious on-screen meaning, were replaced with explicit kind labels (`request`, `data`, `event`, etc.). Proposal states retain their different border styles and text labels.
5. **Responsive layout.** The toolbar wraps to new rows rather than covering the diagram at narrow widths, and the map fits after the viewport changes. Fixed height/overflow prevents the browser document from sliding the map during ordinary scrolling.
6. **Existing Claude chat/map linking retained.** Numbered insights and clickable relationships are still available. Claude must write grounded insights to the map tool for pins to appear.

## Build & Acme Shop check

This ZIP has updated **source**; the previously bundled `plugin/server/ui/index.html` belongs to the earlier version until you run a local build. On Windows, use Node >=22.22.3, extract the ZIP, then run:

```powershell
cd "$env:USERPROFILE\Downloads\VibeBlocks_Production_Layout_Review\tldn-main"
.\RUN_CLAUDE_LOCAL.cmd
```

The launcher installs dependencies when needed, executes `npm run build:plugin`, and starts Claude Code in `example-projects/acme-shop`. Run `/vibeblocks:map` or `/vibeblocks:open` in Claude Code. If the old browser tab stays open, close it and open the new map URL, or hard-refresh.

### Acceptance checks

- At initial fit, Acme Shop nodes and arrowheads are visible; labels don't cover any blocks.
- Ordinary mouse-wheel/two-finger scrolling leaves the map still. **Pan off** prevents drag movement.
- **+ / −**, **Fit**, and trackpad pinch zoom as intended; **Pan on** permits deliberate dragging.
- At close zoom, short arrow descriptions appear only where they don't overlap visible components or other labels.
- Selecting a connection shows its full title, direction, kind, and source references; relationship kind is written in the panel.
- Toolbar never covers the chart, even when it wraps on a small window.
- PNG and PDF exports work; chat-linked Claude insight pins still navigate to the relevant target.
- Check light/dark theme, 100% and 200% browser zoom, keyboard Tab/Enter, and reduced-motion preference.

## Verification performed here

The edited TypeScript/TSX sources parse without syntax errors using the TypeScript compiler API, and a small screen-space label placement test passes (overview hides captions; close-up labels avoid each other). The complete TypeScript typecheck, npm build and live Claude/browser end-to-end tests **could not be run** because npm dependencies could not be installed in this environment. This is not a certified production release; confirm the acceptance checks in your Windows setup before merging.
