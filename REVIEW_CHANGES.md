# VibeBlocks integration review package

This is an **offline review copy based on the uploaded `tldn-main(1).zip`**. Nothing has been committed or pushed to GitHub.

## Integrated features

- Added floating node and connection descriptions on mouse hover and keyboard focus. The original main-branch 90-degree edge routing is retained, rather than overwriting the entire App.tsx with the Lea branch.
- Replaced Lea's incomplete PDF exporter with a self-contained canvas-to-JPEG/PDF exporter. **Export PDF** creates one page for each computed view; **Export PNG** downloads the current diagram. Exporting does not navigate between views or depend on `html-to-image` / `jspdf` packages.
- Implemented the usability changes described in `ACTION_PLAN_STATUS.csv`: initial fit, keyboard navigation and labels, browser history, code-file link mapping, proposal validity checks and state feedback, readable code view, responsive and explainable side panel, contextual Help overlay, proposal change styling, and recovery text.

## Run and review

1. Unzip the archive and open this `tldn-main` folder in a terminal or editor.
2. Run `npm ci` to install the existing lockfile dependencies.
3. Run `npm run typecheck`, `npm test`, and `npm run build` from the project root. To test the packaged Claude plugin, also run `npm run build:plugin`; for the VS Code extension, use `npm run build:vscode`. The checked-in prebuilt bundles are unchanged until you build them.
4. Run `npm run dev` for the development demo, or use the existing README / RUN_WINDOWS instructions to open a live project map.
5. On the diagram, hover and Tab through boxes and arrows, then select or drill into one. Confirm the full map fits in both wide and narrow panes.
6. Try Export PNG for the current view and Export PDF for every level. Open the downloaded PDF and inspect its diagrams/labels. Test browser Back / Forward after changing levels and selecting code.
7. Open a component with more than one linked code reference and confirm each CODE link opens the correct file and symbol. Test missing and planned-file behavior separately.
8. Open a proposal, test Modify → Submit changes, Approve, and Reject confirmation with a disposable project before using a real repository. These controls send requests to an agent, not guaranteed completed mutations.
9. Check the responsive panel, code syntax contrast, Help flyout, and screen-reader announcements. The five "Test First" issues require participant testing and are not certified resolved by code changes alone.

## Validation performed in this review environment

- TypeScript and TSX source was parsed/transpiled successfully using the locally available TypeScript compiler (syntax check, **not** full project typecheck).
- The export utility was executed in headless Chromium with a representative two-node/one-edge model. The generated **two-page PDF** passed `pdfinfo` parsing as A4 and PNG was a valid 2380 × 1684 image.
- Full `npm ci` / Vite build / project unit tests **could not run** here because this environment cannot access npm's registry and the ZIPs do not include `node_modules`. Run them in your own development environment before merging.
- `ACTION_PLAN_STATUS.csv` preserves all 37 issue rows in the uploaded action plan. Issues marked partial or requiring user testing should not be treated as verified fixes. Three sample checkout issues were marked "Won't Fix" by the original action plan and intentionally remain outside this VibeBlocks package.

## Files changed relative to uploaded main

- `src/ui/App.tsx`: diagram interaction, help, proposal controls, code/source navigation, warnings, accessible labels, chat display, export buttons.
- `src/ui/styles.css`: hover card, overlays, proposal statuses, accessibility, contrast and responsive layout.
- `src/ui/export.ts`: new dependency-free PNG + multi-view PDF engine.
- `src/help.ts`: corrected and expanded instructions.
- `src/engine/types.ts`: proposal version metadata.
- `src/service.ts`: proposal version propagation and more precise code reference lookup.
- `ACTION_PLAN_STATUS.csv` and this review document.

## Important integration caution

This is a source-only ZIP. It contains no Git history, commit, branch, or automatic remote update. Review the diff and run the tests, then copy the files into **your own checked-out `main` branch** before committing/pushing manually. Do not extract the ZIP over an unrelated repository without reviewing changes.
