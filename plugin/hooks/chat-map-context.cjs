// Claude Code UserPromptSubmit hook: keep the diagram in sync with architecture
// suggestions in ordinary chat turns, without intercepting or changing the user text.
// Uses only Node built-ins and never invokes an AI service or makes network requests.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  // A chat prompt is not needed to decide whether a map exists. Limit memory use.
  if (input.length < 128 * 1024) input += chunk;
});
process.stdin.on('end', () => {
  let event;
  try { event = JSON.parse(input); } catch { return; }
  if (event?.hook_event_name !== 'UserPromptSubmit' || typeof event.prompt !== 'string') return;
  // Only act in a project which has explicitly generated a VibeBlocks map.
  // Don't affect unrelated Claude Code conversations or the VibeBlocks source itself.
  const root = typeof event.cwd === 'string' ? event.cwd : process.env.CLAUDE_PROJECT_DIR;
  if (!root || !fs.existsSync(path.join(root, '.vibeblocks', 'model.yaml'))) return;
  const message = `VibeBlocks map is active for this project. This reminder is about HOW to present relevant architecture answers; it does not change what the user asked for.
- Answer the user's current request normally in Claude Code chat. When your answer includes concrete suggestions for improving this repository, risks, architectural tradeoffs, or a multi-step explanation involving identifiable components or connections, ALSO make the diagram part of your answer. Inspect the relevant code and use get_model (and get_views if available) from the VibeBlocks MCP tools to find real IDs. Call set_map_insights with 1-6 concise, grounded callouts anchored to these IDs. Each becomes a clickable pin in the already-open diagram; no slash command or button click is required. In your normal reply, refer the user to the linked pins; optional [[node:ACTUAL_ID|label]] and [[edge:ACTUAL_ID|label]] markers are for the in-map chat, not needed in CLI replies.
- When the answer refers to specific diagram locations, prefer clickable annotations over long blocks of directions. Never invent component or edge IDs. Don't create generic or unsupported pins to hit a quota. If there are no relevant recommendations or map-level explanations, don't change existing pins.
- This should NOT trigger code changes. Making a suggestion or viewing a map does not approve changes; use the existing proposal workflow before structural edits. If the map tool isn't available, explain that the annotations couldn't be posted and continue answering the user. Do not claim pins were added unless set_map_insights succeeded.`;
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: message } }) + '\n');
});
