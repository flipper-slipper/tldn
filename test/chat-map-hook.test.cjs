const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const script = path.resolve(__dirname, '../plugin/hooks/chat-map-context.cjs');
const run = (event) => spawnSync(process.execPath, [script], {
  input: JSON.stringify(event), encoding: 'utf8', timeout: 4000,
});

test('natural chat in a mapped project adds diagram-linking guidance', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-chat-hook-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, '.vibeblocks'));
  fs.writeFileSync(path.join(root, '.vibeblocks', 'model.yaml'), 'system:\n  id: demo\n');
  const r = run({ hook_event_name: 'UserPromptSubmit', cwd: root, prompt: 'What can be improved in Acme Shop?' });
  assert.equal(r.status, 0, r.stderr);
  const output = JSON.parse(r.stdout);
  assert.equal(output.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(output.hookSpecificOutput.additionalContext, /set_map_insights/);
  assert.match(output.hookSpecificOutput.additionalContext, /no slash command/i);
  assert.doesNotMatch(output.hookSpecificOutput.additionalContext, /What can be improved in Acme Shop/);
});

test('unmapped projects are unaffected', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-unmapped-hook-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const r = run({ hook_event_name: 'UserPromptSubmit', cwd: root, prompt: 'How do I add a wishlist?' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('unrelated and invalid hook events are ignored', () => {
  const r = run({ hook_event_name: 'PostToolUse', cwd: __dirname, prompt: 'Any ideas?' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  const invalid = spawnSync(process.execPath, [script], { input: '{not json', encoding: 'utf8', timeout: 4000 });
  assert.equal(invalid.status, 0);
  assert.equal(invalid.stdout, '');
});

test('hook config uses plugin-relative paths instead of user-specific paths', () => {
  const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../plugin/hooks/hooks.json'), 'utf8'));
  const command = manifest.hooks.UserPromptSubmit[0].hooks[0];
  assert.equal(command.command, 'node');
  assert.ok(command.args.some((v) => v.includes('${CLAUDE_PLUGIN_ROOT}')));
  assert.equal(command.type, 'command');
});
