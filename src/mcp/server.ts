// VibeBlocks MCP server (stdio). The diagram is an MCP App: hosts that support MCP Apps (Claude,
// VS Code, ChatGPT…) render it in the conversation. In hosts that can't (Claude Code in a terminal),
// show_map opens the map in a browser tab instead, and returns its link with a text summary.
//
// The project folder comes from the tool's `path`, else VIBEBLOCKS_ROOT, else the current folder
// (Claude Code starts servers in the project folder).
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { getUiCapability, registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import { GUIDE } from '../guide';
import { applyProposal, discardProposal, getModel, getViews, mapSnapshot, mapSummary, proposeChange, readCode, resolveRoot, setMapInsights, clearMapInsights, updateModel } from '../service';
import { OPS_REFERENCE } from '../model/ops';
import { openInBrowser } from '../browser';
import { openInVsCode } from '../vscode-link';
import { helpMarkdown } from '../help';

const UI_URI = 'ui://vibeblocks/map.html';
const here = path.dirname(fileURLToPath(import.meta.url));

function uiHtml(): string {
  for (const p of [path.join(here, 'ui', 'index.html'), path.join(here, '..', '..', 'dist', 'ui', 'index.html')]) {
    try { return fs.readFileSync(p, 'utf8'); } catch { /* try next */ }
  }
  return '<p style="font-family:sans-serif">VibeBlocks UI is not built. Run <code>npm run build</code>.</p>';
}

const json = (x: unknown, isError = false) => ({ content: [{ type: 'text' as const, text: JSON.stringify(x, null, 1) }], structuredContent: x as Record<string, unknown>, isError });
const pathArg = { path: z.string().optional().describe('Project folder (absolute). Defaults to the folder the agent runs in.') };
const OpsArg = z.array(z.record(z.string(), z.any())).describe(`Operations, each an object with an "op" field and these fields ("?" = optional):\n${OPS_REFERENCE}`);

const server = new McpServer(
  { name: 'vibeblocks', version: '0.1.0' },
  { instructions: 'VibeBlocks shows the project as an interactive C4 diagram in the conversation. Call show_map when the user asks about the project structure or architecture, or after you change the model. When the user chats normally about architectural improvements, design risks, or explanations of components and their interactions, answer normally AND call set_map_insights with 1-6 grounded callouts anchored to real component or edge IDs. The map updates automatically with numbered clickable suggestions; no special slash command is needed. Do not add annotations for unrelated questions or invent references. Before implementing a feature, call propose_change so the user can approve it on the diagram. Call get_guide before drawing or changing the model for the first time.' },
);

/** Can the host draw the map in the conversation? VIBEBLOCKS_BROWSER=always|never overrides. */
function hostDrawsMap(): boolean {
  const pref = process.env.VIBEBLOCKS_BROWSER;
  if (pref === 'always') return false;
  if (pref === 'never') return true;
  return !!getUiCapability(server.server.getClientCapabilities() as any)?.mimeTypes?.includes(RESOURCE_MIME_TYPE);
}
/** projects whose map this server already opened in a browser (the tab keeps itself up to date) */
const opened = new Set<string>();
const launchBrowser = () => process.env.VIBEBLOCKS_NO_BROWSER !== '1';

registerAppResource(server, 'VibeBlocks map', UI_URI, { description: 'Interactive C4 diagram of the project' }, async () => ({
  contents: [{ uri: UI_URI, mimeType: RESOURCE_MIME_TYPE, text: uiHtml() }],
}));

registerAppTool(server, 'show_map', {
  title: 'Show architecture map',
  description: 'Show the project as an interactive C4 diagram (context → containers → components → code) in the conversation. Use when the user asks how the project is structured, where something happens, or to show a change you made or proposed.',
  inputSchema: { ...pathArg, focus: z.string().optional().describe('Element id to open the map on (e.g. a container id), optional.') },
  _meta: { ui: { resourceUri: UI_URI } },
}, async (args) => {
  const root = resolveRoot(args.path);
  const summary = mapSummary(root);
  let text = summary ?? 'This project has no VibeBlocks model yet. Call get_guide, read the code, then update_model.';
  if (summary && !hostDrawsMap() && openInVsCode(root, args.focus)) {
    text = `The map opened in the VibeBlocks panel in VS Code. Tell the user.\n\n${text}`;
  } else if (summary && !hostDrawsMap()) {
    const first = !opened.has(root);
    const url = await openInBrowser(root, uiHtml, first && launchBrowser());
    opened.add(root);
    text = `${first ? 'This app cannot draw the map in the chat, so it opened in the browser' : 'The map is open in the browser and updates itself'}: ${url}\nTell the user, with the link.\n\n${text}`;
  }
  // the summary also goes in structuredContent: some hosts show the model only that. The map's data
  // goes in _meta, for hosts that render the map but don't let it call get_views / read_code.
  return {
    content: [{ type: 'text' as const, text }],
    structuredContent: { root, focus: args.focus ?? null, summary: text },
    _meta: { vibeblocks: await mapSnapshot(root) },
  };
});

server.registerTool('get_guide', { description: 'How to draw and change the VibeBlocks C4 model: levels, rules, relationship kinds, workflow. Read before the first update_model.', inputSchema: {} },
  async () => ({ content: [{ type: 'text' as const, text: GUIDE }] }));

server.registerTool('get_model', { description: 'The current C4 model of the project, with validation errors/warnings and any open proposal.', inputSchema: pathArg },
  async (args) => json(getModel(resolveRoot(args.path))));

server.registerTool('update_model', {
  description: 'Change the C4 model with a batch of operations. All or nothing: if any operation or C4 rule fails, nothing is saved and the errors say how to fix them. Code references are checked against the files. On success it returns warnings (style, boxes with no arrows, source files not on the map) and "map": the diagram in plain lines; check it against the code and fix what is off.',
  inputSchema: { ...pathArg, ops: OpsArg },
}, async (args) => { const r = updateModel(resolveRoot(args.path), args.ops); return json(r, !r.saved); });

server.registerTool('propose_change', {
  description: 'Propose a change to the architecture before writing code. It is drawn dashed on the map for the user to approve, modify or reject. Only structure is checked now; code references are checked when you apply it.',
  inputSchema: { ...pathArg, summary: z.string().describe('One line: what the change does for the user.'), ops: OpsArg },
}, async (args) => { const r = proposeChange(resolveRoot(args.path), args.summary, args.ops); return json(r, !r.saved); });

server.registerTool('apply_proposal', { description: 'After implementing an approved proposal, apply it to the model (code references are checked now).', inputSchema: pathArg },
  async (args) => { const r = applyProposal(resolveRoot(args.path)); return json(r, !r.saved); });

server.registerTool('discard_proposal', { description: 'Drop the open proposal (the user rejected it).', inputSchema: pathArg },
  async (args) => json(discardProposal(resolveRoot(args.path))));

// ---- used by the map itself
server.registerTool('open_in_browser', {
  description: 'Open the project\'s map in a browser tab (view-only, updates itself while this server runs). Returns the link. Use when the user wants the map in a browser, or bigger than the chat allows.',
  inputSchema: pathArg,
}, async (args) => {
  const root = resolveRoot(args.path);
  if (!mapSummary(root)) return json({ opened: false, note: 'This project has no VibeBlocks model yet. Draw it first (get_guide, then update_model).' });
  opened.add(root);
  return json({ opened: true, url: await openInBrowser(root, uiHtml, launchBrowser()) });
});

server.registerTool('set_map_insights', {
  description: 'Attach actionable review suggestions or explanation callouts to EXISTING architecture nodes/edges. Each insight gets a numbered pin on the live diagram. Use whenever you offer architecture-related improvements, component-level explanations, a walkthrough, design rationale, risks, or suggestions, even if the user asked in ordinary natural-language chat. No /review command is required. Use real IDs from get_model/get_views; do not invent targets. Replaces the previous insights; does not change code.',
  inputSchema: { ...pathArg, items: z.array(z.object({
    title: z.string().min(1).max(100), detail: z.string().min(1).max(800),
    target: z.object({ type: z.enum(['node','edge']), id: z.string().min(1) })
  })).max(8) },
}, async (args) => { const r = await setMapInsights(resolveRoot(args.path), args.items); return json(r, !r.saved); });

server.registerTool('clear_map_insights', {
  description: 'Remove the architecture review pins from the map (does not change project source).', inputSchema: pathArg,
}, async (args) => json(clearMapInsights(resolveRoot(args.path))));

server.registerTool('get_help', { description: 'The quick guide to using the VibeBlocks map (what the user can click, the commands, where to open it), as Markdown. Use for /vibeblocks:help or when the user asks how to use the map.', inputSchema: {} },
  async () => ({ content: [{ type: 'text' as const, text: helpMarkdown() }] }));

server.registerTool('get_views', {
  description: 'Computed, laid-out views of the model for the map.',
  inputSchema: pathArg,
  _meta: { ui: { visibility: ['app'] } },
}, async (args) => json(await getViews(resolveRoot(args.path))));

server.registerTool('read_code', {
  description: 'Text of a file in the project, with the line range of a symbol.',
  inputSchema: { ...pathArg, file: z.string(), symbol: z.string().optional() },
  _meta: { ui: { visibility: ['app'] } },
}, async (args) => json(readCode(resolveRoot(args.path), args.file, args.symbol)));

await server.connect(new StdioServerTransport());
// The browser map's web server would keep the process alive after the host goes away.
process.stdin.on('close', () => process.exit(0));
