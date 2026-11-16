const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.resolve(__dirname, '../src/ui/App.tsx'), 'utf8');
const css = fs.readFileSync(path.resolve(__dirname, '../src/ui/styles.css'), 'utf8');

test('map selection and diagram links do not switch tabs behind the user', () => {
  const panel = source.slice(source.indexOf('function Panel('), source.indexOf('function NodeDetails('));
  assert.doesNotMatch(panel, /useEffect\(\(\) => \{ if \(sel \|\| code\) setTab/);
  assert.doesNotMatch(panel, /useEffect\(\(\) => \{ if \(activeInsight\) setTab/);
  assert.match(panel, /onClick=\{\(\) => setTab\(item\.id\)\}/);
  const chat = source.slice(source.indexOf('function ChatLog('), source.indexOf('type PanelTab'));
  assert.match(chat, /linkedMessage\(m\.text, model, views, select\)/);
});

test('message position is stored across tab unmount and streaming respects reading position', () => {
  const chat = source.slice(source.indexOf('type ConversationScroll'), source.indexOf('type PanelTab'));
  assert.match(chat, /scrollState\.current\.top = box\.scrollTop/);
  assert.match(chat, /state\.initialized && !state\.followLatest \? state\.top : box\.scrollHeight/);
  assert.match(chat, /scrollState\.current\.followLatest/);
  assert.match(source, /const chatScrollState = useRef<ConversationScroll>/);
  assert.match(source, /scrollState=\{chatScrollState\}/);
  assert.doesNotMatch(chat, /scrollIntoView\(/);
});

test('question dots expand an in-flow list and jump to the selected message', () => {
  assert.match(source, /className="question-rail"/);
  assert.match(source, /setQuestionsOpen\(true\)/);
  assert.match(source, /className="question-index"/);
  assert.match(source, /onClick=\{\(\) => jumpToQuestion\(item\.messageIndex\)\}/);
  assert.match(source, /data-chat-message=\{i\}/);
  assert.match(css, /\.question-index\s*\{[^}]*max-height/s);
  assert.match(css, /\.conversation-body\s*\{[^}]*display:\s*flex/s);
});

test('code explanation uses plain language and the selected chat context is visible', () => {
  assert.doesNotMatch(source, /symbol's source range/);
  assert.match(source, /highlighted lines are the part of this source file where it is defined/);
  assert.match(source, /Next question about/);
  assert.match(css, /\.composer-context/);
});
