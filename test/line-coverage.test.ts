// The "N% of code on map" figure in the map's header.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { applyOps } from '../src/model/ops';
import { emptyModel } from '../src/model/schema';
import { repoReader } from '../src/model/validate';
import { lineCoverage } from '../src/model/coverage';
import { getViews } from '../src/service';
import { saveModel } from '../src/model/store';
import { ACME_OPS } from './acme';

const acmeRoot = path.resolve(import.meta.dirname, '..', 'example-projects', 'acme-shop');

/** A throwaway repo with the given files. */
function repo(files: Record<string, string>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-cov-'));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), text);
  }
  return root;
}
const model = (root: string, code: unknown[]) => {
  const r = applyOps(emptyModel('demo', 'Demo'), [
    { op: 'add_container', id: 'app', name: 'App', type: 'api', path: 'src' },
    { op: 'add_component', container: 'app', id: 'core', name: 'Core', code },
  ], repoReader(root));
  assert.deepEqual(r.errors, []);
  return r.model!;
};

const SRC = [
  "import { a } from './a'",       // import: not counted
  '',                               // blank: not counted
  '// helper for things',           // comment: not counted
  'const config = { port: 1 }',     // 1
  'export function used() {',       // 2
  '  return config.port',           // 3
  '}',                              // 4
  'function forgotten() {',         // 5
  '  return 2',                     // 6
  '}',                              // 7
].join('\n');

test('a symbol ref covers only its declaration; blanks, comments and imports do not count', () => {
  const root = repo({ 'src/main.ts': SRC });
  assert.deepEqual(lineCoverage(root, model(root, [{ file: 'src/main.ts', symbol: 'used' }])), { lines: 7, mapped: 3 });
});

test('a file ref covers the whole file, a folder ref every file in it, and shared lines count once', () => {
  const root = repo({ 'src/main.ts': SRC, 'src/lib/x.ts': 'export const x = 1\n', 'other/z.ts': 'export const z = 1\n' });
  assert.deepEqual(lineCoverage(root, model(root, [{ file: 'src/main.ts' }, { file: 'src/main.ts', symbol: 'used' }])), { lines: 9, mapped: 7 });
  assert.deepEqual(lineCoverage(root, model(root, [{ file: 'src/' }])), { lines: 9, mapped: 8 });
});

test('acme-shop: helpers no box names are not counted as on the map', () => {
  const c = lineCoverage(acmeRoot, applyOps(emptyModel('acme-shop', 'acme-shop'), ACME_OPS, repoReader(acmeRoot)).model!);
  assert.ok(c.lines > 100 && c.mapped > 0 && c.mapped < c.lines);
});

test('get_views carries coverage, and it follows code changes without a model change', async () => {
  const root = repo({ 'src/main.ts': SRC });
  saveModel(root, model(root, [{ file: 'src/main.ts', symbol: 'used' }]));
  assert.deepEqual(((await getViews(root)) as any).coverage, { lines: 7, mapped: 3 });
  fs.writeFileSync(path.join(root, 'src/extra.ts'), 'export const more = 1\n');
  assert.deepEqual(((await getViews(root)) as any).coverage, { lines: 8, mapped: 3 });
});
