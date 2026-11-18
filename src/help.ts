// The quick "how to use VibeBlocks" text: the map's ? panel shows it, and the get_help tool (behind
// /vibeblocks:help) returns it as Markdown. Change it here and both follow. Lines marked with a
// surface only show there; the chat version shows every line.

export type Surface = 'chat' | 'browser';
export interface HelpLine { text: string; only?: Surface }
export interface HelpSection { title: string; lines: HelpLine[] }

export const HELP: HelpSection[] = [
  {
    title: 'Getting around',
    lines: [
      { text: 'The map has four levels: **Context** (the people who use the system and the outside services it talks to), **Containers** (the apps, servers and databases), **Components** (the parts of one container) and **Code**.' },
      { text: 'Click a box to select it. The panel shows what it is, the code behind it, and its arrows in and out.' },
      { text: 'Double-click a box that has a deeper view to go one level deeper. **← Back a level** and the breadcrumbs at the top take you back up. Browser Back and Forward revisit previous levels.' },
      { text: '**Scroll with two fingers** (or a mouse wheel) over the map to zoom in and out where the pointer is. Keep zooming into a box to open the level below it, or out past the whole map to go back up. The **+ / −** controls and **Fit** work too. To drag the diagram around, switch **Pan off** to **Pan on**. Double-click boxes to drill down; Tab and Enter work with the keyboard.' },
      { text: 'Click **Fit** to restore the whole architecture. The toolbar has its own row above the drawing, so controls never cover components. Export **PNG** for this view or **PDF** for all views.' },
      { text: 'At the code level, scrolling scrolls the source file. Use **← Back a level** to return to the map.' },
    ],
  },
  {
    title: 'Reading the diagram',
    lines: [
      { text: 'Arrows show what talks to what. Hover over a box or arrow for a floating explanation; select it to inspect more details in the side panel. You can also Tab to arrows and press Enter.' },
      { text: 'At overview scale, relationship labels are intentionally hidden so connections and blocks remain legible. **Zoom closer** to reveal labels where there is enough free space. Labels automatically hide when they would cover a node or another label. Select an arrow anytime to see its full meaning and source references in the side panel.' },
      { text: 'Dashed borders identify external systems and proposed additions (with different border colors); solid orange borders indicate changes, and dotted red borders indicate planned removals. The side panel includes a plain-language legend. Relationship types are written as text instead of unexplained colored dots.' },
      { text: 'The Code view and Open in browser viewer are read-only. To change source files, use your agent chat. Select a file link to inspect its exact source reference.' },
    ],
  },
  {
    title: 'Asking Claude',
    lines: [
      { text: 'The agent chat is outside the map, in Claude Code. Select a box, then use **Why is this here?** or **Explain** to send its context. Ask Claude normally, such as **“What should I improve in Acme Shop?”**. When Claude gives code-grounded architecture suggestions, it attaches numbered pins to the live diagram automatically. No separate review command is required.', only: 'chat' },
      { text: 'Ask a natural question in the map’s chat, such as **“Where are the risky dependencies?”**. Relevant Claude suggestions appear as numbered pins on the diagram, and linked terms in its replies jump to the relevant box or arrow. Ordinary chat answers still appear in the panel, and bigger edits require a proposal first.', only: 'browser' },
    ],
  },
  {
    title: 'Changing the code',
    lines: [
      { text: 'Ask the agent to propose a feature. The plan is drawn before source code changes. Review the colored change indicators and description before approving.' },
      { text: '**Approve** sends an implementation request to the agent, **Modify** opens a text field with a visible **Submit changes** button, and **Reject** asks for confirmation. The agent will separately report completion; sending a request is not completion.', only: 'chat' },
      { text: '**Approve**, **Modify** or **Reject** the current proposal in the bar above the map. Reject asks for confirmation, and Modify includes a **Submit changes** button. These are requests to the agent, not immediate code changes.', only: 'browser' },
    ],
  },
  {
    title: 'Where to open the map',
    lines: [
      { text: '**In the chat:** `/vibeblocks:map`. Use ⤢ to make it bigger, if your app offers it.' },
      { text: '**In a browser tab:** use `/vibeblocks:open`, or **Open in browser · viewer** at the top of the map. The Code view is read-only. The browser tab updates while the agent is running; its chat is in the right-hand panel.' },
      { text: '**In a terminal or VS Code:** where the chat can\'t draw the map, `/vibeblocks:map` opens it in a browser tab for you.' },
    ],
  },
  {
    title: 'Commands',
    lines: [
      { text: '`/vibeblocks:map`: draw this project\'s map (or show it, if it exists) in the chat.' },
      { text: '`/vibeblocks:open`: open the map in a browser tab.' },
      { text: '`/vibeblocks:review`: optional shortcut for a focused architecture review. Ordinary chat questions can also trigger diagram-linked suggestions.' },
      { text: '`/vibeblocks:help`: this guide.' },
      { text: 'To start a map over, delete the `.vibeblocks` folder in the project and run `/vibeblocks:map`.' },
    ],
  },
];

export function helpFor(surface: Surface): HelpSection[] {
  return HELP.map((s) => ({ ...s, lines: s.lines.filter((l) => !l.only || l.only === surface) })).filter((s) => s.lines.length);
}

export function helpMarkdown(): string {
  return ['# Using VibeBlocks', ...helpFor('chat').map((s) => `## ${s.title}\n\n${s.lines.map((l) => `- ${l.text}`).join('\n')}`)].join('\n\n');
}
