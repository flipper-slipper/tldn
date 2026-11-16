const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.resolve(__dirname, '../src/ui/App.tsx'), 'utf8');
const css = fs.readFileSync(path.resolve(__dirname, '../src/ui/styles.css'), 'utf8');

test('chat submission clears the draft before awaiting agent response', () => {
  const from = source.indexOf('const send = async (text: string) => {');
  const to = source.indexOf('\n  return (', from);
  const body = source.slice(from, to);
  assert.ok(from >= 0 && to > from);
  assert.ok(body.indexOf("setQ('')") >= 0);
  assert.ok(body.indexOf("setQ('')") < body.indexOf('await ask('));
  assert.ok(!body.includes("setSendState('Sending…')"));
});

test('details, chat, review, and key have accessible separate tabs', () => {
  for (const word of ["name: 'Details'", "name: 'Chat'", "name: 'Review'", "name: 'Key'", 'role="tablist"', 'role="tabpanel"', 'aria-selected={tab === item.id}']) {
    assert.ok(source.includes(word), `missing ${word}`);
  }
  assert.ok(source.includes('onKeyDown={(e) => {'), 'keyboard tab navigation is missing');
});

test('conversation scroll is contained to its own region', () => {
  assert.match(source, /box\.scrollTop\s*=\s*box\.scrollHeight/);
  assert.doesNotMatch(source.slice(source.indexOf('function ChatLog('), source.indexOf('type PanelTab')), /\.scrollIntoView\(/);
  assert.match(css, /\.workspace-chat \.chatlog\s*\{/);
  assert.match(css, /overflow-y:\s*auto/);
});

test('relationship explanations and map labels have readable font sizes', () => {
  assert.match(css, /\.workspace-content \.rel\s*\{[^}]*font-size:\s*15px/s);
  assert.match(css, /\.workspace-content \.rel-kind\s*\{[^}]*font-size:\s*12px/s);
  assert.match(css, /\.canvas \.elabel\s*\{[^}]*font-size:\s*13px/s);
});

test('review notes are in their own panel and chat has its own composer', () => {
  assert.ok(source.includes("tab === 'review' && <div className=\"review-panel\""));
  assert.ok(source.includes("tab === 'chat' && ask && <>"));
  assert.ok(source.includes('className="chat-composer"'));
  assert.ok(source.includes('className="composer-input-row"'));
});
